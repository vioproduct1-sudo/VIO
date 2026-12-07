// Three-column TV screen: categories | channels | preview window + details.
// Coordinates use the same 2048x1080 frame as the classic skin, so the MSX
// overlay offsets stay unchanged.
import {msxName} from '../scripts/direct-version.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export const geometry={top:84,cats:{x:12,w:440,row:72,step:80,rows:11},chans:{x:468,w:724,row:112,step:120,rows:8},video:{x:1210,y:84,w:826,h:465}};
export const colors={bg:'#14243e',panel:'#20364f',line:'#527396',text:'#f4f7fb',muted:'#bdcfe4',accent:'#79ebce',accentDark:'#082720',soft:'#264967'};
const rect=(x,y,w,h,fill,stroke='none',rx=8,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}"${extra}/>`;
const text=(x,y,value,size,color=colors.text,weight='normal',anchor='start')=>`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}"${anchor==='start'?'':` text-anchor="${anchor}"`}>${esc(value)}</text>`;
const open='<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="1152" viewBox="0 0 2048 1080" preserveAspectRatio="xMidYMid meet">';
const clips=`<clipPath id="colCats"><rect x="${geometry.cats.x}" y="${geometry.top}" width="${geometry.cats.w}" height="900"/></clipPath><clipPath id="colChans"><rect x="${geometry.chans.x}" y="${geometry.top}" width="${geometry.chans.w}" height="960"/></clipPath><clipPath id="colInfo"><rect x="${geometry.video.x}" y="560" width="${geometry.video.w}" height="480"/></clipPath><clipPath id="colLive"><rect x="${geometry.video.x}" y="780" width="${geometry.video.w-20}" height="250"/></clipPath><clipPath id="colStatus"><rect x="300" y="8" width="1420" height="60"/></clipPath>`;
export function windowOf(length,at,size){const start=Math.floor(Math.max(0,at)/size)*size;return{start,end:Math.min(length,start+size)};}
// Left column entries. Settings is the last entry; the column wraps around.
export function columnEntries(categories,{favorites=0,recent=0,total=0,library=false,translate=text=>text}={}){
 return[{id:'fav',kind:'favorites',name:'★ Избранное',count:favorites},{id:'recent',kind:'recent',name:'Недавние',count:recent},{id:'all',kind:'all',name:'Все каналы',count:total},...categories.filter(c=>c.value).map(c=>({id:c.id,kind:'category',name:c.value,value:c.value,count:Number(String(c.name).match(/\((\d+)\)$/)?.[1])||0})),...(library?[{id:'library',kind:'library',name:'Медиатека'}]:[]),{id:'settings',kind:'settings',name:'⚙ Настройки'}].map(entry=>({...entry,name:translate(entry.name)}));
}
function catRow(entry,i,start,{strong=false,applied=false}={}){const g=geometry.cats,y=geometry.top+(i-start)*g.step;
 const fill=strong?colors.accent:applied?colors.soft:colors.panel,stroke=strong?'#d8fff5':applied?colors.accent:colors.line,fg=strong?colors.accentDark:colors.text,sub=strong?colors.accentDark:colors.muted;
 return rect(g.x,y,g.w,g.row,fill,stroke,8,strong?' stroke-width="3"':'')+(applied&&!strong?rect(g.x,y+10,6,g.row-20,colors.accent,'none',3):'')+text(g.x+24,y+47,entry.name,30,fg,strong||applied?'bold':'normal')+(entry.count!=null&&entry.kind!=='settings'?text(g.x+g.w-20,y+46,String(entry.count),24,sub,'normal','end'):'');}
function chanRow(c,i,start,{strong=false,soft=false,favorite=false,showCategory=false,playing=false,translate=t=>t}={}){const g=geometry.chans,y=geometry.top+(i-start)*g.step;
 const fill=strong?colors.accent:soft?colors.soft:colors.panel,stroke=strong?'#d8fff5':soft?colors.accent:colors.line,fg=strong?colors.accentDark:colors.text,sub=strong?colors.accentDark:colors.muted;
 const hint=strong?translate(playing?'Сейчас смотрите · OK — весь экран':'OK — включить канал'):playing?translate('Сейчас смотрите'):'';
 const second=hint||c.now?.title||(showCategory?c.category||'Общие':''),nameY=second?y+52:y+68;
 return rect(g.x,y,g.w,g.row,playing&&!strong?colors.soft:fill,playing&&!strong?colors.accent:stroke,8,strong||playing?' stroke-width="3"':'')+text(g.x+22,nameY,String(c.number||''),28,sub,strong?'bold':'normal')+text(g.x+112,nameY,(playing?'▶ ':strong?'› ':'')+c.name,40,fg,strong||playing?'bold':'normal')+(second?text(g.x+112,y+92,second,24,hint?fg:sub,hint?'bold':'normal'):'')+(favorite?text(g.x+g.w-22,y+52,'★',30,strong?colors.accentDark:colors.accent,'normal','end'):'');}
function timeline(channel,x,y,width){
 if(!Number.isFinite(channel.progress))return '';
 const progress=Math.max(0,Math.min(1,channel.progress));
 return rect(x,y,width,7,colors.line,'none',3)+rect(x,y,width*progress,7,colors.accent,'none',3)+text(x,y+30,channel.timeLabel,20,colors.muted);
}
// Static layer: changes only when a list page or the filter changes.
export function renderColumnsBase({entries,catStart=0,applied='all',channels=[],chanStart=0,total=0,favorites=[],fallback=false,playerError='',online=true,sourceLabel='iEdem',clock='',heading='Все каналы',showCategory=false,emptyText='',translate=t=>t,playingId=''}){
 const g=geometry,fav=new Set(favorites),v=g.video;
 const live=fallback,veil=live?' fill-opacity="0.88"':'';let out=open+`<rect x="0" y="-36" width="2048" height="36" fill="${colors.bg}"${veil}/><rect x="0" y="1080" width="2048" height="36" fill="${colors.bg}"${veil}/><defs>${clips}<mask id="frame"><rect width="2048" height="1080" fill="white"/>${fallback?'':rect(v.x+2,v.y+2,v.w-4,v.h-4,'black','none',6)}</mask></defs><g font-family="Arial,sans-serif" mask="url(#frame)">`;
 out+=live?rect(0,0,2048,72,colors.bg,'none',0,veil)+rect(0,72,1202,968,colors.bg,'none',0,veil)+rect(0,1040,2048,40,colors.bg,'none',0,veil):'<defs><linearGradient id="vioGlass" x2="1" y2="1"><stop stop-color="#223957"/><stop offset=".55" stop-color="#14243e"/><stop offset="1" stop-color="#0d1626"/></linearGradient></defs>'+rect(0,0,2048,1080,'url(#vioGlass)','none',0);
 out+=rect(12,14,40,40,colors.accent,'none',8)+text(32,44,'V',28,colors.accentDark,'bold','middle')+text(94,46,msxName,30,colors.text,'bold');
 out+=text(2034,46,clock,32,colors.text,'bold','end')+text(1900,44,online?sourceLabel:translate('○ Ключ iEdem не задан'),22,online?colors.muted:'#ffd49a','normal','end');
 out+=`<path d="M12 72H2036" stroke="${colors.line}"/>`;
 out+=`<g clip-path="url(#colCats)">`+entries.slice(catStart,catStart+g.cats.rows).map((e,i)=>catRow(e,catStart+i,catStart,{applied:e.id===applied})).join('')+'</g>';
 if(entries.length>catStart+g.cats.rows)out+=text(g.cats.x+g.cats.w/2,1000,translate('▼ ещё'),22,colors.muted,'normal','middle');
 out+=`<g clip-path="url(#colChans)">`+channels.map((c,i)=>chanRow(c,chanStart+i,chanStart,{favorite:fav.has(c.id),showCategory,playing:c.id===playingId,translate})).join('')+'</g>';
 if(!channels.length)out+=text(g.chans.x+30,g.top+70,translate(emptyText||'Здесь пока нет каналов'),32,colors.text)+text(g.chans.x+30,g.top+120,translate('Нажмите ← и выберите другой раздел.'),24,colors.muted);
 if(!live)out+=rect(v.x,v.y,v.w,v.h,'#05080d',colors.line,8);
 out+=text(16,1070,translate('←→ колонки   ↑↓ выбор   OK смотреть   0–9 номер канала'),24,colors.accent)+text(2034,1070,translate('● категории'),24,'#ff7a7a','normal','end');
 out+=text(1830,1070,translate('● избранное'),24,'#7be08a','normal','end')+text(1626,1070,translate('● архив'),24,'#ffd76a','normal','end');
 return out+'</g></svg>';
}
// Moving layer: cursor highlight, header status and details of the selected channel.
export function renderColumnsFocus({entries,catAt=0,catStart=0,column='channels',channel=null,chanAt=0,chanStart=0,favorite=false,showCategory=false,heading='',fallback=false,translate=t=>t,playingId=''}){
 const g=geometry,v=g.video;let out=open+`<defs>${clips}</defs><g font-family="Arial,sans-serif">`;
 if(column==='categories'&&entries[catAt])out+=`<g clip-path="url(#colCats)">`+catRow(entries[catAt],catAt,catStart,{strong:true})+'</g>';
 if(channel)out+=`<g clip-path="url(#colChans)">`+chanRow(channel,chanAt,chanStart,{strong:column==='channels',soft:column!=='channels',favorite,showCategory,playing:channel.id===playingId,translate})+'</g>';
 const status=column==='categories'?translate('Раздел: ')+(entries[catAt]?.name||'')+translate(' · OK — открыть'):channel?heading+' · '+channel.number+' '+channel.name:heading;
 out+=`<g clip-path="url(#colStatus)">`+text(1020,46,status,28,colors.accent,'bold','middle')+'</g>';
 if(channel&&fallback){const x=v.x,y0=780;out+=rect(x,y0,v.w,250,colors.bg,colors.line,10,' fill-opacity="0.88"')+`<g clip-path="url(#colLive)">`+text(x+24,y0+58,String(channel.number||'')+'  '+channel.name,40,colors.text,'bold')+(favorite?text(x+v.w-50,y0+96,'★',26,colors.accent):'')+(channel.now?.title?text(x+24,y0+121,translate('Сейчас: ')+channel.now.title,26,colors.text)+timeline(channel,x+24,y0+149,v.w-48):'')+text(x+24,y0+222,translate(column==='categories'?'→ или OK — открыть раздел':'OK — смотреть   ·   Назад — скрыть меню'),28,colors.accent)+'</g>';}
 else if(channel){out+=`<g clip-path="url(#colInfo)">`+text(v.x+4,620,String(channel.number||'')+'  '+channel.name,44,colors.text,'bold');
  let y=730;if(channel.now?.title){out+=text(v.x+4,y,translate('Сейчас: ')+channel.now.title,30,colors.text);y+=48;}if(channel.next?.title){out+=text(v.x+4,y,translate('Далее: ')+channel.next.title,26,colors.muted);y+=48;}
  out+=timeline(channel,v.x+4,y,v.w-8)+text(v.x+4,Math.max(y+64,850),translate(column==='categories'?'→ или OK — к каналам раздела':'OK — смотреть'),30,colors.accent)+text(v.x+4,Math.max(y+100,930),favorite?translate('★ В избранном'):'',26,colors.accent)+'</g>';}
 return out+'</g></svg>';
}
