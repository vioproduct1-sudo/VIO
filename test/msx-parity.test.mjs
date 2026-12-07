import assert from 'node:assert/strict';
import {test} from 'node:test';
import {gzipSync} from 'node:zlib';
import {createDirect} from '../direct/core.mjs';
import {collectGuide,downloadGuide} from '../direct/guide.mjs';
import {parseTvTeamPlaylist,tvTeamAccess,tvTeamPayload} from '../direct/tv-team.mjs';
import {languageKey,translate} from '../direct/language.mjs';

const origin='https://vio.example/VIO';
const catalog={streamBase:'https://iedem.example',channels:[{
 id:'iedem1',number:1,name:'Мир',category:'Общие',streamPath:'9/index.m3u8'
}]};
const guide='https://team.example/programme.xml';
const teamM3u=`#EXTM3U x-tvg-url="${guide}"
#EXTINF:-1 tvg-id="food" group-title="Быт, досуг",Еда HD
https://team.example/live/old/foodhd.m3u8
#EXTINF:-1 tvg-id="food" group-title="Быт, досуг",Еда
https://team.example/live/old/food.m3u8
#EXTINF:-1 tvg-id="mir" group-title="Общие",Мир
https://team.example/live/old/mir.m3u8`;

function client(fetcher){
 const data=new Map([['vio.direct.key','SyntheticKey']]);
 const storage={getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
 const create=()=>createDirect(catalog,origin,storage,svg=>svg,{fetcher,verifyAdminPin:()=>true});
 return{data,create,app:create()};
}
const overlay=page=>page.overlay.items.map(item=>item.image).join('');

test('TV.Team upgrades already saved provider streams and opens the VIO player on Homatics',()=>{
 const {data}=client();
 const playlist=parseTvTeamPlaylist('#EXTM3U\n#EXTINF:-1,Мир\nhttp://4.hls.gd/ch99/mono.m3u8?viewer=Synthetic');
 data.set('vio.direct.tvTeam',JSON.stringify(tvTeamPayload(playlist)));
 data.set('vio.direct.tvSource','tvTeam');
 data.set('vio.direct.tvTeamPrefs',JSON.stringify({fallback:true,pipUpgrade:4}));
 const app=createDirect(catalog,origin,{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},s=>s,{preferNative:true});
 const resolved=app.request('play_current');
 assert.match(resolved.url,/^plugin:/);
 assert.equal(app.request('stream_current').url,'https://4.hls.gd/ch99/mono.m3u8?viewer=Synthetic');
 assert.ok(app.request('channelList').underlay);
});

test('the guide falls back to the public TV.Team schedule and can page upcoming programmes',async()=>{
 const now=Date.now(),stamp=t=>new Date(t).toISOString().slice(0,19).replace(/\D/g,'')+' +0000';
 const shows=Array.from({length:8},(_,i)=>`<programme channel="mir" start="${stamp(now+(i*30-5)*60000)}" stop="${stamp(now+(i*30+25)*60000)}"><title>Передача ${i+1}</title></programme>`).join('');
 const requested=[];
 const {app}=client(async url=>{
  requested.push(url);
  return url===guide?new Response(null,{status:503}):new Response('<tv><channel id="mir"><display-name>Мир</display-name></channel>'+shows+'</tv>');
 });
 app.importSetup({kind:'vio-setup',v:1,tvTeam:tvTeamPayload(parseTvTeamPlaylist(teamM3u))});
 app.request('move_'+parseTvTeamPlaylist(teamM3u).channels[2].id);
 assert.match(overlay(app.request('guide')),/Расписание загружается/);
 const loaded=await app.tickGuide();
 assert.deepEqual(requested,[guide,'https://epg.team/tvteam.0.1.xml.gz']);
 assert.match(overlay(loaded.data),/Сейчас · .*Передача 1/);
 assert.match(overlay(app.commit({cmd:'guidePage',step:1}).data),/Передача 8/);
});

test('archive opens a completed programme with the exact guide start and stop',async()=>{
 const now=Math.floor(Date.now()/1000)*1000;
 const stamp=t=>new Date(t).toISOString().slice(0,19).replace(/\D/g,'')+' +0000';
 const start=now-4*3600000,stop=start+50*60000;
 const programme=(from,to,title)=>`<programme channel="mir" start="${stamp(from)}" stop="${stamp(to)}"><title>${title}</title></programme>`;
 const xml='<tv><channel id="mir"><display-name>Мир</display-name></channel>'+
  programme(start,stop,'Прошедшая передача')+programme(now-60000,now+60000,'Прямой эфир')+'</tv>';
 const {app}=client(async()=>new Response(xml));
 assert.match(overlay(app.request('archive')),/Расписание загружается/);
 const ready=(await app.tickArchive()).data;
 assert.match(overlay(ready),/Прошедшая передача/);
 assert.doesNotMatch(overlay(ready),/Прямой эфир/);
 const action=app.commit(ready.pages[0].items.find(item=>item.id==='archiveShow_0').data).action;
 const result=app.request(action.split(':').at(-1));
 const url=new URL(result.url);
 assert.equal(result.label,'Прошедшая передача');
 assert.equal(url.searchParams.get('utc'),String(start/1000));
 assert.equal(url.searchParams.get('lutc'),String(stop/1000));
 assert.match(overlay(app.request('archiveResume')),/Прошедшая передача/);
});

test('TV.Team reads archive range from the playlist template while keeping the live credentials',async()=>{
 const now=Math.floor(Date.now()/1000),start=now-7200,end=now-3600;
 const stamp=t=>new Date(t*1000).toISOString().slice(0,19).replace(/\D/g,'')+' +0000';
 const m3u=`#EXTM3U x-tvg-url="${guide}"
#EXTINF:-1 tvg-id="mir" catchup="append" catchup-days="7" catchup-source="?utc={utc}&lutc={utcend}",Мир
https://team.example/live.m3u8?viewer=Synthetic`;
 const {app}=client(async()=>new Response(`<tv><programme channel="mir" start="${stamp(start)}" stop="${stamp(end)}"><title>Вчера в эфире</title></programme></tv>`));
 app.importSetup({kind:'vio-setup',v:1,tvTeam:tvTeamPayload(parseTvTeamPlaylist(m3u))});
 app.request('archive');
 const screen=(await app.tickArchive()).data;
 const action=app.commit(screen.pages[0].items.find(item=>item.id==='archiveShow_0').data).action;
 const resolved=app.request(action.split(':').at(-1));
 const token=new URL(resolved.url.slice('plugin:'.length)).searchParams.get('id');
 const url=new URL(app.request('stream_'+token).url);
 assert.equal(url.searchParams.get('viewer'),'Synthetic');
 assert.equal(url.searchParams.get('utc'),String(start));
 assert.equal(url.searchParams.get('lutc'),String(end));
});

test('the gzip guide parses across network chunks without feeding decompressed bytes back',async()=>{
 const stamp=t=>new Date(t).toISOString().slice(0,19).replace(/\D/g,'')+' +0000';
 const now=Date.now();
 const xml=`<tv><channel id="one"><display-name>Мир</display-name></channel><programme channel="one" start="${stamp(now-60000)}" stop="${stamp(now+60000)}"><title>Текущая передача</title></programme></tv>`;
 const zipped=gzipSync(xml);
 const guide=await downloadGuide('https://epg.example/guide.gz',[{epgId:'one'}],async()=>new Response(new ReadableStream({
  start(controller){for(let i=0;i<zipped.length;i+=7)controller.enqueue(zipped.subarray(i,i+7));controller.close();}
 })));
 assert.equal(guide({epgId:'one'})[0]?.title,'Текущая передача');
});

test('TV.Team works as a second source with stable identity and separately resumed category',()=>{
 const team=parseTvTeamPlaylist(teamM3u,'https://team.example/list.m3u8');
 const keyless=team.channels[1].id;
 assert.equal(team.guideUrl,guide);
 assert.notEqual(team.channels[0].id,keyless);
 assert.equal(parseTvTeamPlaylist(teamM3u.replaceAll('/old/','/new/')).channels[1].id,keyless);
 assert.equal(team.channels[1].category,'Быт, досуг');
 assert.throws(()=>parseTvTeamPlaylist('#EXTM3U\n#EXTINF:4,\nhttps://team.example/fragment.ts'));

 const {app,data,create}=client();
 assert.match(app.request('stream_iedem1').url,/iedem\.example/);
 assert.equal(app.importSetup({kind:'vio-setup',v:1,tvTeam:tvTeamPayload(team)}).ok,true);
 app.commit({cmd:'category',value:'Пенсионерам'});
 assert.doesNotMatch(overlay(app.request('home')),/Еда HD/);
 assert.equal(app.request('stream_'+keyless).url,team.channels[1].url);
 assert.match(overlay(app.request('archive')),/Архив передач/);
 app.commit({cmd:'tvTeamSource',source:'iedem'});
 assert.match(app.request('stream_current').url,/iedem\.example/);
 assert.equal(data.get('vio.direct.key'),'SyntheticKey');
 app.commit({cmd:'tvTeamSource',source:'tvTeam'});
 const restored=create();
 const home=overlay(restored.request('home'));
 assert.match(home,/Пенсионерам/);
 assert.doesNotMatch(home,/Еда HD/);
 assert.equal(restored.request('stream_current').url,team.channels[1].url);
});

test('library search and playback use the private portal and stop live recovery',async()=>{
 const requests=[];
 const {app}=client(async (url,options)=>{
  assert.equal(url,'https://portal.example/api/');
  assert.equal(options.redirect,'error');
  const body=JSON.parse(options.body);requests.push(body);
  return Response.json({type:'videoportal',items:[{type:'stream',title:'Животные',description:'Передача о животных',url:'https://portal.example/demo.mp4'}]});
 });
 app.importSetup({kind:'vio-setup',v:1,portal:'portal::[key:FakePortalKey]https://portal.example/api/'});
 app.request('stream_iedem1');
 const page=await app.request('library');
 assert.match(overlay(page),/Передача о животных/);
 assert.equal(app.watch({video:{data:{ended:true}}}),null);
 await app.request('librarySearch');
 await app.commit({cmd:'libraryType',char:'ж'}).async;
 await app.commit({cmd:'libraryType',char:'search'}).async;
 assert.equal(requests[1].cmd,'search');
 assert.equal(requests[1].query,'ж');
 assert.equal(requests[1].key,'FakePortalKey');
 await app.commit({cmd:'libraryItem',index:0}).async;
 assert.match((await app.commit({cmd:'libraryPlay',index:0}).async).action,/libraryVideo$/);
 assert.equal(app.request('libraryVideo').url,'https://portal.example/demo.mp4');
 assert.match(overlay(await app.request('libraryResume')),/Качество видео/);
});

test('programme selects XMLTV by provider id or a unique channel name',()=>{
 const now=Date.parse('2026-12-06T09:00:00Z');
 const collector=collectGuide([{epgId:'food',name:'Еда HD'},{name:'Мир'}],now);
 collector.write(`<tv><channel id="mir"><display-name>Мир</display-name></channel>
 <programme channel="mir" start="20261206100000 +0200" stop="20261206120000 +0200"><title>Новости</title></programme>
 <programme channel="food" start="20261206100000 +0200" stop="20261206120000 +0200"><title>Рецепты</title></programme></tv>`);
 const schedule=collector.finish();
 assert.equal(schedule({name:'Мир'})[0].title,'Новости');
 assert.equal(schedule({epgId:'food',name:'Еда HD'})[0].stop,Date.parse('2026-12-06T10:00:00Z'));
});

test('TV.Team token resolves to HTTPS and category settings gate direct playback',()=>{
 assert.equal(tvTeamAccess(' DummyKey_123 '),'https://hls.gd/pl/11/DummyKey_123/playlist.m3u8');
 assert.equal(tvTeamAccess('https://team.example/list.m3u8'),'https://team.example/list.m3u8');
 assert.equal(tvTeamAccess('bad/key'),'');
 const team=parseTvTeamPlaylist(teamM3u+'\n#EXTINF:-1 group-title="Adult",Тестовый канал\nhttps://team.example/example.m3u8');
 const {app,create}=client();
 app.importSetup({kind:'vio-setup',v:1,tvTeam:tvTeamPayload(team)});
 const adult=team.channels.at(-1),food=team.channels[1];
 assert(app.request('stream_'+adult.id).error);
 assert.doesNotMatch(overlay(app.request('home')),/Тестовый канал|Взрослые 18\+/);
 assert.match(overlay(app.request('categorySettings')),/☐ Взрослые 18\+/);
 app.commit({cmd:'categoryCheck',group:'Взрослые 18+'});
 assert(app.request('stream_'+adult.id).error);
 app.commit({cmd:'category',value:'Взрослые 18+'});
 assert.equal(app.request('stream_'+adult.id).url,adult.url);
 const turnedOff=app.commit({cmd:'categoryCheck',group:'Взрослые 18+'});
 assert.equal(turnedOff.before.action,'quiet');
 assert(app.request('stream_'+adult.id).error);
 app.commit({cmd:'categoryCheck',group:'Быт, досуг'});
 assert(app.request('stream_'+food.id).error);
 assert(create().request('stream_'+food.id).error);
});

test('first run offers four languages with English highlighted, and a new choice persists',()=>{
 const values=new Map();
 const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
 const create=()=>createDirect(catalog,origin,storage,value=>value,{offerLanguageChoice:true});
 const first=create();
 const options=first.request('home');
 assert.match(overlay(options),/Choose your VIO language/);
 assert.equal(options.pages[0].items.find(item=>item.focus).id,'language_en');
 for(const name of ['English','Русский','Eesti','Українська'])assert(overlay(options).includes(name));
 for(const [code,label] of [['en','All channels'],['ru','Все каналы'],['et','Kõik kanalid'],['uk','Усі канали']]){
  first.commit({cmd:'interfaceLanguage',value:code});
  assert.equal(values.get(languageKey),code);
  assert(overlay(create().request('home')).includes(label));
 }
 assert.equal(translate('uk','Поток не открылся ({0}).','404'),'Потік не відкрився (404).');
});

test('Light appearance marks the playing channel and supports full-screen arrow shortcuts',()=>{
 const {app,create}=client();
 app.commit({cmd:'interfaceStyle',value:'light'});
 const result=app.request('play_current');
 assert.match(result.properties['button:next:key'],/\|up$/);
 assert.match(result.properties['button:prev:key'],/\|down$/);
 assert.match(overlay(app.request('home')),/▶ Мир/);
 assert.match(overlay(create().request('home')),/#ffdc55/);
});

test('MSX startup opens all channels with a clear OK hint even after watching a category',()=>{
 const team=parseTvTeamPlaylist(teamM3u);
 const {app,create}=client();
 app.importSetup({kind:'vio-setup',v:1,tvTeam:tvTeamPayload(team)});
 app.commit({cmd:'category',value:'Быт, досуг'});
 app.request('stream_current');
 const fresh=create(),page=fresh.request('allChannels');
 assert.match(overlay(page),/Все каналы · 1 Еда HD/);
 assert.match(overlay(page),/OK — включить канал/);
 assert.equal(page.pages[0].items.find(item=>item.id==='nav_anchor').execute,undefined);
 assert.equal(page.pages[0].items.filter(item=>item.id.startsWith('row_')&&item.enable).length,3);
});

test('media library saves a position and lets the viewer resume or restart in another stream',async()=>{
 const {app,create}=client(async ()=>Response.json({type:'videoportal',items:[{
  type:'stream',id:'movie1',title:'Example',url:'https://portal.example/demo.mp4',
  variants:{'720p':'https://portal.example/720.mp4','480p':'https://portal.example/480.mp4'}
 }]}));
 app.importSetup({kind:'vio-setup',v:1,portal:'portal::[key:FakePortalKey]https://portal.example/api/'});
 await app.request('library');
 await app.commit({cmd:'libraryItem',index:0}).async;
 await app.commit({cmd:'libraryPlay',index:0}).async;
 app.observeLibrary({info:{url:'https://portal.example/720.mp4'},data:{position:93}});
 const fresh=create();
 await fresh.request('library');
 const choices=await fresh.commit({cmd:'libraryItem',index:0}).async;
 assert.match(overlay(choices.data),/Продолжить с 1:33/);
 await fresh.commit({cmd:'libraryStart',resume:true}).async;
 await fresh.commit({cmd:'libraryPlay',index:1}).async;
 assert.equal(fresh.request('libraryVideo').properties['resume:position'],'93');
 assert.equal(fresh.request('libraryVideo').url,'https://portal.example/480.mp4');
 await fresh.commit({cmd:'libraryStart',resume:false}).async;
 await fresh.commit({cmd:'libraryPlay',index:1}).async;
 assert.equal(fresh.request('libraryVideo').properties['resume:position'],'0');
});
