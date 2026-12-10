import {test} from 'node:test';import assert from 'node:assert/strict';import {webcrypto} from 'node:crypto';
import {newPairing,setupUrl,readFragment,encryptSetup,decryptSetup,normalizeSetup,qrSvg} from '../direct/pairing.mjs';
import {parsePortal} from '../direct/library.mjs';

test('phone setup accepts URL-escaped portal delimiters and preserves the key and endpoint',()=>{
 const endpoint='https://portal.example/api/archive%2Fseason%20one/';
 const key='Synthetic%2BKey';
 const expected='portal::[key:'+key+']'+endpoint;
 for(const prefix of ['portal::%5Bkey:', 'portal%3A%3A%5bkey%3a', 'portal::[key:']){
  const copied=' '+prefix+key+'%5D'+endpoint+' ';
  assert.equal(normalizeSetup({kind:'vio-setup',v:1,portal:copied}).portal,expected);
  assert.deepEqual(parsePortal(copied),{key,endpoint});
 }
 for(const escape of ['\\','%5C']){
  const copied='portal::%5Bkey:'+key+'%5D'+endpoint.replace(':',escape+':');
  assert.equal(normalizeSetup({kind:'vio-setup',v:1,portal:copied}).portal,expected);
 }
 assert.equal(normalizeSetup({kind:'vio-setup',v:1,portal:expected}).portal,expected);
 assert.throws(()=>normalizeSetup({kind:'vio-setup',v:1,portal:'portal::%5Bkey:SyntheticKey%5D'}));
});
import {parsePlaylist,channelIds} from '../direct/playlist.mjs';import {storedCatalog} from '../direct/stored-catalog.mjs';
import {createDirect} from '../direct/core.mjs';import {SaxesParser} from 'saxes';
const subtle=webcrypto.subtle,random=a=>webcrypto.getRandomValues(a);
const m3u='#EXTM3U\n#EXTINF:0 tvg-id="6379",Первый канал\n#EXTGRP:Общие\nhttp://ABC123.mylist.example/iptv/OWNERKEY99/19241/index.m3u8\n#EXTINF:0 tvg-rec="3",Кино 1\n#EXTGRP:Кино\nhttp://abc123.mylist.example/iptv/OWNERKEY99/555/index.m3u8\n#EXTINF:0,Сторонний\nhttps://other.example/live.m3u8\n';
test('playlist parsing keeps host, key and stream paths and skips foreign links',()=>{const p=parsePlaylist(m3u);assert.equal(p.host,'abc123.mylist.example');assert.equal(p.key,'OWNERKEY99');assert.deepEqual(p.channels.map(c=>c.streamPath),['19241/index.m3u8','555/index.m3u8']);assert.equal(p.channels[1].category,'Кино');assert.equal(p.skipped,1);assert.throws(()=>parsePlaylist('hello'),/M3U/);});
test('QR fragment round-trips and the payload decrypts only with the right key',async()=>{const pair=newPairing(random);const url=setupUrl('https://vio.example/VIO/',pair);assert(url.startsWith('https://vio.example/VIO/setup.html#i='));assert.deepEqual(readFragment(url.slice(url.indexOf('#'))),{id:pair.id,key:pair.key});const body=await encryptSetup(subtle,random,pair.key,{kind:'vio-setup',v:1,key:'OWNERKEY99'});assert(!body.includes('OWNERKEY99'));assert.equal((await decryptSetup(subtle,pair.key,body)).key,'OWNERKEY99');const other=newPairing(random);await assert.rejects(decryptSetup(subtle,other.key,body));});
test('QR code renders as valid SVG',()=>{new SaxesParser().write('<svg xmlns="http://www.w3.org/2000/svg">'+qrSvg('https://vio.example/VIO/setup.html#i=AAAAAAAAAAAAAAAAAAAAAA&k=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',0,0,300)+'</svg>').close();});
test('setup validation refuses broken or hostile data',()=>{assert.throws(()=>normalizeSetup({kind:'x',v:1}));assert.throws(()=>normalizeSetup({kind:'vio-setup',v:1,key:'bad key!'}));assert.throws(()=>normalizeSetup({kind:'vio-setup',v:1,server:'evil.example/../x'}));assert.throws(()=>normalizeSetup({kind:'vio-setup',v:1,server:'a.example',channels:[['abcdef12','x','y','','../../etc']]}));assert.throws(()=>normalizeSetup({kind:'vio-setup',v:1,channels:[['abcdef12','x','y','','1/index.m3u8']]}),/сервер/);assert.throws(()=>normalizeSetup({kind:'vio-setup',v:1}),/Нечего/);});
function tv(values=new Map()){const store={getItem:k=>values.has(k)?values.get(k):null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};const app=createDirect({streamBase:'http://template.example',channels:[{id:'t1',number:1,name:'Шаблон',category:'Общие',streamPath:'1/index.m3u8'}]},'https://vio.example/VIO',store,s=>s,{verifyAdminPin:()=>true,random,relayUrl:'https://relay.example'});app.authorizeAdmin('x');return{app,values,store};}
test('phone setup screen is PIN protected and shows a QR code while waiting',()=>{const values=new Map();const locked=createDirect({streamBase:'http://t.example',channels:[]},'https://vio.example/VIO',{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},s=>s,{verifyAdminPin:()=>false,random,relayUrl:'https://relay.example'});assert(JSON.stringify(locked.request('phoneSetup')).includes('Вход администратора'));assert.equal(locked.pairing(),null);});
test('full phone → TV setup: playlist channels, key and server are applied on the TV',async()=>{const {app,values,store}=tv();const page=app.request('phoneSetup');const image=decodeURIComponent(page.overlay.items[0].image);assert(image.includes('Настройка с телефона'));assert(image.includes('<path d="M'));const pair=app.pairing();assert(pair);
 const p=parsePlaylist(m3u),ids=await channelIds(subtle,p.channels);const payload={kind:'vio-setup',v:1,key:p.key,server:p.host,channels:p.channels.map((c,i)=>[ids[i],c.name,c.category,c.epgId,c.streamPath])};
 const body=await encryptSetup(subtle,random,pair.key,payload);const r=app.importSetup(await decryptSetup(subtle,pair.key,body));assert.equal(r.ok,true);assert.equal(r.catalogChanged,true);assert.equal(app.pairing(),null);assert.equal(values.get('vio.direct.key'),'OWNERKEY99');assert.equal(values.get('vio.direct.server'),'abc123.mylist.example');
 const cat=storedCatalog(store,null);assert.equal(cat.channels.length,2);const fresh=createDirect(cat,'https://vio.example/VIO',store,s=>s);fresh.request('home');assert.equal(fresh.request('stream_current').url,'http://abc123.mylist.example/iptv/OWNERKEY99/19241/index.m3u8');assert(JSON.stringify(fresh.request('setupDone')).includes('каналов: 2'));});
test('a failed package is reported on the TV without changing anything',()=>{const {app,values}=tv(new Map([['vio.direct.key','OLDKEY000']]));app.request('phoneSetup');const r=app.importSetup({kind:'vio-setup',v:1,key:'no spaces allowed'});assert.equal(r.ok,false);assert.equal(values.get('vio.direct.key'),'OLDKEY000');assert(JSON.stringify(app.request('setupDone')).includes('Не удалось применить'));});
test('without a playlist import the bundled template stays',()=>{const fallback={streamBase:'x',channels:[1]};assert.equal(storedCatalog({getItem:()=>null},fallback),fallback);assert.equal(storedCatalog({getItem:k=>k==='vio.direct.catalog'?'{"v":1,"channels":[{"id":"a"}]}':null},fallback),fallback);});
test('without a configured relay the TV explains it instead of showing a dead QR code',()=>{const values=new Map();const app=createDirect({streamBase:'http://t.example',channels:[]},'https://vio.example/VIO',{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},s=>s,{verifyAdminPin:()=>true,random,relayUrl:''});const page=app.request('phoneSetup');assert(decodeURIComponent(page.overlay.items[0].image).includes('Посредник VIO ещё не подключён'));assert(!JSON.stringify(page).includes('Вход администратора'));assert.equal(app.pairing(),null);});
test('one successful PIN opens the requested phone pairing screen',()=>{
 const locked=createDirect({streamBase:'https://provider.example',channels:[]},'https://vio.example/VIO',
  {getItem:()=>null,setItem(){}},svg=>svg,{verifyAdminPin:pin=>pin==='11223344',random,relayUrl:'https://relay.example'});
 assert.match(locked.request('phoneSetup').overlay.items[0].image,/Вход администратора/);
 assert.equal(locked.authorizeAdmin('00000000'),false);
 locked.request('adminLogin');
 assert.equal(locked.authorizeAdmin('11223344'),true);
 assert.match(locked.request('adminAuthorized').overlay.items[0].image,/Телевизор ждёт данные/);
 assert.ok(locked.pairing());
});
