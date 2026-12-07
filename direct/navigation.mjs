import {skinTarget} from '../server/msx-skin.mjs';
// Keep the native selection engine at a fixed anchor. Direction buttons return
// focus synchronously, before the interaction iframe receives the step. Neither
// the native page nor its logical grid changes while the remote repeats a key.
export const playbackControls={'button:content:focus':'true','control:type':'extended','control:transparent':'true','control:timeout':'3','control:retune':'retain','control:reuse':'retain','control:action':'[player:content|focus:nav_anchor]','trigger:back':'[player:content|focus:nav_anchor]','trigger:active':'event:pip:disable','trigger:inactive':'event:pip:validate'};

// MSX consumes the directional keys in its native player scene. Keep a
// transparent content page focused so the remote still has navigation targets.
export function fullscreenChannels(tune,openList,openGuide){
 // Keep the focus outlines off-screen while MSX uses the grid for navigation.
 const target=(id,layout,options)=>({id,layout,offset:'-10,0,0,0',type:'default',color:'transparent',...options});
 const step=(id,y,delta,key)=>target(id,`5,${y},1,1`,{
  key,
  action:'[focus:live_anchor|interaction:commit]',
  data:{cmd:'liveStep',delta},
  selection:{important:true,action:'[focus:live_anchor|interaction:commit]',data:{cmd:'liveStep',delta}}
 });
 return{
  type:'pages',name:'VIO',headline:'',caption:'',flag:'vio-live',transparent:2,cache:false,wrap:false,
  ready:{action:tune},
  underlay:{action:'event:pip:disable'},
  pages:[{items:[
   target('live_anchor','5,2,1,1',{focus:true,action:openList,key:'channel_list'}),
   step('live_up',1,1,'channel_up|next_track'),
   step('live_down',3,-1,'channel_down|previous_track'),
   target('live_guide','6,2,1,1',{key:'guide',action:openGuide,selection:{important:true,action:`[focus:live_anchor|${openGuide}]`}})
  ]}]
 };
}
export function cursorTarget(index,large=false){const size=large?8:22,row=((index%size)+size)%size;return skinTarget(16,{x:12,y:86+row*(large?120:44),w:850,h:large?112:40},{}).offset;}
function gridTarget(x,y,box,data){const item=skinTarget(0,box,data),offset=item.offset.split(',').map(Number);offset[0]-=x;offset[1]-=y;return{...item,layout:x+','+y+',1,1',offset:offset.join(',')};}
const rowBox=(row,large,columns)=>columns?{x:468,y:84+row*120,w:724,h:112}:{x:12,y:86+row*(large?120:44),w:850,h:large?112:40};
export function stableNavigation(page,{count,currentIndex=0,categoryList=false,large=false,columns=false,playAction,controls=playbackControls}){
 const old=page.pages[0].items,nav=old.filter(i=>['all','favorites','categories','archive','settings','admin'].includes(i.id));
 const row=currentIndex%(large?8:22),box=rowBox(row,large,columns);
 const anchor=skinTarget(17,box,{...(categoryList||!controls?{}:{properties:controls}),id:'nav_anchor',type:'default',color:'transparent',focus:count>0||columns,action:'interaction:commit',data:categoryList?{cmd:'categoryAt',current:true}:columns?{cmd:'ok'}:{cmd:'playCurrent'}});
 const arrows=[[-1,9],[1,25]].map(([delta,slot])=>skinTarget(slot,rowBox(Math.max(0,Math.min((large?8:22)-1,row+delta)),large,columns),{id:delta<0?'nav_up':'nav_down',type:'default',color:'transparent',action:'none',selection:{important:true,action:'[focus:nav_anchor|interaction:commit]',data:{cmd:'listStep',delta,categoryList}}}));
 const hits=Array.from({length:count||columns?(large?8:22):0},(_,i)=>gridTarget(4+i%8,1+Math.floor(i/8),rowBox(i,large,columns),{properties:categoryList?undefined:controls,id:'row_'+i,display:i<count,enable:i<count,type:'default',color:'transparent',action:'interaction:commit',data:categoryList?{cmd:'categoryAt',index:i}:{cmd:'playRow',index:i},selection:{important:true,action:'[focus:nav_anchor|interaction:commit]',data:{cmd:'listPick',index:i,categoryList}}}));
 const slots={all:2,favorites:3,categories:4,settings:5,admin:6,archive:7},boxes={all:{x:12,y:29,w:85,h:25},favorites:{x:110,y:29,w:80,h:25},categories:{x:194,y:29,w:100,h:25},archive:{x:310,y:29,w:150,h:25},settings:{x:1260,y:12,w:240,h:46},admin:{x:1510,y:12,w:280,h:46}};for(const i of nav){Object.assign(i,skinTarget(slots[i.id],boxes[i.id],{}));if(i.id==='favorites')i.key='green';if(i.id==='settings')i.key='blue';if(i.id==='categories'){i.key='red|channel_list';i.action=columns?'[focus:nav_anchor|interaction:commit]':(count?'[focus:nav_anchor|':'')+'replace:content:pip:request:interaction:categories'+(count?']':'');if(columns)i.data={cmd:'column',to:'categories'};}}
 const route='[focus:nav_anchor|replace:content:pip:request:interaction:'+(categoryList?'home':'categories')+']';const sides=columns?[[-1,16],[1,18]].map(([delta,slot])=>skinTarget(slot,{x:0,y:0,w:1,h:1},{id:delta<0?'nav_left':'nav_right',type:'default',color:'transparent',action:'[focus:nav_anchor|interaction:commit]',data:{cmd:'column',delta},selection:{important:true,action:'[focus:nav_anchor|interaction:commit]',data:{cmd:'column',delta}}})):[skinTarget(16,{x:0,y:0,w:1,h:1},{id:'nav_left',type:'default',color:'transparent',action:route,selection:{important:true,action:route}}),skinTarget(18,{x:0,y:0,w:1,h:1},{id:'nav_right',type:'default',color:'transparent',action:categoryList?'[focus:nav_anchor|replace:content:pip:request:interaction:home]':'focus:categories',selection:{important:true,action:categoryList?'[focus:nav_anchor|replace:content:pip:request:interaction:home]':'focus:categories'}})];
 for(const i of nav)i.selection={important:true,action:'interaction:commit',data:{cmd:'listNav',id:i.id,categoryList}};
 const digits=categoryList||(!count&&!columns)?[]:Array.from('0123456789',(digit,i)=>skinTarget(32+i,{x:0,y:0,w:1,h:1},{id:'digit_'+digit,key:digit,type:'default',color:'transparent',action:'interaction:commit',data:{cmd:'digit',value:digit}}));
 if(!count&&!columns){nav[0].focus=true;page.pages[0].items=nav;}else page.pages[0].items=[anchor,...arrows,...sides,...hits,...digits,...nav];
 return page;
}

// Render only the active row above an unchanged screen. MSX image transitions
// then affect the highlight, not the complete channel list or keyboard.
export function listLayers(svg,encode,{categoryList=false}={}){
 const row=svg.match(/<rect x="12" y="[0-9.]+" width="850" height="[0-9.]+" rx="5" fill="#15302f"[^>]*\/>[\s\S]*?(?=<rect|<\/g>)/)?.[0]||'';
 const name=row.match(/<text x="51"[^>]*>([\s\S]*?)<\/text>/)?.[1]||'',number=row.match(/<text x="17"[^>]*>([0-9]+)<\/text>/)?.[1]||'';
 const strong=row.replace('fill="#15302f"','fill="#79ebce"').replace('stroke="#79ebce"','stroke="#d8fff5" stroke-width="3"').replace(/font-weight="[^"]*"/g,'font-weight="bold"').replace(/fill="#(?:f4f7fb|9aaabd)"/g,'fill="#082720"').replace(/(<text[^>]*x="51"[^>]*font-size=")12"/,'$118"');
 const status=name?'<defs><clipPath id="selectedTitle"><rect x="480" y="26" width="730" height="30"/></clipPath></defs><g clip-path="url(#selectedTitle)"><rect x="480" y="26" width="730" height="30" rx="5" fill="#0d1723"/><text x="492" y="47" font-size="16" font-weight="bold" fill="#79ebce">'+(categoryList?'Выбрано: ':'Выбран канал ')+number+' · '+name+'</text></g>':'';
 const nav=(svg.match(/<rect[^>]*fill="none" stroke="#79ebce"[^>]*\/>/g)||[]).join('');
 const help='<text x="16" y="1072" font-family="Arial,sans-serif" font-size="18" fill="#79ebce">'+(categoryList?'← Назад · ↑↓ Категории · OK Выбрать · → Каналы':'↑↓ Выбор · OK Смотреть     Красная: категории     Зелёная: избранное     Жёлтая: архив     Синяя: настройки')+'</text>';
 svg=svg.replace('</svg>',help+'</svg>');
 return{base:encode(svg.split('fill="#15302f"').join('fill="#101b29"').split('stroke="#79ebce"').join('stroke="#192839"')),focus:encode('<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="1152" viewBox="0 0 2048 1080" preserveAspectRatio="xMidYMid meet"><g font-family="Arial,sans-serif">'+'<defs><clipPath id="activeRowClip"><rect x="12" y="80" width="850" height="972"/></clipPath></defs><g clip-path="url(#activeRowClip)">'+strong+'</g>'+status+nav+'</g></svg>')};
}
