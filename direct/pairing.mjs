// Phone → TV setup. The TV shows a QR code with a random box id and a random
// AES-GCM key in the URL fragment (never sent to any server). The phone
// encrypts the settings with that key and leaves them at the relay; the TV
// picks them up once and decrypts locally. The relay only sees ciphertext.
import qrcode from 'qrcode-generator';
import {normalizeTvTeam} from './tv-team.mjs';
import {portalSetting} from './library.mjs';
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i++)s+=String.fromCharCode(bytes[i]);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
const unb64=text=>{const s=atob(String(text).replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((String(text).length+3)%4));const out=new Uint8Array(s.length);for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i);return out;};
export const boxId=/^[A-Za-z0-9_-]{22,64}$/;
export function newPairing(random,now=Date.now()){const id=new Uint8Array(16),key=new Uint8Array(32);random(id);random(key);return{id:b64(id),key:b64(key),expires:now+10*60*1000};}
export function setupUrl(base,pair){return base.replace(/\/$/,'')+'/setup.html#i='+pair.id+'&k='+pair.key;}
export function readFragment(hash){const p={};String(hash||'').replace(/^#/,'').split('&').forEach(part=>{const i=part.indexOf('=');if(i>0)p[part.slice(0,i)]=part.slice(i+1);});return boxId.test(p.i||'')&&/^[A-Za-z0-9_-]{43}$/.test(p.k||'')?{id:p.i,key:p.k}:null;}
export function qrSvg(text,x,y,size){const q=qrcode(0,'M');q.addData(text);q.make();const n=q.getModuleCount(),quiet=4,cell=size/(n+quiet*2);let path='';for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))path+='M'+(x+(c+quiet)*cell).toFixed(2)+' '+(y+(r+quiet)*cell).toFixed(2)+'h'+cell.toFixed(2)+'v'+cell.toFixed(2)+'h-'+cell.toFixed(2)+'z';return '<rect x="'+x+'" y="'+y+'" width="'+size+'" height="'+size+'" rx="12" fill="#ffffff"/><path d="'+path+'" fill="#000000"/>';}
function importKey(subtle,key,usage){return subtle.importKey('raw',unb64(key),{name:'AES-GCM'},false,[usage]);}
export function encryptSetup(subtle,random,key,payload){const iv=new Uint8Array(12);random(iv);const data=new TextEncoder().encode(JSON.stringify(payload));return importKey(subtle,key,'encrypt').then(k=>subtle.encrypt({name:'AES-GCM',iv},k,data)).then(ct=>b64(iv)+'.'+b64(new Uint8Array(ct)));}
export function decryptSetup(subtle,key,body){const parts=String(body||'').split('.');if(parts.length!==2)return Promise.reject(Error('Повреждённые данные настройки'));return importKey(subtle,key,'decrypt').then(k=>subtle.decrypt({name:'AES-GCM',iv:unb64(parts[0])},k,unb64(parts[1]))).then(buf=>JSON.parse(new TextDecoder().decode(buf)));}
const validKey=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{8,256}$/.test(k);
const validHost=h=>typeof h==='string'&&h.length<=253&&/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?::\d{1,5})?$/.test(h);
// Checks what came from the phone before anything is stored on the TV.
export function normalizeSetup(p){
 if(!p||p.kind!=='vio-setup'||p.v!==1)throw Error('Это не настройка VIO');
 const out={};if(p.key!=null&&p.key!==''){if(!validKey(p.key))throw Error('Ключ должен быть от 8 до 256 букв, цифр, _ или -');out.key=p.key;}
 if(p.server!=null&&p.server!==''){const h=String(p.server).toLowerCase();if(!validHost(h))throw Error('Неверный адрес сервера');out.server=h;}
 if(p.channels!=null){if(!Array.isArray(p.channels)||!p.channels.length||p.channels.length>20000)throw Error('В плейлисте нет каналов');const seen=new Set();out.channels=p.channels.map((c,i)=>{const [id,name,category,epgId,streamPath]=Array.isArray(c)?c:[];if(!/^[a-f0-9]{8,40}$/.test(String(id))||seen.has(id)||typeof name!=='string'||!/^[A-Za-z0-9._~%\/-]{1,300}$/.test(String(streamPath))||String(streamPath).includes('..'))throw Error('Плейлист повреждён (строка '+(i+1)+')');seen.add(id);return{id,number:i+1,name:name.slice(0,120)||'Канал',category:String(category||'Общие').slice(0,60),epgId:String(epgId||'').slice(0,60),epgName:'',streamPath};});if(!out.server)throw Error('Для плейлиста нужен сервер');}
 if(p.portal!=null&&p.portal!=='')out.portal=portalSetting(p.portal);
 if(p.tvTeam!=null)out.tvTeam=normalizeTvTeam(p.tvTeam);
 if(!out.key&&!out.server&&!out.channels&&!out.portal&&!out.tvTeam)throw Error('Нечего сохранять');
 return out;
}
