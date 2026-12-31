import {SaxesParser} from 'saxes';

const HOUR=3600000;
const LIMIT=96*1024*1024;
const epgName=value=>String(value||'').toLowerCase().replace(/ё/g,'е')
 .replace(/(?:\s+(?:hd|sd|uhd|fhd|4k|hevc))+\s*$/i,'').replace(/[^\p{L}\p{N}]/gu,'');

function timestamp(value){
 const match=/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4}|Z)?$/.exec(value||'');
 if(!match)return NaN;
 const zone=match[7]||'+0000';
 return Date.parse(`${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]||'00'}${zone==='Z'?'Z':zone.slice(0,3)+':'+zone.slice(3)}`);
}

export function collectGuide(channels,now=Date.now(),pastHours=1){
 const names=new Set(channels.flatMap(channel=>[epgName(channel.epgName),epgName(channel.name)]).filter(Boolean));
 const ids=new Set(channels.map(channel=>channel.epgId).filter(Boolean));
 const aliases=new Map(),listings=new Map();
 const parser=new SaxesParser({xmlns:false});
 let root=false,channelId='',tag='',item=null,value='',count=0;
 parser.on('doctype',d=>{if(/[\[\]]|<!ENTITY/i.test(d))throw Error('Неподдерживаемый XMLTV');});
 parser.on('opentag',element=>{
  if(element.name==='tv')root=true;
  if(element.name==='channel')channelId=element.attributes.id||'';
  if(element.name==='display-name'&&channelId){tag='display-name';value='';}
  if(element.name==='programme'){
   const data=element.attributes,start=timestamp(data.start),stop=timestamp(data.stop);
   item=ids.has(data.channel)&&start<now+18*HOUR&&stop>now-pastHours*HOUR&&stop>start?{id:data.channel,start,stop,title:''}:null;
  }
  if(element.name==='title'&&item&&!item.title){tag='title';value='';}
 });
 const append=text=>{if(tag)value=(value+text).slice(0,960);};
 parser.on('text',append);parser.on('cdata',append);
 parser.on('closetag',element=>{
  if(tag==='display-name'&&element.name===tag){
   const key=epgName(value);
   if(names.has(key)){
    if(!aliases.has(key))aliases.set(key,new Set());
    aliases.get(key).add(channelId);ids.add(channelId);
   }
   tag='';
  }
  if(element.name==='channel')channelId='';
  if(tag==='title'&&element.name===tag){item.title=value.trim();tag='';}
  if(element.name==='programme'){
   if(item?.title){
    if(++count>150000)throw Error('Слишком много передач');
    if(!listings.has(item.id))listings.set(item.id,[]);
    listings.get(item.id).push(item);
   }
   item=null;
  }
 });
 return {
  write(text){parser.write(text);},
  finish(){
   parser.close();if(!root)throw Error('Некорректная телепрограмма');
   for(const rows of listings.values())rows.sort((a,b)=>a.start-b.start);
   return channel=>{
    if(listings.has(channel.epgId))return listings.get(channel.epgId);
    for(const name of [channel.epgName,channel.name]){
     const ids=aliases.get(epgName(name));
     if(ids?.size===1)return listings.get([...ids][0])||[];
    }
    return [];
   };
  }
 };
}

export async function downloadGuide(url,channels,fetcher=fetch,pastHours=1,timeoutMs=60000){
 if(!url.startsWith('https://'))throw Error('Для телепрограммы нужна HTTPS-ссылка');
 const controller=typeof AbortController==='function'?new AbortController():null;
 const job={signal:controller?.signal,expired:false,stream:null};
 let timer;
 const timeout=new Promise((_,reject)=>{
  timer=setTimeout(()=>{
   job.expired=true;
   reject(Error('Истекло время загрузки телепрограммы'));
   controller?.abort();
   job.stream?.cancel().catch(()=>{});
  },timeoutMs);
 });
 try{return await Promise.race([readGuide(url,channels,fetcher,pastHours,job),timeout]);}
 finally{clearTimeout(timer);}
}

async function readGuide(url,channels,fetcher,pastHours,job){
 const res=await fetcher(url,{signal:job.signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
 if(job.expired){res.body?.cancel().catch(()=>{});return;}
 if(!res.ok||Number(res.headers.get('content-length'))>LIMIT)throw Error('Телепрограмма недоступна');
 const reader=res.body?.getReader();
 if(!reader)throw Error('Устройство не поддерживает потоковую загрузку телепрограммы');
 job.stream=reader;
 let stream=reader,total=0,nextYield=512*1024;
 const collector=collectGuide(channels,Date.now(),pastHours),decoder=new TextDecoder();
 try{
  let chunk=await reader.read();
  if(chunk.value?.[0]===31&&chunk.value?.[1]===139){
   if(typeof DecompressionStream!=='function')throw Error('Устройство не распаковывает XMLTV');
   const first=chunk.value;
   const input=new ReadableStream({start(controller){controller.enqueue(first);},async pull(controller){
    const compressed=await reader.read();
    if(compressed.done)controller.close();
    else controller.enqueue(compressed.value);
   },cancel(){return reader.cancel();}});
   job.stream=stream=input.pipeThrough(new DecompressionStream('gzip')).getReader();
   chunk=await stream.read();
  }
  while(!chunk.done){
   if(job.expired)return;
   total+=chunk.value.byteLength;
   if(total>LIMIT)throw Error('Телепрограмма слишком большая');
   collector.write(decoder.decode(chunk.value,{stream:true}));
   if(total>=nextYield){nextYield=total+512*1024;await new Promise(resolve=>setTimeout(resolve,0));}
   chunk=await stream.read();
  }
  if(job.expired)return;
  collector.write(decoder.decode());
  return collector.finish();
 }catch(error){try{await stream.cancel();}catch{}throw error;}
}
