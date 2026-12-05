import './compat.mjs';
import catalog from './catalog.mjs';
import {createRenderQueue} from './render-queue.mjs';
import {connectionErrorPage} from './ui.mjs';
import {createDirect} from './core.mjs';
import {relayUrl} from './relay-config.mjs';
import {decryptSetup} from './pairing.mjs';
import {storedCatalog} from './stored-catalog.mjs';
const encodeSvg=svg=>'data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(svg)));
const base=location.href.slice(0,location.href.lastIndexOf('/'));let controller=null,error=false,make=()=>{};const pending=[];
function respond(id,callback){if(controller){if(!id.startsWith('stream_'))renderQueue.clear();try{callback(controller.request(id));}catch{callback(connectionErrorPage(encodeSvg));}}else if(error)callback(connectionErrorPage(encodeSvg));else pending.push({id,callback});}
const renderQueue=createRenderQueue({schedule:f=>setTimeout(f,40),cancel:clearTimeout,execute:(action,data)=>TVXInteractionPlugin.executeAction(action,data),preload:(urls,done)=>{if(!urls.length)return done(true);let left=urls.length,failed=false;for(const url of urls){const img=new Image();img.onload=()=>{if(!--left)done(!failed);};img.onerror=()=>{failed=true;if(!--left)done(false);};img.src=url;}}});
addEventListener('pagehide',()=>{try{controller&&controller.flush();}catch{}});
function Handler(){this.init=()=>{};this.ready=()=>{};this.handleRequest=(id,data,callback)=>respond(id,callback);this.handleData=message=>{if(!controller)return;try{const r=controller.commit(message&&message.data,true);if(r){if(r.subscriptionCheck){renderQueue.clear();Promise.resolve(controller.refreshSubscription()).then(()=>TVXInteractionPlugin.executeAction('content:data',controller.request('subscription'))).catch(()=>TVXInteractionPlugin.executeAction('content:request:interaction:storageError'));return;}if(r.adminPin!==undefined){renderQueue.clear();Promise.resolve(controller.authorizeAdmin(r.adminPin)).then(ok=>TVXInteractionPlugin.executeAction('content:data',controller.request(ok?'admin':'adminLogin'))).catch(()=>TVXInteractionPlugin.executeAction('content:request:interaction:adminLogin'));return;}if(r.render)renderQueue.enqueue(r);else{renderQueue.clear();if(r.before)for(const e of r.before.effects||[r.before])TVXInteractionPlugin.executeAction(e.action,e.data);for(const effect of r.effects||[r])TVXInteractionPlugin.executeAction(effect.action,effect.data);}}}catch{TVXInteractionPlugin.executeAction('content:request:interaction:storageError');}};}
TVXPluginTools.onReady(()=>{try{const agent=typeof navigator==='object'&&navigator?navigator.userAgent||'':'',query=typeof location==='object'&&location?location.search||'':'';const philips=/(?:^|[?&])native=1(?:&|$)/.test(query)||/Philips|NetTV|TPM\d|SmartTV/i.test(agent);make=()=>{controller=createDirect(storedCatalog(localStorage,catalog),base,localStorage,encodeSvg,{preferPip:!philips,preferNative:philips,deferLastSave:true});};make();}catch{error=true;}TVXInteractionPlugin.setupHandler(new Handler());TVXInteractionPlugin.init();pending.splice(0).forEach(p=>respond(p.id,p.callback));
// Live watchdog for the native MSX player: it has no reconnect of its own.
const watchdog=setInterval(()=>{if(!controller)return;try{TVXInteractionPlugin.requestData('video',data=>{try{const action=controller.watch(data,Date.now());if(action)TVXInteractionPlugin.executeAction(action);}catch{}});}catch{}},10000);if(watchdog&&typeof watchdog.unref==='function')watchdog.unref();
// Phone setup: while the QR screen is active, ask the relay for the encrypted package.
let polling=false;const poller=setInterval(()=>{const pair=controller&&controller.pairing();if(!pair||!relayUrl||polling)return;polling=true;
 fetch(relayUrl.replace(/\/$/,'')+'/box/'+pair.id,{cache:'no-store'}).then(r=>r.status===200?r.text():null).then(body=>{if(!body)return;const subtle=typeof crypto==='object'&&crypto&&crypto.subtle;
  const done=r=>{if(r.catalogChanged)make();renderQueue.clear();TVXInteractionPlugin.executeAction('content:request:interaction:setupDone');};
  if(!subtle){done(controller.importSetup(null,'Этот телевизор не поддерживает расшифровку. Введите ключ пультом.'));return;}
  return decryptSetup(subtle,pair.key,body).then(payload=>done(controller.importSetup(payload)),()=>done(controller.importSetup(null,'Не удалось расшифровать данные. Покажите новый QR-код и отправьте ещё раз.')));
 }).catch(()=>{}).then(()=>{polling=false;});},3000);if(poller&&typeof poller.unref==='function')poller.unref();});
