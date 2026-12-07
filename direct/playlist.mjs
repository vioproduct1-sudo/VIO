// Turns an iEdem M3U playlist into VIO channels on the phone. Stream URLs look
// like http://HOST/iptv/KEY/ID/index.m3u8; only HOST, KEY and ID/index.m3u8
// are kept, so the TV can build the address itself.
const hex=buf=>Array.from(new Uint8Array(buf),b=>b.toString(16).padStart(2,'0')).join('');
export function playlistRows(text){
 const src=String(text||'').replace(/^﻿/,'').trimStart();const header=src.split(/\r?\n/,1)[0];
 if(!/^#EXTM3U(?:\s|$)/.test(header))throw Error('Это не плейлист M3U: нет строки #EXTM3U в начале');
 const attributes=line=>Object.fromEntries((line.match(/[\w-]+="[^"]*"/g)||[]).map(a=>{const i=a.indexOf('=');return[a.slice(0,i).toLowerCase(),a.slice(i+2,-1)];}));
 const rows=[];let meta=null;
 for(const raw of src.split(/\r?\n/)){const line=raw.trim();
  if(line.startsWith('#EXTINF:')){let comma=-1,q=false;for(let i=0;i<line.length;i++){if(line[i]==='"')q=!q;if(line[i]===','&&!q){comma=i;break;}}const attrs=attributes(line.slice(0,comma<0?undefined:comma));meta={name:(comma<0?'':line.slice(comma+1).trim()),category:attrs['group-title']||'',epgId:attrs['tvg-id']||'',epgName:attrs['tvg-name']||'',attrs};}
  else if(meta&&line.startsWith('#EXTGRP:'))meta.category=line.slice(8).trim();
  else if(meta&&line&&!line.startsWith('#')){rows.push({...meta,url:line});meta=null;}}
 return{rows,header:attributes(header)};
}
export function parsePlaylist(text){
 const {rows}=playlistRows(text);let host='',key='',skipped=0;const channels=[];
 for(const r of rows){let u;try{u=new URL(r.url);}catch{skipped++;continue;}const m=u.pathname.match(/^\/iptv\/([A-Za-z0-9_-]{8,256})\/(.+)$/);if(!/^https?:$/.test(u.protocol)||!m||u.search){skipped++;continue;}
  const h=u.host.toLowerCase();if(!host){host=h;key=m[1];}if(h!==host||m[1]!==key){skipped++;continue;}channels.push({name:r.name||'Канал',category:r.category||'Общие',epgId:r.epgId,streamPath:m[2]});}
 if(!channels.length)throw Error('В плейлисте не найдено каналов iEdem вида http://сервер/iptv/ключ/…');
 return{host,key,channels,skipped};
}
export function channelIds(subtle,channels){const enc=new TextEncoder();return Promise.all(channels.map(c=>subtle.digest('SHA-256',enc.encode(c.epgId?'epg:'+c.epgId:'path:'+c.streamPath)).then(d=>hex(d).slice(0,20)))).then(ids=>{const seen=new Map();return ids.map((id,i)=>{let n=seen.get(id)||0;seen.set(id,n+1);return n?id.slice(0,17)+String(n).padStart(3,'0'):id;});});}
