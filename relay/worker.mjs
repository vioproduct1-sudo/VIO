// VIO setup relay. Holds one encrypted settings package per random box id for
// at most 15 minutes and hands it out once. It cannot read the package: the
// key exists only in the QR code on the TV and on the phone.
const ORIGINS=['https://vioproduct1-sudo.github.io'];
const BOX=/^\/box\/([A-Za-z0-9_-]{22,64})$/;
const MAX=4*1024*1024,CHUNK=100*1024,TTL=15*60*1000;
function cors(req){const o=req.headers.get('Origin');return o&&ORIGINS.includes(o)?{'Access-Control-Allow-Origin':o,'Access-Control-Allow-Methods':'GET, PUT, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600',Vary:'Origin'}:{Vary:'Origin'};}
const reply=(req,status,body='')=>new Response(status===204?null:body,{status,headers:{...cors(req),'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
export default{
 async fetch(req,env){
  if(req.method==='OPTIONS')return reply(req,204);
  const url=new URL(req.url);if(url.pathname==='/health')return reply(req,200,'ok');
  const m=url.pathname.match(BOX);if(!m)return reply(req,404,'not found');
  if(req.method!=='GET'&&req.method!=='PUT')return reply(req,405,'method');
  if(req.method==='PUT'){const len=Number(req.headers.get('Content-Length')||0);if(len>MAX)return reply(req,413,'too large');}
  const stub=env.BOX.get(env.BOX.idFromName(m[1]));
  const res=await stub.fetch('https://box/'+req.method,{method:req.method==='PUT'?'POST':'GET',body:req.method==='PUT'?await req.text():undefined});
  return reply(req,res.status,await res.text());
 }
};
export class Box{
 constructor(state){this.storage=state.storage;}
 async fetch(req){
  if(req.method==='POST'){const body=await req.text();if(!body||body.length>MAX||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(body))return new Response('bad',{status:400});
   if(await this.storage.get('n'))return new Response('taken',{status:409});
   const parts={};let n=0;for(let i=0;i<body.length;i+=CHUNK)parts['c'+n++]=body.slice(i,i+CHUNK);parts.n=n;
   await this.storage.put(parts);await this.storage.setAlarm(Date.now()+TTL);return new Response('stored',{status:201});}
  const n=await this.storage.get('n');if(!n)return new Response(null,{status:204});
  const keys=Array.from({length:n},(_,i)=>'c'+i),got=await this.storage.get(keys);const body=keys.map(k=>got.get(k)||'').join('');
  await this.storage.deleteAll();await this.storage.deleteAlarm();return new Response(body,{status:200});
 }
 async alarm(){await this.storage.deleteAll();}
}
