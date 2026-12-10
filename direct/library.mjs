import {httpUrl} from './tv-team.mjs';

const PORTAL_PREF='vio.direct.portal';
const LAST_PREF='vio.direct.library.last';
const PROGRESS_PREF='vio.direct.library.progress';
const types=new Set(['category','multistream','stream','next','back']);
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
const wrapFlags=(()=>{try{new RegExp('', 'u');return 'gu';}catch{return 'g';}})();
const wrap=(value,width)=>String(value??'').trim().match(new RegExp('.{1,'+width+'}(?:\\s|$)|.{1,'+width+'}',wrapFlags))||[];

function normalizePortalWrapper(value){
 const input=String(value??'').trim();
 return input.replace(
  /^portal(?::|%3a){2}(?:\[|%5b)key(?::|%3a)([^\[\]\s<>"\\]{1,1024}?)(?:\]|%5d)(https?)(?:\\|%5c)?:\/\//i,
  'portal::[key:$1]$2://'
 );
}

export function parsePortal(value){
 const match=/^portal::\[key:([^\[\]\s<>"\\]{1,1024})](https?:\/\/[^\s<>"\\]+)$/i.exec(normalizePortalWrapper(value));
 if(!match)return null;
 const endpoint=httpUrl(match[2]);
 return endpoint&&!new URL(endpoint).search?{endpoint,key:match[1]}:null;
}

export function portalSetting(value){
 const input=normalizePortalWrapper(value);
 if(parsePortal(input)||httpUrl(input))return input;
 throw Error('Вставьте персональную ссылку медиатеки portal::[key:…]http(s)://…');
}

export async function portalRequest(access,params,fetcher=fetch){
 const response=await fetcher(access.endpoint,{
  method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
  headers:{'Content-Type':'application/json; charset=UTF-8'},body:JSON.stringify({...params,app:'ott-play',key:access.key})
 });
 const limit=4*1024*1024;
 if(!response.ok||Number(response.headers.get('Content-Length'))>limit)throw Error('Медиатека недоступна');
 const text=await response.text();
 if(text.length>limit)throw Error('Слишком большой ответ медиатеки');
 return JSON.parse(text);
}

export function createLibrary({storage,view,form,button,fetcher,base,translate=t=>t,getLanguage=()=> 'ru'}){
 const tv='[quiet|content:request:interaction:channelList]';
 const action=id=>'content:request:interaction:'+id;
 const nav=(label,id)=>({label,action:action(id)});
 let section=null,stack=[],query='',language=null,offset=0,selection=0,variants=[],movie=null,error='',startAt=0,active=null;
 let progress={};
 try{progress=JSON.parse(storage.getItem(PROGRESS_PREF)||'{}')||{};}catch{}
 const portal=()=>parsePortal(storage.getItem(PORTAL_PREF));
 const call=params=>portalRequest(portal(),params,fetcher);
 const pageSize=5;
 function movieKey(item){
  const request=item.request||{},providerId=item.id??item.video_id??request.id;
  const data=providerId??(item.request?Object.keys(request).filter(key=>!['key','app','token'].includes(key)).sort()
   .map(key=>key+'='+JSON.stringify(request[key])).join('\n'):String(item.url||'').split(/[?#]/)[0]);
  const fingerprint=[portal()?.endpoint,item.title,data].join('\0');
  let first=0x811c9dc5,second=0x9e3779b9;
  for(let i=0;i<fingerprint.length;i++){
   first=Math.imul(first^fingerprint.charCodeAt(i),0x01000193);
   second=Math.imul(second^fingerprint.charCodeAt(i),0x85ebca6b);
  }
  return 'm'+(first>>>0).toString(16).padStart(8,'0')+(second>>>0).toString(16).padStart(8,'0');
 }
 function remember(key,seconds){
  if((progress[key]||0)===seconds)return;
  delete progress[key];
  if(seconds>0)progress[key]=seconds;
  for(const old of Object.keys(progress).slice(0,-100))delete progress[old];
  try{storage.setItem(PROGRESS_PREF,JSON.stringify(progress));}catch{}
 }
 function observe(video){
  if(!active)return;
  const info=video?.info,data=video?.data;
  if(!data||info?.url!==active.url)return;
  const seconds=Math.floor(Number(data.position));
  if(data.ended===true){remember(active.key,0);active=null;}
  else if(Number.isFinite(seconds)&&seconds>0)remember(active.key,seconds);
 }
 function finish(){if(active){remember(active.key,0);active=null;}}
 const elapsed=seconds=>[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
  .filter((_,index)=>index!==0||seconds>=3600).map((part,index)=>index?String(part).padStart(2,'0'):part).join(':');
 function connection(){return form('Медиатека VIO','Добавьте персональную ссылку медиатеки из кабинета провайдера.',[
  nav('Ввести ссылку пультом','portalUrl'),nav('Настроить с телефона (QR-код)','phoneSetup'),{label:'Телеканалы',action:tv}
 ],'Нужна ссылка portal::[key:…]https://…');}
 function fail(message){error=message;return section?screen():form('Медиатека VIO',message,[nav('Повторить','library'),nav('Подключение','portalUrl'),{label:'Телеканалы',action:tv}]);}
 async function load(params,title,remember=false){
  if(!portal())return connection();
  if(base.startsWith('https:')&&!portal().endpoint.startsWith('https:'))
   return fail('Откройте в кабинете HTTPS-ссылку на медиатеку. Эта версия MSX работает по HTTPS.');
  try{
   const data=await call({...params,limit:30});
   if(!['videoportal','category','multistream'].includes(data.type)||!Array.isArray(data.items)||data.items.length>1001)throw Error();
   if(remember&&section)stack.push({section,offset,selection});
   section={params,title,items:data.items.filter(item=>item&&types.has(item.type))};
   offset=0;selection=0;error='';
   return screen();
  }catch{return fail('Медиатека недоступна. Проверьте подписку, HTTPS и доступ из Media Station X.');}
 }
 function screen(){
  const items=section.items.slice(offset,offset+pageSize);
  const current=items[selection]||items[0];
  const label=item=>item.type==='next'?'Следующая страница →':item.type==='back'?'← Назад':String(item.title||'Видео');
  const buttons=items.map((item,index)=>({...button('film_'+index,label(item).slice(0,39),'0,'+index+',6,1',
   [48,190+index*59,590,52],{cmd:'libraryItem',index}),fixedLabel:!['next','back'].includes(item.type)&&!!item.title}));
  const controls=[['Поиск','librarySearch'],['Назад','libraryBack'],['Телеканалы',null]];
  if(offset>0)controls.unshift(['↑','libraryPreviousPage']);
  if(offset+pageSize<section.items.length)controls.unshift(['↓','libraryNextPage']);
  if(stack.length===0&&storage.getItem(LAST_PREF))controls.splice(1,0,['Продолжить','libraryResume']);
  controls.slice(0,6).forEach(([name,id],index)=>buttons.push({...button('library_nav_'+index,name,(index*2)+',5,2,1',
   [48+index*198,560,184,54],null,id?action(id):tv),small:true}));
  const metadata=current?.info||current||{};
  const facts=['year','duration','age'].map(key=>metadata[key]??current?.[key]).filter(value=>value!==undefined&&value!=='').join(' · ');
  let poster='';
  try{const img=metadata.img||metadata.poster||current?.img||current?.poster;if(typeof img==='string')poster=httpUrl(new URL(img,portal().endpoint).href);}catch{}
  const posted=poster&&(poster.startsWith('https:')||!base.startsWith('https:'));
  const art='<rect x="660" y="170" width="540" height="340" rx="18" fill="#132741" stroke="#527396"/>'+
   wrap(current?(current.title&&!['next','back'].includes(current.type)?label(current):translate(label(current))):translate('Здесь пока нет видео'),posted?25:35).slice(0,2).map((line,i)=>'<text x="'+(posted?804:681)+'" y="'+(216+i*31)+'" font-size="25" font-weight="bold" fill="#f4f7fb">'+escape(line)+'</text>').join('')+
   '<text x="'+(posted?804:681)+'" y="285" font-size="19" fill="#a8bed0">'+escape(facts.slice(0,42))+'</text>'+
   wrap(metadata.description??current?.description??'',45).slice(0,5).map((line,i)=>'<text x="681" y="'+(354+i*23)+'" font-size="18" fill="#edf7fb">'+escape(line)+'</text>').join('');
  return view({title:'Медиатека',description:section.title,buttons,art,poster:posted?poster:'',message:error,focus:current?'film_'+selection:''});
 }
 function keyboard(){
  const alphabets={en:'abcdefghijklmnopqrstuvwxyz',ru:'абвгдеёжзийклмнопрстуфхцчшщъыьэюя',et:'abcdefghijklmnopqrsšzžtuvwõäöüxy',uk:'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя'};
  const modes=Object.keys(alphabets);
  if(!language)language=getLanguage();
  const alphabet=alphabets[language]||alphabets.en;
  const nextLanguage=modes[(modes.indexOf(language)+1)%modes.length];
  const buttons=Array.from(alphabet+'0123456789-').map((char,index)=>button('library_char_'+index,char,
   (index%12)+','+Math.floor(index/12)+',1,1',[48+index%12*99,221+Math.floor(index/12)*67,88,54],{cmd:'libraryType',char}));
  const controls=[['Найти','search'],['Пробел',' '],['⌫','erase'],[language.toUpperCase()+' → '+nextLanguage.toUpperCase(),'language'],['Назад','back']];
  controls.forEach(([label,char],index)=>buttons.push(button('library_keyboard_'+index,label,(index*2)+',5,2,1',
   [48+index*239,529,220,68],{cmd:'libraryType',char})));
  return view({title:'Поиск в медиатеке',description:'Введите название фильма или сериала',value:query||'Название',buttons});
 }
 async function resolve(item){
  try{
   const result=item.request?await call(item.request):item;
   variants=Object.entries(result.variants||{}).filter(([,url])=>httpUrl(url)).slice(0,5);
   if(!variants.length&&httpUrl(result.url))variants=[['Смотреть',result.url]];
   if(!variants.length)throw Error();
   movie=item;
   const saved=Number(progress[movieKey(item)])||0;
   if(saved>0)return form('Продолжить',String(item.title||'Видео'),[
    {label:translate('Продолжить с {0}',elapsed(saved)),data:{cmd:'libraryStart',resume:true}},
    {label:'Начать заново',data:{cmd:'libraryStart',resume:false}},nav('Вернуться к списку','libraryCurrent')
   ]);
   startAt=0;
   return qualityScreen();
  }catch{return fail('Провайдер не вернул доступное видео. Проверьте подписку.');}
 }
 function qualityScreen(){return form('Качество видео',String(movie.title||'Видео'),[
  ...variants.map(([label],index)=>({label:String(label).slice(0,60),data:{cmd:'libraryPlay',index}})),
  nav('Вернуться к списку','libraryCurrent')
 ]);}
 function goBack(){const previous=stack.pop();if(!previous)return section&&section.title==='Все разделы'?{exit:true}:load({},'Все разделы');({section,offset,selection}=previous);error='';return screen();}
 async function request(id){
  if(id==='library'){section=null;stack=[];return load({},'Все разделы');}
  if(id==='libraryCurrent')return section?screen():load({},'Все разделы');
  if(id==='librarySearch'){language=getLanguage();return keyboard();}
  if(id==='libraryBack'){const result=goBack();return result.exit?load({},'Все разделы'):result;}
  if(id==='libraryResume'){
   try{const last=JSON.parse(storage.getItem(LAST_PREF));if(last)return resolve(last);}catch{}
   return fail('Последнее видео больше недоступно.');
  }
  if(id==='libraryQuality'&&movie){startAt=Number(progress[movieKey(movie)])||0;return qualityScreen();}
  if(section&&(id==='libraryPreviousPage'||id==='libraryNextPage')){
   offset=Math.max(0,Math.min(Math.floor((section.items.length-1)/pageSize)*pageSize,offset+(id==='libraryNextPage'?pageSize:-pageSize)));
   selection=0;return screen();
  }
  return connection();
 }
 async function commit(data){
  if(data.cmd==='libraryStart'){
   if(!movie)return fail('Видео больше недоступно.');
   startAt=data.resume?Number(progress[movieKey(movie)])||0:0;
   return qualityScreen();
  }
  if(data.cmd==='libraryType'){
   const char=data.char;
   if(char==='search')return query.trim()?load({cmd:'search',query:query.trim()},'Поиск · '+query.trim(),true):keyboard();
   if(char==='back')return request('libraryCurrent');
   if(char==='language'){
    const supported=['en','ru','et','uk'];
    language=supported[(supported.indexOf(language)+1)%supported.length];
   }
   else if(char==='erase')query=query.slice(0,-1);
   else if(typeof char==='string'&&/^[а-яёіїєґa-zõäöüšž0-9 -]$/i.test(char)&&query.length<80)query+=char;
   return keyboard();
  }
  if(data.cmd==='libraryPlay'){
   const chosen=variants[data.index];
   if(!chosen||!movie)return fail('Видео больше недоступно.');
   const key=movieKey(movie);
   if(startAt===0)remember(key,0);
   active={key,url:chosen[1]};
   const item={title:movie.title,id:movie.id,video_id:movie.video_id,request:movie.request,url:movie.request?undefined:movie.url||chosen[1]};
   try{storage.setItem(LAST_PREF,JSON.stringify(item));}catch{}
   return{video:chosen[1],offset:startAt,label:String(movie.title||'Видео').replace(/[{}|\[\]]/g,''),item};
  }
  const item=section?.items[offset+data.index];
  if(!item)return section?screen():connection();
  if(item.type==='back'){const result=goBack();return result.exit?load({},'Все разделы'):result;}
  if(item.type==='stream')return resolve(item);
  if(!item.request)return fail('Провайдер не добавил данные для открытия раздела.');
  if(item.type==='next')return load({...section.params,offset:(section.params.offset||0)+section.items.filter(value=>!['back','next'].includes(value.type)).length,...item.request},section.title,true);
  return load(item.request,String(item.title||'Раздел'),true);
 }
 function select(id){
  const index=/^film_([0-4])$/.exec(id)?.[1];
  if(index===undefined||!section||Number(index)===selection)return null;
  selection=Number(index);
  const page=screen();
  return {effects:page.overlay.items.filter(item=>item.id==='vioUi'||item.id==='vioPoster')
   .map(item=>({action:'update:content:overlay:'+item.id,data:{image:item.image,display:item.display!==false}}))};
 }
 return {request,commit,select,observe,finish};
}
