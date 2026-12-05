import {relayUrl} from './relay-config.mjs';
import {readFragment,encryptSetup,normalizeSetup} from './pairing.mjs';
import {parsePlaylist,channelIds} from './playlist.mjs';
const $=id=>document.getElementById(id),pair=readFragment(location.hash),random=a=>crypto.getRandomValues(a);
let playlist=null;
function status(text,cls){const s=$('status');s.textContent=text;s.className=cls||'';}
function showParsed(text){const out=$('parsed');if(!text.trim()){playlist=null;out.className='hint';out.textContent='Можно пропустить: тогда останется список каналов VIO по умолчанию.';return;}
 try{playlist=parsePlaylist(text);out.className='hint ok';out.textContent='Найдено каналов: '+playlist.channels.length+(playlist.skipped?' (пропущено строк: '+playlist.skipped+')':'')+' · сервер '+playlist.host;if(!$('key').value)$('key').value=playlist.key;if(!$('server').value)$('server').value=playlist.host;}
 catch(e){playlist=null;out.className='hint err';out.textContent=e.message;}}
if(!pair){$('noCode').hidden=false;}else{
 $('form').hidden=false;
 if(!relayUrl)status('Посредник VIO ещё не настроен. Отправка пока недоступна.','err');
 $('file').addEventListener('change',()=>{const f=$('file').files[0];if(!f)return;if(f.size>8*1024*1024){showParsed('');status('Файл слишком большой','err');return;}const r=new FileReader();r.onload=()=>{$('paste').value='';showParsed(String(r.result));};r.readAsText(f);});
 $('paste').addEventListener('input',()=>showParsed($('paste').value));
 $('form').addEventListener('submit',ev=>{ev.preventDefault();if(!relayUrl){status('Посредник VIO ещё не настроен.','err');return;}
  const btn=$('send');btn.disabled=true;status('Шифрую и отправляю…');
  const base={kind:'vio-setup',v:1,key:$('key').value.trim(),server:$('server').value.trim().toLowerCase().replace(/^https?:\/\//,'').replace(/\/.*$/,''),portal:$('portal').value.trim()};
  const withChannels=playlist?channelIds(crypto.subtle,playlist.channels).then(ids=>({...base,channels:playlist.channels.map((c,i)=>[ids[i],c.name,c.category,c.epgId,c.streamPath])})):Promise.resolve(base);
  withChannels.then(payload=>{normalizeSetup(payload);return encryptSetup(crypto.subtle,random,pair.key,payload);})
   .then(body=>fetch(relayUrl.replace(/\/$/,'')+'/box/'+pair.id,{method:'PUT',body,headers:{'Content-Type':'text/plain'}}))
   .then(r=>{if(r.status===201){status('Готово. Посмотрите на телевизор — настройки применятся в течение нескольких секунд.','ok big');$('form').querySelectorAll('input,textarea').forEach(i=>{i.value='';});}else if(r.status===409)throw Error('Этот QR-код уже использован. Покажите на телевизоре новый код.');else throw Error('Посредник ответил ошибкой '+r.status+'. Попробуйте ещё раз.');})
   .catch(e=>status(e.message||'Не удалось отправить','err')).then(()=>{btn.disabled=false;});});
}
history.replaceState(null,'',location.pathname);
