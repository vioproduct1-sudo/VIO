import {playlistRows} from './playlist.mjs';

export const TV_TEAM_STORAGE='vio.direct.tvTeam';
export const SOURCE_STORAGE='vio.direct.tvSource';
export const MAX_PLAYLIST_BYTES=8*1024*1024;

export function httpUrl(value){
 if(typeof value!=='string'||value.length>4096||/[\s\u0000-\u0020\u007f]/.test(value))return '';
 try{
  const url=new URL(value);
  return /^https?:$/.test(url.protocol)&&!url.username&&!url.password&&!url.hash?url.href:'';
 }catch{return '';}
}

export function tvTeamAccess(input){
 const value=typeof input==='string'?input.trim():'';
 return httpUrl(value)||(/^[A-Za-z0-9_-]{8,128}$/.test(value)?'https://hls.gd/pl/11/'+value+'/playlist.m3u8':'');
}

export function tvTeamStreamUrl(value){
 const url=new URL(value);
 if(url.protocol==='http:'&&!url.port&&(url.hostname==='hls.gd'||url.hostname.endsWith('.hls.gd'))){
  url.protocol='https:';
  return url.href;
 }
 return value;
}

export function parseTvTeamPlaylist(text,url=''){
 const {rows,header}=playlistRows(text);
 const guideUrl=['x-tvg-url','url-tvg','tvg-url'].flatMap(key=>(header[key]||'').split(','))
  .map(value=>httpUrl(value.trim())).find(Boolean)||'';
 const channels=rows.filter(row=>(row.name||row.epgName)&&httpUrl(row.url))
  .map(row=>[(row.name||row.epgName).slice(0,160),(row.category||'Общие').slice(0,100),row.epgId.slice(0,160),row.epgName.slice(0,160),row.url]);
 return normalizeTvTeam({url,guideUrl,channels});
}

function identity(value){
 let hash=0xcbf29ce4,second=0x9e3779b9;
 for(let index=0;index<value.length;index++){
  hash=Math.imul(hash^value.charCodeAt(index),0x01000193);
  second=Math.imul(second^value.charCodeAt(index),0x85ebca6b);
 }
 return (hash>>>0).toString(16).padStart(8,'0')+(second>>>0).toString(16).padStart(8,'0');
}

export function normalizeTvTeam(value){
 if(!value||!Array.isArray(value.channels)||!value.channels.length||value.channels.length>20000)
  throw Error('В плейлисте TV.Team нет каналов или их слишком много');
 const url=value.url?httpUrl(value.url):'',guideUrl=value.guideUrl?httpUrl(value.guideUrl):'';
 if(value.url&&!url||value.guideUrl&&!guideUrl)throw Error('Неверная ссылка TV.Team');
 const seen=new Map();
 const channels=value.channels.map((row,index)=>{
  if(!Array.isArray(row)||row.length!==5||row.some(field=>typeof field!=='string'))throw Error('Повреждён плейлист TV.Team');
  const [name,category,epgId,epgName,stream]=row;
  const streamUrl=httpUrl(stream);
  if(!name.trim()||name.length>160||category.length>100||epgId.length>160||epgName.length>160||!streamUrl)throw Error('Повреждён плейлист TV.Team');
  const id=identity([epgId,name,category].join('\0')),ordinal=seen.get(id)||0;
  seen.set(id,ordinal+1);
  return{id:'tvteam-'+id+'-'+ordinal,number:index+1,name,category:category||'Общие',epgId,epgName,url:streamUrl};
 });
 return{url,guideUrl,channels};
}

export const tvTeamPayload=({url,guideUrl,channels})=>({url,guideUrl,channels:channels.map(c=>[c.name,c.category,c.epgId,c.epgName,c.url])});

export function readTvTeam(storage){
 try{return normalizeTvTeam(JSON.parse(storage.getItem(TV_TEAM_STORAGE)));}catch{return null;}
}

export async function downloadTvTeam(value,fetcher=fetch){
 const url=tvTeamAccess(value);
 if(!url.startsWith('https://'))throw Error('В кабинете TV.Team включите HTTPS или скачайте файл M3U');
 const response=await fetcher(url,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
 if(!response.ok||Number(response.headers.get('Content-Length'))>MAX_PLAYLIST_BYTES)throw Error('Ссылка TV.Team не открылась');
 const text=await response.text();
 if(text.length>MAX_PLAYLIST_BYTES)throw Error('Файл TV.Team слишком большой');
 return parseTvTeamPlaylist(text,url);
}
