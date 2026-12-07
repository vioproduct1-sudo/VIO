import './compat.mjs';
import catalog from './catalog.mjs';
import {createRenderQueue} from './render-queue.mjs';
import {connectionErrorPage} from './ui.mjs';
import {createDirect} from './core.mjs';
import {relayUrl} from './relay-config.mjs';
import {decryptSetup} from './pairing.mjs';
import {translate} from './language.mjs';
const encodeSvg=svg=>'data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(svg)));
const base=location.href.slice(0,location.href.lastIndexOf('/'));let controller=null,error=false,make=()=>{};const pending=[];
const errorPage=()=>connectionErrorPage(encodeSvg,controller?.translate??(text=>translate('en',text)));
function respond(id,callback,captured=false){
 if(!controller){if(error)callback(errorPage());else pending.push({id,callback});return;}
 if(!captured&&(id==='libraryCurrent'||id==='libraryQuality')){
  let replied=false;
  const receive=payload=>{
   if(replied)return;
   replied=true;
   clearTimeout(timeout);
   controller?.observeLibrary(payload?.video||payload);
   respond(id,callback,true);
  };
  const timeout=setTimeout(receive,350);
  try{TVXInteractionPlugin.requestData('video',receive);}catch{receive();}
  return;
 }
 if(!id.startsWith('stream_'))renderQueue.clear();
 try{
  const result=controller.request(id);
  if(result&&typeof result.then==='function')result.then(callback,()=>callback(errorPage()));
  else callback(result);
  if(id==='guide'||id==='guideLive')refreshGuide();
  if(id==='archive'||id==='archiveGuide'){
   const active=controller;
   active.tickArchive().then(result=>{if(active===controller&&result)execute(result);}).catch(()=>{});
  }
 }catch{callback(errorPage());}
}
const renderQueue=createRenderQueue({schedule:f=>setTimeout(f,32),cancel:clearTimeout,execute:(action,data)=>TVXInteractionPlugin.executeAction(action,data),preload:(urls,done)=>{if(!urls.length)return done(true);let left=urls.length,failed=false;for(const url of urls){const img=new Image();img.onload=()=>{if(!--left)done(!failed);};img.onerror=()=>{failed=true;if(!--left)done(false);};img.src=url;}}});
addEventListener('pagehide',()=>{try{controller&&controller.flush();}catch{}});
let savingPlaylist=false;
function execute(result){
 if(!result)return;
 if(result.render){renderQueue.enqueue(result);return;}
 renderQueue.clear();
 if(result.before)for(const effect of result.before.effects||[result.before])TVXInteractionPlugin.executeAction(effect.action,effect.data);
 for(const effect of result.effects||[result])TVXInteractionPlugin.executeAction(effect.action,effect.data);
}
const failure=()=>TVXInteractionPlugin.executeAction('content:request:interaction:storageError');
function Handler(){
 this.init=()=>{};
 this.ready=()=>{};
 this.handleRequest=(id,data,callback)=>respond(id,callback);
 this.handleData=message=>{
  if(!controller)return;
  try{
   const active=controller,result=active.commit(message&&message.data,true);
   if(!result)return;
   if(result.tvTeamSave){
    if(savingPlaylist)return;
    savingPlaylist=true;
    renderQueue.clear();
    active.saveTvTeam().then(next=>{if(active===controller)execute(next);}).catch(failure).finally(()=>{savingPlaylist=false;});
   }else if(result.async){
    renderQueue.clear();
    result.async.then(next=>{if(active===controller)execute(next);}).catch(failure);
   }else if(result.subscriptionCheck){
    renderQueue.clear();
    Promise.resolve(active.refreshSubscription()).then(()=>execute({action:'content:data',data:active.request('subscription')})).catch(failure);
   }else if(result.adminPin!==undefined){
    renderQueue.clear();
    Promise.resolve(active.authorizeAdmin(result.adminPin)).then(ok=>execute({action:'content:data',data:active.request(ok?'adminAuthorized':'adminLogin')}))
     .catch(()=>TVXInteractionPlugin.executeAction('content:request:interaction:adminLogin'));
   }else execute(result);
  }catch{failure();}
 };
}
TVXPluginTools.onReady(()=>{try{const agent=typeof navigator==='object'&&navigator?navigator.userAgent||'':'',query=typeof location==='object'&&location?location.search||'':'';const philips=/(?:^|[?&])native=1(?:&|$)/.test(query)||/Philips|NetTV|TPM\d|SmartTV/i.test(agent);make=()=>{controller=createDirect(catalog,base,localStorage,encodeSvg,{preferPip:!philips,preferNative:philips,deferLastSave:true,offerLanguageChoice:true});};make();}catch{error=true;}TVXInteractionPlugin.setupHandler(new Handler());TVXInteractionPlugin.init();pending.splice(0).forEach(p=>respond(p.id,p.callback));
// Live watchdog for the native MSX player: it has no reconnect of its own.
const watchdog=setInterval(()=>{if(!controller)return;try{TVXInteractionPlugin.requestData('video',data=>{try{const action=controller.watch(data,Date.now());if(action)TVXInteractionPlugin.executeAction(action);}catch{}});}catch{}},5000);if(watchdog&&typeof watchdog.unref==='function')watchdog.unref();
let guideBusy=false;
function refreshGuide(){
 if(!controller||guideBusy)return;
 guideBusy=true;
 const active=controller;
 active.tickGuide().then(result=>{if(active===controller&&result)execute(result);}).catch(()=>{}).finally(()=>{guideBusy=false;});
}
setTimeout(refreshGuide,1000);
const guideTimer=setInterval(refreshGuide,30000);if(guideTimer&&typeof guideTimer.unref==='function')guideTimer.unref();
// Phone setup: while the QR screen is active, ask the relay for the encrypted package.
let polling=false;const poller=setInterval(()=>{const pair=controller&&controller.pairing();if(!pair||!relayUrl||polling)return;polling=true;
 fetch(relayUrl.replace(/\/$/,'')+'/box/'+pair.id,{cache:'no-store'}).then(r=>r.status===200?r.text():null).then(body=>{if(!body)return;const subtle=typeof crypto==='object'&&crypto&&crypto.subtle;
  const done=r=>{if(r.catalogChanged){controller.flush();make();}renderQueue.clear();TVXInteractionPlugin.executeAction('[quiet|content:request:interaction:setupDone]');};
  if(!subtle){done(controller.importSetup(null,'Этот телевизор не поддерживает расшифровку. Введите ключ пультом.'));return;}
  return decryptSetup(subtle,pair.key,body).then(payload=>done(controller.importSetup(payload)),()=>done(controller.importSetup(null,'Не удалось расшифровать данные. Покажите новый QR-код и отправьте ещё раз.')));
 }).catch(()=>{}).then(()=>{polling=false;});},3000);if(poller&&typeof poller.unref==='function')poller.unref();});
