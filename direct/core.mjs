import {archiveToken,parseArchiveToken,archiveUrl,archiveWindowSeconds} from './archive.mjs';
import {previewTestId,previewTestUrl,previewTestPage} from './preview-test.mjs';
import {validDate,subscriptionLabel,checkSubscription,subscriptionReminder} from './subscription.mjs';
import {verifyAdminPin,createAdminPinConfig} from './admin-pin.mjs';
import {stableNavigation,listLayers,playbackControls,fullscreenChannels} from './navigation.mjs';
import {relayUrl} from './relay-config.mjs';
import {newPairing,setupUrl,qrSvg,normalizeSetup} from './pairing.mjs';
import {columnEntries,renderColumnsBase,renderColumnsFocus,geometry as columnGeometry,windowOf} from './columns.mjs';
import {skinBackdrop} from '../server/msx-background.mjs';
import {directVersion,msxName} from '../scripts/direct-version.mjs';
import {screenPage,screenImage} from './ui.mjs';
import {skinChannels,channelSkin,skinCategories,categoryRows} from '../server/msx-skin.mjs';
import {storedCatalog} from './stored-catalog.mjs';
import {readTvTeam,SOURCE_STORAGE,TV_TEAM_STORAGE,tvTeamPayload,downloadTvTeam,tvTeamAccess,tvTeamStreamUrl,tvTeamArchiveUrl} from './tv-team.mjs';
import {seniorCategory,seniorChannels} from './senior.mjs';
import {adultCategory,canShowCategory,categoryGroup} from './channel-categories.mjs';
import {languageKey,languages,translate,validLanguage} from './language.mjs';
import {lightSvg,styleKey} from './appearance.mjs';
import {createLibrary,parsePortal} from './library.mjs';
import {downloadGuide} from './guide.mjs';
export function createDirect(bundledCatalog,base,storage,encodeSvg,options={}){
 let savedLanguage=null;
 let light=false;
 try{light=storage.getItem(styleKey)==='light';}catch{}
 try{savedLanguage=storage.getItem(languageKey);}catch{}
 let chooseOnLaunch=!!options.offerLanguageChoice&&!validLanguage(savedLanguage);
 let language=validLanguage(savedLanguage)?savedLanguage:options.offerLanguageChoice?'en':'ru';
 const tr=(text,...args)=>translate(language,text,...args);
 const playerUrl=id=>base+'/player.html?id='+encodeURIComponent(id)+'&skin=2&v='+directVersion+'&lang='+language;
 let adminUntil=0,pinDraft='',pinNotice='',pinFailures=0,pinBlockedUntil=0,adminPinConfig=null,pinSetupFirst='',afterAdmin='admin';let qualityStatus='Авто · ожидается запуск канала';
 try{adminPinConfig=JSON.parse(storage.getItem('vio.direct.adminPin')||'null');}catch{};
 const adminAllowed=()=>Date.now()<adminUntil;
 const random=options.random||(a=>globalThis.crypto.getRandomValues(a));
 const relay=options.relayUrl!==undefined?options.relayUrl:relayUrl;
 let reminderShown=false,startupAutoplayPending=true;
 let subscription=null,dateDraft='',subscriptionNotice='';
 try{subscription=JSON.parse(storage.getItem('vio.direct.subscription')||'null');}catch{}
 let pair=null,playing=null,keyboardMode='key',server='',dialDigits='',dialAt=0,dialScope='',column='channels',catCursor=0,onlyRecent=false,key='',draft='',caps=true,showDraft=true,ui=null,uiFocus='',uiViews=new Map(),notice='',category='',onlyFavorites=false,selected='',categoryCursor='cat_0',prefs={favorites:[],recent:[],hiddenCategories:[],adultCategory:false,last:'',lastPlayed:'',lastCategory:'',lastFavorites:false,fontSize:'normal',large:false,fallback:true,resume:true,volume:100,muted:false,pipUpgrade:0,playerError:''};
 let tvTeam=readTvTeam(storage),source=tvTeam&&storage.getItem(SOURCE_STORAGE)==='tvTeam'?'tvTeam':'iedem';
 let catalog=source==='tvTeam'?tvTeam:storedCatalog(storage,bundledCatalog);
 const canPlay=()=>source==='tvTeam'||valid(key);
 const prefsKey=()=>source==='tvTeam'?'vio.direct.tvTeamPrefs':'vio.direct.prefs';
 const defaults={...prefs};
 function readViewing(){
  prefs={...defaults,favorites:[],recent:[]};
  try{
   const saved=JSON.parse(storage.getItem(prefsKey())||'{}');
   for(const name of Object.keys(prefs))if(saved[name]!==undefined)prefs[name]=saved[name];
   if(!Array.isArray(prefs.favorites))prefs.favorites=[];
   if(!Array.isArray(prefs.recent))prefs.recent=[];
   if(!Array.isArray(prefs.hiddenCategories))prefs.hiddenCategories=[];
  }catch{}
 }
 try{key=storage.getItem('vio.direct.key')||'';}catch{}
 readViewing();
 prefs.volume=Number.isFinite(prefs.volume)?Math.max(0,Math.min(100,prefs.volume)):100;prefs.muted=!!prefs.muted;if(!['normal','medium','large'].includes(prefs.fontSize))prefs.fontSize='normal';if(prefs.fontSize!=='normal')prefs.large=true;
 const fontScale=()=>Math.max(light?1.12:1,{normal:1,medium:1.16,large:1.3}[prefs.fontSize]);
 function takeReminder(){if(reminderShown)return '';const message=subscriptionReminder(subscription);if(message)reminderShown=true;return message;}
 function withFont(svg){const scale=fontScale();return svg.replace(/font-size="([0-9.]+)"/g,(all,n)=>'font-size="'+String(Number((Number(n)*scale).toFixed(1)))+'"');}
 const valid=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{8,256}$/.test(k);
 const validHost=h=>typeof h==='string'&&h.length<=253&&/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(h);
 try{server=storage.getItem('vio.direct.server')||'';}catch{}if(!validHost(server))server='';
 const streamBase=()=>server?'http://'+server:catalog.streamBase.replace(/\/$/,'');
 const save=()=>storage.setItem(prefsKey(),JSON.stringify(prefs));
 const preferNative=()=>options.preferNative&&source!=='tvTeam';
 function migratePlayer(){
  if(source==='tvTeam'&&prefs.pipUpgrade<5){prefs.fallback=false;prefs.pipUpgrade=5;prefs.playerError='';}
  else if(preferNative()&&prefs.pipUpgrade<4){prefs.fallback=true;prefs.pipUpgrade=4;prefs.playerError='';}
  else if(options.preferPip&&prefs.pipUpgrade<3){prefs.fallback=false;prefs.pipUpgrade=3;}
  else return;
  try{save();}catch{}
 }
 migratePlayer();
 let saveTimer=null;const saveLast=()=>{if(!options.deferLastSave)return save();clearTimeout(saveTimer);saveTimer=setTimeout(()=>{saveTimer=null;try{save();}catch{}},700);};
 const returnToList='content:request:interaction:channelList',liveControls=()=>({...playerControls,'button:prev:key':'previous_track|channel_down|down','button:next:key':'next_track|channel_up|up','control:reuse':'restart','control:retune':'restart','trigger:end':'video:resolve:request:interaction:replay'}),playerControls={...playbackControls,'control:action':returnToList,'trigger:back':returnToList,'button:content:icon':'list','button:content:action':returnToList,'button:prev:icon':'skip-previous','button:prev:action':'video:resolve:request:interaction:play_prev','button:prev:key':'previous_track|channel_down','button:next:icon':'skip-next','button:next:action':'video:resolve:request:interaction:play_next','button:next:key':'next_track|channel_up','button:restart:icon':'replay','button:restart:action':'video:resolve:request:interaction:reconnect_current'};
 const refresh={action:'replace:content:pip:request:interaction:home'};
 let catalogRows=[],catalogCategories=[],seniorRows=[],filterCache=null,frameWindowKey='',backdropKey='',nativeRecovery=false;
 let channelWindowStart=0,channelWindowScope='';
 let guideSource=null,guideJob=null,guideAfter=0,paintedMinute=-1,guidePage=0;
 const guideTitle='Телепрограмма',guideReserve='https://cdn.epg.one/edem.xml';
 function guideCandidates(){
  const provider=source==='tvTeam'?tvTeam.guideUrl?.replace(/^http:\/\/((?:epg\.team|tv\.team)\/)/i,'https://$1'):'';
  return [...new Set(source==='tvTeam'?[provider,'https://epg.team/tvteam.0.1.xml.gz',guideReserve]:[guideReserve])];
 }
 const formatTime=value=>new Date(value).toLocaleTimeString(language,{hour:'2-digit',minute:'2-digit'});
 function withGuide(channel,now=Date.now()){
  const rows=guideSource?.(channel)||[];
  const current=rows.find(item=>item.start<=now&&now<item.stop),next=rows.find(item=>item.start>now);
  return {...channel,now:current||null,next:next||null,progress:current?(now-current.start)/(current.stop-current.start):null,
   timeLabel:current?tr('{0}–{1} · прошло {2} мин · осталось {3} мин',formatTime(current.start),formatTime(current.stop),Math.floor((now-current.start)/60000),Math.ceil((current.stop-now)/60000)):''};
 }
 function refreshGuide(){
  if(!canPlay()||!catalogRows.length)return Promise.resolve();
  if(guideJob?.catalog===catalog)return guideJob.promise;
  if(Date.now()<guideAfter)return Promise.resolve();
  const snapshot=catalog,channels=catalogRows;
  const candidates=guideCandidates();
  const deadline=Date.now()+10000;
  const job={catalog:snapshot,promise:null};
  guideJob=job;
  job.promise=(async()=>{
   for(const url of candidates){
    if(!url?.startsWith('https://'))continue;
    try{
     const remaining=deadline-Date.now();
     if(remaining<=0)break;
     const next=await downloadGuide(url,channels,options.fetcher,1,remaining);
     if(guideJob!==job||!canPlay()||catalog!==snapshot)return;
     if(!channels.some(channel=>next(channel).length))continue;
     if(Date.now()>=deadline)break;
     guideSource=next;
     guideAfter=Date.now()+6*3600000;
     return;
    }catch{if(guideJob!==job||!canPlay()||catalog!==snapshot)return;}
   }
   if(catalog===snapshot)guideAfter=Date.now()+15*60000;
  })().finally(()=>{if(guideJob===job)guideJob=null;});
  return job.promise;
 }
 function tickGuide(){
  const minute=Math.floor(Date.now()/60000),current=guideSource,inFlight=guideJob?.catalog===catalog;
  return refreshGuide().then(()=>{
   if(ui?.title===guideTitle&&(current!==guideSource||inFlight))return{action:'content:data',data:guideScreen()};
   if(!ui&&guideSource&&(current!==guideSource||minute!==paintedMinute)){
    paintedMinute=minute;
    return{render:()=>listUpdate(false,'',true,false)};
   }
   return null;
  });
 }
 let guideFromFullscreen=false;
 const archiveTitle='Архив передач';
 let archiveState=null;
 const archiveLimit=()=>source==='tvTeam'?7*86400:archiveWindowSeconds;
 const guideDay=time=>new Date(time).toLocaleDateString(language,{weekday:'short',day:'numeric',month:'short'});
 function archiveProgrammeScreen(){
  const {channel,days,loading,note}=archiveState;
  const programmes=days[archiveState.day]||[];
  const first=archiveState.page*5;
  const buttons=programmes.slice(first,first+5).map((show,index)=>({
   ...button('archiveShow_'+index,formatTime(show.start)+'–'+formatTime(show.stop)+'  '+show.title.slice(0,72),
    `0,${index},12,1`,[48,245+index*70,1184,60],{cmd:'archiveShow',start:show.start,stop:show.stop}),
   small:true,fixedLabel:true
  }));
  if(archiveState.day>0||first>0)buttons.push(button('archiveNewer','Более новые','0,5,4,1',[48,597,375,60],{cmd:'archiveStep',delta:-1}));
  if(first+5<programmes.length||archiveState.day+1<days.length)buttons.push(button('archiveOlder','Более ранние','4,5,4,1',[444,597,375,60],{cmd:'archiveStep',delta:1}));
  buttons.push(button('archiveBack','Назад','8,5,4,1',[840,597,390,60],null,'back'));
  return view({title:archiveTitle,description:channel?.name||'Сначала выберите канал',
   value:loading?'Расписание загружается':note||(programmes.length?guideDay(programmes[0].start)+' · '+(archiveState.page+1)+'/'+Math.ceil(programmes.length/5):'Нет прошедших передач в телепрограмме'),buttons});
 }
 function openProgrammeArchive(channel){
  if(archiveState&&archiveState.channel?.id===channel?.id&&archiveState.catalog===catalog&&Date.now()-archiveState.at<15*60000){
   archiveState.day=archiveState.page=0;
  }else archiveState={channel,catalog,at:Date.now(),day:0,page:0,days:[],loading:!!channel,note:''};
  uiFocus='';
  return archiveProgrammeScreen();
 }
 async function tickArchive(){
  const state=archiveState;
  if(!canPlay()||!state?.loading||state.job)return;
  state.job=true;
  const {channel}=state;
  const candidates=guideCandidates();
  const team=source==='tvTeam';
  const limit=archiveLimit();
  if(team){
   state.archive=channel.archive;
   if(!state.archive&&tvTeam?.url){
    try{
     const refreshed=await downloadTvTeam(tvTeam.url,options.fetcher);
     state.archive=refreshed.channels.find(row=>row.id===channel.id)?.archive;
    }catch{}
   }
  }
  if(team&&!state.archive)state.note='Для этого канала нужен плейлист TV.Team с архивом.';
  for(const url of state.note?[]:candidates){
   if(!canPlay()||archiveState!==state||catalog!==state.catalog)return;
   if(!url?.startsWith('https://'))continue;
   try{
    const table=await downloadGuide(url,[channel],options.fetcher,limit/3600);
    if(!canPlay()||archiveState!==state||catalog!==state.catalog)return;
    const now=Date.now(),window=state.archive?state.archive.days*86400000:limit*1000;
    const days=new Map();
    for(const show of table(channel).slice().reverse()){
     if(show.start<now-window||show.stop>now||show.stop-show.start<60000)continue;
     const day=new Date(show.start).toDateString();
     if(!days.has(day))days.set(day,[]);
     days.get(day).push(show);
    }
    state.days=[...days.values()];
    if(state.days.length)break;
   }catch{}
  }
  state.loading=false;
  if(archiveState===state&&catalog===state.catalog&&ui?.title===archiveTitle)return{action:'content:data',data:archiveProgrammeScreen()};
 }
 function guideScreen(){
  const active=playing&&catalogRows.find(row=>row.id===playing.id);
  const channel=active||channelFor('current'),now=Date.now(),size=5;
  const schedule=channel&&guideSource?guideSource(channel).filter(item=>item.stop>now).slice(0,24):[];
  const last=Math.max(0,Math.ceil(schedule.length/size)-1);
  guidePage=Math.max(0,Math.min(last,guidePage));
  const page=schedule.slice(guidePage*size,(guidePage+1)*size);
  const buttons=page.map((item,i)=>({...button('guide_'+i,(item.start<=now?tr('Сейчас · '):'')+formatTime(item.start)+'–'+formatTime(item.stop)+'  '+item.title.slice(0,72),`0,${i},12,1`,[48,245+i*70,1184,60],null,'none'),small:true,fixedLabel:true}));
  if(guidePage>0)buttons.push(button('guidePrev','Назад','0,5,4,1',[48,597,375,60],{cmd:'guidePage',step:-1}));
  else if(channel)buttons.push(button('guideArchive','Архив','0,5,4,1',[48,597,375,60],null,'content:request:interaction:archiveGuide'));
  if(guidePage<last)buttons.push(button('guideNext','Следующая страница','4,5,4,1',[444,597,375,60],{cmd:'guidePage',step:1}));
  buttons.push(button('guideBack',guideFromFullscreen?'Назад':'К телеканалам','8,5,4,1',[840,597,390,60],null,'back'));
  return view({title:guideTitle,liveBackground:!!active,description:channel?.name||'Сначала выберите канал',value:schedule.length?tr('Ближайшие передачи')+' · '+(guidePage+1)+'/'+(last+1):guideJob?.catalog===catalog?'Расписание загружается':'Для этого канала расписание недоступно',buttons});
 }
 const showGroup=(name,selected='')=>canShowCategory(name,selected,prefs.hiddenCategories,prefs.adultCategory===true);
 const rows=()=>catalogRows.filter(channel=>showGroup(channel.category,category));
 const browsableRows=()=>catalogRows.filter(channel=>showGroup(channel.category)||showGroup(channel.category,adultCategory));
 function indexCategories(){
  seniorRows=seniorChannels(catalogRows.filter(channel=>showGroup(channel.category)));
  catalogCategories=categoryRows(browsableRows());
  if(seniorRows.length&&!prefs.hiddenCategories.includes(seniorCategory))
   catalogCategories.splice(1,0,{id:'senior',value:seniorCategory,name:seniorCategory+' ('+seniorRows.length+')'});
  filterCache=null;
 }
 function indexCatalog(){
  catalogRows=catalog.channels.map(c=>({...c,category:categoryGroup(c.category,c.name),url:''}));
  indexCategories();
  filterCache=null;
  const last=catalogRows.find(c=>c.id===prefs.lastPlayed&&showGroup(c.category));
  if(prefs.resume&&last){
   selected=last.id;
   const candidate=prefs.lastCategory;
   onlyFavorites=prefs.lastFavorites&&prefs.favorites.includes(last.id);
   category=onlyFavorites?'':candidate===seniorCategory&&seniorRows.includes(last)?seniorCategory:
    candidate===last.category||candidate===''?candidate:last.category;
  }
 }
 indexCatalog();
 function resetGuide(){
  archiveState=null;
  guideJob=null;
  guideSource=null;guideAfter=0;paintedMinute=-1;
 }
 function activate(next){
  if(saveTimer){clearTimeout(saveTimer);saveTimer=null;save();}
  storage.setItem(SOURCE_STORAGE,next);
  source=next;
  catalog=source==='tvTeam'?tvTeam:storedCatalog(storage,bundledCatalog);
  readViewing();
  migratePlayer();
  playing=null;selected='';category='';onlyFavorites=false;onlyRecent=false;column='channels';
  resetGuide();
  frameWindowKey='';startupAutoplayPending=false;
  indexCatalog();
 }
 function filteredRows(){
  const signature=JSON.stringify([category,onlyFavorites,onlyFavorites?prefs.favorites:[],onlyRecent,onlyRecent?prefs.recent:[]]);
  if(filterCache?.signature===signature)return filterCache.list;
  const list=onlyRecent?prefs.recent.map(id=>catalogRows.find(c=>c.id===id&&showGroup(c.category))).filter(Boolean):
   (category===seniorCategory?seniorRows:rows()).filter(c=>(!onlyFavorites||prefs.favorites.includes(c.id))&&(!category||category===seniorCategory||c.category===category));
  filterCache={signature,list};
  return list;
 }
function rememberRecent(c){if(!c)return;prefs.lastPlayed=c.id;prefs.lastCategory=category;prefs.lastFavorites=onlyFavorites;prefs.recent=[c.id,...prefs.recent.filter(id=>id!==c.id)].slice(0,12);try{save();}catch{}}
function entries(){return columnEntries(catalogCategories,{favorites:catalogRows.filter(c=>showGroup(c.category)&&prefs.favorites.includes(c.id)).length,recent:catalogRows.filter(c=>showGroup(c.category)&&prefs.recent.includes(c.id)).length,total:catalogRows.filter(c=>showGroup(c.category)).length,library:true,guide:true,translate:tr});}
function appliedEntry(){return onlyFavorites?'fav':onlyRecent?'recent':category?(catalogCategories.find(c=>c.value===category)?.id||'all'):'all';}
function heading(){return onlyFavorites?'Избранное':onlyRecent?'Недавние':category||'Все каналы';}
function columnLayers(){
 const list=entries(),catAt=Math.max(0,Math.min(list.length-1,column==='categories'?catCursor:list.findIndex(e=>e.id===appliedEntry())));
 const cw=windowOf(list.length,catAt,columnGeometry.cats.rows),w=listWindow(false);
 const now=Date.now(),channel=w.list[w.at]?withGuide({...w.list[w.at],number:w.at+1},now):null;
 const active=playing&&catalogRows.find(row=>row.id===playing.id);
 const clock=new Date(now).toLocaleTimeString(language,{hour:'2-digit',minute:'2-digit'});
 const svg=raw=>encodeSvg(withFont(light?lightSvg(raw):raw));
 const base=layer=>svg(renderColumnsBase({entries:list,catStart:cw.start,applied:appliedEntry(),
  channels:layer==='rows'?w.visible.map((row,index)=>withGuide({...row,number:w.start+index+1},now)):[],
  chanStart:w.start,favorites:prefs.favorites,fallback:prefs.fallback,online:canPlay(),sourceLabel:source==='tvTeam'?'TV.Team':'iEdem',
  clock,translate:tr,playingId:playing?.id,emptyText:onlyFavorites?'В избранном пока пусто':onlyRecent?'Вы ещё ничего не смотрели':'',layer}));
 const focus=renderColumnsFocus({entries:list,catAt,catStart:cw.start,column,channel,details:active?withGuide(active,now):channel,
  chanAt:w.at,chanStart:w.start,favorite:!!channel&&prefs.favorites.includes(channel.id),
  detailsFavorite:!!(active||channel)&&prefs.favorites.includes((active||channel).id),
  heading:tr(heading()),translate:tr,playingId:playing?.id,fallback:prefs.fallback});
 const key=JSON.stringify([source,playing?.id,cw.start,appliedEntry(),column,prefs.fallback,w.start,w.visible.map(c=>c.id)]);
 const frame=JSON.stringify([source,prefs.fallback,canPlay(),light,language,clock]);
 return{key,frame,base,focus:svg(focus),w};
}
function applyEntry(entry){if(!entry)return null;if(entry.kind==='guide')return{action:'content:request:interaction:guide'};if(entry.kind==='library'){playing=null;return{action:'[quiet|content:request:interaction:library]'};}if(entry.kind==='settings')return{action:'content:request:interaction:settings'};onlyFavorites=entry.kind==='favorites';onlyRecent=entry.kind==='recent';category=entry.kind==='category'?entry.value:'';column='channels';const list=filteredRows();if(!list.some(c=>c.id===selected)){selected=list[0]?.id||selected;}const update=listUpdate(false,'',true);const stop=stopHiddenStream();return stop?{...update,before:stop}:update;}
 function stopHiddenStream(){
  if(!playing)return null;
  const active=catalogRows.find(channel=>channel.id===playing.id);
  if(active&&showGroup(active.category,category))return null;
  playing=null;
  return {action:'quiet'};
 }
 let categoryPage=0;
 function settingsGroups(){
  return [adultCategory,seniorCategory,...new Set(catalogRows.map(channel=>channel.category).filter(group=>group!==adultCategory&&group!==seniorCategory))];
 }
 function categorySettings(){
  const groups=settingsGroups(),pageSize=5;
  categoryPage=Math.min(categoryPage,Math.floor((groups.length-1)/pageSize));
  const options=groups.slice(categoryPage*pageSize,(categoryPage+1)*pageSize).map(group=>{
   const checked=group===adultCategory?prefs.adultCategory===true:!prefs.hiddenCategories.includes(group);
   const absent=group===adultCategory&&!catalogRows.some(channel=>channel.category===adultCategory);
   return {label:(checked?'☑ ':'☐ ')+group+(absent?' (нет в плейлисте)':''),data:{cmd:'categoryCheck',group}};
  });
  if(categoryPage>0)options.push({label:'← Предыдущие',data:{cmd:'categoryPage',step:-1}});
  if((categoryPage+1)*pageSize<groups.length)options.push({label:'Следующие →',data:{cmd:'categoryPage',step:1}});
  options.push({label:'К настройкам',action:'content:request:interaction:settings'});
  return form('Какие категории показывать','Галочки сохраняются для выбранного источника.',options);
 }
 function rawImage(nav=''){return channelSkin(rows(),{favorites:prefs.favorites,onlyFavorites,category,last:selected||prefs.last,large:prefs.large,nav,fallback:prefs.fallback}).replace('Сервер подключён',canPlay()?(source==='tvTeam'?'TV.Team':'GitHub · iEdem'):'Ключ не задан').replace('Нажмите OK для просмотра',prefs.playerError?'Выбран встроенный плеер MSX':'Нажмите OK для просмотра').replace('Встроенный плеер MSX · полный кадр',prefs.playerError?'Малое окно недоступно · OK — полный экран':'Встроенный плеер MSX · полный кадр');}
 function image(nav=''){return encodeSvg(withFont(rawImage(nav)));}
 function button(id,label,layout,box,data,action){return{id,label,layout,box,data,action};}
 function view(config){config.translate=tr;config.light=light;config.fontScale=fontScale();config.splitFocus=true;config.view=config.title;uiViews.set(config.view,config);ui=config;uiFocus=config.focus|| (config.buttons.some(b=>b.id===uiFocus)?uiFocus:config.buttons[0]?.id||'');return screenPage({...config,focus:uiFocus},encodeSvg);}
 function redraw(layer='focus'){if(!ui)return null;return{action:'update:content:overlay:'+(layer==='field'?'vioField':'vioFocus'),data:{image:screenImage({...ui,translate:tr,light,focus:uiFocus,layer},encodeSvg)}};}
 function keyboard(updateOnly=false){const hostMode=keyboardMode==='server',letters='0123456789'+(caps&&!hostMode?'ABCDEFGHIJKLMNOPQRSTUVWXYZ':'abcdefghijklmnopqrstuvwxyz')+(hostMode?'-.':'_-');const buttons=Array.from(letters).map((c,i)=>button('char_'+i,c,(i%12)+','+(1+Math.floor(i/12))+',1,1',[48+(i%12)*99,245+Math.floor(i/12)*64,88,54],{cmd:'char',value:c}));
 for(const b of buttons){const c=b.data.value;if(/^[A-Za-z0-9]$/.test(c))b.key=c.toLowerCase();else if(c==='-')b.key='dash';else if(c==='.')b.key='period';}
 buttons.push(hostMode?button('show','Как в шаблоне','3,4,4,1',[345,437,375,54],{cmd:'clearDraft'}):button('show',showDraft?'Скрыть ключ':'Показать ключ','3,4,4,1',[345,437,375,54],{cmd:'showKey'}),button('clear','Очистить ввод','8,4,4,1',[840,437,390,54],{cmd:'clearDraft'}),button('save',hostMode?'Сохранить сервер':'Сохранить ключ','0,5,4,1',[48,545,375,72],{cmd:hostMode?'saveServer':'saveKey'}),button('erase','⌫ Удалить','4,5,3,1',[444,545,276,72],{cmd:'erase'}),button('back','Назад','7,5,3,1',[741,545,276,72],null,'content:request:interaction:admin'),...(hostMode?[]:[button('caps',caps?'abc':'ABC','10,5,2,1',[1038,545,192,72],{cmd:'caps'})]));
 const config=hostMode?{keyboard:true,title:'Сервер iEdem',description:'Адрес сервера из вашего плейлиста iEdem, без http:// и без ключа. Например: abc123.example.com',value:draft||'(как в шаблоне)',message:notice||'Пустое поле — сервер из шаблона VIO. Адрес хранится только на этом устройстве.',buttons}:{keyboard:true,title:'Ключ доступа iEdem',description:'Введите ключ из кабинета iEdem. Минимум 8 символов. Начальные нули сохраняются.',value:showDraft?draft:'•'.repeat(draft.length),message:notice||('Символов: '+draft.length+' · Ключ хранится только на этом устройстве'),buttons};if(updateOnly){config.fontScale=fontScale();config.view=config.title;ui=config;uiViews.set(config.view,config);return null;}return view(config);}
 function form(title,description,items,value=null){
  const columns=items.length>6;
  return view({title,description,value,message:notice,buttons:items.map((item,index)=>{
   const col=columns?index%2:0,row=columns?Math.floor(index/2):index;
   return {...button('option_'+index,item.label,(col*6)+','+row+','+(columns?6:8)+',1',
    [48+col*600,245+row*74,columns?584:1184,64],item.data,item.action),small:columns&&item.label.length>26};
  })});
 }
 const library=createLibrary({storage,view,form,button,fetcher:options.fetcher,base,translate:tr,getLanguage:()=>language});
 let libraryVideo=null,editingPortal=false;
 function pinScreen(updateOnly=false){const buttons=Array.from('1234567890').map((digit,i)=>({...button('pin_'+digit,digit,(1+(i%5)*2)+','+(1+Math.floor(i/5))+',2,1',[48+(i%5)*236,245+Math.floor(i/5)*92,220,72],{cmd:'pinDigit',value:digit}),key:digit}));const submitLabel=pinSetupFirst?'Создать PIN':(adminPinConfig||options.verifyAdminPin?'Войти':'Продолжить');buttons.push({...button('pinEnter',submitLabel,'0,4,5,1',[48,445,480,80],{cmd:'pinSubmit'}),key:'green'},{...button('pinErase','Удалить','5,4,3,1',[540,445,280,80],{cmd:'pinErase'}),key:'red|delete|rewind'},button('pinBack','К каналам','8,4,4,1',[840,445,390,80],null,'content:request:interaction:home'));const config={keyboard:true,title:pinSetupFirst?'Повтор PIN администратора':(adminPinConfig||options.verifyAdminPin?'Вход администратора':'Создание PIN администратора'),description:pinSetupFirst?'Повторите те же 8 цифр и нажмите «Создать PIN».':(adminPinConfig||options.verifyAdminPin?'Введите PIN из 8 цифр. Раздел блокируется через 10 минут.':'Задайте PIN из 8 цифр. Затем потребуется повторить его.'),value:'•'.repeat(pinDraft.length)||'Введите PIN',message:pinNotice||'Зелёная кнопка — продолжить · Красная — удалить цифру.',buttons};if(updateOnly){config.fontScale=fontScale();config.view=config.title;ui=config;uiViews.set(config.view,config);return null;}return view(config);}
 function admin(){return form('Подключение VIO',valid(key)?'Ключ сохранён на устройстве. Доступ к провайдеру ещё не проверен.':'Ключ не задан. Кабинет iEdem → Доступ → Ключ доступа.',[{label:'Настроить с телефона (QR-код)',action:'content:request:interaction:phoneSetup'},{label:'Токен или ссылка TV.Team',action:'content:request:interaction:tvTeamUrl'},{label:'Изменить ключ доступа iEdem',action:'content:request:interaction:key'},{label:'Сервер iEdem: '+(server||'из шаблона'),action:'content:request:interaction:server'},{label:'Подписка: дата окончания',action:'content:request:interaction:subscription'},{label:'Удалить ключ с устройства',action:'content:request:interaction:confirmForget'},{label:'Персональная ссылка медиатеки',action:'content:request:interaction:portalUrl'}],key||'Ключ не задан');}

 function subscriptionScreen(){return form('Подписка iEdem','Срок не блокирует каналы. Дата сохраняется только на этом устройстве.',[{label:'Проверить дату автоматически',data:{cmd:'checkSubscription'}},{label:'Указать дату вручную',action:'content:request:interaction:subscriptionDate'},{label:'Удалить сохранённую дату',data:{cmd:'clearSubscription'}},{label:'Назад в админку',action:'content:request:interaction:admin'}],subscriptionLabel(subscription?.expiresOn,subscription?.source));}
 function dateScreen(updateOnly=false){const buttons=Array.from('1234567890').map((digit,i)=>({...button('date_'+digit,digit,(1+i%5*2)+','+(1+Math.floor(i/5))+',2,1',[48+i%5*236,245+Math.floor(i/5)*76,220,64],{cmd:'dateDigit',value:digit}),key:digit}));buttons.push(button('dateSave','Сохранить','0,4,4,1',[48,445,375,72],{cmd:'saveSubscriptionDate'}),button('dateErase','Удалить цифру','4,4,4,1',[444,445,375,72],{cmd:'dateErase'}),button('dateBack','Назад','8,4,4,1',[840,445,390,72],null,'content:request:interaction:subscription'));const config={keyboard:true,title:'Дата окончания подписки',description:'Введите ДДММГГГГ. Например, 25122026 означает 25.12.2026.',value:dateDraft.length?dateDraft.slice(0,2)+(dateDraft.length>2?'.'+dateDraft.slice(2,4):'')+(dateDraft.length>4?'.'+dateDraft.slice(4):''):'ДД.ММ.ГГГГ',message:subscriptionNotice||'Ручная дата не подтверждает оплату у провайдера.',buttons};if(updateOnly){config.fontScale=fontScale();config.view=config.title;ui=config;uiViews.set(config.view,config);return null;}return view(config);}
 async function refreshSubscription(){const checkedKey=key,result=await checkSubscription(key,options.subscriptionAdapter);if(checkedKey!==key||!adminAllowed())return;subscriptionNotice=result.status==='ok'?'Дата получена от iEdem.':result.status==='missingKey'?'Сначала сохраните ключ доступа.':result.status==='unsupported'?'Автопроверка недоступна: API iEdem по ключу не подтверждён.':'Сервис не вернул дату. Сохранённая дата не изменена.';if(result.status==='ok'){const next={expiresOn:result.expiresOn,source:'provider'};storage.setItem('vio.direct.subscription',JSON.stringify(next));subscription=next;}}
 function playerFailure(confirm=false){return form(confirm?'Переключить на MSX?':'Воспроизведение VIO остановилось','Резервный MSX работает только полноэкранно. Выберите действие.',[{label:'Повторить в VIO с малым окном',action:'content:request:interaction:retryVio'},{label:'Включить MSX — без малого окна',action:'content:request:interaction:useNative'},{label:'Вернуться к списку',action:'content:request:interaction:home'}],prefs.playerError||'Не удалось продолжить поток в VIO.');}
 function sourceScreen(){return form('Источник телеканалов','Выбор сохраняется на этом телевизоре.',[
  {label:'iEdem'+(source==='iedem'?' ✓':''),data:{cmd:'tvTeamSource',source:'iedem'}},
  {label:'TV.Team'+(source==='tvTeam'?' ✓':''),data:{cmd:'tvTeamSource',source:'tvTeam'}},
  {label:'Токен или ссылка TV.Team',action:'content:request:interaction:tvTeamUrl'},
  {label:'Настроить с телефона (QR-код)',action:'content:request:interaction:phoneSetup'},
  {label:'К телеканалам',action:returnToList}
 ]);}
 function tvTeamChars(){return (caps?'ABCDEFGHIJKLMNOPQRSTUVWXYZ':'abcdefghijklmnopqrstuvwxyz')+'0123456789/:.-_?&=%+[]';}
 function tvTeamKeyboard(){
  const buttons=Array.from(tvTeamChars()).map((char,i)=>button('team_'+i,char,(i%12)+','+Math.floor(i/12)+',1,1',
   [48+(i%12)*99,218+Math.floor(i/12)*67,88,54],{cmd:'tvTeamChar',value:char}));
  const controls=[['Сохранить','tvTeamSave'],['⌫ Удалить','tvTeamErase'],[caps?'abc':'ABC','tvTeamCase'],['Очистить','tvTeamClear'],['Назад',null]];
  controls.forEach(([label,cmd],i)=>buttons.push(button('team_option_'+i,label,(i*2)+',5,2,1',
   [48+i*239,565,220,58],cmd?{cmd}:null,cmd?null:'content:request:interaction:'+(editingPortal?'admin':'tvSource'))));
  return view({title:editingPortal?'Ссылка медиатеки':'Токен или ссылка TV.Team',description:editingPortal?'Введите персональную ссылку portal::[key:…]https://…':'Введите текущий токен TV.Team или HTTPS-ссылку на M3U.',
   value:draft?'Введено символов: '+draft.length:'Полная ссылка из кабинета TV.Team',message:notice,buttons});
 }
 async function saveTvTeam(){
  if(!adminAllowed())return{action:'content:data',data:pinScreen()};
  if(editingPortal){
   const value=draft.trim();
   if(!parsePortal(value)){
    notice='Вставьте персональную ссылку portal::[key:…]http(s)://…';
    return{action:'content:data',data:tvTeamKeyboard()};
   }
   storage.setItem('vio.direct.portal',value);
   return{action:'[quiet|content:request:interaction:library]'};
  }
  const url=tvTeamAccess(draft);
  if(!url.startsWith('https://')){
   notice='Введите токен TV.Team или полную HTTPS-ссылку на плейлист.';
   return{action:'content:data',data:tvTeamKeyboard()};
  }
  try{
   const incoming=await downloadTvTeam(url,options.fetcher);
   if(!adminAllowed())return{action:'content:data',data:pinScreen()};
   storage.setItem(TV_TEAM_STORAGE,JSON.stringify(tvTeamPayload(incoming)));
   tvTeam=incoming;
   activate('tvTeam');
   return{action:'[quiet|content:request:interaction:home]'};
  }catch{
   notice='Список не загрузился. Проверьте ссылку или отправьте файл M3U через QR.';
   return{action:'content:data',data:tvTeamKeyboard()};
  }
 }
 function settings(){return form('Настройки просмотра',prefs.playerError||subscriptionLabel(subscription?.expiresOn,subscription?.source),[{label:'Язык интерфейса',action:'content:request:interaction:language'},{label:'Оформление VIO',action:'content:request:interaction:style'},{label:'Источник: '+(source==='tvTeam'?'TV.Team':'iEdem'),action:'content:request:interaction:tvSource'},{label:'Категории · что показывать',action:'content:request:interaction:categorySettings'},{label:'Телепрограмма',action:'content:request:interaction:guide'},{label:'Архив выбранного канала',data:{cmd:'openArchive'}},{label:'★ Добавить / убрать выбранный канал',data:{cmd:'favorite'}},{label:'Шрифт и размер списка',action:'content:request:interaction:appearance'},{label:'Мини-плеер справа: '+(prefs.fallback?'выключен · встроенный MSX':'включён · VIO'),data:{cmd:'toggle',key:'fallback'}},{label:'Звук, видео и качество: Авто',action:'content:request:interaction:audio'},{label:'Последний канал: '+(prefs.resume?'запоминать':'не восстанавливать'),data:{cmd:'toggle',key:'resume'}},{label:'Подключение VIO',action:'content:request:interaction:admin'}]);}
 function appearance(){return form('Шрифт и размер списка','Увеличенный шрифт включает крупные строки каналов.',[{label:'Обычный шрифт'+(prefs.fontSize==='normal'?' ✓':''),data:{cmd:'fontSize',value:'normal'}},{label:'Увеличенный шрифт'+(prefs.fontSize==='medium'?' ✓':''),data:{cmd:'fontSize',value:'medium'}},{label:'Крупный шрифт'+(prefs.fontSize==='large'?' ✓':''),data:{cmd:'fontSize',value:'large'}},{label:'Крупные строки каналов: '+(prefs.large?'включены':'выключены'),data:{cmd:'toggle',key:'large'}},{label:'Назад',action:'content:request:interaction:settings'}]);}
 function audio(){return form('Звук и видео','Автокачество по скорости сети, если поток содержит несколько вариантов.',[{label:'Громкость −10',data:{cmd:'volume',delta:-10}},{label:'Громкость +10',data:{cmd:'volume',delta:10}},{label:prefs.muted?'Включить звук':'Выключить звук',data:{cmd:'mute'}},{label:'Проверить картинку в малом окне',action:'content:request:interaction:previewTest'},{label:'Переподключить выбранный канал',action:'video:resolve:request:interaction:reconnect_current'},{label:'Назад к настройкам',action:'content:request:interaction:settings'}],'Громкость: '+prefs.volume+'% · Звук '+(prefs.muted?'выключен':'включён')+'\nКачество: '+qualityStatus);}
 function listWindow(categoryList=false){
  const list=categoryList?catalogCategories:filteredRows();
  const at=Math.max(0,list.findIndex(c=>c.id===(categoryList?categoryCursor:selected||(prefs.resume?prefs.last:''))));
  const size=categoryList?8:columnGeometry.chans.rows;
  if(categoryList){const start=Math.floor(at/size)*size;return{list,at,start,visible:list.slice(start,start+size)};}
  const scope=JSON.stringify([source,category,onlyFavorites,onlyRecent]);
  if(scope!==channelWindowScope){channelWindowScope=scope;channelWindowStart=0;}
  const min=Math.max(0,at-size+1),max=Math.min(at,Math.max(0,list.length-size));
  channelWindowStart=Math.max(min,Math.min(channelWindowStart,max));
  return{list,at,start:channelWindowStart,visible:list.slice(channelWindowStart,channelWindowStart+size)};
 }
 function phoneScreen(){const url=setupUrl(base,pair)+'&lang='+language,left=Math.max(0,Math.ceil((pair.expires-Date.now())/60000));const steps=['1. Телефон может быть в другой сети','2. Отсканируйте QR-код камерой','3. Загрузите плейлист или введите ключ','4. Нажмите «Отправить на телевизор»'];const art=qrSvg(url,850,150,370)+steps.map((t,i)=>'<text x="80" y="'+(178+i*40)+'" font-size="24" fill="#edf7fb">'+tr(t)+'</text>').join('');return view({title:'Настройка с телефона',description:tr('Телевизор ждёт данные с телефона. Код действует ещё {0} мин.',left),message:'Данные шифруются на телефоне. Расшифровать их может только этот телевизор.',art,buttons:[button('newCode','Новый код','0,3,6,1',[48,450,560,72],{cmd:'newPairing'}),button('back','Назад','0,4,6,1',[48,540,560,72],null,'content:request:interaction:admin')]});}
 function activePairing(){return pair&&Date.now()<pair.expires?{id:pair.id,key:pair.key}:null;}
 function importSetup(payload,failure){const record=(ok,text)=>{try{storage.setItem('vio.direct.lastSetup',JSON.stringify({ok,text,at:Date.now()}));}catch{}return{ok,text};};if(failure){pair=null;return{...record(false,String(failure).slice(0,200)),catalogChanged:false};}let s;try{s=normalizeSetup(payload);}catch(e){pair=null;return{...record(false,e.message),catalogChanged:false};}
  try{if(s.key){storage.setItem('vio.direct.key',s.key);key=s.key;}if(s.server){storage.setItem('vio.direct.server',s.server);server=s.server;}if(s.channels)storage.setItem('vio.direct.catalog',JSON.stringify({v:1,channels:s.channels}));if(s.portal)storage.setItem('vio.direct.portal',s.portal);if(s.tvTeam){storage.setItem(TV_TEAM_STORAGE,JSON.stringify(tvTeamPayload(s.tvTeam)));tvTeam=s.tvTeam;activate('tvTeam');}}catch{pair=null;return{...record(false,'Не хватило памяти телевизора, чтобы сохранить настройки.'),catalogChanged:false};}
  pair=null;const parts=[];if(s.tvTeam)parts.push('TV.Team · '+s.tvTeam.channels.length+' каналов');if(s.channels)parts.push('каналов: '+s.channels.length);if(s.key)parts.push('ключ сохранён');if(s.server)parts.push('сервер '+s.server);if(s.portal)parts.push('портал медиатеки сохранён');return{...record(true,'Готово: '+parts.join(', ')+'.'),catalogChanged:!!(s.channels||s.tvTeam)};}
 function livePlayerUrl(channel,stream){
  const native=prefs.fallback||(source==='tvTeam'&&!stream.startsWith('https://'));
  return native?stream:'plugin:'+playerUrl(channel.id);
 }
 const autoTune=token=>'video:auto:resolve:request:interaction:'+token;
 function liveTuningControls(fullscreen){
  const properties=liveControls();
  if(fullscreen){
   properties['control:load']='silent';
   properties['trigger:end']=autoTune('replay');
   properties['button:prev:action']=autoTune('surface_prev');
   properties['button:next:action']=autoTune('surface_next');
   if(protectedBack){
    properties['control:action']='back';
    properties['trigger:back']='back';
    properties['button:content:action']='back';
   }
  }
  return properties;
 }
 function startWatch(c,url,fullscreen=false){playing={id:c.id,url,fullscreen,retries:0,replayAt:0,lastAt:Date.now(),lastPos:-1};}
 function fullscreenAction(token){
  return canPlay()?'content:request:interaction:fullscreen_'+token:'content:request:interaction:connectRequired';
 }
 function adjacentChannel(w,delta){
  const active=w.list.findIndex(channel=>channel.id===playing?.id);
  const position=active<0?w.at:active;
  return w.list[(position+delta+w.list.length)%w.list.length];
 }
 function watch(d,now=Date.now()){const video=d&&(d.video||d);library.observe(video);if(!playing||!prefs.fallback)return null;const info=video&&video.info,data=video&&video.data;if(!data)return null;if(info&&info.url&&info.url!==playing.url)return null;const pos=Number(data.position);if(data.ended===true)return playing.fullscreen?autoTune('replay'):'video:resolve:request:interaction:replay';if(data.state===2&&Number.isFinite(pos)){if(pos!==playing.lastPos){playing.lastPos=pos;playing.lastAt=now;if(playing.retries&&now-playing.replayAt>60000)playing.retries=0;return null;}if(now-playing.lastAt>=30000){playing.lastAt=now;return playing.fullscreen?autoTune('replay'):'video:resolve:request:interaction:replay';}return null;}playing.lastAt=now;return null;}
 function playAction(token){return !canPlay()?'content:request:interaction:connectRequired':'video:resolve:request:interaction:play_'+token;}function channelFor(token){const w=listWindow();let c;if(token==='current')c=w.list[w.at];else if(token==='prev'||token==='next'){if(!w.list.length)return null;c=adjacentChannel(w,token==='prev'?-1:1);}else c=token.startsWith('row_')?w.visible[Number(token.slice(4))]:catalogRows.find(c=>c.id===token);return c&&showGroup(c.category,category)?c:null;}const liveUrl=c=>source==='tvTeam'?tvTeamStreamUrl(catalog.channels.find(channel=>channel.id===c.id).url):streamBase()+'/iptv/'+key+'/'+c.streamPath;
 function steady(d,categoryList=false){
  d.transparent=2;
  if(preferNative()||prefs.fallback)delete d.underlay;
  else d.underlay={action:'event:pip:validate'};
  const w=listWindow(categoryList),cols=categoryList?null:columnLayers(),item=d.overlay.items[0];
  const layer=cols||listLayers(withFont(channelSkin(catalogCategories,{last:categoryCursor,large:true,fallback:prefs.fallback,categoryList:true})),encodeSvg,{categoryList});
  frameWindowKey=cols?cols.key:categoryList+':'+prefs.large+':'+w.visible.map(c=>c.id).join(',');
  if(cols){
   backdropKey=cols.frame;
   item.image=cols.base('rows');
   d.overlay.items.unshift({...item,id:'vioBackdrop',image:cols.base('frame')});
  }else item.image=layer.base;
  d.overlay.items.push({...item,id:'listFocus',image:layer.focus});
  return stableNavigation(decorate(d),{count:w.visible.length,currentIndex:w.at-w.start,large:true,categoryList,columns:!categoryList,playAction,controls:preferNative()?null:playerControls});
 }
 function listUpdate(categoryList=false,nav='',updateLabels=false,markApplied=true){
  if(!categoryList){
   const cols=columnLayers(),labels=updateLabels||cols.key!==frameWindowKey,frame=cols.frame!==backdropKey;
   const onApplied=()=>{frameWindowKey=cols.key;backdropKey=cols.frame;};
   if(markApplied)onApplied();
   return{onApplied,effects:[
    ...(frame?[{action:'update:content:overlay:vioBackdrop',data:{image:cols.base('frame')}}]:[]),
    ...(labels?[{action:'update:content:overlay:skin',data:{image:cols.base('rows')}}]:[]),
    {action:'update:content:overlay:listFocus',data:{image:cols.focus}},
    ...(labels?Array.from({length:columnGeometry.chans.rows},(_,i)=>({action:'update:content:row_'+i,data:{display:!!cols.w.visible[i],enable:!!cols.w.visible[i]}})):[])
   ]};
  }
  const w=listWindow(categoryList),windowKey=categoryList+':'+prefs.large+':'+w.visible.map(c=>c.id).join(',');updateLabels=updateLabels||windowKey!==frameWindowKey;if(markApplied)frameWindowKey=windowKey;const layer=listLayers(withFont(categoryList?channelSkin(catalogCategories,{last:categoryCursor,large:true,fallback:prefs.fallback,categoryList:true,nav}):rawImage(nav)),encodeSvg,{categoryList});return{onApplied:()=>{frameWindowKey=windowKey;},effects:[...(updateLabels?[{action:'update:content:overlay:skin',data:{image:layer.base}}]:[]),{action:'update:content:overlay:listFocus',data:{image:layer.focus}},...(updateLabels?Array.from({length:(categoryList||prefs.large)?8:22},(_,i)=>({action:'update:content:row_'+i,data:{display:!!w.visible[i],enable:!!w.visible[i]}})):[])]};}

 function decorate(page){for(const item of page.pages[0].items){if(item.id==='settings')item.action='content:request:interaction:settings';if(item.id==='admin')item.action='content:request:interaction:admin';}return page;}
 function styleScreen(){
  return form('Оформление VIO','',[
   {label:'Стандарт',data:{cmd:'interfaceStyle',value:'standard'}},
   {label:'Light · высокий контраст',data:{cmd:'interfaceStyle',value:'light'}},
   {label:'К настройкам',action:'content:request:interaction:settings'}
  ]);
 }
 function languageScreen(){
  const buttons=Object.entries(languages).map(([value,label],index)=>button('language_'+value,label,'0,'+index+',8,1',
   [48,245+index*74,1184,64],{cmd:'interfaceLanguage',value}));
  return view({title:'Выберите язык VIO',description:'Язык можно изменить в настройках VIO.',buttons,focus:'language_'+language});
 }
 function page(){ui=null;const channels=rows();const d=skinChannels(channels,base,{favorites:prefs.favorites,onlyFavorites,category,last:selected||(prefs.resume?prefs.last:''),large:prefs.large,fallback:prefs.fallback});const current=d.pages[0].items.find(c=>c.focus&&c.id.startsWith('ch_'));if(current)selected=current.id.slice(3);const svg=image();d.overlay.items[0].image=svg;d.background=prefs.fallback?skinBackdrop:null;
  for(const c of d.pages[0].items){if(c.id.startsWith('ch_'))c.action=!canPlay()?'content:request:interaction:connectRequired':prefs.fallback?'video:resolve:request:interaction:stream_'+c.id.slice(3):'video:plugin:'+playerUrl(c.id.slice(3));if(c.selection?.data?.cmd==='selected')c.selection.data.image=svg;else if(['all','favorites','categories','archive','settings','admin'].includes(c.id))c.selection.data.image=image(c.id);if(c.id==='admin')c.action='content:request:interaction:admin';if(c.id==='settings')c.action='content:request:interaction:settings';}
 const result=steady(d),anchor=result.pages[0].items.find(i=>i.id==='nav_anchor');if(anchor&&canPlay()&&prefs.resume&&startupAutoplayPending){anchor.execute=true;startupAutoplayPending=false;}if(nativeRecovery){if(anchor)anchor.execute=true;nativeRecovery=false;}
 if(protectedBack){
  result.pages[0].action='interaction:commit';
  result.pages[0].data={cmd:'exitListActive'};
 }
 return result;}
 // Two history entries sit below the main list. Back reveals the confirmation;
 // backing out of it reaches the root, which recreates the list and resumes TV.
 let protectedBack=false,rootArmed=false,guardPending=false,firstGuard=true,resumeAfterGuard='';
 function exitRoot(){
  protectedBack=true;
  rootArmed=true;
  firstGuard=true;
  resumeAfterGuard='';
  return{type:'pages',name:msxName,flag:'vio-exit-root',headline:'',transparent:2,cache:true,
   ready:{action:'interaction:commit',data:{cmd:'exitRootActive'}},
   pages:[{action:'interaction:commit',data:{cmd:'exitRootActive'},items:[
    {id:'exitRootAnchor',type:'default',color:'transparent',layout:'5,2,1,1',offset:'-10,0,0,0',focus:true,action:'interaction:commit',data:{cmd:'exitRootActive'}}
   ]}]};
 }
 function exitConfirmation(){
  const screen=view({title:'Выйти из VIO Spectr?',description:'Нажмите «Назад» или продолжите просмотр.',liveBackground:true,
   focus:'exitContinue',buttons:[
    button('exitContinue','Продолжить просмотр','0,0,12,1',[48,245,1184,72],null,'back'),
    button('exitConfirm','Выйти','0,1,12,1',[48,335,1184,72],null,'exit')
   ]});
  screen.flag='vio-exit-confirm';
  screen.ready={action:'interaction:commit',data:{cmd:'exitGuardReady'}};
  return screen;
 }
 function phoneSetup(){
  if(!relay)return form('Настройка с телефона недоступна','Посредник VIO ещё не подключён. Пока ключ и сервер можно ввести пультом.',[{label:'Назад',action:'content:request:interaction:tvSource'}]);
  if(!adminAllowed()){afterAdmin='phoneSetup';return pinScreen();}
  if(!pair||Date.now()>pair.expires-60000)pair=newPairing(random);
  return phoneScreen();
 }
 function request(id){
 if(id==='entry')return exitRoot();
 if(id==='exitConfirmation')return exitConfirmation();
 if(id==='archive'||id==='archiveGuide'){
  if(!canPlay())return request('connectRequired');
  const active=id==='archiveGuide'&&playing&&catalogRows.find(row=>row.id===playing.id);
  return openProgrammeArchive(active||channelFor('current'));
 }
 if(id==='archiveResume'&&archiveState?.catalog===catalog)return archiveProgrammeScreen();
 if(id.startsWith('programme_')||id.startsWith('stream_archive~')){
  const isStream=id.startsWith('stream_');
  const token=id.slice(isStream?7:10);
  const range=parseArchiveToken(token,undefined,archiveLimit());
  const channel=range&&channelFor(range.id);
  const config=channel&&(channel.archive||(archiveState?.channel?.id===channel.id&&archiveState.catalog===catalog?archiveState.archive:null));
  const url=channel&&canPlay()&&(source==='tvTeam'?tvTeamArchiveUrl(liveUrl(channel),config,range):archiveUrl(liveUrl(channel),range));
  if(!url)return{error:'Архив недоступен: выберите передачу заново.'};
  if(isStream)return{url,subscriptionNotice:source==='iedem'?takeReminder():''};
  const show=archiveState?.channel?.id===range.id&&archiveState.days[archiveState.day]?.find(show=>Math.floor(show.start/1000)===range.start&&Math.floor(show.stop/1000)===range.end);
  const back='content:request:interaction:archiveResume';
  playing=null;
  return{url:prefs.fallback?url:'plugin:'+playerUrl(token),label:show?.title||channel.name,
   properties:{...playerControls,'control:action':back,'trigger:back':back,'button:content:action':back}};
 }
 if(id.startsWith('fullscreen_')){
  const resume=id==='fullscreen_resume';
  const channel=channelFor(resume?(playing?.id||selected||'current'):id.slice(11));
  if(!channel||!canPlay())return request('connectRequired');
  ui=null;
  return fullscreenChannels(autoTune((resume?'resumeSurface_':'surface_')+channel.id),protectedBack?'back':returnToList,'content:request:interaction:guideLive');
 }
 if(id==='guide'||id==='guideLive'){
  guidePage=0;
  guideFromFullscreen=id==='guideLive';
  void refreshGuide();
  return guideScreen();
 }
 if(id==='adminAuthorized'){const next=afterAdmin;afterAdmin='admin';return request(next);}
 if(id==='phoneSetup')return phoneSetup();
 if(id!=='adminLogin'&&!id.startsWith('stream_')&&id!=='libraryVideo')afterAdmin='admin';
 if(id==='allChannels'){column='channels';category='';onlyFavorites=false;onlyRecent=false;startupAutoplayPending=false;return chooseOnLaunch?languageScreen():page();}if(id==='style')return styleScreen();if(id==='libraryEnded'){library.finish();return library.request('libraryCurrent');}if(id==='language'||(chooseOnLaunch&&id==='home'))return languageScreen();if(id==='categorySettings'){categoryPage=0;notice='';uiFocus='';return categorySettings();}if(id==='libraryVideo')return libraryVideo||{error:'Видео больше недоступно.'};if(id.startsWith('library')){playing=null;return library.request(id);}if(id==='portalUrl'){if(!adminAllowed())return pinScreen();editingPortal=true;draft=storage.getItem('vio.direct.portal')||'';notice='';uiFocus='';return tvTeamKeyboard();}if(id==='tvSource')return sourceScreen();if(id==='tvTeamUrl'){if(!adminAllowed())return pinScreen();editingPortal=false;draft=tvTeam?.url||'';notice='';uiFocus='';return tvTeamKeyboard();}if(id==='channelList'){startupAutoplayPending=false;nativeRecovery=false;return page();}if(id==='playerFailure')return playerFailure();if(id==='useNative'||id==='retryVio'){prefs.fallback=id==='useNative';prefs.playerError='';save();nativeRecovery=true;return page();}if(id==='previewTest')return previewTestPage(base,directVersion,encodeSvg);if(id==='stream_'+previewTestId)return{url:previewTestUrl};if(id==='adminLogin'||(['admin','key','server','confirmForget','subscription','subscriptionDate'].includes(id)&&!adminAllowed()))return pinScreen();if(id==='subscription'){notice=subscriptionNotice;return subscriptionScreen();}if(id==='subscriptionDate'){dateDraft='';subscriptionNotice='';uiFocus='';return dateScreen();}if(id==='key'){keyboardMode='key';draft=key;showDraft=true;notice='';uiFocus='';return keyboard();}
 if(id==='setupDone'){let r=null;try{r=JSON.parse(storage.getItem('vio.direct.lastSetup')||'null');}catch{}return form(r&&r.ok?'Настройки получены':'Не удалось применить настройки',r?r.text:'Нет данных о настройке.',r&&r.ok?[{label:'К телеканалам',action:'content:request:interaction:home'},{label:'Администратор',action:'content:request:interaction:admin'}]:[{label:'Показать новый QR-код',action:'content:request:interaction:phoneSetup'},{label:'К телеканалам',action:'content:request:interaction:home'}]);}
 if(id==='server'){keyboardMode='server';draft=server;caps=false;notice='';uiFocus='';return keyboard();}if(id==='confirmForget')return form('Удалить ключ?','После удаления для просмотра потребуется снова ввести ключ.',[{label:'Отмена',action:'content:request:interaction:admin'},{label:'Удалить ключ',data:{cmd:'forget'}}]);if(id==='categories'||id.startsWith('categoryMove_')){if(id==='categories')categoryCursor=catalogCategories.find(c=>c.value===category)?.id||'cat_0';if(id.startsWith('categoryMove_'))categoryCursor=id.slice(13);const d=skinCategories(browsableRows(),base,{categoryCursor,large:true});const svg=encodeSvg(channelSkin(catalogCategories,{last:categoryCursor,large:prefs.large,fallback:true,categoryList:true}));d.overlay.items[0].image=svg;d.background=prefs.fallback?skinBackdrop:null;for(const i of d.pages[0].items)if(i.selection?.data)i.selection.data.image=svg;return steady(d,true);}if(id==='admin')return admin();if(id==='settings')return settings();if(id==='appearance')return appearance();if(id==='audio')return audio();if(id==='connectRequired')return form('Подключите телеканалы','Ключ доступа ещё не задан. Его можно найти в кабинете iEdem.',[{label:'Настроить с телефона (QR-код)',action:'content:request:interaction:phoneSetup'},{label:'Ввести ключ iEdem пультом',action:'content:request:interaction:key'},{label:'Назад к каналам',action:'content:request:interaction:home'}]);if(id==='storageError')return form('Не удалось сохранить настройки','Устройство не разрешило сохранить изменения. Попробуйте повторить.',[{label:'Назад к настройкам',action:'content:request:interaction:settings'},{label:'Вернуться к каналам',action:'content:request:interaction:home'}]);
 if(id==='reconnect_current'){const result=request('play_current');if(result.error)return result;return{...result,properties:{...result.properties,'control:retune':'default','control:reuse':'default'}};}
 if(id.startsWith('play_')||id.startsWith('surface_')||id.startsWith('resumeSurface_')){
  const resume=id.startsWith('resumeSurface_');
  const fullscreen=resume||id.startsWith('surface_');
  const token=id.slice(resume?14:fullscreen?8:5),c=channelFor(token);
  if(!c||!canPlay())return{error:'Выберите подключённый источник телеканалов.'};
  const stream=liveUrl(c);
  selected=c.id;prefs.last=c.id;
  rememberRecent(c);startWatch(c,stream,fullscreen);
  const properties=liveTuningControls(fullscreen);
  if(resume){properties['control:retune']='retain';properties['control:reuse']='retain';}
  return{url:livePlayerUrl(c,stream),label:c.name,properties};
 }
 if(id==='replay'){if(!playing||!canPlay())return{error:'Канал не выбран. Выберите канал в списке.'};const c=catalogRows.find(x=>x.id===playing.id&&showGroup(x.category,category));if(!c)return{error:'Канал не найден.'};const now=Date.now();if(playing.retries>=3){const name=c.name;playing=null;return{error:'Канал «'+name+'» не отвечает. Проверьте интернет или включите канал ещё раз.'};}playing.retries++;playing.replayAt=now;playing.lastAt=now;playing.lastPos=-1;const stream=liveUrl(c);playing.url=stream;return{url:livePlayerUrl(c,stream),label:c.name,properties:liveTuningControls(playing.fullscreen)};}
 if(id.startsWith('archive_')){const seconds=Math.max(60,Math.min(345600,Number(id.slice(8))||0)),c=channelFor('current');if(source==='tvTeam'||!valid(key)||!c)return{error:'Сначала выберите канал и подключите ключ iEdem.'};const token=archiveToken(c.id,Math.floor(seconds)),range=parseArchiveToken(token);return{url:prefs.fallback?archiveUrl(liveUrl(c),range):'plugin:'+playerUrl(token),label:c.name+' · архив',properties:playerControls};}if(id.startsWith('stream_')){const token=id.slice(7),c=channelFor(token);if(canPlay()&&c&&playing?.id!==c.id){rememberRecent(c);startWatch(c,liveUrl(c));}return canPlay()&&c?{url:liveUrl(c),label:c.name,properties:liveControls(),subscriptionNotice:source==='iedem'?takeReminder():''}:{error:'Ключ не задан. Откройте Администратор → Ключ доступа iEdem.'};}
 if(id.startsWith('move_')){selected=id.slice(5);prefs.last=selected;save();}if(id==='all'){category='';onlyFavorites=false;onlyRecent=false;column='channels';}if(id==='favorites'){onlyFavorites=true;onlyRecent=false;category='';selected='';column='channels';}if(id==='home')column='channels';return page();}
 function commit(d,deferRender=false){if(!d)return null;
 if(d.cmd==='exitRootActive'){
  if(!protectedBack||!rootArmed)return null;
  rootArmed=false;
  guardPending=true;
  resumeAfterGuard=!firstGuard&&canPlay()?(playing?.id||selected):'';
  return{action:'content:request:interaction:exitConfirmation'};
 }
 if(d.cmd==='exitGuardReady'){
  if(!guardPending)return null;
  guardPending=false;
  const route=firstGuard?'allChannels':'channelList';
  firstGuard=false;
  rootArmed=true;
  return{action:'content:request:interaction:'+route};
 }
 if(d.cmd==='exitListActive'&&protectedBack){
  ui=null;
  if(resumeAfterGuard){
   resumeAfterGuard='';
   return{action:'content:request:interaction:fullscreen_resume'};
  }
  return listUpdate(false,'',true);
 }
 if(d.cmd==='interfaceStyle'&&['standard','light'].includes(d.value)){
  light=d.value==='light';storage.setItem(styleKey,d.value);frameWindowKey='';
  return {action:'content:data',data:settings()};
 }
 if(d.cmd==='interfaceLanguage'&&validLanguage(d.value)){
  const first=chooseOnLaunch;
  storage.setItem(languageKey,d.value);
  language=d.value;
  chooseOnLaunch=false;
  uiFocus='';
  if(first&&protectedBack)return{action:'replace:content:vio-ui:request:interaction:channelList'};
  return {action:'content:data',data:first?page():settings()};
 }
 if(d.cmd==='guidePage'){guidePage+=d.step<0?-1:1;return{action:'content:data',data:guideScreen()};}
 if(d.cmd==='archiveStep'&&archiveState?.catalog===catalog){
  const days=archiveState.days;
  const pages=day=>Math.ceil(days[day].length/5);
  if(!days.length)return null;
  const {day,page}=archiveState;
  if(d.delta>0){
   if(page+1<pages(day))archiveState.page++;
   else if(day+1<days.length){archiveState.day++;archiveState.page=0;}
  }else if(page>0)archiveState.page--;
  else if(day>0){archiveState.day--;archiveState.page=pages(day-1)-1;}
  uiFocus='';
  return{action:'content:data',data:archiveProgrammeScreen()};
 }
 if(d.cmd==='archiveShow'&&archiveState?.catalog===catalog){
  const show=archiveState.days[archiveState.day]?.find(show=>show.start===d.start&&show.stop===d.stop);
  if(show&&canPlay()){
   const token=['archive',archiveState.channel.id,Math.floor(show.start/1000),Math.floor(show.stop/1000)].join('~');
   return{action:'video:resolve:request:interaction:programme_'+token};
  }
 }
 if(d.cmd==='categoryPage'){
  categoryPage=Math.max(0,categoryPage+(d.step<0?-1:1));
  return {action:'content:data',data:categorySettings()};
 }
 if(d.cmd==='categoryCheck'){
  if(!settingsGroups().includes(d.group))return null;
  if(d.group===adultCategory)prefs.adultCategory=prefs.adultCategory!==true;
  else if(prefs.hiddenCategories.includes(d.group))prefs.hiddenCategories=prefs.hiddenCategories.filter(group=>group!==d.group);
  else prefs.hiddenCategories=[...prefs.hiddenCategories,d.group];
  save();
  indexCategories();
  if(category&&!catalogCategories.some(group=>group.value===category)){category='';selected='';}
  return {action:'content:data',data:categorySettings(),before:stopHiddenStream()};
 }
 if(d.cmd==='uiFocus'&&d.view==='Медиатека')return library.select(d.id);
 if(['libraryItem','libraryPlay','libraryType','libraryStart'].includes(d.cmd)){
  return{async:library.commit(d).then(result=>{
   if(!result.video)return{action:'content:data',data:result};
   playing=null;
   libraryVideo={url:result.video,label:result.label,properties:{
    'resume:position':String(result.offset||0),
    'trigger:end':'content:request:interaction:libraryEnded',
    'button:next:icon':'settings',
    'button:next:action':'[player:pause|content:request:interaction:libraryQuality]',
    'trigger:back':'player:execute_pause:content:request:interaction:libraryCurrent',
    'button:content:action':'player:execute_pause:content:request:interaction:libraryCurrent',
    'button:content:icon':'list'
   }};
   return{action:'video:resolve:request:interaction:libraryVideo'};
  })};
 }
 if(d.cmd==='tvTeamSource'){
  if(d.source==='tvTeam'&&!tvTeam)return{action:'content:request:interaction:tvTeamUrl'};
  if(!['tvTeam','iedem'].includes(d.source))return null;
  if(source!==d.source)activate(d.source);
  return{action:'[quiet|content:request:interaction:home]'};
 }
 if(['tvTeamChar','tvTeamErase','tvTeamClear','tvTeamCase','tvTeamSave'].includes(d.cmd)){
  if(!adminAllowed())return{action:'content:data',data:pinScreen()};
  if(d.cmd==='tvTeamSave')return{tvTeamSave:true};
  if(d.cmd==='tvTeamChar'&&typeof d.value==='string'&&d.value.length===1&&tvTeamChars().includes(d.value)&&draft.length<4096)draft+=d.value;
  if(d.cmd==='tvTeamErase')draft=draft.slice(0,-1);
  if(d.cmd==='tvTeamClear')draft='';
  if(d.cmd==='tvTeamCase')caps=!caps;
  return{action:'content:data',data:tvTeamKeyboard()};
 }
 if(d.cmd==='playCurrent')return{action:playAction('current')};if(d.cmd==='playRow'&&Number.isInteger(Number(d.index)))return{action:fullscreenAction('row_'+Number(d.index))};if(d.cmd==='openArchive')return{action:'content:request:interaction:archive'};if(d.cmd==='playArchive'&&Number.isFinite(Number(d.seconds)))return{action:'video:resolve:request:interaction:archive_'+Math.max(60,Math.min(345600,Number(d.seconds)))};
 if(['dateDigit','dateErase','saveSubscriptionDate','clearSubscription','checkSubscription'].includes(d.cmd)&&!adminAllowed())return{action:'content:data',data:pinScreen()};
 if(d.cmd==='checkSubscription')return{subscriptionCheck:true};
 if(d.cmd==='dateDigit'||d.cmd==='dateErase'){if(d.cmd==='dateDigit'&&/^\d$/.test(d.value)&&dateDraft.length<8)dateDraft+=d.value;else if(d.cmd==='dateErase')dateDraft=dateDraft.slice(0,-1);subscriptionNotice='';dateScreen(true);return redraw('field');}
 if(d.cmd==='saveSubscriptionDate'){const value=dateDraft.slice(4)+'-'+dateDraft.slice(2,4)+'-'+dateDraft.slice(0,2);if(!validDate(value)){subscriptionNotice='Введите существующую дату: 8 цифр ДДММГГГГ.';return{action:'content:data',data:dateScreen()};}const next={expiresOn:value,source:'manual'};storage.setItem('vio.direct.subscription',JSON.stringify(next));subscription=next;subscriptionNotice='Дата сохранена вручную.';notice=subscriptionNotice;return{action:'content:data',data:subscriptionScreen()};}
 if(d.cmd==='clearSubscription'){storage.removeItem('vio.direct.subscription');subscription=null;subscriptionNotice='Дата удалена.';notice=subscriptionNotice;return{action:'content:data',data:subscriptionScreen()};}
 if(d.cmd==='fontSize'&&['normal','medium','large'].includes(d.value)){prefs.fontSize=d.value;prefs.large=d.value!=='normal';save();return{action:'content:data',data:appearance()};}
 if(d.cmd==='nativeFallback'&&d.id===previewTestId)return{action:'[quiet|content:data]',data:form('Тест малого окна не запустился','Тестовый HTTPS-поток не открылся. Рабочий режим и ключ не изменены.',[{label:'Вернуться к каналам',action:'content:request:interaction:home'}],String(d.reason||'Нет ответа от тестового плеера').replace(/https?:\/\/\S+/g,'[адрес скрыт]').slice(0,140))};
 if(d.cmd==='qualityStatus'){const width=Number(d.width),height=Number(d.height),variants=Number(d.variants),speed=Number(d.bandwidth),size=Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&width<=16384&&height<=16384?width+'×'+height:'определяется';qualityStatus=d.mode==='adaptive'?(variants>1?'Авто: '+size:variants===1?'Источник: '+size+' · один вариант':'Авто · варианты определяются'):'Авто устройства: '+size;if(d.mode==='adaptive'&&Number.isFinite(speed)&&speed>0&&speed<1e10)qualityStatus+=' · ≈'+(speed/1e6).toFixed(1)+' Мбит/с';return null;}

 if(d.cmd==='uiFocus'&&['Подключение VIO','Токен или ссылка TV.Team','Ссылка медиатеки','Ключ доступа iEdem','Сервер iEdem','Настройка с телефона','Удалить ключ?','Подписка iEdem','Дата окончания подписки'].includes(d.view)&&!adminAllowed())return{action:'content:data',data:pinScreen()};
 if(d.cmd==='lockAdmin'){adminUntil=0;pair=null;afterAdmin='admin';pinDraft='';pinNotice='';return{action:'content:request:interaction:home'};}
 if(['char','erase','clearDraft','showKey','caps','saveKey','forget'].includes(d.cmd)&&!adminAllowed())return{action:'content:data',data:pinScreen()};
 if(d.cmd==='pinDigit'||d.cmd==='pinErase'){if(d.cmd==='pinDigit'&&/^\d$/.test(d.value)&&pinDraft.length<8)pinDraft+=d.value;else if(d.cmd==='pinErase')pinDraft=pinDraft.slice(0,-1);const focus=uiFocus;pinNotice='';pinScreen(true);uiFocus=focus;return redraw('field');}
 if(d.cmd==='pinSubmit')return{adminPin:pinDraft};


 if(d.cmd==='newPairing'){if(!adminAllowed())return{action:'content:data',data:pinScreen()};pair=newPairing(random);return{action:'content:data',data:phoneScreen()};}
if(d.cmd==='liveStep'){
 const next=adjacentChannel(listWindow(),d.delta<0?-1:1);
 return next&&canPlay()&&next.id!==playing?.id?{action:autoTune('surface_'+next.id)}:null;
}
if(d.cmd==='ok'){if(column==='categories')return applyEntry(entries()[catCursor]);if(!listWindow(false).list.length){column='categories';catCursor=Math.max(0,entries().findIndex(e=>e.id===appliedEntry()));return listUpdate(false);}return{action:fullscreenAction('current')};}
if(d.cmd==='column'){const to=d.to||(d.delta<0?'categories':'channels');if(to==='categories'){if(column!=='categories'){column='categories';catCursor=Math.max(0,entries().findIndex(e=>e.id===appliedEntry()));}return deferRender?{render:()=>listUpdate(false,'',false,false)}:listUpdate(false);}if(column==='categories')return applyEntry(entries()[catCursor]);return null;}
if(d.cmd==='listStep'&&!d.categoryList&&column==='categories'){const list=entries();catCursor=(catCursor+(d.delta<0?-1:1)+list.length)%list.length;return deferRender?{render:()=>listUpdate(false,'',false,false)}:listUpdate(false);}
if(d.cmd==='digit'&&/^\d$/.test(d.value)){
 column='channels';
 const now=Date.now(),scope=JSON.stringify([source,category,onlyFavorites,onlyRecent]);
 dialDigits=(scope!==dialScope||now-dialAt>2000||dialDigits.length>=5?'':dialDigits)+d.value;
 dialAt=now;dialScope=scope;
 const w=listWindow(false),channel=w.list[Number(dialDigits)-1];
 if(!channel)return null;
 selected=channel.id;prefs.last=selected;saveLast();
 const changed=listWindow(false).start!==w.start;
 return deferRender?{render:()=>listUpdate(false,'',changed,false)}:listUpdate(false,'',changed);
}
if(['listStep','listPick','listNav','categoryAt'].includes(d.cmd)){const cats=!!d.categoryList||d.cmd==='categoryAt',w=listWindow(cats);if(d.cmd==='listNav')return deferRender?{render:()=>listUpdate(cats,d.id,false,false)}:listUpdate(cats,d.id);const at=d.current?w.at:d.cmd==='listStep'?Math.max(0,Math.min(w.list.length-1,w.at+(d.delta<0?-1:1))):w.start+Number(d.index);const c=w.list[at];if(!c||d.cmd==='listStep'&&at===w.at)return null;if(d.cmd==='categoryAt'){category=c.value||'';onlyFavorites=false;selected='';return {...refresh,before:stopHiddenStream()};}if(cats)categoryCursor=c.id;else{selected=c.id;prefs.last=selected;saveLast();}const windowChanged=listWindow(cats).start!==w.start;return deferRender?{render:()=>listUpdate(cats,'',false,false)}:listUpdate(cats,'',windowChanged);}
 if(d.cmd==='volume'||d.cmd==='mute'){if(d.cmd==='volume'){prefs.volume=Math.max(0,Math.min(100,prefs.volume+(d.delta<0?-10:10)));prefs.muted=false;}else prefs.muted=!prefs.muted;save();return{action:'[volume:set:'+prefs.volume+'|volume:'+(prefs.muted?'mute':'unmute')+'|volume:hide|content:data]',data:audio()};}if(d.cmd==='uiFocus'){if(d.view&&uiViews.has(d.view))ui=uiViews.get(d.view);uiFocus=d.id;return redraw();}if(d.cmd==='char'&&(keyboardMode==='server'?/^[a-z0-9.-]$/.test(d.value):/^[A-Za-z0-9_-]$/.test(d.value))&&draft.length<(keyboardMode==='server'?253:256))draft+=d.value;else if(d.cmd==='erase')draft=draft.slice(0,-1);else if(d.cmd==='clearDraft'){draft='';notice='';}else if(d.cmd==='showKey'){showDraft=!showDraft;return{action:'content:data',data:keyboard()};}else if(d.cmd==='caps'){caps=!caps;return{action:'content:data',data:keyboard()};}else if(d.cmd==='saveServer'){const host=draft.trim().toLowerCase().replace(/^https?:\/\//,'').replace(/\/.*$/,'');if(host&&!validHost(host)){notice='Адрес выглядит неверно. Нужен вид abc123.example.com';return{action:'content:data',data:keyboard()};}try{if(host)storage.setItem('vio.direct.server',host);else storage.removeItem('vio.direct.server');server=host;draft='';}catch{notice='Не удалось сохранить адрес на устройстве.';return{action:'content:data',data:keyboard()};}notice=host?'Сервер сохранён: '+host:'Используется сервер из шаблона.';return{action:'content:request:interaction:admin'};}else if(d.cmd==='saveKey'){if(!valid(draft)){notice='Нужен ключ от 8 до 256 символов: буквы, цифры, _ или -.';return{action:'content:data',data:keyboard()};}try{storage.setItem('vio.direct.key',draft);if(key!==draft){storage.removeItem('vio.direct.subscription');subscription=null;subscriptionNotice='';}key=draft;draft='';}catch{notice='Не удалось сохранить ключ на устройстве.';return{action:'content:data',data:keyboard()};}notice='Ключ сохранён. Доступ к провайдеру ещё не проверен.';return{action:'content:request:interaction:admin'};}else if(d.cmd==='forget'){storage.removeItem('vio.direct.key');storage.removeItem('vio.direct.subscription');subscription=null;subscriptionNotice='';key='';if(source!=='tvTeam')resetGuide();draft='';notice='Ключ удалён.';return{action:'[quiet|content:request:interaction:admin]'};}else if(d.cmd==='nativeFallback'){prefs.playerError=String(d.reason||'Не удалось продолжить поток в VIO.').replace(/https?:\/\/\S+/g,'[адрес скрыт]').slice(0,140);if(d.id&&catalogRows.some(c=>c.id===d.id))selected=d.id;save();return{action:'[quiet|content:data]',data:playerFailure()};}else if(d.cmd==='selected'){selected=d.id;prefs.last=selected;save();return null;}else if(d.cmd==='favorite'){if(!selected){notice='Сначала выберите канал в списке.';return{action:'content:data',data:settings()};}const i=prefs.favorites.indexOf(selected);if(i<0)prefs.favorites.push(selected);else prefs.favorites.splice(i,1);save();notice=i<0?'Канал добавлен в избранное.':'Канал удалён из избранного.';return{action:'content:data',data:settings()};}else if(d.cmd==='category'){category=d.value||'';onlyFavorites=false;selected='';return refresh;}else if(d.cmd==='toggle'&&['large','fallback','resume'].includes(d.key)){if(d.key==='fallback'&&!prefs.fallback)return{action:'content:data',data:playerFailure(true)};prefs[d.key]=!prefs[d.key];if(d.key==='large'&&!prefs.large)prefs.fontSize='normal';if(d.key==='fallback')prefs.playerError='';save();return{action:'content:data',data:d.key==='large'?appearance():settings()};}else return null;
 keyboard(true);return redraw('field');}
 function authorizeAdmin(pin){if(Date.now()<pinBlockedUntil){pinNotice='Слишком много попыток. Подождите 30 секунд.';return false;}const finish=ok=>{pinDraft='';if(ok){adminUntil=Date.now()+600000;pinFailures=0;pinNotice='';}else{pinNotice='Неверный PIN.';if(++pinFailures>=3){pinBlockedUntil=Date.now()+30000;pinFailures=0;pinNotice='Три ошибки. Повторите через 30 секунд.';}}return !!ok;};if(!adminPinConfig&&!options.verifyAdminPin){pin=String(pin);pinDraft='';if(!/^\d{8}$/.test(pin)){pinNotice='Нужно ввести ровно 8 цифр.';return false;}if(!pinSetupFirst){pinSetupFirst=pin;pinNotice='Повторите новый PIN для подтверждения.';return false;}if(pin!==pinSetupFirst){pinSetupFirst='';pinNotice='PIN не совпал. Введите новый код заново.';return false;}pinSetupFirst='';return createAdminPinConfig(pin).then(config=>{storage.setItem('vio.direct.adminPin',JSON.stringify(config));adminPinConfig=config;return finish(true);}).catch(()=>{pinNotice='Не удалось сохранить PIN. Повторите ввод.';pinDraft='';return false;});}const result=options.verifyAdminPin?options.verifyAdminPin(String(pin)):verifyAdminPin(String(pin),adminPinConfig);return result&&typeof result.then==='function'?result.then(finish):finish(result);}
 return{request,commit,watch,observeLibrary:library.observe,translate:tr,pairing:activePairing,importSetup,authorizeAdmin,refreshSubscription,saveTvTeam,tickGuide,tickArchive,flush(){if(saveTimer){clearTimeout(saveTimer);saveTimer=null;save();}}};
}


