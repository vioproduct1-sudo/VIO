// Three-column TV screen: categories | channels | preview window + details.
// Coordinates use the same 2048x1080 frame as the classic skin, so the MSX
// overlay offsets stay unchanged.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export const geometry={top:84,cats:{x:12,w:440,row:72,step:80,rows:11},chans:{x:468,w:724,row:112,step:120,rows:8},video:{x:1210,y:84,w:826,h:465}};
export const colors={bg:'#0a1019',panel:'#101b29',line:'#1d2b3c',text:'#f4f7fb',muted:'#9aaabd',accent:'#79ebce',accentDark:'#082720',soft:'#15302f'};
const rect=(x,y,w,h,fill,stroke='none',rx=8,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}"${extra}/>`;
const text=(x,y,value,size,color=colors.text,weight='normal',anchor='start')=>`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}"${anchor==='start'?'':` text-anchor="${anchor}"`}>${esc(value)}</text>`;
const open='<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="1152" viewBox="0 0 2048 1080" preserveAspectRatio="xMidYMid meet">';
const clips=`<clipPath id="colCats"><rect x="${geometry.cats.x}" y="${geometry.top}" width="${geometry.cats.w}" height="900"/></clipPath><clipPath id="colChans"><rect x="${geometry.chans.x}" y="${geometry.top}" width="${geometry.chans.w}" height="960"/></clipPath><clipPath id="colInfo"><rect x="${geometry.video.x}" y="560" width="${geometry.video.w}" height="480"/></clipPath><clipPath id="colLive"><rect x="${geometry.video.x}" y="780" width="${geometry.video.w-20}" height="250"/></clipPath><clipPath id="colStatus"><rect x="300" y="8" width="1420" height="60"/></clipPath>`;
export function windowOf(length,at,size){const start=Math.floor(Math.max(0,at)/size)*size;return{start,end:Math.min(length,start+size)};}
// Left column entries. Settings is the last entry; the column wraps around.
export function columnEntries(categories,{favorites=0,recent=0,total=0}={}){
 return[{id:'fav',kind:'favorites',name:'★ Избранное',count:favorites},{id:'recent',kind:'recent',name:'Недавние',count:recent},{id:'all',kind:'all',name:'Все каналы',count:total},...categories.filter(c=>c.value).map(c=>({id:c.id,kind:'category',name:c.value,value:c.value,count:Number(String(c.name).match(/\((\d+)\)$/)?.[1])||0})),{id:'settings',kind:'settings',name:'⚙ Настройки'}];
}
function catRow(entry,i,start,{strong=false,applied=false}={}){const g=geometry.cats,y=geometry.top+(i-start)*g.step;
 const fill=strong?colors.accent:applied?colors.soft:colors.panel,stroke=strong?'#d8fff5':applied?colors.accent:colors.line,fg=strong?colors.accentDark:colors.text,sub=strong?colors.accentDark:colors.muted;
 return rect(g.x,y,g.w,g.row,fill,stroke,8,strong?' stroke-width="3"':'')+(applied&&!strong?rect(g.x,y+10,6,g.row-20,colors.accent,'none',3):'')+text(g.x+24,y+47,entry.name,30,fg,strong||applied?'bold':'normal')+(entry.count!=null&&entry.kind!=='settings'?text(g.x+g.w-20,y+46,String(entry.count),24,sub,'normal','end'):'');}
function chanRow(c,i,start,{strong=false,soft=false,favorite=false,showCategory=false}={}){const g=geometry.chans,y=geometry.top+(i-start)*g.step;
 const fill=strong?colors.accent:soft?colors.soft:colors.panel,stroke=strong?'#d8fff5':soft?colors.accent:colors.line,fg=strong?colors.accentDark:colors.text,sub=strong?colors.accentDark:colors.muted;
 const second=c.now?.title||(showCategory?c.category||'Общие':''),nameY=second?y+52:y+68;
 return rect(g.x,y,g.w,g.row,fill,stroke,8,strong?' stroke-width="3"':'')+text(g.x+22,nameY,String(c.number||''),28,sub,strong?'bold':'normal')+text(g.x+112,nameY,c.name,40,fg,strong?'bold':'normal')+(second?text(g.x+112,y+92,second,24,sub):'')+(favorite?text(g.x+g.w-22,y+52,'★',30,strong?colors.accentDark:colors.accent,'normal','end'):'');}
// Static layer: changes only when a list page or the filter changes.
export function renderColumnsBase({entries,catStart=0,applied='all',channels=[],chanStart=0,total=0,favorites=[],fallback=false,playerError='',online=true,clock='',heading='Все каналы',showCategory=false,emptyText=''}){
 const g=geometry,fav=new Set(favorites),v=g.video;
 const live=fallback,veil=live?' fill-opacity="0.88"':'';let out=open+`<rect x="0" y="-36" width="2048" height="36" fill="${colors.bg}"${veil}/><rect x="0" y="1080" width="2048" height="36" fill="${colors.bg}"${veil}/><defs>${clips}<mask id="frame"><rect width="2048" height="1080" fill="white"/>${fallback?'':rect(v.x+2,v.y+2,v.w-4,v.h-4,'black','none',6)}</mask></defs><g font-family="Arial,sans-serif" mask="url(#frame)">`;
 out+=live?rect(0,0,2048,72,colors.bg,'none',0,veil)+rect(0,72,1202,968,colors.bg,'none',0,veil)+rect(0,1040,2048,40,colors.bg,'none',0,veil):rect(0,0,2048,1080,colors.bg,'none',0);
 out+=rect(12,14,40,40,colors.accent,'none',8)+text(32,44,'V',28,colors.accentDark,'bold','middle')+text(64,46,'VIO',32,colors.text,'bold');
 out+=text(2034,46,clock,32,colors.text,'bold','end')+(online?'':text(1900,44,'○ Ключ iEdem не задан',22,'#ffd49a','normal','end'));
 out+=`<path d="M12 72H2036" stroke="${colors.line}"/>`;
 out+=`<g clip-path="url(#colCats)">`+entries.slice(catStart,catStart+g.cats.rows).map((e,i)=>catRow(e,catStart+i,catStart,{applied:e.id===applied})).join('')+'</g>';
 if(entries.length>catStart+g.cats.rows)out+=text(g.cats.x+g.cats.w/2,1000,'▼ ещё',22,colors.muted,'normal','middle');
 out+=`<g clip-path="url(#colChans)">`+channels.map((c,i)=>chanRow(c,chanStart+i,chanStart,{favorite:fav.has(c.id),showCategory})).join('')+'</g>';
 if(!channels.length)out+=text(g.chans.x+30,g.top+70,emptyText||'Здесь пока нет каналов',32,colors.text)+text(g.chans.x+30,g.top+120,'Нажмите ← и выберите другой раздел.',24,colors.muted);
 if(!live)out+=rect(v.x,v.y,v.w,v.h,'#05080d',colors.line,8);
 out+=text(16,1070,'←→ колонки   ↑↓ выбор   OK смотреть   0–9 номер канала',24,colors.accent)+text(2034,1070,'● категории',24,'#ff7a7a','normal','end');
 out+=text(1830,1070,'● избранное',24,'#7be08a','normal','end')+text(1626,1070,'● архив',24,'#ffd76a','normal','end');
 return out+'</g></svg>';
}
// Moving layer: cursor highlight, header status and details of the selected channel.
export function renderColumnsFocus({entries,catAt=0,catStart=0,column='channels',channel=null,chanAt=0,chanStart=0,favorite=false,showCategory=false,heading='',fallback=false}){
 const g=geometry,v=g.video;let out=open+`<defs>${clips}</defs><g font-family="Arial,sans-serif">`;
 if(column==='categories'&&entries[catAt])out+=`<g clip-path="url(#colCats)">`+catRow(entries[catAt],catAt,catStart,{strong:true})+'</g>';
 if(channel)out+=`<g clip-path="url(#colChans)">`+chanRow(channel,chanAt,chanStart,{strong:column==='channels',soft:column!=='channels',favorite,showCategory})+'</g>';
 const status=column==='categories'?'Раздел: '+(entries[catAt]?.name||'')+' · OK — открыть':channel?heading+' · '+channel.number+' '+channel.name:heading;
 out+=`<g clip-path="url(#colStatus)">`+text(1020,46,status,28,colors.accent,'bold','middle')+'</g>';
 if(channel&&fallback){const x=v.x,y0=780,lines=[];out+=rect(x,y0,v.w,250,colors.bg,colors.line,10,' fill-opacity="0.88"')+`<g clip-path="url(#colLive)">`+text(x+24,y0+58,String(channel.number||'')+'  '+channel.name,40,colors.text,'bold')+text(x+24,y0+102,(channel.category||'Общие')+(favorite?'   ★ в избранном':''),26,colors.muted)+(channel.now?.title?text(x+24,y0+146,'Сейчас: '+channel.now.title,26,colors.text):'')+text(x+24,y0+208,column==='categories'?'→ или OK — открыть раздел':'OK — смотреть   ·   Назад — скрыть меню',28,colors.accent)+'</g>';}
 else if(channel){out+=`<g clip-path="url(#colInfo)">`+text(v.x+4,620,String(channel.number||'')+'  '+channel.name,44,colors.text,'bold')+text(v.x+4,668,channel.category||'Общие',28,colors.muted);
  let y=730;if(channel.now?.title){out+=text(v.x+4,y,'Сейчас: '+channel.now.title,30,colors.text);y+=48;}if(channel.next?.title){out+=text(v.x+4,y,'Далее: '+channel.next.title,26,colors.muted);y+=48;}
  out+=text(v.x+4,Math.max(y+20,850),column==='categories'?'→ или OK — к каналам раздела':'OK — смотреть',30,colors.accent)+text(v.x+4,Math.max(y+70,900),favorite?'★ В избранном':'',26,colors.accent)+'</g>';}
 return out+'</g></svg>';
}
