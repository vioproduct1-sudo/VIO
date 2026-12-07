import {skinBackdrop} from '../server/msx-background.mjs';
import {lightSvg} from './appearance.mjs';
export const compactBox=([x,y,w,h])=>[80+(x-48)*1120/1184,230+(y-245)*0.85,w*1120/1184,h*0.85];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));

export function screenImage({title,description='',value=null,message='',buttons=[],focus='',layer='all',fontScale=1,art='',translate=text=>text,light=false,liveBackground=false},encode){
 const rect=(x,y,w,h,fill,stroke='#24394b')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${fill}" stroke="${stroke}"/>`;
 const text=(x,y,t,size=24,color='#edf7fb',weight='normal')=>`<text x="${x}" y="${y}" font-size="${size>=18?Number((size*fontScale).toFixed(1)):size}" fill="${color}" font-weight="${weight}">${esc(t)}</text>`;
 let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#223957"/><stop offset=".55" stop-color="#14243e"/><stop offset="1" stop-color="#0d1626"/></linearGradient></defs><g font-family="Arial,sans-serif">';
 if(layer==='all')svg+=liveBackground?'<rect x="64" y="20" width="1152" height="554" rx="18" fill="#0d1626" fill-opacity="0.84" stroke="#527396"/>':'<rect width="1280" height="720" fill="url(#bg)"/>';
 if(layer==='all')svg+=rect(80,34,38,38,'#79ebce','#79ebce')+text(90,63,'V',28,'#09241f','bold')+text(132,63,'VIO',30,'#edf7fb','bold')+text(240,63,translate(title),34)+(String(translate(description)).match(/.{1,72}(?:\s|$)|.{1,72}/gu)||[]).slice(0,2).map((line,i)=>text(80,100+i*27,line.trim(),22,'#a8bed0')).join('');
 if(art&&layer==='all')svg+=art;
 if(value!==null&&layer!=='focus'){svg+=rect(80,136,1120,84,'#0a1724');const rendered=String(translate(value||'Ключ не задан')),long=rendered.length>68,lines=rendered.match(long?/.{1,96}/gu:/.{1,68}/gu)||[''];lines.slice(0,3).forEach((line,i)=>{svg+=text(96,160+i*24,line,long?16:24,'#79ebce');});}
 if(message&&layer!=='focus')svg+='<rect x="70" y="626" width="1140" height="72" fill="#142536"/>'+(String(translate(message)).match(/.{1,76}(?:\s|$)|.{1,76}/gu)||[]).slice(0,2).map((line,i)=>text(80,653+i*26,line.trim(),21,'#a8bed0')).join('');
 for(const button of buttons){const [x,y,w,h]=compactBox(button.box),active=button.id===focus;if(layer==='field'||layer==='focus'&&!active)continue;const label=button.fixedLabel?button.label:translate(button.label),nominal=button.small?22:32,size=label===button.label?nominal:Math.max(14,Math.min(nominal,(w-20)/(Math.max(1,label.length)*0.55*fontScale)));svg+=rect(x,y,w,h,active?'#79ebce':'#101b29',active?'#79ebce':'#2a4154')+text(x+w/2,y+h/2+7,label,size,active?'#09241f':'#edf7fb',active?'bold':'normal').replace('<text ','<text text-anchor="middle" ');}
 svg+='</g></svg>';
 return encode(light?lightSvg(svg):svg);
}

export function screenPage(config,encode){
 const keyboard=!!config.keyboard,split=keyboard||config.splitFocus;
 const image=screenImage(split?{...config,focus:'',...(keyboard?{value:null,message:''}:{})}:config,encode);
 return{name:'VIO',headline:'',type:'pages',flag:config.liveBackground?'vio-live':'vio-ui',transparent:config.liveBackground?2:1,background:config.liveBackground?null:skinBackdrop,caption:'',...(config.liveBackground?{underlay:{action:'event:pip:disable'}}:{}),pages:[{items:config.buttons.map((button,i)=>{
  const [gx,gy]=button.layout.split(',').map(Number),[x,y,w,h]=compactBox(button.box);
  return{id:button.id,key:button.key,type:'default',color:'transparent',layout:button.layout,offset:[(x-72)/96-gx,(y-96)/96-gy,(w-80)/96-(Number(button.layout.split(',')[2])-1),(h-80)/96-(Number(button.layout.split(',')[3])-1)].map(n=>Number(n.toFixed(6))).join(','),focus:button.id===config.focus,action:button.action||'interaction:commit',data:button.data,selection:{important:true,action:'interaction:commit',data:{cmd:'uiFocus',id:button.id,view:config.view}}};
 })}],overlay:{important:true,items:[{id:'vioUi',type:'space',layout:'0,0,12,6',offset:'-0.75,-1,1.5,1.666667',image,imageFiller:'width-center',imagePreload:true},...(split?(keyboard?['field','focus']:['focus']).map(layer=>({id:layer==='field'?'vioField':'vioFocus',type:'space',layout:'0,0,12,6',offset:'-0.75,-1,1.5,1.666667',image:screenImage({...config,layer},encode),imageFiller:'width-center',imagePreload:true})):[]),...(config.poster!==undefined?[{id:'vioPoster',type:'space',layout:'6,1,1,2',offset:'0.34,0.07,0.25,-0.23',image:config.poster,display:!!config.poster,imageFiller:'fit'}]:[])]}};
}

export function connectionErrorPage(encode,translate){
 return screenPage({title:'Нет связи с каталогом',description:'Не удалось загрузить каналы VIO. Проверьте интернет и повторите подключение.',message:'Ваш сохранённый ключ не изменён.',translate,focus:'retry',buttons:[{id:'retry',label:'Повторить подключение',layout:'0,0,8,1',box:[48,250,1184,72],action:'reload'}]},encode);
}

