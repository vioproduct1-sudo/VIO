import {relayUrl} from './relay-config.mjs';
import {readFragment,encryptSetup,normalizeSetup} from './pairing.mjs';
import {parsePlaylist,channelIds} from './playlist.mjs';
import {downloadTvTeam,MAX_PLAYLIST_BYTES,parseTvTeamPlaylist,tvTeamAccess,tvTeamPayload} from './tv-team.mjs';
import {translate,validLanguage} from './language.mjs';
import {portalSetting} from './library.mjs';
const $=id=>document.getElementById(id),pair=readFragment(location.hash),random=a=>crypto.getRandomValues(a);
const requestedLanguage=new URLSearchParams(location.hash.slice(1)).get('lang');
const language=validLanguage(requestedLanguage)?requestedLanguage:'en';
const tr=(text,...args)=>translate(language,text,...args);
document.documentElement.lang=language;
document.title=tr(document.title);
const walker=document.createTreeWalker(document.querySelector('main'),NodeFilter.SHOW_TEXT);
while(walker.nextNode()){
 const node=walker.currentNode,source=node.nodeValue.trim();
 if(source)node.nodeValue=node.nodeValue.replace(source,()=>tr(source));
}
document.querySelectorAll('[placeholder]').forEach(input=>{input.placeholder=tr(input.placeholder);});
let playlist=null;
function status(text,cls){const s=$('status');s.textContent=tr(text);s.className=cls||'';}
function portalStatus(text,cls=''){const s=$('portalStatus');s.textContent=tr(text);s.className='hint '+cls;}
function showPortalText(visible){
 $('portal').type=visible?'text':'password';
 $('showPortal').textContent=tr(visible?'Скрыть ссылку':'Показать ссылку');
 $('showPortal').setAttribute('aria-pressed',String(visible));
}
async function pastePortal(){
 let copied='';
 try{copied=(await navigator.clipboard.readText()).trim();}
 catch{
  portalStatus('Нажмите «Показать ссылку», затем удерживайте поле и выберите «Вставить».');
  return;
 }
 if(!copied){portalStatus('Сначала скопируйте ссылку в кабинете медиатеки.','err');return;}
 try{$('portal').value=portalSetting(copied);}
 catch(e){portalStatus(e.message,'err');return;}
 showPortalText(false);
 portalStatus('Ссылка вставлена. Нажмите «Отправить на телевизор».','ok');
}
function showParsed(text){const out=$('parsed');if(!text.trim()){playlist=null;out.className='hint';out.textContent=tr('Можно пропустить: тогда останется список каналов VIO по умолчанию.');return;}
 try{playlist=parsePlaylist(text);out.className='hint ok';out.textContent=tr('Найдено каналов: {0}',playlist.channels.length)+(playlist.skipped?tr(' (пропущено строк: {0})',playlist.skipped):'')+tr(' · сервер {0}',playlist.host);if(!$('key').value)$('key').value=playlist.key;if(!$('server').value)$('server').value=playlist.host;}
 catch(e){playlist=null;out.className='hint err';out.textContent=tr(e.message);}}
if(!pair){$('noCode').hidden=false;}else{
 $('form').hidden=false;
 $('pastePortal').addEventListener('click',pastePortal);
 $('showPortal').addEventListener('click',()=>showPortalText($('portal').type==='password'));
 $('portal').addEventListener('input',()=>portalStatus(''));
 if(!relayUrl)status('Посредник VIO ещё не настроен. Отправка пока недоступна.','err');
 $('file').addEventListener('change',()=>{const f=$('file').files[0];if(!f)return;if(f.size>8*1024*1024){showParsed('');status('Файл слишком большой','err');return;}const r=new FileReader();r.onload=()=>{$('paste').value='';showParsed(String(r.result));};r.readAsText(f);});
 $('paste').addEventListener('input',()=>showParsed($('paste').value));
 $('form').addEventListener('submit',async ev=>{ev.preventDefault();if(!relayUrl){status('Посредник VIO ещё не настроен.','err');return;}
  let portal=$('portal').value.trim();
  try{if(portal)portal=portalSetting(portal);}
  catch(e){portalStatus(e.message,'err');$('portal').focus();return;}
  portalStatus('');
  const btn=$('send');btn.disabled=true;status('Шифрую и отправляю…');
  const base={kind:'vio-setup',v:1,key:$('key').value.trim(),server:$('server').value.trim().toLowerCase().replace(/^https?:\/\//,'').replace(/\/.*$/,''),portal};
  const withChannels=playlist?channelIds(crypto.subtle,playlist.channels).then(ids=>({...base,channels:playlist.channels.map((c,i)=>[ids[i],c.name,c.category,c.epgId,c.streamPath])})):Promise.resolve(base);
  withChannels.then(async payload=>{
   const input=$('tvTeamUrl').value.trim(),url=tvTeamAccess(input),file=$('tvTeamFile').files[0];
   if(input&&!url)throw Error('Введите токен или полную ссылку TV.Team');
   if(file){if(file.size>MAX_PLAYLIST_BYTES)throw Error('Файл TV.Team слишком большой');payload.tvTeam=tvTeamPayload(parseTvTeamPlaylist(await file.text(),url));}
   else if(url){try{payload.tvTeam=tvTeamPayload(await downloadTvTeam(url));}catch{throw Error('Не удалось прочитать ссылку. Скачайте M3U в кабинете TV.Team и прикрепите файл.');}}
   normalizeSetup(payload);
   const encrypted=await encryptSetup(crypto.subtle,random,pair.key,payload);
   if(encrypted.length>4*1024*1024)throw Error('Плейлист слишком большой для передачи на телевизор');
   return encrypted;
  })
   .then(body=>fetch(relayUrl.replace(/\/$/,'')+'/box/'+pair.id,{method:'PUT',body,headers:{'Content-Type':'text/plain'}}))
   .then(r=>{if(r.status===201){status('Готово. Посмотрите на телевизор — настройки применятся в течение нескольких секунд.','ok big');$('form').querySelectorAll('input,textarea').forEach(i=>{i.value='';});showPortalText(false);playlist=null;}else if(r.status===409)throw Error('Этот QR-код уже использован. Покажите на телевизоре новый код.');else throw Error(tr('Посредник ответил ошибкой {0}. Попробуйте ещё раз.',r.status));})
   .catch(e=>status(e.message||'Не удалось отправить','err')).then(()=>{btn.disabled=false;});});
}
history.replaceState(null,'',location.pathname);
