import {test} from 'node:test';import assert from 'node:assert/strict';import {createDirect} from '../direct/core.mjs';import {SaxesParser} from 'saxes';
const channels=[['n1','Новости 1','Новости'],['n2','Новости 2','Новости'],['k1','Кино 1','Кино'],['k2','Кино 2','Кино'],['s1','Спорт 1','Спорт']].map(([id,name,category],i)=>({id,name,category,number:i+1,streamPath:id+'/index.m3u8'}));
function setup(){const values=new Map([['vio.direct.key','00123456']]);return createDirect({streamBase:'https://provider.example',channels},'https://vio.example',{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},s=>s);}
const focus=r=>decodeURIComponent((r.effects||[]).find(e=>e.action==='update:content:overlay:listFocus')?.data.image||'');
const base=r=>decodeURIComponent((r.effects||[]).find(e=>e.action==='update:content:overlay:skin')?.data.image||'');
const left=app=>app.commit({cmd:'column',delta:-1}),down=app=>app.commit({cmd:'listStep',delta:1}),up=app=>app.commit({cmd:'listStep',delta:-1}),ok=app=>app.commit({cmd:'ok'});
const current=app=>app.request('stream_current').url;
test('home screen shows categories, channels and details in valid SVG layers',()=>{const app=setup(),p=app.request('home');const layers=p.overlay.items.map(i=>decodeURIComponent(i.image));for(const xml of layers)new SaxesParser().write(xml).close();const all=layers.join('');for(const t of ['★ Избранное','Недавние','Все каналы','Новости','Кино','Спорт','⚙ Настройки','Новости 1','0–9 номер канала'])assert(all.includes(t),t);assert(!all.includes('Администратор'));});
test('left arrow moves focus to categories, down moves inside, OK opens the category',()=>{const app=setup();app.request('home');let r=left(app);assert(focus(r).includes('Раздел: Все каналы'));r=down(app);assert(focus(r).includes('Раздел: Новости'));r=down(app);assert(focus(r).includes('Раздел: Кино'));r=ok(app);assert(base(r).includes('Кино 2'));assert(!base(r).includes('Новости 1'));assert(focus(r).includes('Кино · 1 Кино 1'));assert(current(app).endsWith('/k1/index.m3u8'));assert.equal(ok(app).action,'video:resolve:request:interaction:play_current');});
test('right arrow from categories also opens the highlighted category',()=>{const app=setup();app.request('home');left(app);down(app);down(app);down(app);const r=app.commit({cmd:'column',delta:1});assert(base(r).includes('Спорт 1'));assert(!base(r).includes('Кино 1'));assert(current(app).endsWith('/s1/index.m3u8'));});
test('category column wraps from the first entry to settings, and settings opens on OK',()=>{const app=setup();app.request('home');left(app);up(app);up(app);let r=up(app);assert(focus(r).includes('Раздел: ⚙ Настройки'));assert.equal(ok(app).action,'content:request:interaction:settings');});
test('red key focuses the category column without leaving the screen',()=>{const app=setup(),p=app.request('home'),red=p.pages[0].items.find(i=>i.id==='categories');assert.equal(red.key,'red|channel_list');const r=app.commit(red.data);assert(focus(r).includes('Раздел:'));});
test('watched channels appear in Недавние, newest first',()=>{const app=setup();app.request('home');app.commit({cmd:'digit',value:'3'});app.request('play_current');app.commit({cmd:'digit',value:'5'});app.request('play_current');left(app);down(app);up(app);let r=up(app);assert(focus(r).includes('Раздел: Недавние'));r=ok(app);const b=base(r);assert(b.indexOf('Спорт 1')<b.indexOf('Кино 1'));assert(!b.includes('Новости 1'));});
test('empty favorites keep the remote usable: OK goes back to the category column',()=>{const app=setup(),p=app.request('favorites');assert(p.pages[0].items.find(i=>i.id==='nav_anchor').focus);const r=ok(app);assert(focus(r).includes('Раздел: ★ Избранное'));});
test('digits always return focus to the channel column',()=>{const app=setup();app.request('home');left(app);const r=app.commit({cmd:'digit',value:'2'});assert(focus(r).includes('2 Новости 2'));assert(!focus(r).includes('Раздел:'));});

test('category numbers start at one and remote digits select a position in that category',()=>{
 const app=setup();
 app.commit({cmd:'category',value:'Кино'});
 const page=app.request('home');
 assert.match(decodeURIComponent(page.overlay.items.find(item=>item.id==='listFocus').image),/Кино · 1 Кино 1/);
 assert.match(focus(app.commit({cmd:'digit',value:'2'})),/Кино · 2 Кино 2/);
 assert.match(app.request('stream_current').url,/\/k2\/index\.m3u8$/);
 assert.equal(app.commit({cmd:'digit',value:'5'}),null);
 assert.match(app.request('stream_current').url,/\/k2\/index\.m3u8$/);
 app.commit({cmd:'category',value:'Спорт'});
 assert.match(focus(app.commit({cmd:'digit',value:'1'})),/Спорт · 1 Спорт 1/);
});
test('PiP player uses the right-hand window of the three-column screen',()=>{const app=setup(),values=new Map([['vio.direct.key','00123456'],['vio.direct.prefs',JSON.stringify({fallback:false})]]);const a=createDirect({streamBase:'https://provider.example',channels},'https://vio.example',{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},s=>s);a.request('home');assert(a.request('play_current').url.includes('&skin=2'));});
test('native player mode keeps the video visible: veiled menu, open right side, info card',()=>{const values=new Map([['vio.direct.key','00123456']]);const app=createDirect({streamBase:'https://provider.example',channels},'https://vio.example',{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},s=>s,{preferNative:true});const p=app.request('home');assert.equal(p.transparent,2);const layers=p.overlay.items.map(i=>decodeURIComponent(i.image));assert(layers[0].includes('fill-opacity="0.88"'));assert(!layers[0].includes('width="2048" height="1080" rx="0" fill="#0a1019"/>'));assert(layers[1].includes('Назад — скрыть меню'));for(const xml of layers)new SaxesParser().write(xml).close();assert(app.request('play_current').properties['control:transparent']==='true');});
