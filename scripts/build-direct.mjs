import {legacyBundle} from './build-legacy.mjs';
import {showSubscriptionNotice} from '../direct/subscription-banner.mjs';
import {directVersion,msxName} from './direct-version.mjs';
import {mkdir,readFile,writeFile,copyFile,cp} from 'node:fs/promises';
const buildTag=process.env.GITHUB_SHA||directVersion;
const officialBase='https://vioproduct1-sudo.github.io/VIO';
const base=(process.env.VIO_PUBLIC_URL||officialBase).replace(/\/$/,'');
const defaultRelay=base===officialBase?'https://vio-relay.vioproduct1.workers.dev':'';
const define={VIO_RELAY_URL:JSON.stringify(process.env.VIO_RELAY_URL??defaultRelay)};
await mkdir('_site/msx',{recursive:true});await mkdir('_site/vendor',{recursive:true});await cp('server/catalog','_site/catalog',{recursive:true});
try {
 await cp('vio-play','_site/vio-play',{recursive:true});
} catch (error) {
 if (error.code !== 'ENOENT') throw error;
}
await writeFile('_site/interaction.js',await legacyBundle({entryPoints:['direct/interaction.mjs'],define}));
await writeFile('_site/setup.js',await legacyBundle({entryPoints:['direct/setup-page.mjs'],define}));{let html=await readFile('web/setup.html','utf8');html=html.replace('./setup.js','./setup.js?v='+buildTag);await writeFile('_site/setup.html',html);}
await copyFile('web/vendor-notices/QRCODE-LICENSE.txt','_site/vendor/QRCODE-LICENSE.txt');
let player=await readFile('web/msx/player.js','utf8');player=player.replace("TVXVideoPlugin.warn(message+' Переключаем на встроенный плеер MSX.');",'');player=player.replace("TVXVideoPlugin.executeAction('[interaction:commit|video:'+source+']',{cmd:'nativeFallback'});","TVXVideoPlugin.executeAction('interaction:commit',{cmd:'nativeFallback',id:channelId,reason:message});");const start=player.indexOf('this.ready=function()'),end=player.indexOf(' this.handleEvent=',start);let part=player.slice(start,end);part=part.replace("var id=channelId=new URLSearchParams(location.search).get('id'),x=request=new XMLHttpRequest();x.open('GET','/msx/stream.json?id='+encodeURIComponent(id),true);x.timeout=10000;x.onload=function(){if(disposed)return;try{if(x.status!==200)throw Error('Недоступен канал');source=JSON.parse(x.responseText).url;", "var id=channelId=new URLSearchParams(location.search).get('id');TVXVideoPlugin.requestInteractionResponse('stream_'+id,function(response){if(disposed)return;try{var payload=response&&response.response?response.response:response;if(!payload||!payload.url)throw Error();source=payload.url;showSubscriptionNotice(payload.subscriptionNotice);");part=part.replace("};x.onerror=x.ontimeout=function(){fallback('Нет ответа от сервера VIO.');};x.send();};", "});};");player=player.slice(0,start)+part+player.slice(end);player=player.replace("'use strict';","'use strict';var showSubscriptionNotice="+showSubscriptionNotice.toString()+";");
const playerLabels=["Ошибка сети при загрузке видео (MEDIA 2).","Телевизор не смог декодировать видео (MEDIA 3).","Видеопоток недоступен или формат не поддерживается (MEDIA 4).","Не удалось продолжить воспроизведение в VIO.","Нажмите Play для повторного запуска","Нажмите Play для просмотра","Поток не начал воспроизводиться за отведённое время.","VIO: не удалось загрузить канал.","Ошибка HLS: "];
for(const label of playerLabels)player=player.replaceAll("'"+label+"'","trPlayer("+JSON.stringify(label)+")");
const playerImports="import './direct/compat.mjs';\nimport {translate} from './direct/language.mjs';\n";
const playerLocale="const playerLanguage=new URLSearchParams(location.search).get('lang')||'en';const trPlayer=text=>translate(playerLanguage,text);\n";
await writeFile('_site/player.js',await legacyBundle({stdin:{contents:playerImports+playerLocale+player,resolveDir:process.cwd()}}));
for(const name of ['interaction','player']){let html=await readFile('web/msx/'+name+'.html','utf8');html=html.replaceAll('/msx/','./').replaceAll('/vendor/','./vendor/').replace('./'+name+'.js','./'+name+'.js?v='+buildTag);await writeFile('_site/'+name+'.html',html);}
await copyFile('web/vendor/hls.min.js','_site/vendor/hls.min.js');await copyFile('web/vendor/HLS-LICENSE.txt','_site/vendor/HLS-LICENSE.txt');await copyFile('node_modules/core-js/LICENSE','_site/vendor/COREJS-LICENSE.txt');await copyFile('node_modules/@babel/core/LICENSE','_site/vendor/BABEL-LICENSE.txt');
await writeFile('_site/msx/start.json',JSON.stringify({name:msxName,version:directVersion,parameter:'content:request:interaction:allChannels@'+base+'/interaction.html?v='+buildTag},null,2));await writeFile('_site/index.html','<!doctype html><html lang="en"><meta charset="utf-8"><title>VIO</title><h1>VIO for Media Station X</h1><p>In MSX: Settings → Start Parameter → Setup → <strong>vioproduct1-sudo.github.io/VIO</strong></p><p>Enter your access key in MSX. Video streams directly from the provider.</p></html>');await writeFile('_site/.nojekyll','');console.log('VIO Direct: GitHub Pages собран');
