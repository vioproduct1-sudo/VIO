function m3uTitleComma(line) {
  var quoted = false;
  for (var i = 0; i < line.length; i++) {
    var c = line.charAt(i);
    if (c === '"') quoted = !quoted;
    if (c === ',' && !quoted) return i;
  }
  return quoted ? -2 : -1;
}
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  // MSX exposes different CSS viewport sizes even on 16:9 panels.
  var stageScale = 1;
  function fitStage() {
    var stage = $('msxStage'), w = window.innerWidth || document.documentElement.clientWidth;
    var h = window.innerHeight || document.documentElement.clientHeight;
    if (!stage || !w || !h) return;
    stageScale = Math.min(w / 1920, h / 1080);
    stage.style.left = (w - stageScale * 1920) / 2 + 'px';
    stage.style.top = (h - stageScale * 1080) / 2 + 'px';
    stage.style.webkitTransform = stage.style.transform = 'scale(' + stageScale + ')';
  }
  fitStage();
  window.addEventListener('resize', fitStage);
  window.addEventListener('pageshow', fitStage);
  document.addEventListener('visibilitychange', fitStage);
  function stageRect(element) {
    var box = element.getBoundingClientRect(), stage = $('msxStage').getBoundingClientRect();
    return {left:(box.left-stage.left)/stageScale,top:(box.top-stage.top)/stageScale,
      width:box.width/stageScale,height:box.height/stageScale};
  }
  var store = window.localStorage;
  var viewing = window.VIOViewing;
  var favoriteLists = window.VIOFavoriteLists;
  var state = {
    view: 'tv', channels: [], allChannels: [], categories: [], category: '',
    currentChannel: null, previewChannel: null, playerItem: null, retryUsed: false, catalogReady: false, source: 'iedem',
    iedemChannels: [], tvTeamChannels: [], guides: {}, favorites: [], favoriteGroups: [], favoriteGroupId: '', favoritesMode: false, recentChannels: [],
    viewingHistory: [], historyMode: 'resume', historyGroup: null, historyPosters: Object.create(null), archive: null,
    portal: null, roots: [], searchScope: 'all', library: { movies: null, series: null, search: null },
    stacks: { movies: [], series: [], search: [] }, libraryPage: { movies: 0, series: 0, search: 0 }, toastTimer: null, hudTimer: null,
    pair: null, pairPoll: null, pairClock: null, qrFocus: null, digitBuffer: '', digitTimer: null
  };
  var config = readConfig();

  function readConfig() {
    var value = {};
    try { value = JSON.parse(store.getItem('vio.webos.config') || '{"theme":"vio-premium"}') || {}; } catch (e) {}
    return {
      key: value.key || '', streamServer: value.streamServer || '099b1e18.edemist.com',
      vioServer: value.vioServer || '', portal: value.portal || '', format: value.format || 'auto',
      tvTeamAccess: value.tvTeamAccess || '', source: value.source === 'tvteam' ? 'tvteam' : 'iedem', light: value.light === true, house: /^(ruby|sapphire|amber|solo|gate|wars)$/.test(value.house) ? value.house : 'emerald', theme: ['vio-classic', 'vio-graphite', 'vio-premium', 'vio-magic'].indexOf(value.theme) >= 0 ? value.theme : 'vio-purple',
      fallback: value.fallback !== false, autoplay: value.autoplay === true, adultEnabled: value.adultEnabled === true,
      sideClock: value.sideClock === true, sideClockStyle: value.sideClockStyle === 'white' || value.sideClockStyle === 'gray' ? value.sideClockStyle : 'transparent',
      channelOrder: value.channelOrder === 'alphabet' || value.channelOrder === 'relevance' ? value.channelOrder : 'provider'
    };
  }
  function saveConfig() { try { store.setItem('vio.webos.config', JSON.stringify(config)); } catch (e) {} }
  function text(value) { return value === undefined || value === null ? '' : String(value); }
  function clean(value) { return text(value).replace(/[<>]/g, ''); }
  function lower(value) { return text(value).toLowerCase().replace(/ё/g, 'е'); }
  function showToast(message) {
    $('toast').textContent = message; $('toast').className = 'toast show';
    clearTimeout(state.toastTimer); state.toastTimer = setTimeout(function () { $('toast').className = 'toast'; }, 3800);
  }
  function status(message, error) {
    $('statusText').textContent = message; $('statusDot').className = error ? 'status-dot error' : 'status-dot';
  }
  function xhr(method, url, body, callback) {
    var request = new XMLHttpRequest();
    request.open(method, url, true); request.timeout = 20000;
    if (method === 'POST') request.setRequestHeader('Content-Type', 'application/json; charset=UTF-8');
    request.onreadystatechange = function () {
      if (request.readyState !== 4) return;
      if (request.status >= 200 && request.status < 300) {
        try { callback(null, JSON.parse(request.responseText)); } catch (e) { callback(new Error('Некорректный ответ сервера')); }
      } else callback(new Error(request.status ? 'Ошибка HTTP ' + request.status : 'Нет связи с сервером'));
    };
    request.ontimeout = function () { callback(new Error('Сервер не ответил вовремя')); };
    request.onerror = function () { callback(new Error('Сеть недоступна')); };
    try { request.send(body ? JSON.stringify(body) : null); } catch (e) { callback(e); }
  }
  function xhrText(url, callback) {
    var request = new XMLHttpRequest(); request.open('GET', url, true); request.timeout = 20000;
    request.onreadystatechange = function () { if (request.readyState !== 4) return; if (request.status >= 200 && request.status < 300) callback(null, request.responseText); else callback(new Error(request.status ? 'Ошибка HTTP ' + request.status : 'Нет связи с TV.Team')); };
    request.ontimeout = function () { callback(new Error('TV.Team не ответил вовремя')); }; request.onerror = function () { callback(new Error('Не удалось загрузить плейлист TV.Team')); };
    try { request.send(); } catch (e) { callback(e); }
  }
  function relativeJson(url, callback) {
    var request = new XMLHttpRequest();
    request.open('GET', url, true);
    request.onload = function () {
      if ((request.status !== 0 && request.status !== 200) || !request.responseText) { callback(new Error('Файл каталога недоступен')); return; }
      var data;
      try { data = JSON.parse(request.responseText); }
      catch (error) { callback(error); return; }
      callback(null, data);
    };
    request.onerror = function () { callback(new Error('Файл каталога недоступен')); };
    request.send();
  }

  var SETUP_BASE = 'https://vioproduct1-sudo.github.io/VIO/setup.html';
  var RELAY_BASE = 'https://vio-relay.vioproduct1.workers.dev';
  function b64(bytes) {
    var value = '', i; for (i = 0; i < bytes.length; i++) value += String.fromCharCode(bytes[i]);
    return btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
  function unb64(value) {
    var source = atob(text(value).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text(value).length + 3) % 4));
    var output = new Uint8Array(source.length), i; for (i = 0; i < source.length; i++) output[i] = source.charCodeAt(i); return output;
  }
  function utf8(bytes) {
    var value = '', i; for (i = 0; i < bytes.length; i++) value += String.fromCharCode(bytes[i]);
    try { return decodeURIComponent(escape(value)); } catch (e) { return value; }
  }
  function newPairing() {
    if (!window.crypto || !window.crypto.getRandomValues || !window.crypto.subtle) { qrMessage('Этот webOS не поддерживает защищённую настройку. Используйте поля ниже.', true); return; }
    var id = new Uint8Array(16), key = new Uint8Array(32); window.crypto.getRandomValues(id); window.crypto.getRandomValues(key);
    state.pair = { id: b64(id), key: b64(key), expires: Date.now() + 10 * 60 * 1000 };
    var url = SETUP_BASE + '#i=' + state.pair.id + '&k=' + state.pair.key + '&lang=ru';
    $('pairUrl').textContent = url;
    try { var qr = qrcode(0, 'M'); qr.addData(url); qr.make(); $('qrCode').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 4, scalable: true }); qrMessage('Телевизор ждёт данные. Они зашифрованы и доступны только этому коду.', false); }
    catch (e) { qrMessage('Не удалось создать QR-код', true); return; }
    startPairPolling();
  }
  function qrMessage(message, error) { $('qrStatus').textContent = message; $('qrStatus').style.color = error ? '#ff8aa0' : '#9fe8c0'; }
  function openQrSetup() { state.qrFocus = document.activeElement; $('qrOverlay').className = 'qr-overlay open'; newPairing(); setTimeout(function () { $('closeQrSetup').focus(); }, 100); }
  function closeQrSetup() { $('qrOverlay').className = 'qr-overlay'; stopPairPolling(); state.pair = null; if (state.qrFocus && state.qrFocus.focus) state.qrFocus.focus(); }
  function stopPairPolling() { clearInterval(state.pairPoll); clearInterval(state.pairClock); state.pairPoll = null; state.pairClock = null; }
  function startPairPolling() {
    stopPairPolling(); updatePairClock(); state.pairClock = setInterval(updatePairClock, 1000);
    state.pairPoll = setInterval(function () {
      var pair = state.pair;
      if (!pair || pair.busy || Date.now() >= pair.expires) return;
      var request = new XMLHttpRequest(); request.open('GET', RELAY_BASE + '/box/' + pair.id, true); request.timeout = 8000;
      request.onreadystatechange = function () {
        if (request.readyState !== 4) return;
        pair.busy = false;
        if (state.pair === pair && request.status === 200 && request.responseText) decryptSetup(request.responseText);
      };
      try { pair.busy = true; request.send(); } catch (e) { pair.busy = false; }
    }, 2000);
  }
  function updatePairClock() {
    if (!state.pair) return; var seconds = Math.max(0, Math.ceil((state.pair.expires - Date.now()) / 1000)), minutes = Math.floor(seconds / 60), tail = seconds % 60;
    $('qrTimer').textContent = minutes + ':' + (tail < 10 ? '0' : '') + tail;
    if (!seconds) { stopPairPolling(); state.pair = null; qrMessage('Срок кода истёк. Нажмите «Новый код».', true); }
  }
  function decryptSetup(body) {
    var parts = text(body).split('.'), pair = state.pair; if (!pair || parts.length !== 2) { qrMessage('Получены повреждённые данные.', true); return; }
    stopPairPolling(); qrMessage('Получили данные. Расшифровываем…', false);
    window.crypto.subtle.importKey('raw', unb64(pair.key), { name: 'AES-GCM' }, false, ['decrypt']).then(function (key) {
      return window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(parts[0]) }, key, unb64(parts[1]));
    }).then(function (buffer) {
      if (state.pair !== pair || Date.now() >= pair.expires) return;
      applyPhoneSetup(JSON.parse(utf8(new Uint8Array(buffer))));
    }).catch(function () { qrMessage('Не удалось расшифровать данные. Создайте новый код.', true); });
  }
  function stopVoiceRecording() {
    var speech = state.voiceRecognition;
    state.voiceRecognition = null;
    if (speech) { try { speech.abort(); } catch (error) {} }
  }
  function closeVoiceDialog() {
    clearTimeout(state.voiceSubmitTimer);
    stopVoiceRecording();
    $('voiceDialog').className = 'voice-overlay';
    var previous = state.voiceReturnFocus;
    state.voiceReturnFocus = null;
    focusControl(previous && document.body.contains(previous) ? previous : $('openVoice'));
  }
  function acceptVoiceTranscript(command) {
    clearTimeout(state.voiceSubmitTimer);
    var input = $('voiceCommand'), status = $('voiceStatus');
    input.value = command;
    if (/[a-z]/i.test(command) && !/[а-яё]/i.test(command)) {
      status.textContent = 'Телевизор распознал фразу латиницей. Можно поправить текст перед поиском.';
      return;
    }
    status.textContent = 'Выполним через 2 секунды. Можно поправить фразу.';
    state.voiceSubmitTimer = setTimeout(function () {
      if ($('voiceDialog').classList.contains('open') && input.value === command) executeVoiceCommand(command);
    }, 2000);
  }
  function listenForVoiceCommand() {
    var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    var button = $('voiceListen'), speech, heard = false;
    if (state.voiceRecognition) return;
    clearTimeout(state.voiceSubmitTimer);
    function useKeyboard() {
      stopVoiceRecording();
      button.hidden = !Recognition;
      $('voiceStatus').textContent = 'В поле команды можно использовать микрофон пульта через клавиатуру LG.';
      focusControl($('voiceCommand'));
    }
    if (!Recognition) { useKeyboard(); return; }
    try {
      speech = new Recognition();
      state.voiceRecognition = speech;
      focusControl($('closeVoice'));
      button.hidden = true;
      $('voiceStatus').textContent = 'Слушаю на русском…';
      speech.lang = 'ru-RU';
      speech.maxAlternatives = 5;
      speech.onresult = function (event) {
        if (state.voiceRecognition !== speech || !event.results.length) return;
        var command = window.VIOVoice.chooseTranscript(event.results[event.resultIndex || 0]);
        if (!command) return;
        heard = true;
        acceptVoiceTranscript(command);
        focusControl($('runVoiceCommand'));
      };
      speech.onerror = function () { if (state.voiceRecognition === speech) useKeyboard(); };
      speech.onend = function () {
        if (state.voiceRecognition !== speech) return;
        state.voiceRecognition = null;
        if (!heard) { useKeyboard(); return; }
        button.hidden = false;
      };
      speech.start();
    } catch (error) {
      useKeyboard();
    }
  }
  function executeVoiceCommand(value) {
    clearTimeout(state.voiceSubmitTimer);
    var voice = window.VIOVoice, command = voice.parse(value);
    if (!command || (command.action === 'search' && !command.query)) { $('voiceStatus').textContent = 'Продиктуйте команду или название'; return; }
    if (state.playerLocked || state.pinOpen || state.favoriteDialog) { showToast('Сначала снимите блокировку или закройте окно'); return; }
    if (command.action === 'channel') {
      var matches = findChannels(command.query, true);
      if (matches.length !== 1) {
        if (matches.length || findChannels(command.query).length) {
          closeVoiceDialog(); openVoiceSearch(command.query, 'channels'); return;
        }
        $('voiceStatus').textContent = 'Канал не найден. Назовите точное название или номер.';
        return;
      }
      closeVoiceDialog();
      playFoundChannel(matches[0]); return;
    }
    closeVoiceDialog();
    if (command.action === 'random') playRandomMedia(command.kind);
    else if (command.action === 'search') openVoiceSearch(command.query, command.scope || 'all');
    else switchView(command.action);
  }
  function openVoiceSearch(query, scope) {
    switchView('search', false);
    $('searchInput').value = query;
    setSearchScope(scope);
  }
  function findChannels(query, exact) {
    var normalize = window.VIOVoice.normalize, term = normalize(query), numeric = /^\d+$/.test(term);
    if (!term) return [];
    var order = state.source === 'tvteam' ? ['tvteam', 'iedem'] : ['iedem', 'tvteam'];
    function match(channel) {
      if (!channelAllowed(channel) || !channel.url) return false;
      if (numeric) return Number(channel.number) === Number(term);
      var name = channel.searchName || (channel.searchName = normalize(channel.name));
      return exact ? name === term : name.indexOf(term) >= 0;
    }
    var primary = sourceChannels(order[0]).filter(match);
    return exact && primary.length ? primary : primary.concat(sourceChannels(order[1]).filter(match));
  }
  function playFoundChannel(channel) {
    if (!channelAllowed(channel) || !channel.url) { showToast('Канал недоступен'); return; }
    switchView('tv', false);
    if (state.source !== channel.provider || state.favoritesMode) activateSource(channel.provider);
    if (!focusChannelRow(channel)) {
      chooseCategory('Все каналы'); focusChannelRow(channel);
    }
    selectChannel(channel, false);
    openPlayer(channel, 'tv');
  }
  function convertTvTeam(value) {
    if (!value || !Array.isArray(value.channels)) return [];
    return value.channels.map(function (row, index) {
      var archive = row[5] || [];
      return {id: 'tvteam-qr-' + index, number: index + 1, name: text(row[0]).slice(0, 160), category: text(row[1] || 'Общие').slice(0, 100), epgId: text(row[2]), epgName: text(row[3]), url: text(row[4]), logo: '', archive: viewing.normalizeArchive(archive[0], archive[1], archive[2])};
    }).filter(function (row) { return row.name && /^https?:\/\//i.test(row.url); });
  }
  function convertIedem(value) {
    if (!Array.isArray(value)) return [];
    return value.map(function (row, index) { return { id: text(row[0]), number: index + 1, name: text(row[1] || 'Канал'), category: text(row[2] || 'Общие'), epgId: text(row[3]), streamPath: text(row[4]), logo: '' }; }).filter(function (row) { return /^[A-Za-z0-9._~%\/-]{1,300}$/.test(row.streamPath) && row.streamPath.indexOf('..') < 0; });
  }
  function applyPhoneSetup(payload) {
    if (!payload || payload.kind !== 'vio-setup' || payload.v !== 1) { qrMessage('Телефон прислал не настройку VIO.', true); return; }
    var changes = [];
    if (payload.tvTeam && payload.tvTeam.guideUrl) {
      state.tvGuideUrl = guideUrl(payload.tvTeam.guideUrl);
      if (state.tvGuideUrl) store.setItem('vio.webos.tvGuideUrl', state.tvGuideUrl);
    }
    if (payload.key && /^[A-Za-z0-9_-]{8,256}$/.test(payload.key)) {
      config.key = payload.key; config.source = 'iedem'; state.iedemChannels = []; changes.push('iEdem');
    }
    if (payload.server && /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(payload.server)) config.streamServer = payload.server;
    var portal = normalizePortalLink(payload.portal), parsed = parsePortal(portal);
    if (parsed) { if (config.portal !== portal) resetLibrary(); config.portal = portal; state.portal = parsed; changes.push('медиатека'); }
    var custom = convertIedem(payload.channels); if (custom.length) { try { store.setItem('vio.webos.iedemCatalog', JSON.stringify(custom)); } catch (e) {} changes.push(custom.length + ' каналов iEdem'); }
    var team = convertTvTeam(payload.tvTeam); if (team.length) { state.tvTeamChannels = team; config.tvTeamAccess = payload.tvTeam.url || config.tvTeamAccess; try { store.setItem('vio.webos.tvteamCatalog', JSON.stringify(team)); } catch (e) {} config.source = 'tvteam'; changes.push('TV.Team · ' + team.length); }
    if (!changes.length) { qrMessage('В отправке нет поддерживаемых настроек.', true); return; }
    saveConfig(); fillSettings(); archiveUI.reset(); state.source = config.source; qrMessage('Готово: ' + changes.join(', ') + '. Открываем VIO…', false);
    setTimeout(function () { closeQrSetup(); if (state.source === 'tvteam' && state.tvTeamChannels.length) activateSource('tvteam'); else { state.iedemChannels = []; activateSource('iedem'); } switchView('tv'); showToast('Настройки с телефона применены'); }, 1400);
  }

  function normalizePortalLink(value) {
    return text(value).replace(/^\s+|\s+$/g, '').replace(
      /^portal(?::|%3a){2}(?:\[|%5b)key(?::|%3a)([^\[\]\s<>"\\]{1,1024}?)(?:\]|%5d)(https?)(?:\\|%5c)?:\/\//i,
      'portal::[key:$1]$2://');
  }
  function parsePortal(value) {
    var match = /^portal::\[key:([^\[\]\s<>"\\]{1,1024})\](https?:\/\/[^\s<>"\\]+)$/i.exec(normalizePortalLink(value));
    if (!match || /[?]/.test(match[2])) return null;
    return { key: match[1], endpoint: match[2].replace(/^http:\/\/([a-z0-9.-]+\.sssilkasin\.com\/)/i, 'https://$1') };
  }
  function portalRequest(params, callback) {
    var access = state.portal || parsePortal(config.portal);
    if (!access) { callback(new Error('Подключите персональную ссылку медиатеки в настройках')); return; }
    var body = {}, key;
    for (key in params) if (Object.prototype.hasOwnProperty.call(params, key)) body[key] = params[key];
    body.app = 'ott-play'; body.key = access.key; body.limit = body.limit || 30;
    function received(error, data) {
      if (error) { callback(error); return; }
      if (!data || (Array.isArray(data.items) && ['videoportal', 'category', 'multistream'].indexOf(data.type) < 0) || (!Array.isArray(data.items) && !data.url && !data.variants)) {
        callback(new Error('Медиатека вернула неподдерживаемый ответ')); return;
      }
      callback(null, data);
    }
    if (window.VIOAndroid && window.VIOAndroid.requestPortal && /^https:\/\/[a-z0-9.-]+\.sssilkasin\.com\/api\/v1\/$/i.test(access.endpoint)) {
      window.VIOAndroid.requestPortal(access.endpoint, body, received);
    } else xhr('POST', access.endpoint, body, received);
  }

  function clock() {
    var d = new Date(), h = d.getHours(), m = d.getMinutes();
    $('clock').textContent = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    $('sideClock').textContent = $('clock').textContent;
    if (state.view === 'tv' && state.currentChannel) { renderProgramme(); refreshGuide(); }
  }

  function switchView(name, focus, settingsVerified) {
    if (name === 'settings' && state.view !== 'settings' && settingsVerified !== true) { openSettingsPin(); return; }
    var returningToTv = name === 'tv' && state.view !== 'tv';
    if (state.view === 'tv' && name !== 'tv') stopPreview();
    var views = document.querySelectorAll('.view'), nav = document.querySelectorAll('.nav-item'), i;
    for (i = 0; i < views.length; i++) views[i].className = views[i].id === 'view-' + name ? 'view active-view' : 'view';
    for (i = 0; i < nav.length; i++) nav[i].className = nav[i].getAttribute('data-view') === (name === 'settings' ? 'preferences' : name) ? 'nav-item focusable active' : 'nav-item focusable';
    state.view = name; smart.schedule();
    if (returningToTv) {
      if (config.channelOrder === 'relevance' && state.allChannels.length) filterChannels();
      refreshChannelLogos();
    }
    if (name === 'movies' || name === 'series') ensureLibrary(name);
    if (name === 'history') renderHistory();
    if (name === 'search' && !$('searchGrid').children.length) renderEmpty($('searchGrid'), $('searchInput').placeholder);
    if (focus !== false) {
      focusViewContent();
      if (name === 'search' && window.VIOAndroid) window.VIOAndroid.editSearch();
    }
  }
  function openSettingsPin() {
    if (state.pinOpen) return;
    state.pinOpen = true;
    state.pinFocus = document.activeElement;
    state.pinValue = '';
    $('pinPrompt').textContent = 'Введите четыре цифры';
    $('settingsPin').className = 'pin-overlay open';
    renderPinDigits();
    focusControl($('pinKeypad').firstElementChild);
  }
  function closeSettingsPin(restoreFocus) {
    state.pinOpen = false;
    state.pinValue = '';
    $('settingsPin').className = 'pin-overlay';
    if (restoreFocus && state.pinFocus && document.body.contains(state.pinFocus)) focusControl(state.pinFocus);
    state.pinFocus = null;
  }
  function renderPinDigits() {
    var dots = [], i;
    for (i = 0; i < 4; i++) dots.push(i < state.pinValue.length ? '●' : '○');
    $('pinDigits').textContent = dots.join(' ');
  }
  function enterPinDigit(digit) {
    if (!state.pinOpen) return;
    state.pinValue += digit;
    renderPinDigits();
    if (state.pinValue.length !== 4) return;
    if (state.pinValue === '1234') {
      closeSettingsPin(false);
      switchView('settings', true, true);
      return;
    }
    state.pinValue = '';
    $('pinPrompt').textContent = 'Неверный PIN. Попробуйте ещё раз';
    renderPinDigits();
  }
  function erasePinDigit() {
    state.pinValue = state.pinValue.slice(0, -1);
    renderPinDigits();
  }
  function handlePinKey(event, code) {
    var number = code >= 48 && code <= 57 ? code - 48 : (code >= 96 && code <= 105 ? code - 96 : -1);
    if (code === 13 && !event.repeat) return;
    event.preventDefault();
    if (number >= 0 && !event.repeat) enterPinDigit(String(number));
    else if (code === 8) erasePinDigit();
    else if (code === 461 || code === 27) closeSettingsPin(true);
    else if (code >= 37 && code <= 40) moveFocus(['left', 'up', 'right', 'down'][code - 37]);
  }

  function loadBundledCatalog() {
    try { var saved = JSON.parse(store.getItem('vio.webos.iedemCatalog') || 'null'); if (Array.isArray(saved) && saved.length) { state.catalogReady = true; setChannelsFromTemplate(saved, 'http://' + config.streamServer); return; } } catch (e) {}
    relativeJson('../../catalog/index.json', function (error, index) {
      if (error || !index || !Array.isArray(index.parts)) { status('Не удалось открыть встроенный каталог VIO', true); return; }
      var rows = [], part = 0;
      function next() {
        if (part >= index.parts.length) {
          state.catalogReady = true;
          setChannelsFromTemplate(rows, index.streamBase);
          return;
        }
        relativeJson('../../catalog/' + index.parts[part++], function (partError, data) {
          if (partError || !Array.isArray(data)) { status('Каталог VIO повреждён', true); return; }
          rows = rows.concat(data); next();
        });
      }
      next();
    });
  }
  function setChannelsFromTemplate(rows, base) {
    var server = config.streamServer || text(base).replace(/^https?:\/\//, '').replace(/\/$/, '');
    state.iedemChannels = rows.map(function (row, index) {
      return {
        addedAt: row.addedAt || row.added_at, now: row.now, next: row.next, id: row.id || 'vio_' + index, name: row.name || 'Канал', category: row.category || 'Общие',
        logo: row.logo || '', number: row.number || index + 1, epgId: row.epgId || '',
        url: config.key ? 'https://' + server + '/iptv/' + encodeURIComponent(config.key) + '/' + row.streamPath : ''
      };
    });
    catalogUpdated('iedem', 'iEdem · каталог VIO');
  }
  function loadSharedServer() {
    if (!config.vioServer) return false;
    var base = config.vioServer.replace(/\/$/, ''); status('Подключаем общий сервер VIO…');
    xhr('GET', base + '/api/channels', null, function (error, data) {
      if (error || !data || !Array.isArray(data.channels) || !data.channels.length) {
        status('Общий сервер недоступен — открыт встроенный каталог', true);
        config.vioServer = ''; saveConfig(); loadBundledCatalog(); return;
      }
      state.iedemChannels = data.channels;
      catalogUpdated('iedem', 'iEdem · общий сервер VIO');
    });
    return true;
  }
  function tvTeamUrl(value) {
    value = text(value).replace(/^\s+|\s+$/g, '');
    if (/^https?:\/\/[^\s]+$/i.test(value)) return value;
    if (/^[A-Za-z0-9_-]{8,128}$/.test(value)) return 'https://hls.gd/pl/11/' + value + '/playlist.m3u8';
    return '';
  }
  function parseM3u(body) {
    var lines = text(body).replace(/^\uFEFF/, '').split(/\r?\n/), channels = [], meta = null, i, line, comma, attrs, match, occurrence = {};
    if (!lines.length || lines[0].replace(/^\s+|\s+$/g, '').indexOf('#EXTM3U') !== 0) throw new Error('TV.Team вернул не M3U-плейлист');
    var header = playlistAttrs(lines[0]);
    for (i = 1; i < lines.length; i++) {
      line = lines[i].replace(/^\s+|\s+$/g, '');
      if (line.indexOf('#EXTINF:') === 0) {
        comma = m3uTitleComma(line);
        if (comma === -2) { meta = null; continue; }
        attrs = playlistAttrs(comma < 0 ? line : line.slice(0, comma));
        meta = { name: comma < 0 ? (attrs['tvg-name'] || 'Канал') : (line.slice(comma + 1).replace(/^\s+|\s+$/g, '') || attrs['tvg-name'] || 'Канал'), category: attrs['group-title'] || 'Общие', logo: attrs['tvg-logo'] || '', epgId: attrs['tvg-id'] || '', epgName: attrs['tvg-name'] || '' };
        meta.rating = attrs['tvg-rating'] || attrs.rating;
        meta.country = attrs['tvg-country'];
        meta.language = attrs['tvg-language'];
        meta.archive = viewing.normalizeArchive(attrs.catchup || header.catchup, attrs['catchup-source'] || header['catchup-source'], attrs['catchup-days'] || attrs['tvg-rec'] || attrs.timeshift || header['catchup-days'] || header.timeshift);
        if (!(attrs.catchup || header.catchup || attrs['catchup-source'] || header['catchup-source'])) {
          var timeshift = Number(attrs.timeshift || header.timeshift || 0);
          if (timeshift > 0) meta.hlsArchive = viewing.normalizeArchive('flussonic', '', timeshift);
        }
      } else if (meta && line.indexOf('#EXTGRP:') === 0) meta.category = line.slice(8).replace(/^\s+|\s+$/g, '') || 'Общие';
      else if (meta && line && line.charAt(0) !== '#' && /^https?:\/\//i.test(line)) {
        if (!meta.archive && /\.m3u8(?:[?#]|$)/i.test(line) && meta.hlsArchive) meta.archive = meta.hlsArchive;
        var token = meta.epgId + '\u0000' + meta.name + '\u0000' + meta.category, ordinal = occurrence[token] || 0; occurrence[token] = ordinal + 1;
        channels.push({ id: 'tvteam-' + channels.length + '-' + ordinal, number: channels.length + 1, name: meta.name.slice(0, 160), category: meta.category.slice(0, 100), logo: meta.logo, epgId: meta.epgId, epgName: meta.epgName, rating: meta.rating, country: meta.country, language: meta.language, archive: meta.archive, url: line.replace(/^http:\/\/([^/]*\.)?hls\.gd/i, 'https://$1hls.gd') }); meta = null;
        if (channels.length >= 20000) break;
      }
    }
    if (!channels.length) throw new Error('В плейлисте TV.Team нет каналов'); return channels;
  }
  function playlistAttrs(value) {
    var result = Object.create(null), match, regex = /([\w-]+)="([^"]*)"/g;
    while ((match = regex.exec(value))) result[match[1].toLowerCase()] = match[2];
    return result;
  }
  function loadTvTeam() {
    var url = tvTeamUrl(config.tvTeamAccess); if (!url) { switchView('settings'); showToast('Введите токен или HTTPS-ссылку TV.Team'); return; }
    if (state.tvTeamLoadUrl === url) return;
    state.tvTeamLoadUrl = url;
    status('Загружаем зарегистрированные каналы TV.Team…'); xhrText(url, function (error, body) {
      if (state.tvTeamLoadUrl === url) state.tvTeamLoadUrl = null;
      if (tvTeamUrl(config.tvTeamAccess) !== url) return;
      if (error) { status(error.message, true); showToast(error.message); return; }
      try {
        state.tvTeamChannels = parseM3u(body);
        var header = /(?:x-tvg-url|url-tvg|tvg-url)="([^"]+)"/i.exec(body.split(/\r?\n/, 1)[0]);
        state.tvGuideUrl = guideUrl(header && header[1].split(',')[0]);
        try {
          store.setItem('vio.webos.tvteamCatalog', JSON.stringify(state.tvTeamChannels));
          store.setItem('vio.webos.tvGuideUrl', state.tvGuideUrl);
          store.setItem('vio.webos.tvTeamArchiveSchema', '2');
        } catch (saveError) {}
        catalogUpdated('tvteam', 'TV.Team');
      }
      catch (e) { status(e.message, true); showToast(e.message); }
    });
  }
  function activateSource(source) {
    stopPreview();
    state.favoritesMode = false;
    $('manageFavorites').className = 'favorites-manage focusable';
    $('categoryLabel').textContent = 'Категории';
    archiveUI.reset(); state.source = source; config.source = source; saveConfig();
    $('sourceIedem').className = 'source-tab focusable' + (source === 'iedem' ? ' selected' : ''); $('sourceTvTeam').className = 'source-tab focusable' + (source === 'tvteam' ? ' selected' : '');
    $('sourceFavorites').className = 'source-tab favorites-tab focusable';
    state.category = 'Все каналы'; smart.schedule();
    if (sourceChannels(source).length) {
      catalogUpdated(source, sourceLabel(source));
      if (source === 'tvteam' && tvTeamUrl(config.tvTeamAccess) && store.getItem('vio.webos.tvTeamArchiveSchema') !== '2') loadTvTeam();
      return;
    }
    state.allChannels = []; state.channels = []; state.categories = [];
    renderChannels(); renderCategories(); selectChannel(null, false);
    if (source === 'tvteam') loadTvTeam();
    else if (!loadSharedServer()) loadBundledCatalog();
  }
  function sourceChannels(source) { return source === 'tvteam' ? state.tvTeamChannels : state.iedemChannels; }
  function sourceLabel(source) { return source === 'tvteam' ? 'TV.Team' : 'iEdem'; }
  function favoriteKey(channel) {
    return JSON.stringify([channel.provider, lower(channel.name).trim(), lower(channel.category).trim(), text(channel.epgId)]);
  }
  function catalogUpdated(source, label) {
    var channels = sourceChannels(source);
    channels.forEach(function (channel) { channel.provider = source; });
    if (onlyMode && !state.playerItem && $('releaseBox').hidden) onlyShow(onlyList, onlyIndex);
    if (state.favoritesMode) { renderFavorites(false); return; }
    if (state.source !== source) return;
    state.allChannels = channels.filter(channelAllowed);
    finishChannels(label + ' · ' + channels.length + ' каналов');
  }
  function openFavorites() {
    switchView('tv', false);
    stopPreview();
    state.favoritesMode = true; smart.schedule();
    state.favoriteGroupId = '';
    $('manageFavorites').className = 'favorites-manage focusable active';
    $('categoryLabel').textContent = 'Папки';
    $('sourceIedem').className = 'source-tab focusable';
    $('sourceTvTeam').className = 'source-tab focusable';
    $('sourceFavorites').className = 'source-tab favorites-tab focusable selected';
    renderFavorites(true);
    focusControl($('categoryList').querySelector('.selected'));
    if (!state.iedemChannels.length && !loadSharedServer()) loadBundledCatalog();
    if (!state.tvTeamChannels.length && tvTeamUrl(config.tvTeamAccess)) loadTvTeam();
  }
  function renderFavorites(entering) {
    var available = Object.create(null), current = state.currentChannel;
    var focusedRow = $('channelList').contains(document.activeElement);
    var folderFocus = document.activeElement.getAttribute('data-favorite-group');
    var activeGroup = getFavoriteGroup(state.favoriteGroupId);
    state.iedemChannels.concat(state.tvTeamChannels).forEach(function (channel) { available[favoriteKey(channel)] = channel; });
    state.allChannels = state.favoriteMembership.map(function (key) { return available[key]; }).filter(function (channel) { return channel && channelAllowed(channel); });
    state.category = activeGroup ? activeGroup.name : 'Общее избранное';
    renderFavoriteCategories(activeGroup);
    if (!entering && folderFocus !== null) {
      Array.prototype.forEach.call($('categoryList').children, function (row) {
        if (row.getAttribute('data-favorite-group') === folderFocus) focusControl(row);
      });
    }
    var keys = activeGroup ? activeGroup.channels : state.favorites;
    state.channels = orderChannels(keys.map(function (key) { return available[key]; }).filter(function (channel) { return channel && channelAllowed(channel); }));
    renderChannels();
    if (current && !entering && focusedRow && focusChannelRow(current)) return;
    if (entering || focusedRow) {
      var first = $('channelList').querySelector('[data-channel-id]') || $('categoryList').querySelector('.selected');
      first.focus();
    } else if (!state.playerItem && state.channels.indexOf(current) < 0) selectChannel(state.channels[0] || null, false);
    if (!state.channels.length) selectChannel(null, false);
  }
  function getFavoriteGroup(id) {
    var match = null;
    state.favoriteGroups.some(function (group) { if (group.id !== id) return false; match = group; return true; });
    return match;
  }
  function renderFavoriteCategories(active) {
    var list = $('categoryList'), offset = list.scrollTop, fragment = document.createDocumentFragment();
    [{id: '', name: 'Общее избранное'}].concat(state.favoriteGroups).forEach(function (group) {
      var selected = group.id === (active ? active.id : ''), button = document.createElement('button');
      button.className = 'category focusable' + (selected ? ' selected' : '');
      button.textContent = group.name; button.setAttribute('data-favorite-group', group.id);
      button.onclick = function () { state.favoriteGroupId = group.id; renderFavorites(true); };
      fragment.appendChild(button);
    });
    var create = document.createElement('button');
    create.className = 'category focusable';
    create.textContent = '+ Новая папка';
    create.setAttribute('data-favorite-group', 'new-folder');
    create.onclick = function () {
      state.favoriteDialog = {mode: 'manage', previousFocus: create};
      $('favoritesDialog').className = 'favorites-overlay open';
      editFavoriteGroup(null);
    };
    fragment.appendChild(create);
    list.innerHTML = ''; list.appendChild(fragment); list.scrollTop = offset;
  }
  function favoriteState() { return {version: 2, all: state.favorites, groups: state.favoriteGroups}; }
  function saveFavoriteLists(value, channel) {
    try { store.setItem('vio.webos.favoriteLists', JSON.stringify(value)); }
    catch (error) { showToast('Не удалось сохранить избранное'); return false; }
    state.favorites = value.all; state.favoriteGroups = value.groups;
    state.favoriteMembership = favoriteLists.membership(value);
    if (state.favoritesMode) renderFavorites(false);
    else if (channel) {
      var row = channelRow(channel);
      if (row) row.lastChild.textContent = state.favoriteMembership.indexOf(favoriteKey(channel)) >= 0 ? '★' : '▶';
    }
    return true;
  }
  function toggleFavorite(channel) {
    if (!channel || !channel.provider || !channelAllowed(channel)) return;
    openFavoriteDialog('assign', channel);
  }
  function openFavoriteDialog(mode, channel) {
    state.favoriteDialog = {mode: mode, channel: channel || null, previousFocus: document.activeElement};
    $('favoritesDialog').className = 'favorites-overlay open';
    renderFavoriteDialog();
  }
  function closeFavoriteDialog() {
    var dialog = state.favoriteDialog;
    if (!dialog) return;
    clearTimeout(dialog.closeTimer);
    state.favoriteDialog = null;
    $('favoritesDialog').className = 'favorites-overlay';
    if (dialog.previousFocus && document.body.contains(dialog.previousFocus)) focusControl(dialog.previousFocus);
    else if (dialog.channel && focusChannelRow(dialog.channel)) return;
    else if (state.favoritesMode) focusControl($('manageFavorites'));
  }
  function favoriteDialogButton(label, action, pressed, choice) {
    var button = document.createElement('button');
    button.className = 'favorites-dialog-row focusable'; button.textContent = label;
    if (pressed !== undefined) button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    if (choice !== undefined) button.setAttribute('data-favorite-choice', choice);
    button.onclick = action; $('favoritesDialogRows').appendChild(button);
    return button;
  }
  function editFavoriteGroup(group) {
    var dialog = state.favoriteDialog;
    clearTimeout(dialog.closeTimer);
    dialog.returnMode = dialog.mode; dialog.mode = 'name'; dialog.group = group;
    renderFavoriteDialog();
  }
  function saveFavoriteGroup() {
    var dialog = state.favoriteDialog, input = $('favoriteGroupName');
    var id = dialog.group ? dialog.group.id : 'fav-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    var value = favoriteLists.saveGroup(favoriteState(), id, input.value);
    if (!value) {
      $('favoritesDialogHint').textContent = 'Введите уникальное название папки';
      focusControl(input); return;
    }
    if (dialog.returnMode === 'assign' && dialog.channel) value = favoriteLists.toggleGroup(value, id, favoriteKey(dialog.channel));
    if (!saveFavoriteLists(value, dialog.channel)) return;
    if (dialog.returnMode === 'assign') { dialog.mode = 'assign'; finishFavoriteChoice(id, 'Канал добавлен в папку'); return; }
    state.favoriteGroupId = id; renderFavorites(false);
    closeFavoriteDialog();
    focusControl($('categoryList').querySelector('.selected'));
  }
  function finishFavoriteChoice(choice, message) {
    var dialog = state.favoriteDialog;
    renderFavoriteDialog(choice);
    $('favoritesDialogHint').textContent = message;
    clearTimeout(dialog.closeTimer);
    dialog.closeTimer = setTimeout(function () {
      if (state.favoriteDialog === dialog) closeFavoriteDialog();
    }, 2000);
  }
  function renderFavoriteDialog(selectedChoice) {
    var dialog = state.favoriteDialog, list = $('favoritesDialogRows'), active = getFavoriteGroup(state.favoriteGroupId), focus;
    list.innerHTML = ''; list.scrollTop = 0;
    $('favoritesDialogTitle').textContent = 'Папки избранного';
    if (dialog.mode === 'assign') {
      var channel = dialog.channel, key = favoriteKey(channel), inAll = state.favorites.indexOf(key) >= 0;
      $('favoritesDialogTitle').textContent = 'Выберите папку для канала';
      $('favoritesDialogHint').textContent = channel.name + ' · ' + sourceLabel(channel.provider);
      var grouped = state.favoriteGroups.some(function (group) { return group.channels.indexOf(key) >= 0; });
      if (!grouped) focus = favoriteDialogButton(inAll ? 'Убрать из общего списка' : 'Только в общее избранное', function () {
        if (saveFavoriteLists(favoriteLists.toggleAll(favoriteState(), key), channel)) finishFavoriteChoice('all', inAll ? 'Канал убран из избранного' : 'Канал добавлен в избранное');
      }, undefined, 'all');
      state.favoriteGroups.forEach(function (group) {
        var exists = group.channels.indexOf(key) >= 0;
        var row = favoriteDialogButton((exists ? '✓  ' : '+  ') + group.name, function () {
          if (saveFavoriteLists(favoriteLists.toggleGroup(favoriteState(), group.id, key), channel)) finishFavoriteChoice(group.id, exists ? 'Канал убран из папки' : 'Канал добавлен в папку');
        }, exists, group.id);
        if (!focus || selectedChoice === group.id || (!selectedChoice && active && active.id === group.id)) focus = row;
      });
      favoriteDialogButton('+ Новая папка', function () { editFavoriteGroup(null); }, undefined, 'new');
    } else if (dialog.mode === 'name') {
      $('favoritesDialogTitle').textContent = dialog.group ? 'Переименовать папку' : 'Новая папка';
      $('favoritesDialogHint').textContent = 'Введите название и нажмите «Сохранить»';
      focus = document.createElement('input'); focus.type = 'text'; focus.id = 'favoriteGroupName';
      focus.className = 'focusable'; focus.maxLength = 48; focus.setAttribute('aria-label', 'Название папки');
      focus.value = dialog.group ? dialog.group.name : ''; list.appendChild(focus);
      favoriteDialogButton(dialog.returnMode === 'assign' ? 'Создать и добавить канал' : 'Сохранить', saveFavoriteGroup);
    } else if (dialog.mode === 'delete' && active) {
      $('favoritesDialogTitle').textContent = 'Удалить папку «' + active.name + '»?';
      $('favoritesDialogHint').textContent = 'Каналы из других списков сохранятся';
      focus = favoriteDialogButton('Отмена', function () { dialog.mode = 'manage'; renderFavoriteDialog(); });
      favoriteDialogButton('Удалить папку', function () {
        if (saveFavoriteLists(favoriteLists.removeGroup(favoriteState(), active.id))) {
          state.favoriteGroupId = ''; renderFavorites(false); closeFavoriteDialog();
        }
      });
    } else {
      $('favoritesDialogHint').textContent = active ? 'Выбрана папка «' + active.name + '»' : 'Выберите папку слева, чтобы переименовать или удалить её';
      focus = favoriteDialogButton('+ Новая папка', function () { editFavoriteGroup(null); }, undefined, 'new');
      if (active) {
        favoriteDialogButton('Переименовать', function () { editFavoriteGroup(active); });
        favoriteDialogButton('Удалить папку', function () { dialog.mode = 'delete'; renderFavoriteDialog(); });
      }
    }
    focusControl(focus || $('favoritesDialogClose'));
  }
  function finishChannels(message) {
    personalApply();
    if (state.previewChannel && state.allChannels.indexOf(state.previewChannel) < 0) stopPreview();
    filterChannels(); renderCategories();
    if (state.channels.indexOf(state.currentChannel) < 0) selectChannel(state.channels[0] || null, false);
    refreshGuide(); status(message, false);
  }
  function filterChannels() {
    var restoreFocus = $('channelList').contains(document.activeElement), selected = state.currentChannel;
    var favoriteGroup = state.favoritesMode && getFavoriteGroup(state.favoriteGroupId);
    var channels = state.allChannels;
    if (state.favoritesMode) {
      var index = Object.create(null);
      channels.forEach(function (channel) { index[favoriteKey(channel)] = channel; });
      channels = (favoriteGroup ? favoriteGroup.channels : state.favorites).map(function (key) { return index[key]; }).filter(Boolean);
    } else if (!state.favoritesMode && state.category !== 'Все каналы') {
      channels = smart.active() ? smart.rows(channels) : channels.filter(function (channel) { return (channel.category || 'Общие') === state.category; });
    }
    smart.schedule(); state.channels = orderChannels(channels);
    renderChannels();
    if (restoreFocus && !focusChannelRow(selected)) {
      var first = $('channelList').querySelector('button');
      focusControl(first || selectedSourceButton());
    }
  }
  function orderChannels(channels) { return viewing.sortChannels(channels, config.channelOrder, favoriteKey, state.favoriteMembership, state.recentChannels); }
  function rememberChannel(channel) {
    if (!channel || !channel.provider) return;
    var key = favoriteKey(channel);
    if (state.recentChannels[0] === key) return;
    state.recentChannels = [key].concat(state.recentChannels.filter(function (previous) { return previous !== key; })).slice(0, 100);
    try { store.setItem('vio.webos.recentChannels', JSON.stringify(state.recentChannels)); } catch (error) {}
  }
  function renderCategories() {
    var box = $('categoryList'); box.innerHTML = '';
    box.scrollTop = 0;
    smart.categories(box,function (category) {
      var button = document.createElement('button'); button.className = 'category focusable' + (state.category === category ? ' selected' : '');
      button._category = category; button.textContent = category;
      button.onclick = function () { chooseCategory(category); };
      box.appendChild(button);
    });
  }
  function chooseCategory(category) {
    state.category = category; filterChannels();
    var buttons = $('categoryList').querySelectorAll('button'), i;
    for (i = 0; i < buttons.length; i++) buttons[i].className = 'category focusable' + (buttons[i]._category === category ? ' selected' : '');
    var first = $('channelList').querySelector('.focusable'); if (first) focusControl(first); else selectChannel(null,false);
  }
  function channelLogo(channel) {
    var logo = document.createElement('div'); logo.className = 'channel-logo';
    logo.textContent = text(channel.name).slice(0, 2).toUpperCase();
    if (!smart.active() && channel.logo) logo.setAttribute('data-logo', channel.logo);
    return logo;
  }
  function channelNumber(channel) {
    var number = String(channel.number || 0);
    return number.length < 3 ? ('000' + number).slice(-3) : number;
  }
  function visibleStackRows(box, extra) {
    var rows = box.children;
    if (!box.clientHeight || !rows.length || !rows[0].classList.contains('focusable')) return [];
    var step = rows[1] ? rows[1].offsetTop - rows[0].offsetTop : rows[0].offsetHeight;
    if (step <= 0) return [];
    var start = Math.max(0, Math.floor(box.scrollTop / step) - extra);
    var stop = Math.min(rows.length, Math.ceil((box.scrollTop + box.clientHeight) / step) + extra);
    return Array.prototype.slice.call(rows, start, stop);
  }
  var artCache = [];
  function cachedArt(url) {
    for (var i = 0; i < artCache.length; i++) {
      if (artCache[i].src === url && artCache[i].naturalWidth) return artCache[i];
    }
    return null;
  }
  function rememberArt(image) {
    if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 2000000) return;
    var limit = config.light ? 2000000 : 6000000;
    var pixels = image.naturalWidth * image.naturalHeight;
    artCache = artCache.filter(function (entry) {
      if (entry.src === image.src) return false;
      pixels += entry.naturalWidth * entry.naturalHeight;
      return pixels <= limit;
    });
    artCache.unshift(image.cloneNode(false));
    artCache.length = Math.min(artCache.length, config.light ? 24 : 80);
  }
  var logoFrame = null;
  function refreshChannelLogos() {
    if (logoFrame !== null) return;
    logoFrame = window.requestAnimationFrame(function () {
      logoFrame = null;
      visibleStackRows($('channelList'), 2).forEach(function (row) {
        var logo = row.firstElementChild, url = logo && logo.getAttribute('data-logo');
        if (!url) return;
        logo.removeAttribute('data-logo');
        var cached = cachedArt(url);
        if (cached) {
          logo.textContent = '';
          logo.appendChild(cached.cloneNode(false));
          return;
        }
        var image = document.createElement('img');
        image.onload = function () { rememberArt(image); logo.textContent = ''; logo.appendChild(image); };
        image.src = url;
      });
    });
  }
  var channelStart = 0;
  function renderChannels(center) {
    var limit = config.light ? 22 : 36;
    channelStart = Math.max(0, Math.min(state.channels.length - limit, (center || 0) - Math.floor(limit / 2)));
    var box = $('channelList'), fragment = document.createDocumentFragment();
    box.innerHTML = ''; $('channelCount').textContent = state.channels.length; $('channelHeading').textContent = state.category || 'Все каналы';
    box.scrollTop = 0;
    state.channels.slice(channelStart, channelStart + limit).forEach(function (channel) {
      var button = document.createElement('button'); button.className = 'channel focusable'; button.setAttribute('data-channel-id', channel.id); button.appendChild(channelLogo(channel));
      var info = document.createElement('div'); info.className = 'channel-info';
      var title = document.createElement('div'); title.className = 'channel-name'; title.textContent = channelNumber(channel) + '  ' + channel.name;
      var group = document.createElement('div'); group.className = 'channel-group'; group.textContent = state.favoritesMode ? sourceLabel(channel.provider) + ' · ' + channel.category : (channel.now && channel.now.title ? channel.now.title : (channel.category || 'Общие'));
      info.appendChild(title); info.appendChild(group); button.appendChild(info);
      var play = document.createElement('span'); play.className = 'channel-play'; play.textContent = state.favoriteMembership.indexOf(favoriteKey(channel)) >= 0 ? '★' : '▶'; button.appendChild(play);
      button.onfocus = function () { selectChannel(channel, false); };
      button.onclick = function () { activateChannel(channel); };
      fragment.appendChild(button);
    });
    box.appendChild(fragment);
    if (!state.channels.length) renderEmpty(box, state.favoritesMode ? 'Выберите канал и нажмите жёлтую кнопку' : smart.empty());
    else refreshChannelLogos();
    updateChannelPager();
  }
  function updateChannelPager() {
    var index = state.channels.indexOf(state.currentChannel);
    $('channelPageBack').disabled = index <= 0;
    $('channelPageForward').disabled = state.channels.length < 2 || index >= state.channels.length - 1;
  }
  function pageChannels(direction) {
    var box = $('channelList'), rows = box.children;
    if (state.channels.length < 2) return;
    var index = Math.max(0, state.channels.indexOf(state.currentChannel));
    var step = rows[1].offsetTop - rows[0].offsetTop;
    if (step <= 0) return;
    var pageSize = Math.max(1, Math.floor(box.clientHeight / step));
    var target = Math.max(0, Math.min(state.channels.length - 1, index + direction * pageSize));
    focusControl(channelAt(target));
  }
  function selectChannel(channel, play) {
    if (channel && !channelAllowed(channel)) channel = null;
    state.currentChannel = archiveUI.change(channel);
    updateChannelPager();
    $('openArchive').disabled = !(channel && channel.url);
    if (!channel) {
      $('nowTitle').textContent = state.favoritesMode ? 'Избранное' : 'Каталог VIO';
      $('nowProgram').textContent = ''; $('nowGroup').textContent = ''; $('programTime').textContent = '';
      $('nextProgram').textContent = ''; $('afterNextProgram').textContent = ''; $('programProgress').style.width = '0';
      $('playCurrent').disabled = true; return;
    }
    $('nowTitle').textContent = channelNumber(channel) + ' · ' + channel.name;
    $('nowGroup').textContent = (channel.category || 'Общие') + ' · ' + sourceLabel(channel.provider);
    renderProgramme();
    if (state.favoritesMode) refreshGuide();
    $('playCurrent').disabled = false; $('nowLogo').innerHTML = '';
    $('nowLogo').className = !smart.active() && channel.logo ? 'now-logo' : 'now-logo fallback';
    if (!smart.active() && channel.logo) { var image = document.createElement('img'); image.src = channel.logo; image.onerror = function () { if (!image.parentNode) return; $('nowLogo').className = 'now-logo fallback'; $('nowLogo').textContent = 'VIO'; }; $('nowLogo').appendChild(image); }
    else $('nowLogo').textContent = 'VIO';
    $('playCurrent').textContent = state.previewChannel === channel ? 'На весь экран' : 'Включить предпросмотр';
    if (play) activateChannel(channel);
    else if (state.view === 'tv' && !onlyMode && !smart.active() && config.autoplay && channel.url && state.previewChannel !== channel) startPreview(channel);
  }
  function guideUrl(value) {
    var url = text(value).trim().replace(/^http:\/\/((?:epg\.team|tv\.team)\/)/i, 'https://$1');
    return /^https:\/\/[^\s]+$/i.test(url) ? url : '';
  }
  function guideCandidates(source) {
    var urls = source === 'tvteam' ? [state.tvGuideUrl, 'https://epg.team/tvteam.0.1.xml.gz', 'https://cdn.epg.one/edem.xml'] : ['https://cdn.epg.one/edem.xml'];
    return urls.filter(function (url, index) { return url && urls.indexOf(url) === index; });
  }
  function exitArchive() {
    var session = state.archive;
    state.archive = null;
    switchView('tv', false);
    if (!session || !focusChannelRow(session.channel)) focusControl($('sourceIedem'));
  }
  function openArchive() {
    var channel = state.currentChannel;
    if (!channel || !channelAllowed(channel) || !channel.url) return;
    if (channel.provider === 'tvteam' && !channel.archive) {
      showToast('Плейлист TV.Team не указал архив для этого канала'); return;
    }
    if (!archiveUI.days(channel)) { showToast('Запись недоступна'); return; }
    var session = {channel: channel, rows: [], loading: true};
    var candidates = guideCandidates(channel.provider);
    var hours = channel.provider === 'iedem' ? 96 : Math.min(channel.archive.days, 7) * 24;
    var week = 'https://epg.team/tvteam.7.1.xml.gz';
    if (channel.provider === 'tvteam') candidates.unshift('https://epg.team/tvteam.1.1.xml.gz');
    if (hours > 24) candidates.unshift(week);
    state.archive = session;
    switchView('archive');
    renderArchive();
    function loadNext() {
      if (state.archive !== session || state.view !== 'archive') return;
      if (!candidates.length) { session.loading = false; renderArchive(); return; }
      var url = candidates.shift();
      // Different providers can reuse numeric XMLTV IDs.
      var target = url === week && channel.provider === 'iedem' ? {id: channel.id, name: channel.name} : channel;
      window.VIOGuide.load(url, [target], function (lookup) {
        if (state.archive !== session || state.view !== 'archive') return;
        if (lookup) session.rows = viewing.archiveChronological(lookup(channel).filter(function (row) { return !!viewing.archiveUrl(channel, row); }));
        if (!session.rows.length) { loadNext(); return; }
        session.loading = false; renderArchive();
        var first = $('archiveGrid').querySelector('.focusable'); if (first) focusControl(first);
      }, hours);
    }
    loadNext();
  }
  var archiveUI=(function(state,viewing,allowed,play,toast,empty,clock,focus){
  var saved,launch,video;
  function release(){launch=null;}
  function reset(){saved=null;release();state.archive=null;}
  function change(channel){if(channel!==state.currentChannel)reset();return channel;}
  function days(channel){
    var depth=channel.provider==='iedem'?4:channel.provider==='tvteam'&&channel.archive&&channel.archive.days;
    return typeof depth==='number'&&isFinite(depth)&&depth>0?Math.min(depth,7):0;
  }
  function valid(channel,row,now){
    return channel===state.currentChannel&&allowed(channel)&&days(channel)>0&&
      row.start>=now-days(channel)*86400000&&row.start<row.stop&&row.stop<=now&&
      !!viewing.archiveUrl(channel,row,now);
  }
  function timestamp(){return new Event('archiveSource').timeStamp;}
  function bind(element,requested,effective){
    if(!launch||element!==video||launch.item!==state.playerItem||requested!==launch.item.url)return null;
    var link=document.createElement('a');link.href=effective;
    launch.since=timestamp();launch.ready=launch.playing=false;
    return launch.source={href:link.href,requested:requested};
  }
  function blob(){
    var child=video.querySelector('source');
    var url=video.src||(child&&child.src);
    return url&&url.indexOf('blob:')===0?url:null;
  }
  function attached(source,player){
    if(source&&launch&&launch.source===source&&source.hls===player&&player.media===video){
      var url=blob();
      if(url&&(!source.assigned||source.assigned===url))source.blob=url;
    }
  }
  function media(event){
    var item=state.playerItem;
    if(!launch||launch.item!==item||launch.session!==state.archive||state.playerSource!=='archive'||
       item.archiveChannel!==state.currentChannel||event.timeStamp<launch.since)return;
    var source=launch.source;
    if(source&&source.requested!==item.url)return;
    var nativeMatch=window.VIOAndroid&&window.VIOAndroid.archiveMedia?
      window.VIOAndroid.archiveMedia(video,item.url,event):null;
    if(nativeMatch!==null){if(!nativeMatch)return;}
    else if(source&&source.hls){
      if(!source.active()||source.hls.media!==video||!source.blob||
         blob()!==source.blob||video.currentSrc!==source.blob)return;
    }else if(!source||video.currentSrc!==source.href)return;
    if(event.type==='loadedmetadata'){
      launch.ready=video.readyState>=1;launch.playing=false;launch.since=event.timeStamp;return;
    }
    if(event.type==='error'){
      launch.ready=launch.playing=false;
      if(matches(item.archiveChannel,item.programme))saved=null;
    }else if(event.type==='playing'){
      launch.playing=launch.ready&&video.readyState>=2&&!video.paused&&!video.error;
      if(launch.playing)launch.since=event.timeStamp;
      return;
    }else{
      if(!launch.playing||video.error||video.seeking)return;
      var seconds=Math.floor(item.offset+video.currentTime);
      if(video.ended||item.programme.start+(seconds+1)*1000>=item.programme.stop){
        if(matches(item.archiveChannel,item.programme))saved=null;
      }else if(video.currentTime>0&&valid(item.archiveChannel,item.programme,Date.now())){
        saved={channel:item.archiveChannel,start:item.programme.start,stop:item.programme.stop,seconds:seconds};
      }
    }
    if(state.archive.label)state.archive.label();
  }
  function matches(channel,row){
    return saved&&saved.channel===channel&&saved.start===row.start&&saved.stop===row.stop;
  }
  function date(time){
    var d=new Date(time);
    return ('0'+d.getDate()).slice(-2)+'.'+('0'+(d.getMonth()+1)).slice(-2);
  }
  function render(){
    var session=state.archive,grid=document.getElementById('archiveGrid');
    if(!session)return;
    if(!video){
      video=document.getElementById('video');
      ['loadedmetadata','playing','timeupdate','ended','error'].forEach(function(name){video.addEventListener(name,media);});
    }
    var channel=session.channel,now=Date.now(),boundary=now-days(channel)*86400000;
    document.getElementById('archiveHeading').textContent=channel.name;
    var bar=document.getElementById('archiveDays');
    if(!bar){
      bar=document.createElement('div');bar.id='archiveDays';
      bar.style.cssText='position:absolute;top:88px;left:22px;right:22px;display:flex;text-align:center;font-size:19px';
      grid.parentNode.insertBefore(bar,grid);grid.style.top='158px';
    }
    var rows=session.rows.filter(function(row){return valid(channel,row,now);});
    bar.textContent='';
    for(var start=boundary;start<now;start=end){
      var d=new Date(start),end=Math.min(now,new Date(d.getFullYear(),d.getMonth(),d.getDate()+1).getTime());
      var cell=document.createElement('div'),segments=[];
      cell.style.cssText='flex:1;margin:0 2px';
      cell.textContent=date(start);
      rows.forEach(function(row){
        if(row.start>=end||row.stop<=start)return;
        var a=100*(Math.max(start,row.start)-start)/(end-start),b=100*(Math.min(end,row.stop)-start)/(end-start);
        segments.push('linear-gradient(to right,transparent '+a+'%,#c9b3ff '+a+'%,#c9b3ff '+b+'%,transparent '+b+'%)');
      });
      var line=document.createElement('div');line.style.cssText='height:5px;background-color:#555';
      line.style.backgroundImage=segments.join(',');cell.appendChild(line);
      cell.appendChild(document.createTextNode(segments.length?(start===boundary?clock(start):'00:00')+'–'+(end===now?clock(end):'24:00'):'—'));
      bar.appendChild(cell);
    }
    var selected=document.activeElement.archiveRow,restore,labels=[];
    grid.textContent='';
    session.label=function(){labels.forEach(function(label){label();});};
    if(!rows.length){
      if(!session.loading)saved=null;
      empty(grid,session.loading?'Загружаем прошедшие передачи…':'Нет доступных записей по телепрограмме');
      if(selected)focus(document.getElementById('archiveClose'));
      return;
    }
    rows.forEach(function(row){
      var button=document.createElement('button'),time=document.createElement('span'),title=document.createElement('strong');
      button.className='archive-row focusable';button.archiveRow=row;
      if(selected===row)restore=button;
      time.textContent=date(row.start)+' · '+clock(row.start)+'–'+clock(row.stop);
      labels.push(function(){
        var seconds=matches(channel,row)?saved.seconds:0;
        title.textContent=(seconds?'Продолжить '+Math.floor(seconds/60)+':'+('0'+seconds%60).slice(-2)+' · ':'')+row.title;
      });
      button.appendChild(time);button.appendChild(title);
      button.onclick=function(){
        if(state.archive!==session||state.view!=='archive'||state.playerItem)return;
        var at=Date.now(),offset=matches(channel,row)?saved.seconds:0;
        var url=valid(channel,row,at)&&viewing.archiveUrl(channel,{start:row.start+offset*1000,stop:row.stop},at);
        if(!url){saved=null;toast('Запись недоступна');render();return;}
        var item={name:row.title,category:channel.category,channelName:channel.name,rating:channel.rating,
          adult:viewing.isAdult(channel),provider:channel.provider,url:url,archiveChannel:channel,programme:row,offset:offset};
        launch={item:item,session:session,since:timestamp()};
        play(item,'archive');
      };
      grid.appendChild(button);
    });
    session.label();
    if(selected)focus(restore||grid.firstElementChild);
  }
  return {bind:bind,attached:attached,release:release,reset:reset,change:change,days:days,valid:valid,render:render};
})(state,viewing,channelAllowed,openPlayer,showToast,renderEmpty,programmeClock,focusControl);
function renderArchive() {archiveUI.render();}
function refreshGuide() {
    var source = (state.currentChannel && state.currentChannel.provider) || state.source;
    var channels = sourceChannels(source), job = state.guides[source];
    if (!channels.length || (job && job.channels === channels && (job.loading || Date.now() < job.expires))) return;
    var urls = guideCandidates(source);
    job = {channels: channels, loading: true, expires: 0, lookups: []};
    state.guides[source] = job;
    renderProgramme();
    function loadNext() {
      if (state.guides[source] !== job) return;
      if (!urls.length) { job.loading = false; job.expires = Date.now() + (job.lookups.length ? 3600000 : 300000); renderProgramme(); return; }
      window.VIOGuide.load(urls.shift(), channels, function (lookup) {
        if (state.guides[source] !== job) return;
        if (lookup) { job.lookups.push(lookup); renderProgramme(); }
        loadNext();
      });
    }
    loadNext();
  }
  function programmeTime(value) {
    var number = Number(value);
    return number > 0 ? (number < 100000000000 ? number * 1000 : number) : Date.parse(value);
  }
  function programmeClock(time) {
    var date = new Date(time);
    return ('0' + date.getHours()).slice(-2) + ':' + ('0' + date.getMinutes()).slice(-2);
  }
  function renderProgramme() {
    var channel = state.currentChannel;
    if (!channel) return;
    var job = state.guides[channel.provider], now = Date.now(), current = null, next = [], rows = [];
    if (job && job.channels === sourceChannels(channel.provider)) {
      job.lookups.some(function (lookup) {
        rows = lookup(channel).filter(function (row) { return row.stop > now; });
        return rows.length > 0;
      });
    }
    if (!rows.length) rows = [channel.now, channel.next].filter(Boolean);
    rows.some(function (row) {
      var start = programmeTime(row.start || row.begin), stop = programmeTime(row.stop || row.end);
      if (start <= now && now < stop) current = {start: start, stop: stop, title: row.title};
      else if (start > now && next.length < 2) next.push(programmeClock(start) + '  ' + row.title);
      return next.length === 2;
    });
    $('nowProgram').textContent = current ? 'Сейчас в эфире · ' + current.title : (job && job.loading ? 'Загружаем телепрограмму…' : 'Для канала нет телепрограммы');
    $('programTime').textContent = current ? programmeClock(current.start) + '–' + programmeClock(current.stop) + ' · ' + Math.round((current.stop - current.start) / 60000) + ' мин' : '';
    $('programProgress').style.width = current ? (100 * (now - current.start) / (current.stop - current.start)) + '%' : '0';
    $('nextProgram').textContent = next[0] ? 'Далее · ' + next[0] : '';
    $('afterNextProgram').textContent = next[1] || '';
  }
  function channelAllowed(channel) { return !viewing.isUkrainian(channel) && (config.adultEnabled || !viewing.isAdult(channel)); }
  function activateChannel(channel) { if (!channel || !channelAllowed(channel)) return; if (state.previewChannel === channel) openPlayer(channel, 'tv'); else startPreview(channel); }
  function setVideoSource(video, url, raw) {
    var requested=url;
    if (location.protocol === 'https:') url = url.replace(/^http:\/\//i, 'https://');
    detachHls();
    var resource=archiveUI.bind(video,requested,url);
    var type = raw ? '' : mimeFor(url); video.pause(); video.removeAttribute('src'); while (video.firstChild) video.removeChild(video.firstChild);
    if (raw && /\.m3u8(?:[?#]|$)/i.test(url) && window.Hls && Hls.isSupported()) {
      var h = msxHls = new Hls({maxBufferLength:24, maxMaxBufferLength:40, backBufferLength:8, liveSyncDurationCount:4, liveMaxLatencyDurationCount:9, capLevelToPlayerSize:true, enableWorker:false,
        xhrSetup:function(req,link){ if(/^http:\/\//i.test(link))req.open('GET',link.replace(/^http:/i,'https:'),true); }
      });
      if(resource){resource.hls=h;resource.active=function(){return msxHls===h;};}
      h.on(Hls.Events.MEDIA_ATTACHED,function(){
        if(msxHls===h){archiveUI.attached(resource,h);h.loadSource(url);}
      });
      h.on(Hls.Events.MANIFEST_PARSED,function(){ if(msxHls===h) resumeVideo(video); });
      h.on(Hls.Events.ERROR,function(_,e){
        if(!e.fatal || msxHls!==h)return;
        detachHls();videoFailed();
        var label=state.playerItem?$('playerMessage'):$('previewStatus');
        label.textContent+=' · '+e.details+(e.response?' '+e.response.code:'');
      });
      h.attachMedia(video);
      if(resource){
        var assigned=video.src||(video.querySelector('source')||{}).src;
        if(assigned&&assigned.indexOf('blob:')===0)resource.assigned=assigned;
      }
      return;
    }
    if (type) {
      var source = document.createElement('source');
      source.src = url; source.type = type;
      source.onerror = function () { if (source.parentNode === video) videoFailed(); };
      video.appendChild(source);
    } else { video.src = url; }
    video.load();
    resumeVideo(video);
  }
  function resumeVideo(video) {
    try { var result = video.play(); if (result && result.catch) result.catch(function () {}); } catch (e) {}
  }
  function resetReconnect() {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
    state.reconnectCount = 0;
  }
  var msxHls = null;
  function detachHls() {
    var old = msxHls; msxHls = null;
    if (old) old.destroy();
  }
  // Only watch active live streams. Leave film seeking and paused video alone.
  var liveItem, lastPosition, lastFrame, liveSince, recoveries = 0, healthySince = 0;
  function checkLive() {
    var v=$('video'), item=state.previewChannel || (state.playerSource==='tv' && state.playerItem);
    var now=Date.now(), frame=v.webkitDecodedFrameCount || 0;
    if (!item || document.hidden || !v.className || (v.paused && !v.ended && !v.error)) {liveItem=null;return;}
    if (item!==liveItem) {
      liveItem=item; recoveries=0; lastPosition=v.currentTime; lastFrame=frame; liveSince=now; healthySince=0;return;
    }
    if (v.currentTime>lastPosition+0.05 && (!frame || frame!==lastFrame)) {
      lastPosition=v.currentTime;lastFrame=frame;liveSince=now;
      if(!healthySince)healthySince=now;
      if(now-healthySince>20000)recoveries=0;
      return;
    }
    healthySince=0;
    if (now-liveSince < (recoveries?16000:9000) || recoveries>=3 || state.reconnectTimer || navigator.onLine===false) return;
    liveSince=now;recoveries++;lastPosition=-1;lastFrame=0;
    showToast('Восстанавливаем соединение…');
    if(state.previewChannel)playPreview(true);else retryPlayer();
  }
  setInterval(checkLive,1500);
  function clearVideo() {
    detachHls();
    resetReconnect();
    var video = $('video');
    video.pause(); video.removeAttribute('src');
    while (video.firstChild) video.removeChild(video.firstChild);
    video.load();
  }
  function stopPreview() {
    if (!state.previewChannel) return;
    state.previewChannel = null;
    clearTimeout(state.previewTimer);
    clearVideo();
    $('video').className = '';
    $('previewPlaceholder').className = 'preview-placeholder';
    $('previewStatus').textContent = 'Выберите канал и нажмите OK';
    $('playCurrent').textContent = 'Включить предпросмотр';
  }
  function startPreview(channel) {
    if (!channelAllowed(channel)) return;
    if (!channel || !channel.url) { switchView('settings'); showToast('Сохраните ключ телеканалов или подключите источник'); return; }
    resetReconnect();
    state.currentChannel = archiveUI.change(channel); state.previewChannel = channel; state.retryUsed = false;
    $('previewPlaceholder').className = 'preview-placeholder';
    $('previewStatus').textContent = 'Загружаем эфир…';
    $('playCurrent').textContent = 'На весь экран';
    layoutVideo('preview');
    playPreview(false);
  }
  function layoutVideo(mode) {
    var video = $('video'), rect = mode === 'preview' ? stageRect($('previewWrap')) : null;
    video.className = mode + '-video';
    video.style.left = rect ? Math.round(rect.left) + 'px' : '0';
    video.style.top = rect ? Math.round(rect.top) + 'px' : '0';
    video.style.width = rect ? Math.round(rect.width) + 'px' : '100%';
    video.style.height = rect ? Math.round(rect.height) + 'px' : '100%';
  }
  function playPreview(raw) {
    clearTimeout(state.previewTimer);
    setVideoSource($('video'), state.previewChannel.url, raw);
    state.previewTimer = setTimeout(function () {
      if (state.previewChannel && !$('video').videoWidth) videoFailed();
    }, 10000);
  }
  function videoFailed() {
    if(msxHls)return;
    var failed = state.playerItem || state.previewChannel;
    if (failed && (state.reconnectCount || 0) < 3 && (navigator.onLine === false || $('video').error && $('video').error.code === 2)) {
      if (state.reconnectTimer) return;
      state.reconnectCount = (state.reconnectCount || 0) + 1;
      showToast('Восстанавливаем соединение…');
      state.reconnectTimer = setTimeout(function () {
        state.reconnectTimer = null;
        if (failed === state.playerItem) retryPlayer();
        else if (failed === state.previewChannel) playPreview(false);
      }, 2000 * state.reconnectCount);
      return;
    }
    if (state.playerItem) {
      if (config.fallback && !state.retryUsed) { retryPlayer(); return; }
      $('playerMessage').textContent = 'Не удалось воспроизвести поток. Попробуйте другой канал или формат в настройках.';
      $('playerMessage').className = 'player-message show'; showHud();
    } else if (state.previewChannel) {
      clearTimeout(state.previewTimer);
      if (config.fallback && !state.retryUsed && mimeFor(state.previewChannel.url)) {
        state.retryUsed = true; playPreview(true); return;
      }
      $('previewPlaceholder').className = 'preview-placeholder';
      $('previewStatus').textContent = 'Нет изображения. Нажмите OK для полного экрана';
      $('video').className = '';
    }
  }

  function ensureLibrary(kind) {
    state.portal = parsePortal(config.portal);
    if (!state.portal) { renderEmpty($(kind + 'Grid'), 'Подключите персональную ссылку медиатеки в настройках'); return; }
    if (state.roots.length) { renderLibraryCategories(kind); return; }
    renderEmpty($(kind + 'Grid'), 'Загружаем разделы медиатеки…');
    portalRequest({}, function (error, data) {
      if (error) { renderEmpty($(kind + 'Grid'), error.message); status(error.message, true); return; }
      state.roots = data.items.filter(function (item) { return item && item.request && ['category', 'multistream'].indexOf(item.type) >= 0; });
      renderLibraryCategories(kind);
      if (state.view === 'movies' || state.view === 'series') renderLibraryCategories(state.view);
    });
  }
  function categoryFor(kind, title) {
    var value = lower(title);
    if (kind === 'movies') return value.indexOf('фильм') >= 0 || value.indexOf('3d') >= 0 || value.indexOf('телеперед') >= 0;
    return value.indexOf('сериал') >= 0;
  }
  function renderLibraryCategories(kind) {
    var box = $(kind + 'Categories'), choices = state.roots.filter(function (item) { return categoryFor(kind, item.title); });
    box.innerHTML = '';
    choices.forEach(function (item, index) {
      var button = document.createElement('button'); button.className = 'library-category focusable' + (index === 0 && !state.library[kind] ? ' selected' : '');
      button.textContent = item.title || (kind === 'movies' ? 'Фильмы' : 'Сериалы');
      button.onclick = function () { loadLibraryItem(kind, item, true); };
      box.appendChild(button);
    });
    if (!choices.length) { renderEmpty($(kind + 'Grid'), 'Раздел не найден в подключённой медиатеке'); return; }
    if (!state.library[kind]) loadLibraryItem(kind, choices[0], false);
  }
  function loadLibraryItem(kind, item, remember) {
    if (!item || !item.request) return;
    var parent = state.library[kind];
    renderEmpty($(kind + 'Grid'), 'Загружаем «' + clean(item.title) + '»…');
    showMediaDetails(kind, null);
    portalRequest(item.request, function (error, data) {
      if (error) { renderEmpty($(kind + 'Grid'), error.message); return; }
      if (remember && parent) state.stacks[kind].push({section: parent, page: state.libraryPage[kind], selected: item});
      state.libraryPage[kind] = 0;
      state.library[kind] = { title: item.title || (kind === 'movies' ? 'Фильмы' : 'Сериалы'), data: data, params: copyObject(item.request), series: seriesFor(kind, item, data, remember && parent) };
      renderLibrary(kind, data, state.library[kind].title, remember);
    });
  }
  function copyObject(value) { var result = {}, key; value = value || {}; for (key in value) if (Object.prototype.hasOwnProperty.call(value, key)) result[key] = value[key]; return result; }
  function mediaContentCount(items) { var count = 0, i; for (i = 0; i < items.length; i++) if (items[i] && items[i].type !== 'back' && items[i].type !== 'next') count++; return count; }
  function loadNextLibraryPage(kind, item) {
    var current = state.library[kind], params = copyObject(current && current.params), request = copyObject(item.request), key;
    params.offset = Number(params.offset || 0) + mediaContentCount((current && current.data && current.data.items) || []);
    for (key in request) if (Object.prototype.hasOwnProperty.call(request, key)) params[key] = request[key];
    renderEmpty($(kind + 'Grid'), 'Загружаем следующую страницу…');
    showMediaDetails(kind, null);
    portalRequest(params, function (error, data) {
      if (error) { renderLibrary(kind, current.data, current.title, true); showToast(error.message); return; }
      state.stacks[kind].push({section: current, page: state.libraryPage[kind]});
      state.libraryPage[kind] = 0;
      state.library[kind] = { title: current.title, data: data, params: params, series: current.series };
      renderLibrary(kind, data, current.title, true);
    });
  }
  function renderLibrary(kind, data, heading, focus, selected) {
    $(kind + 'Heading').textContent = heading;
    renderMediaTable(kind, data, focus && state.view === kind, selected);
  }
  function restoreLibrary(kind) {
    var previous = state.stacks[kind].pop();
    if (!previous) return false;
    state.library[kind] = previous.section;
    state.libraryPage[kind] = previous.page;
    renderLibrary(kind, previous.section.data, previous.section.title, true, previous.selected);
    return true;
  }
  function openMediaItem(kind, item) {
    if (item.type === 'stream') {
      var section = state.library[kind];
      resolveMedia(item, section && section.series, section); return;
    }
    if (item.type === 'next') { loadNextLibraryPage(kind, item); return; }
    if (item.request) loadLibraryItem(kind, item, true);
  }
  function seriesFor(kind, item, data, parent) {
    if (parent && parent.series) return parent.series;
    var source = item.series && item.series.title ? item.series : null;
    if (!source && (item.type === 'multistream' || data.type === 'multistream' ||
      (kind === 'series' && parent && data.items && data.items.some(function (child) { return child.type === 'stream' && /сери[яией]|episode/i.test(child.title); })))) {
      source = item;
    }
    if (!source) return null;
    var series = viewing.copyMedia(source);
    series.description = series.description || viewing.mediaDetails(data).description;
    series.img = mediaPoster(source) || mediaPoster(data);
    return series;
  }
  function resolveMedia(item, series, section, previousPlayer) {
    var portal = config.portal, key = watchKey(item, series), watched = findWatch(key);
    function current() { return config.portal === portal && (!previousPlayer || state.playerItem === previousPlayer); }
    function done(result) {
      if (!current()) return;
      var variants = result.variants || {}, keys = Object.keys(variants), url = keys.length ? variants[keys[0]] : result.url;
      if (!url) { showToast('Медиатека не вернула ссылку видео'); return; }
      var details = viewing.mediaDetails(item);
      var episodeDescription = details.description || viewing.mediaDetails(result).description;
      var savedItem = viewing.copyMedia(item);
      if (episodeDescription) savedItem.description = episodeDescription;
      var poster = mediaPoster(item) || mediaPoster(result);
      if (poster) savedItem.img = poster;
      openPlayer({name: item.title || 'Видео', url: url, streamVariants: variants, category: series ? series.title : 'Медиатека',
        description: episodeDescription || (series && series.description),
        watch: {key: key, item: savedItem, series: series || null},
        resumeAt: !previousPlayer && watched && !watched.done ? watched.position : 0}, 'library');
      if (series) prepareNextEpisode(state.playerItem, item, series, section);
    }
    if (item.request) portalRequest(item.request, function (error, result) {
      if (error) { if (current()) showToast(error.message); }
      else done(result);
    });
    else done(item);
  }
  function prepareNextEpisode(player, item, series, section) {
    function inspect(items, params) {
      if (state.playerItem !== player || !Array.isArray(items)) return;
      var next = viewing.nextEpisode(items, item);
      if (next) { player.nextEpisode = {item: next, items: items, params: params}; updateEpisodeCountdown(); return; }
      var present = items.some(function (entry) { return entry && entry.type === 'stream' && viewing.itemKey(entry) === viewing.itemKey(item); });
      var continuation = items.filter(function (entry) { return entry && entry.type === 'next' && entry.request; })[0];
      if (!present || !continuation || !params) return;
      var request = copyObject(params);
      request.offset = Number(request.offset || 0) + mediaContentCount(items);
      Object.keys(continuation.request).forEach(function (key) { request[key] = continuation.request[key]; });
      portalRequest(request, function (error, data) {
        if (error || state.playerItem !== player || !Array.isArray(data.items)) return;
        var first = data.items.filter(function (entry) { return entry && entry.type === 'stream' && viewing.itemKey(entry) !== viewing.itemKey(item); })[0];
        if (first) { player.nextEpisode = {item: first, items: data.items, params: request}; updateEpisodeCountdown(); }
      });
    }
    if (section) inspect(section.items || (section.data && section.data.items), section.params);
    else if (series.request) portalRequest(series.request, function (error, data) {
      if (!error) inspect(data.items, series.request);
    });
  }
  function updateEpisodeCountdown() {
    var badge = $('nextEpisodeCountdown'), player = state.playerItem, video = $('video');
    var seconds = player && player.nextEpisode && !state.watchEnded && !video.seeking && !video.paused
      ? viewing.episodeSeconds(video.duration, video.currentTime) : 0;
    badge.hidden = !seconds;
    if (seconds) {
      var tail = seconds % 10, form = seconds > 10 && seconds < 20 ? 'секунд' :
        (tail === 1 ? 'секунду' : (tail >= 2 && tail <= 4 ? 'секунды' : 'секунд'));
      var label = 'Следующая серия через ' + seconds + ' ' + form;
      if (badge.textContent !== label) badge.textContent = label;
    }
  }
  function playRandomMedia(kind) {
    var request = (state.randomMediaRequest || 0) + 1, origin = state.view, portal = config.portal, budget = 12;
    state.randomMediaRequest = request;
    if (!parsePortal(portal)) { showToast('Подключите медиатеку в настройках'); return; }
    showToast(kind === 'movies' ? 'Выбираем фильм…' : 'Выбираем сериал…');
    function current() {
      return state.randomMediaRequest === request && state.view === origin && config.portal === portal && !state.playerItem;
    }
    function choose(items, series, shuffle, done, params) {
      var choices = (items || []).filter(function (item) {
        return item && (item.type === 'stream' || (item.request && (item.type === 'category' || item.type === 'multistream')));
      });
      function next() {
        if (!current()) return;
        if (!choices.length || budget <= 0) { done(); return; }
        var item = choices.splice(shuffle ? Math.floor(Math.random() * choices.length) : 0, 1)[0];
        if (item.type === 'stream') { resolveMedia(item, series, {items: items, params: params}); return; }
        budget--;
        portalRequest(item.request, function (error, data) {
          if (!current()) return;
          if (error || !Array.isArray(data.items)) { next(); return; }
          var parent = series ? {series: series} : {series: null};
          var group = seriesFor(kind, item, data, parent);
          choose(data.items, group, !group, next, item.request);
        });
      }
      next();
    }
    function fromRoots(roots) {
      choose(roots.filter(function (item) {
        return item && item.request && categoryFor(kind, item.title) && (kind !== 'movies' || !/телеперед/.test(lower(item.title)));
      }), null, true,
        function () { showToast('Не удалось подобрать видео в медиатеке'); });
    }
    if (state.roots.length) fromRoots(state.roots);
    else portalRequest({}, function (error, data) {
      if (!current()) return;
      if (error || !Array.isArray(data.items)) { showToast('Медиатека недоступна'); return; }
      fromRoots(data.items);
    });
  }
  function setSearchScope(scope) {
    state.searchScope = scope;
    var channels = scope === 'channels', input = $('searchInput');
    $('searchAll').setAttribute('aria-pressed', scope === 'all' ? 'true' : 'false');
    $('searchChannels').setAttribute('aria-pressed', channels ? 'true' : 'false');
    $('searchMedia').setAttribute('aria-pressed', scope === 'media' ? 'true' : 'false');
    $('searchMetaHeading').textContent = channels ? 'Источник и категория' : 'Характеристики';
    $('searchDescriptionHeading').textContent = channels ? 'Передача' : 'Описание';
    input.placeholder = channels ? 'Название или номер канала' :
      (scope === 'media' ? 'Название фильма или сериала' : 'Название канала, фильма или сериала');
    if (input.value.trim()) searchLibrary(true);
    else {
      state.searchRequest = (state.searchRequest || 0) + 1;
      state.stacks.search = []; state.library.search = null;
      $('searchCount').textContent = '0'; renderEmpty($('searchGrid'), input.placeholder); showMediaDetails('search', null);
      focusControl(input);
    }
  }
  function searchLibrary(reuse) {
    var query = $('searchInput').value.replace(/^\s+|\s+$/g, '');
    if (!query) { showToast('Введите название'); return; }
    if (window.VIOAndroid) window.VIOAndroid.hideKeyboard();
    var cache = state.searchCache;
    if (reuse !== true || !cache || cache.query !== query) {
      cache = {query: query, params: {cmd: 'search', query: query}};
      state.searchCache = cache;
    }
    focusControl($('searchButton'));
    state.stacks.search = [];
    state.libraryPage.search = 0;
    cache.request = state.searchRequest = (state.searchRequest || 0) + 1;
    if (state.searchScope !== 'media' && !cache.channels) {
      cache.channels = findChannels(query).map(function (channel) {
        return {type: 'channel', channel: channel, title: channelNumber(channel) + ' · ' + channel.name, img: channel.logo,
          kind: sourceLabel(channel.provider) + ' · ' + (channel.category || 'Общие'),
          description: channel.now && channel.now.title};
      });
    }
    renderRootSearch(cache);
    if (state.searchScope === 'channels' || cache.loading || cache.media || cache.mediaError) return;
    cache.loading = true;
    portalRequest(cache.params, function (error, data) {
      cache.loading = false;
      if (error || !data || !Array.isArray(data.items)) cache.mediaError = error ? error.message : 'Медиатека не вернула список результатов';
      else cache.media = data.items;
      if (state.searchCache === cache && cache.request === state.searchRequest && state.searchScope !== 'channels') renderRootSearch(cache);
    });
  }
  function renderRootSearch(cache) {
    var scope = state.searchScope, message = cache.mediaError || 'Ищем в медиатеке…';
    var data = {items: scope === 'channels' ? cache.channels : cache.media || []};
    if (scope === 'all') {
      data.channelItems = cache.channels;
      if (!cache.media) data.mediaMessage = message;
    }
    state.library.search = {title: 'Поиск · ' + cache.query, data: data, params: cache.params, series: null};
    if (scope === 'media' && !cache.media) {
      renderEmpty($('searchGrid'), message);
      $('searchCount').textContent = cache.mediaError ? '0' : '…';
      showMediaDetails('search', null);
      return;
    }
    updateRootSearch(data);
  }
  function loadSearchResults(params, title, item) {
    var request = (state.searchRequest || 0) + 1, previous = state.library.search;
    state.searchRequest = request;
    renderEmpty($('searchGrid'), 'Загружаем результаты…');
    $('searchCount').textContent = '…';
    showMediaDetails('search', null);
    portalRequest(params, function (error, data) {
      if (request !== state.searchRequest) return;
      if (error || !data || !Array.isArray(data.items)) {
        var message = error ? error.message : 'Медиатека не вернула список результатов';
        renderSearchResults(previous.data, state.view === 'search'); showToast(message);
        return;
      }
      state.stacks.search.push({section: previous, page: state.libraryPage.search, selected: item});
      state.libraryPage.search = 0;
      var series = item.type === 'next' ? previous.series : seriesFor('search', item, data, previous);
      state.library.search = {title: title, data: data, params: params, series: series};
      renderSearchResults(data, state.view === 'search' && document.activeElement !== $('searchInput'));
    });
  }
  function updateRootSearch(data) {
    var active = document.activeElement;
    var focus = state.view === 'search' && (active === $('searchButton') || $('searchGrid').contains(active));
    var previousRow = active === $('searchDetails') ? active.selectedRow : active;
    renderSearchResults(data, focus, previousRow && previousRow.searchItem);
  }
  function restoreSearchResults() {
    var previous = state.stacks.search.pop();
    if (!previous) return false;
    state.searchRequest = (state.searchRequest || 0) + 1;
    state.library.search = previous.section;
    state.libraryPage.search = previous.page;
    renderSearchResults(previous.section.data, true, previous.selected);
    return true;
  }
  function openSearchResult(item) {
    var section = state.library.search;
    if (!section) return;
    if (item.type === 'channel') { playFoundChannel(item.channel); return; }
    if (item.type === 'stream') { resolveMedia(item, section.series, section); return; }
    if (item.type === 'next') {
      var params = copyObject(section.params);
      params.offset = Number(params.offset || 0) + mediaContentCount(section.data.items);
      Object.keys(item.request || {}).forEach(function (key) { params[key] = item.request[key]; });
      loadSearchResults(params, section.title, item);
    } else if (item.request) loadSearchResults(copyObject(item.request), item.title || 'Результаты', item);
  }
  function mediaPoster(item) {
    var info = item.info || {};
    var source = info.img || info.poster || info.image || info.cover || item.img || item.poster || item.image || item.cover;
    if (typeof source !== 'string' || !source.trim()) return '';
    try {
      var url = new URL(source.trim(), state.portal ? state.portal.endpoint : location.href);
      return /^https?:$/.test(url.protocol) ? url.href : '';
    } catch (error) { return ''; }
  }
  function setMediaPoster(image, source) {
    if (source && image.getAttribute('src') === source) {
      if (image.complete && image.naturalWidth) image.hidden = false;
      return;
    }
    image.hidden = true;
    image.onload = function () { rememberArt(image); image.hidden = !image.naturalWidth; };
    image.onerror = function () { image.hidden = true; };
    if (source) {
      var cached = cachedArt(source);
      image.src = cached ? cached.src : source;
      if (image.complete && image.naturalWidth) image.hidden = false;
    } else image.removeAttribute('src');
  }
  function showMediaDetails(kind, selection) {
    var aside = $(kind + 'Details'), facts = $(kind + 'Facts'), details = selection && selection.details;
    var series = selection && selection.series;
    var seriesTitle = $(kind + 'SeriesTitle'), seriesDescription = $(kind + 'SeriesDescription');
    aside.selectedRow = selection ? selection.row : null;
    aside.className = 'search-details' + (details ? ' focusable' : '');
    aside.tabIndex = details ? 0 : -1;
    aside.querySelector('.details-content').scrollTop = 0; facts.innerHTML = '';
    setMediaPoster($(kind + 'Poster'), selection && selection.poster);
    $(kind + 'DetailsTitle').textContent = details ? details.title : 'Подробности';
    $(kind + 'Description').textContent = details ? details.description || '' : 'Выберите строку в таблице';
    seriesTitle.textContent = series ? 'Сериал · ' + series.title : '';
    seriesTitle.hidden = !series;
    var seriesCopy = series && series.description !== details.description ? series.description : '';
    seriesDescription.textContent = seriesCopy || '';
    seriesDescription.hidden = !seriesCopy;
    if (!details) return;
    [['Тип', details.kind]].concat(details.details).forEach(function (field) {
      var key = document.createElement('dt'), value = document.createElement('dd');
      key.textContent = field[0]; value.textContent = field[1]; facts.appendChild(key); facts.appendChild(value);
    });
  }
  function mediaTableAction(grid, label, action) {
    var button = document.createElement('button');
    button.className = 'search-line search-result search-control focusable';
    button.textContent = label;
    button.onclick = action; grid.appendChild(button);
  }
  function renderSearchResults(data, focus, focusedItem) {
    renderMediaTable('search', data, focus, focusedItem);
  }
  function renderMediaTable(kind, data, focus, focusedItem) {
    var grid = $(kind + 'Grid'), items = (data.items || []).filter(Boolean), isSearch = kind === 'search';
    var series = state.library[kind].series;
    var continuation = items.filter(function (item) { return item.type === 'next'; })[0];
    function open(item) { if (isSearch) openSearchResult(item); else openMediaItem(kind, item); }
    items = items.filter(function (item) { return item.type !== 'next' && item.type !== 'back'; });
    var size = 12, page = Math.min(state.libraryPage[kind] || 0, Math.max(0, Math.ceil(items.length / size) - 1)), start = page * size;
    state.libraryPage[kind] = page; grid.innerHTML = ''; grid.scrollTop = 0;
    $(kind + 'Count').textContent = data.channelItems ? String(data.channelItems.length + items.length) :
      (items.length ? (start + 1) + '–' + Math.min(items.length, start + size) + ' / ' + items.length : '0');
    if (state.stacks[kind].length && !page) mediaTableAction(grid, '← Назад', function () { if (isSearch) restoreSearchResults(); else restoreLibrary(kind); });
    if (page) mediaTableAction(grid, '← Предыдущие', function () { state.libraryPage[kind]--; renderMediaTable(kind, data, true); });
    var first, selected;
    function appendItem(item) {
      var details = viewing.mediaDetails(item), button = document.createElement('button');
      var selection = {details: details, row: button, poster: mediaPoster(item) || (series && series.img), series: series};
      var watch = isSearch ? '' : mediaWatchLabel(item, series);
      var description = details.description || (series && series.description) || '';
      button.className = 'search-line search-result focusable'; button.setAttribute('role', 'row');
      if (isSearch) button.searchItem = item;
      [details.title, [details.summary || details.kind, watch].filter(Boolean).join(' · '), description ? description.replace(/\s+/g, ' ') : '—'].forEach(function (value, index) {
        var cell = document.createElement('span'), copy = document.createElement('span');
        cell.setAttribute('role', 'cell');
        if (!isSearch && index === 0 && selection.poster) {
          var thumbnail = document.createElement('img');
          thumbnail.className = 'media-thumbnail'; thumbnail.alt = '';
          setMediaPoster(thumbnail, selection.poster); cell.appendChild(thumbnail);
        }
        copy.className = 'result-copy ' + ['result-title', 'result-data', 'result-description'][index];
        copy.textContent = value; cell.appendChild(copy); button.appendChild(cell);
      });
      button.onfocus = function () { showMediaDetails(kind, selection); };
      button.onclick = function () { open(item); };
      grid.appendChild(button);
      if (!first) first = selection;
      if (item === focusedItem) selected = selection;
    }
    if (data.channelItems) {
      if (!page) {
        searchGroupText(grid, 'Телеканалы · ' + data.channelItems.length, 'search-group');
        data.channelItems.slice(0, 6).forEach(appendItem);
        if (data.channelItems.length > 6) {
          mediaTableAction(grid, 'Все найденные каналы · ' + data.channelItems.length, function () { setSearchScope('channels'); });
        } else if (!data.channelItems.length) searchGroupText(grid, 'Совпадений нет', 'search-group-status');
      }
      searchGroupText(grid, 'Фильмы и сериалы', 'search-group');
      if (!items.length && !continuation) searchGroupText(grid, data.mediaMessage || 'Совпадений нет', 'search-group-status');
    }
    items.slice(start, start + size).forEach(appendItem);
    if (start + size < items.length) mediaTableAction(grid, 'Следующие →', function () { state.libraryPage[kind]++; renderMediaTable(kind, data, true); });
    else if (continuation) mediaTableAction(grid, 'Загрузить ещё →', function () { open(continuation); });
    if (!grid.children.length) renderEmpty(grid, isSearch ? 'Ничего не найдено' : 'В этом разделе пока нет материалов');
    var selection = selected || first;
    showMediaDetails(kind, selection);
    var target = selection ? selection.row : grid.querySelector('button') || mediaTableTopControl(kind);
    if (focus && target) focusControl(target);
  }
  function searchGroupText(grid, value, style) {
    var row = document.createElement('div'), label = document.createElement('span');
    row.setAttribute('role', 'row');
    label.setAttribute('role', style === 'search-group' ? 'rowheader' : 'cell');
    row.className = style; label.textContent = value; row.appendChild(label); grid.appendChild(row);
  }
  function mediaTableTopControl(kind) {
    return kind === 'search' ? $('searchInput') : $(kind + 'Categories').querySelector('button.selected, button');
  }
  function renderEmpty(box, message) { box.innerHTML = ''; var empty = document.createElement('div'); empty.className = 'empty'; empty.textContent = message; box.appendChild(empty); }

  function watchKey(item, series) { return (series ? viewing.itemKey(series) + '|' : '') + viewing.itemKey(item); }
  function findWatch(key) {
    var entry = null;
    state.viewingHistory.some(function (group) {
      return group.entries.some(function (candidate) { if (candidate.key !== key) return false; entry = candidate; return true; });
    });
    return entry;
  }
  function mediaWatchLabel(item, series) {
    if (item.type !== 'stream') return '';
    var entry = findWatch(watchKey(item, series));
    if (!entry) return series ? 'Не просмотрено' : '';
    return entry.done ? 'Просмотрено' : 'Продолжить с ' + elapsed(entry.position);
  }
  function elapsed(value) {
    var seconds = Math.max(0, Math.floor(Number(value) || 0)), minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
    var tail = ('0' + (seconds % 60)).slice(-2);
    return hours ? hours + ':' + ('0' + (minutes % 60)).slice(-2) + ':' + tail : minutes + ':' + tail;
  }
  function rememberWatch(done, force) {
    var active = state.playerItem, video = $('video');
    if (!active || !active.watch || !state.watchedStarted || state.pendingSeek !== null || (video.seeking && !done)) return;
    var position = Math.floor(Number(video.currentTime) || 0), now = Date.now();
    if (!force && now - (state.watchSavedAt || 0) < 5000) return;
    state.watchSavedAt = now;
    var previous = findWatch(active.watch.key);
    done = !!done || !!(previous && previous.done && position < 2);
    var entry = {key: active.watch.key, item: active.watch.item, series: active.watch.series, at: now,
      position: done ? 0 : position, done: done};
    state.viewingHistory = viewing.putWatch(state.viewingHistory, entry);
    try { store.setItem('vio.webos.viewing', JSON.stringify(state.viewingHistory)); } catch (error) {}
  }
  function setHistoryMode(mode) {
    state.historyMode = mode; state.historyGroup = null; state.historySection = null;
    renderHistory();
  }
  function historyRow(key, label, detail, item, series, action) {
    var row = document.createElement('button'), copy = document.createElement('span');
    row.className = 'history-entry focusable' + (item ? '' : ' history-action'); row.historyKey = key;
    if (item) {
      var art = document.createElement('span'), image = document.createElement('img');
      art.className = 'history-art'; art.textContent = '▶'; art.setAttribute('aria-hidden', 'true');
      image.alt = ''; art.appendChild(image); row.appendChild(art);
      row.historyPosterItem = series || item;
      setMediaPoster(image, mediaPoster(item) || (series && mediaPoster(series)));
    }
    var title = document.createElement('strong'), meta = document.createElement('small');
    title.textContent = label; meta.textContent = detail;
    copy.appendChild(title); copy.appendChild(meta); row.appendChild(copy);
    row.onclick = function () { focusControl(row); action(); };
    $('historyGrid').appendChild(row);
  }
  function refreshHistoryPosters() {
    if (state.view !== 'history') return;
    var grid = $('historyGrid'), bounds = grid.getBoundingClientRect(), cache = state.historyPosters;
    Array.prototype.forEach.call(grid.children, function (row) {
      if (!row.historyPosterItem) return;
      var image = row.querySelector('img'), box = row.getBoundingClientRect();
      if (image.hasAttribute('src') || box.bottom <= bounds.top || box.top >= bounds.bottom) return;
      var item = row.historyPosterItem, title = lower(item.title).trim();
      if (!title) return;
      if (cache[title]) { setMediaPoster(image, cache[title]); return; }
      if (title in cache) return;
      cache[title] = '';
      portalRequest({cmd: 'search', query: item.title}, function (error, data) {
        if (error || state.historyPosters !== cache || !Array.isArray(data.items)) return;
        var matches = data.items.filter(function (candidate) {
          return candidate && candidate.type === item.type && lower(candidate.title).trim() === title;
        });
        if (matches.length) cache[title] = mediaPoster(matches[0]);
        if (cache[title]) refreshHistoryPosters();
      });
    });
  }
  function renderHistory() {
    var grid = $('historyGrid'), group = state.historyGroup, section = state.historySection, resumed = state.historyMode === 'resume';
    var entries = section ? section.items : (group ? group.entries : (resumed ? viewing.resumable(state.viewingHistory) : state.viewingHistory));
    $('historyHeading').textContent = section ? section.title : (group ? group.title : (resumed ? 'Продолжить просмотр' : 'История просмотра'));
    $('historyResume').className = 'library-category focusable' + (resumed ? ' selected' : '');
    $('historyAll').className = 'library-category focusable' + (!resumed ? ' selected' : '');
    $('historyCount').textContent = entries.length;
    grid.innerHTML = ''; grid.scrollTop = 0;
    if (section) historyRow('back', '← Назад', section.previous ? section.previous.title : 'История сериала', null, null, backHistory);
    else if (group && group.series.request) historyRow('all', 'Все серии', 'Просмотренные и новые', null, null, function () { loadHistorySection(group.series, null); });
    entries.forEach(function (entry) {
      if (section) {
        historyRow(viewing.itemKey(entry), entry.title || 'Серия', mediaWatchLabel(entry, group.series) || 'Открыть', entry.type === 'next' ? null : entry, group.series, function () {
          if (entry.type === 'stream') resolveMedia(entry, group.series, section);
          else if (entry.request) loadHistorySection(entry, section);
        });
      } else if (group || resumed) {
        historyRow(entry.key, resumed && entry.series ? entry.series.title + ' · ' + entry.item.title : entry.item.title,
          entry.done ? 'Просмотрено' : 'Продолжить с ' + elapsed(entry.position), entry.item, entry.series, function () { resolveMedia(entry.item, entry.series); });
      } else if (entry.series) {
        historyRow(entry.key, entry.title, 'Сериал · ' + entry.entries.length + ' в истории', entry.series, null,
          function () { state.historyGroup = entry; renderHistory(); focusHistoryGrid(); });
      } else historyRow(entry.key, entry.title, mediaWatchLabel(entry.entries[0].item, null), entry.entries[0].item, null,
        function () { resolveMedia(entry.entries[0].item, null); });
    });
    if (!grid.children.length) renderEmpty(grid, resumed && !group ? 'Нет незавершённых просмотров' : 'История пока пуста');
    refreshHistoryPosters();
  }
  function focusHistoryGrid(key) {
    var rows = $('historyGrid').querySelectorAll('button'), selected;
    if (key) Array.prototype.some.call(rows, function (row) { if (row.historyKey === key) { selected = row; return true; } return false; });
    focusControl(selected || rows[0] || historyTab());
  }
  function historyTab() {
    return $(state.historyMode === 'resume' ? 'historyResume' : 'historyAll');
  }
  function backHistory() {
    var section = state.historySection, key = section ? section.returnKey : state.historyGroup.key;
    if (section) state.historySection = section.previous;
    else state.historyGroup = null;
    renderHistory(); focusHistoryGrid(key);
  }
  function loadHistorySection(item, previous) {
    var group = state.historyGroup, params = copyObject(item.request);
    if (previous && item.type === 'next') {
      params = copyObject(previous.params);
      params.offset = Number(params.offset || 0) + mediaContentCount(previous.items);
      Object.keys(item.request).forEach(function (key) { params[key] = item.request[key]; });
    }
    portalRequest(params, function (error, data) {
      if (state.view !== 'history' || state.historyGroup !== group) return;
      if (error || !Array.isArray(data.items)) { showToast(error ? error.message : 'Серии недоступны'); return; }
      state.historySection = {title: item.type === 'next' ? previous.title : item.title, items: data.items.filter(function (row) { return row && row.type !== 'back'; }), previous: previous, params: params, returnKey: previous ? viewing.itemKey(item) : 'all'};
      renderHistory(); focusHistoryGrid();
    });
  }
  function resetLibrary() {
    state.roots = []; state.library = {movies: null, series: null, search: null};
    state.searchCache = null;
    state.searchRequest = (state.searchRequest || 0) + 1;
    renderEmpty($('searchGrid'), $('searchInput').placeholder); $('searchCount').textContent = '0';
    ['search', 'movies', 'series'].forEach(function (kind) { showMediaDetails(kind, null); });
    state.stacks = {movies: [], series: [], search: []};
    state.viewingHistory = []; state.historyGroup = null; state.historySection = null; state.historyPosters = Object.create(null);
    try { store.removeItem('vio.webos.viewing'); } catch (error) {}
  }

  function mimeFor(url) {
    if (config.format === 'hls' || /\.m3u8(?:[?#]|$)/i.test(url)) return 'application/vnd.apple.mpegurl';
    if (config.format === 'mpegts') return 'video/mp2t'; if (config.format === 'mp4' || /\.mp4(?:[?#]|$)/i.test(url)) return 'video/mp4'; return '';
  }
  function openPlayer(item, source) {
    if ((source === 'tv' || source === 'archive') && !channelAllowed(item)) return;
    if (!item || !item.url) { switchView('settings'); showToast(source === 'tv' ? 'Сохраните ключ телеканалов или подключите общий сервер VIO' : 'Ссылка видео недоступна'); return; }
    var video = $('video'), overlay = $('playerOverlay');
    var reuse = state.previewChannel === item && video.videoWidth > 0 && !video.error;
    if (!state.playerItem) state.playerReturnFocus = document.activeElement;
    clearTimeout(state.previewTimer); state.previewChannel = null;
    layoutVideo('full');
    video.controls = false;
    state.playerSource = source;
    resetReconnect();
    state.playerItem = item; smart.schedule(); state.retryUsed = false; $('playerOverlay').className = 'player-overlay open'; $('playerTitle').textContent = item.name || item.title || 'VIO'; $('playerMeta').textContent = item.category || '';
    $('nextEpisodeCountdown').hidden = true;
    state.pendingSeek = item.resumeAt > 0 ? item.resumeAt : null;
    state.activeSeek = null;
    state.mediaSeek = null;
    $('playerDescription').textContent = item.description || '';
    $('playerDescription').hidden = !item.description;
    $('playerRewind').textContent = source === 'library' ? '−15 с' : '−30 с';
    $('playerForward').textContent = source === 'library' ? '+15 с' : '+30 с';
    state.watchedStarted = false; state.watchEnded = false; state.watchSavedAt = 0;
    $('playerLive').style.display = source === 'tv' ? '' : 'none';
    $('playerHelp').textContent = source === 'tv' ? '←→ Каналы · OK Список · Назад' : '←→ Перемотка · OK Пауза · Назад';
    $('playerRewind').style.display = $('playerForward').style.display = source === 'tv' ? 'none' : '';
    $('playerMessage').className = 'player-message';
    if (reuse) resumeVideo(video); else playUrl(item.url, false);
    showHud(); updatePlayerTime();
    overlay.focus();
  }
  function playUrl(url, raw) {
    setVideoSource($('video'), url, raw);
  }
  function retryPlayer() {
    if (!state.playerItem) return;
    var previous = state.activeSeek ? state.activeSeek.from : $('video').currentTime;
    if (state.playerSource !== 'tv' && state.pendingSeek === null && previous > 0) state.pendingSeek = previous;
    state.activeSeek = null;
    state.retryUsed = true; $('playerMessage').className = 'player-message'; playUrl(state.playerItem.url, true);
  }
  function applyResume() {
    if (!state.playerItem || state.pendingSeek === null) return;
    var video = $('video'), position = viewing.seekTarget(video, state.pendingSeek);
    if (position === null || (position < state.pendingSeek && !isFinite(video.duration))) return;
    try { video.currentTime = position; state.pendingSeek = null; updatePlayerTime(); } catch (error) {}
  }
  function archiveLength(item) {
    return Math.max(0, Math.floor((item.programme.stop - item.programme.start) / 1000));
  }
  function seekArchive(item, video, seconds) {
    var length = archiveLength(item), offset = item.offset;
    var current = offset + (Number(video.currentTime) || 0);
    var target = Math.max(0, Math.min(length - 1, Math.floor((item.target == null ? current : item.target) + seconds)));
    clearTimeout(item.seekTimer);
    item.target = target;
    showHud(); updatePlayerTime();
    function reopen() {
      if (state.playerItem !== item || item.target !== target) return;
      if (!archiveUI.valid(item.archiveChannel,item.programme,Date.now())) {
        item.target=null;showToast('Запись недоступна');updatePlayerTime();return;
      }
      var url = viewing.archiveUrl(item.archiveChannel, {start:item.programme.start + target * 1000, stop:item.programme.stop});
      item.target = null;
      if (!url || url === item.url) { showToast('Не удалось перемотать запись'); updatePlayerTime(); return; }
      item.url = url; item.offset = target;
      state.pendingSeek = null; state.retryUsed = false;
      playUrl(url, false);
      showHud(); updatePlayerTime();
    }
    // Combine repeated remote presses before requesting another segment.
    item.seekTimer = setTimeout(function () {
      if (state.playerItem !== item) return;
      var local = target - offset;
      if (item.archiveChannel.provider !== 'iedem' && local >= 0 && Math.abs(viewing.seekTarget(video, local) - local) < 0.1 &&
          isFinite(video.duration) && video.duration > 0) {
        try {
          video.currentTime = local;
          item.seekTimer = setTimeout(function () {
            if (state.playerItem !== item || item.target !== target) return;
            if (video.seeking || Math.abs(video.currentTime - local) > 5) { reopen(); return; }
            item.target = null; updatePlayerTime();
          }, 2400);
          return;
        } catch (ignore) {}
      }
      reopen();
    }, 280);
  }
  function seekPlayer(seconds) {
    if (!state.playerItem || state.playerSource === 'tv') return;
    var video = $('video'), current = Number(video.currentTime), active = state.activeSeek;
    if (state.playerSource === 'archive' && state.playerItem.programme) return seekArchive(state.playerItem, video, seconds);
    var requested = (active ? active.to : current) + seconds;
    if (isFinite(video.duration) && video.duration > 1) requested = Math.min(requested, video.duration - 1);
    var position = viewing.seekTarget(video, requested);
    if (position === null) { showToast('Поток пока не разрешает перемотку'); return; }
    if (Math.abs(position - (active ? active.to : current)) < 0.1) { showHud(); return; }
    state.activeSeek = {from: active ? active.from : current, to: position};
    try { video.currentTime = position; state.pendingSeek = null; state.watchEnded = false; updatePlayerTime(); }
    catch (error) { state.activeSeek = active; showToast('Этот поток не поддерживает перемотку'); }
    showHud();
  }
  function seekHorizontal(direction) {
    if (state.playerSource !== 'library') { seekPlayer(direction * 30); return; }
    state.mediaSeek = viewing.mediaSeekStep(state.mediaSeek, direction, Date.now());
    seekPlayer(state.mediaSeek.seconds);
    updatePlayerTime();
  }
  function handlePlayerSeekKey(event) {
    if (!state.playerItem || state.playerSource === 'tv') return;
    var code = event.keyCode || event.which, seconds = 0;
    if (code === 37 || code === 412 || code === 89 || event.key === 'MediaRewind' || event.key === 'ArrowLeft') seconds = -30;
    else if (code === 39 || code === 417 || code === 90 || event.key === 'MediaFastForward' || event.key === 'ArrowRight') seconds = 30;
    else if (code === 38 || event.key === 'ArrowUp') seconds = 120;
    else if (code === 40 || event.key === 'ArrowDown') seconds = -120;
    if (!seconds) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.type !== 'keydown') return;
    if (Math.abs(seconds) === 30) {
      if (!event.repeat || state.playerSource !== 'library') seekHorizontal(seconds < 0 ? -1 : 1);
    } else {
      state.mediaSeek = null;
      seekPlayer(seconds);
    }
  }
  function updatePlayerTime() {
    var video = $('video'), step = state.mediaSeek, hint = '';
    if (step && Date.now() - step.time < 2500) {
      var seconds = Math.abs(step.seconds);
      hint = ' · ' + (step.direction < 0 ? '−' : '+') + (seconds < 60 ? seconds + ' с' : seconds / 60 + ' мин');
    }
    var track = $('playbackTrack');
    if (state.playerSource === 'archive' && state.playerItem && state.playerItem.programme) {
      var item = state.playerItem, total = archiveLength(item);
      var shown = item.target == null ? item.offset + (Number(video.currentTime) || 0) : item.target;
      track.hidden = false;
      track.firstElementChild.style.width = Math.min(100, shown * 100 / Math.max(1,total)) + '%';
      $('playerTime').textContent = elapsed(shown) + ' / ' + elapsed(total);
      return;
    }
    track.hidden = (config.theme !== 'vio-premium' && config.theme !== 'vio-magic') || !state.playerItem || state.playerSource === 'tv' ||
      !isFinite(video.duration) || !(video.duration > 0);
    if (!track.hidden) track.firstElementChild.style.width = Math.min(100, Math.max(0, (video.currentTime || 0) * 100 / video.duration)) + '%';
    $('playerTime').textContent = state.playerItem && state.playerSource !== 'tv' ?
      elapsed(video.currentTime) + (isFinite(video.duration) && video.duration > 0 ? ' / ' + elapsed(video.duration) : '') + hint : '';
  }
  function closePlayer() {
    if (state.playerItem) clearTimeout(state.playerItem.seekTimer);
    var video = $('video'), item = state.playerItem, resume = item && state.playerSource === 'tv' && state.view === 'tv' && channelAllowed(item);
    var historyKey = state.playerReturnFocus && state.playerReturnFocus.historyKey;
    rememberWatch(state.watchEnded, true);
    clearTimeout(state.digitTimer); state.digitBuffer = '';
    setPlayerLock(false);
    $('playerOverlay').className = 'player-overlay'; archiveUI.release(); state.playerItem = null; smart.schedule();
    $('nextEpisodeCountdown').hidden = true;
    state.playerSource = null;
    state.activeSeek = null;
    video.controls = false;
    if (onlyMode) {
      clearVideo(); video.className = ''; state.playerReturnFocus = null;
      onlyShow(onlyList, onlyIndex);
      return;
    }
    if (resume && video.videoWidth > 0 && !video.error) {
      layoutVideo('preview');
      state.previewChannel = item;
      selectChannel(item, false);
      $('previewPlaceholder').className = 'preview-placeholder hidden';
      resumeVideo(video);
    } else if (resume) { selectChannel(item, false); startPreview(item); }
    else { clearVideo(); video.className = ''; }
    if (!resume || !focusChannelRow(item)) {
      if (state.playerReturnFocus && document.body.contains(state.playerReturnFocus)) focusControl(state.playerReturnFocus);
      else if (state.view !== 'history') focusViewContent();
    }
    state.playerReturnFocus = null;
    if (state.view === 'history') {
      if (state.historyGroup) {
        state.viewingHistory.some(function (group) {
          if (group.key !== state.historyGroup.key) return false;
          state.historyGroup = group; return true;
        });
      }
      renderHistory(); focusHistoryGrid(historyKey);
    }
  }
  function channelAt(index) {
    var box = $('channelList');
    if (index < 0 || index >= state.channels.length) return null;
    if (index < channelStart || index >= channelStart + box.children.length) {
      var step = box.children.length > 1 ? box.children[1].offsetTop - box.children[0].offsetTop : 0;
      var previous = channelStart;
      var scroll = box.scrollTop;
      renderChannels(index);
      box.scrollTop = Math.max(0, scroll + (previous - channelStart) * step);
    }
    return box.children[index - channelStart];
  }
  function channelRow(channel) {
    if (!channel) return null;
    var index = -1;
    state.channels.some(function (candidate, at) {
      if (candidate.id !== channel.id || candidate.provider !== channel.provider) return false;
      index = at;
      return true;
    });
    return channelAt(index);
  }
  function focusChannelRow(channel) {
    var row = channelRow(channel);
    if (!row) return false;
    focusControl(row);
    return true;
  }
  function changeChannel(delta) {
    if (!state.playerItem || state.playerSource !== 'tv' || !state.channels.length) return; var index = state.channels.indexOf(state.playerItem); if (index < 0) index = 0;
    index = (index + delta + state.channels.length) % state.channels.length; state.currentChannel = archiveUI.change(state.channels[index]); openPlayer(state.currentChannel, 'tv');
  }
  function jumpChannelNumber(digit) {
    if (state.playerSource !== 'tv') return;
    state.digitBuffer = (state.digitBuffer + digit).slice(-4); clearTimeout(state.digitTimer);
    $('playerMessage').textContent = 'Канал ' + state.digitBuffer; $('playerMessage').className = 'player-message show';
    state.digitTimer = setTimeout(function () {
      var number = Number(state.digitBuffer), channel = null, i; state.digitBuffer = '';
      var list = state.favoritesMode ? state.channels : state.allChannels;
      for (i = 0; i < list.length; i++) if (Number(list[i].number) === number && channelAllowed(list[i])) { channel = list[i]; break; }
      if (channel) {
        if (state.channels.indexOf(channel) < 0) {
          state.category = 'Все каналы';
          filterChannels();
          renderCategories();
        }
        state.currentChannel = archiveUI.change(channel); openPlayer(channel, 'tv');
      }
      else { $('playerMessage').textContent = 'Канал с таким номером не найден'; setTimeout(function () { $('playerMessage').className = 'player-message'; }, 1400); }
    }, 1200);
  }
  function showHud() { if (state.playerLocked) return; $('playerHud').style.display = 'flex'; clearTimeout(state.hudTimer); state.hudTimer = setTimeout(function () { $('playerHud').style.display = 'none'; }, 5000); }
  function setPlayerLock(locked) {
    state.playerLocked = locked;
    $('playerLockStatus').hidden = !locked;
    if (locked) {
      clearTimeout(state.hudTimer);
      $('playerHud').style.display = 'none';
    }
  }
  function handlePlayerInput(event) {
    var code = event.keyCode || event.which;
    var blue = code === 406 || event.key === 'ColorF3Blue';
    if (state.playerLocked || (state.playerItem && blue)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (blue && event.type === 'keydown' && !event.repeat) {
        setPlayerLock(!state.playerLocked);
        if (!state.playerLocked) showHud();
      }
      return;
    }
    if (event.type === 'keydown' || event.type === 'keyup') handlePlayerSeekKey(event);
  }

  function fillSettings() {
    $('iedemKey').value = config.key; $('iedemServer').value = config.streamServer; $('vioServer').value = config.vioServer;
    $('tvTeamAccess').value = config.tvTeamAccess;
    $('mediaPortal').value = config.portal; $('lightMode').checked = config.light; $('streamFormat').value = config.format; $('fallbackEnabled').checked = config.fallback; $('autoplayEnabled').checked = config.autoplay;
    $('adultEnabled').checked = config.adultEnabled;
    $('sideClockEnabled').checked = config.sideClock; $('sideClockStyle').value = config.sideClockStyle;
    renderChannelOrder();
  }
  function saveAdultSetting() {
    config.adultEnabled = $('adultEnabled').checked; saveConfig();
    if (!config.adultEnabled && state.previewChannel && viewing.isAdult(state.previewChannel)) stopPreview();
    if (!config.adultEnabled && state.playerSource === 'tv' && viewing.isAdult(state.playerItem)) closePlayer();
    if (state.favoritesMode) renderFavorites(false);
    else {
      state.category = 'Все каналы';
      catalogUpdated(state.source, sourceLabel(state.source));
    }
    showToast(config.adultEnabled ? 'Каналы 18+ разрешены' : 'Каналы 18+ скрыты и заблокированы');
  }
  function saveIedem() {
    var key = $('iedemKey').value.replace(/^\s+|\s+$/g, ''), server = $('iedemServer').value.replace(/^\s+|\s+$/g, '').replace(/^https?:\/\//, '').replace(/\/$/, ''), shared = $('vioServer').value.replace(/^\s+|\s+$/g, '').replace(/\/$/, '');
    if (key && !/^[A-Za-z0-9_-]{8,256}$/.test(key)) { showToast('Ключ: от 8 до 256 букв, цифр, _ или -'); return; }
    if (!shared && !key) { showToast('Введите ключ iEdem или адрес общего сервера VIO'); return; }
    if (shared && !/^https?:\/\//i.test(shared)) { showToast('Адрес общего сервера должен начинаться с http:// или https://'); return; }
    config.key = key; config.streamServer = server || '099b1e18.edemist.com'; config.vioServer = shared; saveConfig(); state.iedemChannels = []; state.allChannels = []; state.channels = [];
    switchView('tv', false); activateSource('iedem'); $('sourceIedem').focus();
    showToast(key ? 'Ключ iEdem сохранён. Выберите канал для проверки эфира' : 'Подключаем общий сервер VIO');
  }
  function saveTvTeam() {
    var value = $('tvTeamAccess').value.replace(/^\s+|\s+$/g, '');
    if (!tvTeamUrl(value) || (value.indexOf('http://') === 0)) { showToast('Введите токен или HTTPS-ссылку M3U из кабинета TV.Team'); return; }
    config.tvTeamAccess = value; state.tvTeamChannels = []; try { store.removeItem('vio.webos.tvteamCatalog'); } catch (e) {} saveConfig(); switchView('tv', false); activateSource('tvteam'); showToast('Подключаем TV.Team');
  }
  function savePortal() {
    var value = normalizePortalLink($('mediaPortal').value), parsed = parsePortal(value);
    if (!parsed) { showToast('Вставьте полную ссылку portal::[key:…]http(s)://…'); return; }
    if (config.portal !== value) resetLibrary();
    config.portal = value; state.portal = parsed; saveConfig();
    switchView('movies'); showToast('Медиатека подключена');
  }
  var themeLevel = 0, rootStyles;
  function showStyles(level, restore) {
    themeLevel = level;
    var list = $('stylesList'), html = rootStyles;
    list.previousElementSibling.textContent = ['Оформление','Тематические','Гарри Поттер'][level];
    if (level) {
      html = '<button class="focusable" id="stylesBack">‹ Назад</button>';
      var labels = level === 1 ? ['Гарри Поттер','Anime · Solo Leveling','Stargate','Star Wars'] : ['Слизерин · Изумруд','Гриффиндор · Рубин','Когтевран · Сапфир','Пуффендуй · Янтарь'];
      if(document.documentElement.lang==='et'){html=html.replace('Назад','Tagasi');labels=level===1?['Harry Potter','Anime · Solo Leveling','Stargate','Star Wars']:['Slytherin','Gryffindor','Ravenclaw','Hufflepuff'];list.previousElementSibling.textContent=level===1?'Teemad':'Harry Potter';}
      labels.forEach(function (label,i) {
        var attrs = level === 2 ? 'data-house="'+['emerald','ruby','sapphire','amber'][i]+'"' : i ? 'data-house="'+["","solo","gate","wars"][i]+'"' : 'id="magicFolder"';
        html += '<button '+attrs+' class="focusable">'+label+(level === 1 ? (i ? '' : ' ›') : '')+'</button>';
      });
    }
    list.innerHTML = html;
    Array.prototype.forEach.call(list.children, function (b) {
      b.onclick = function () {
        if (b.id === 'stylesBack') return showStyles(level-1,true);
        if (b.id === 'themeFolder' || b.id === 'magicFolder') return showStyles(level+1,false);
        config.theme = b.getAttribute('data-theme') || 'vio-magic';
        if (b.hasAttribute('data-house')) config.house = b.getAttribute('data-house');
        saveConfig(); applyTheme();
      };
    });
    applyTheme();
    if (state.view === 'preferences') focusControl(restore ? $(level ? 'magicFolder':'themeFolder') : list.querySelector('[aria-pressed=true]') || list.children[1]);
  }
  function applyTheme() {
    artCache = [];
    Array.prototype.forEach.call($('stylesList').children, function (button) {
      button.setAttribute('aria-pressed', String(config.theme === 'vio-magic' ? (button.id === 'themeFolder' || (button.id === 'magicFolder' && !/^(solo|gate|wars)$/.test(config.house)) || button.getAttribute('data-house') === config.house) : button.getAttribute('data-theme') === config.theme));
    });
    document.body.className = config.theme.replace('vio-', 'theme-') + (config.light ? ' light-mode' : '');
    document.querySelector('.brand img').src = ({'vio-graphite': 'graphite-logo.png', 'vio-premium': 'premium-logo.png', 'vio-magic': 'magic-logo.png'})[config.theme] || 'vio-logo.svg';
    document.body.setAttribute('data-house',config.house);
    if(config.theme==='vio-magic' && /^(solo|gate|wars)$/.test(config.house)) document.querySelector('.brand img').src=config.house==='solo'?'premium-logo.png':'graphite-logo.png';
    applySideClock();
  }
  function applySideClock() {
    $('sideClock').className = 'side-clock ' + config.sideClockStyle;
    $('sideClock').hidden = !config.sideClock;
    $('clock').style.visibility = config.sideClock ? 'hidden' : '';
  }
  function saveSideClock() {
    config.sideClock = $('sideClockEnabled').checked;
    config.sideClockStyle = $('sideClockStyle').value;
    saveConfig(); applySideClock();
  }
  function savePlayback() { config.format = $('streamFormat').value; config.fallback = $('fallbackEnabled').checked; config.autoplay = $('autoplayEnabled').checked; saveConfig(); applyTheme(); showToast('Настройки плеера сохранены'); }
  var returnTo, offered, installedNotes = "Добавлены режим «Только ТВ», настройка порядка и скрытия каналов, умные подборки и продолжение просмотра архива. Исправлен импорт M3U с запятыми в кавычках.";
  function showChanges() {
    var version = document.querySelector('.version').textContent.match(/\d+\.\d+\.\d+$/)[0];
    if (version !== '1.4.55' || store.getItem('vio.notes.seen') === version) return;
    offerRelease(version,false,installedNotes,true);
  }

  function dismissRelease() {
    $('releaseBox').hidden = true;
    if (onlyMode && !$('onlyTV').hidden) { onlyShow(onlyList, onlyIndex); return; }
    if (returnTo && returnTo.offsetWidth) focusControl(returnTo); else focusViewContent();
  }
  function offerRelease(version,manual,notes,installed) {
    if ((!manual && offered === version) || !$('releaseBox').hidden) return;
    if (document.hidden || state.pinOpen || state.favoriteDialog || state.playerItem || (!manual && state.view === 'settings') || $('qrOverlay').classList.contains('open') || $('voiceDialog').classList.contains('open')) {
      if (!manual) setTimeout(function(){ offerRelease(version,false,notes,installed); },15000);
      return;
    }
    if (!installed) offered = version; returnTo = document.activeElement;
    $('releaseTitle').textContent = 'Доступно обновление VIO PLAY ' + version;
    $('releaseText').textContent = 'Перезапустить VIO PLAY с новой версией?';
    $('releaseBox').hidden = false; $('releaseQR').innerHTML = '';
    $('releaseYes').textContent = 'Обновить'; $('releaseYes').hidden = false; $('releaseNo').textContent = 'Отмена';
    $('releaseNo').onclick = dismissRelease;
    $('releaseYes').onclick = function(){
      location.replace(location.pathname + '?v=' + version);
    };
    var info = $('releaseText');
    info.style.cssText = 'white-space:pre-line;text-align:left;font-size:26px;line-height:1.45;margin:22px 0;color:white';
    if (notes) info.textContent = 'Что нового\n' + String(notes).slice(0,320) + (installed ? '' : '\n\n' + info.textContent);
    if (installed) {
      $('releaseTitle').textContent = 'VIO PLAY ' + version;
      $('releaseYes').hidden = true; $('releaseNo').textContent = 'Понятно';
      focusControl($('releaseNo'));
      store.setItem('vio.notes.seen',version);
    } else focusControl($('releaseYes'));
  }
  function checkUpdates(manual) {
    if (window.VIOAndroid && window.VIOAndroid.checkUpdates) {
      if (manual) window.VIOAndroid.checkUpdates();
      return;
    }
    if (manual) showToast('Проверяем обновления…');
    xhr('GET', 'https://vioproduct1-sudo.github.io/VIO/vio-play/latest.json?t=' + Date.now(), null, function (error, data) {
      var release = data && data.msx;
      var current = document.querySelector('.version').textContent.match(/\d+\.\d+\.\d+$/);
      if (error || !release || !/^\d+\.\d+\.\d+$/.test(release.version) || !current) {
        if (manual) showToast('Сервер обновлений недоступен');
        return;
      }
      var next = release.version.split('.'), installed = current[0].split('.'), order = 0;
      for (var i = 0; i < next.length && !order; i++) order = Number(next[i]) - Number(installed[i]);
      if (order > 0) offerRelease(release.version, manual, release.notes);
      else if (manual) showToast('Установлена последняя версия VIO PLAY');
    });
  }
  function renderChannelOrder() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-channel-order]'), function (button) {
      var selected = button.getAttribute('data-channel-order') === config.channelOrder;
      button.className = 'focusable' + (selected ? ' selected' : '');
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
  }
  function saveChannelOrder(order) {
    config.channelOrder = order;
    saveConfig();
    renderChannelOrder();
    filterChannels();
    showToast('Порядок каналов сохранён');
  }
  function clearData() { if (!window.confirm('Удалить ключи, сервер и настройки VIO с телевизора?')) return; resetLibrary(); store.removeItem(onlyKey); store.removeItem('vio.webos.config'); store.removeItem('vio.personal.1.iedem'); store.removeItem('vio.personal.1.tvteam'); store.removeItem('vio.webos.tvteamCatalog'); store.removeItem('vio.webos.iedemCatalog'); location.reload(); }

  function visibleFocusables() {
    var container = state.pinOpen ? $('settingsPin') : (state.favoriteDialog ? $('favoritesDialog') :
      ($('voiceDialog').classList.contains('open') ? $('voiceDialog') :
        ($('qrOverlay').classList.contains('open') ? $('qrOverlay') : document)));
    var nodes = container.querySelectorAll('.focusable:not(.channel):not(.archive-row)'), result = [], i, style, rect;
    for (i = 0; i < nodes.length; i++) { style = window.getComputedStyle(nodes[i]); rect = nodes[i].getBoundingClientRect(); if (style.display !== 'none' && style.visibility !== 'hidden' && rect.width && rect.height && !nodes[i].disabled) result.push(nodes[i]); }
    if (container !== document) return result;
    if (state.view === 'tv') return result.concat(visibleStackRows($('channelList'), 0));
    if (state.view === 'archive') return result.concat(visibleStackRows($('archiveGrid'), 0));
    return result;
  }
  function activeNav() {
    return $('mainNav').querySelector('.nav-item.active') || $('mainNav').querySelector('[data-view=tv]');
  }
  function selectedSourceButton() {
    return document.querySelector('#view-tv .source-tab.selected') || $('sourceIedem');
  }
  function focusViewContent() {
    var kind = state.view, target;
    if (kind === 'tv') target = channelRow(state.currentChannel) || $('channelList').querySelector('button') || selectedSourceButton();
    else if (kind === 'preferences') target = $('stylesList').querySelector('[aria-pressed=true]') || $('stylesList').children[1];
    else if (kind === 'search') target = $('searchInput');
    else if (kind === 'history') { focusHistoryGrid(); return; }
    else if (kind === 'movies' || kind === 'series') target = $(kind + 'Details').selectedRow ||
      $(kind + 'Grid').querySelector('button') || mediaTableTopControl(kind);
    else if (kind === 'archive') target = $('archiveGrid').querySelector('button') || $('archiveClose');
    else target = $('view-' + kind).querySelector('.focusable:not([disabled])');
    focusControl(target || activeNav());
  }
  function moveAlong(current, direction, edge) {
    var link = direction === 'up' || direction === 'left' ? 'previousElementSibling' : 'nextElementSibling';
    var target = current[link];
    while (target && (target.disabled || !target.classList.contains('focusable'))) target = target[link];
    if (target || edge) focusControl(target || edge);
  }
  function moveTvFocus(current, direction) {
    var categories = $('categoryList'), list = $('channelList');
    var selectedCategory = categories.querySelector('.selected') || categories.querySelector('button');
    var selectedChannel = channelRow(state.currentChannel) || list.querySelector('button');
    var play = $('playCurrent'), archive = $('openArchive');
    if (current.parentNode === list) {
      if (direction === 'left') focusControl(selectedCategory || selectedSourceButton());
      else if (direction === 'right' && !play.disabled) focusControl(play);
      else if (direction === 'up' || direction === 'down') {
        var index = channelStart + Array.prototype.indexOf.call(list.children, current);
        var target = channelAt(index + (direction === 'up' ? -1 : 1));
        if (target) focusControl(target);
        else if (direction === 'up') focusControl($('channelPageForward').disabled ? activeNav() : $('channelPageForward'));
      }
      return true;
    }
    if (current.parentNode === categories) {
      if (direction === 'right' && selectedChannel) focusControl(selectedChannel);
      else if (direction === 'up' || direction === 'down') moveAlong(current, direction, direction === 'up' ? $('sourceFavorites') : null);
      return true;
    }
    if (current === play || current === archive) {
      if (direction === 'left') focusControl(current === archive && !play.disabled ? play : selectedChannel || selectedSourceButton());
      else if (direction === 'right' && current === play && !archive.disabled) focusControl(archive);
      else if (direction === 'up') focusControl(activeNav());
      return true;
    }
    if (current === $('channelPageBack') || current === $('channelPageForward')) {
      if (direction === 'up') focusControl(activeNav());
      else if (direction === 'down' && selectedChannel) focusControl(selectedChannel);
      else if (direction === 'left' || direction === 'right') moveAlong(current, direction);
      return true;
    }
    if (current === $('manageFavorites')) {
      if (direction === 'up') focusControl($('sourceFavorites'));
      else if (direction === 'down' || direction === 'left') focusControl(selectedCategory);
      return true;
    }
    if (current.classList.contains('source-tab')) {
      var stack = [$('sourceIedem'), $('sourceTvTeam'), $('sourceFavorites')], pos = stack.indexOf(current);
      if (direction === 'up') focusControl(stack[pos - 1] || activeNav());
      if (direction === 'down') focusControl(stack[pos + 1] || categories.querySelector('button') || current);
      if (direction === 'right') focusControl(pos === 2 && state.favoritesMode ? $('manageFavorites') : selectedChannel || current);
      return true;
    }
    return false;
  }
  function moveMediaFocus(kind, current, direction) {
    var details = $(kind + 'Details'), grid = $(kind + 'Grid');
    if (current === details) {
      if (direction === 'left' && details.selectedRow) focusControl(details.selectedRow);
      else if (direction === 'up' || direction === 'down') current.querySelector('.details-content').scrollTop += direction === 'down' ? 100 : -100;
      return true;
    }
    if (current.parentNode === grid) {
      if (direction === 'right' && current === details.selectedRow) focusControl(details);
      else if (direction === 'up' || direction === 'down') moveAlong(current, direction,
        direction === 'up' ? mediaTableTopControl(kind) || activeNav() : null);
      return true;
    }
    var controls = kind === 'search' ? $('searchInput').parentNode : $(kind + 'Categories');
    if (!controls.contains(current)) return false;
    if (direction === 'up') focusControl(activeNav());
    if (direction === 'down') {
      var row = details.selectedRow || grid.querySelector('button');
      if (row) focusControl(row);
    }
    if (kind === 'search' && (direction === 'left' || direction === 'right')) {
      var actions = Array.prototype.slice.call(controls.querySelectorAll('.focusable:not([disabled])'));
      var target = actions[actions.indexOf(current) + (direction === 'left' ? -1 : 1)];
      if (target) focusControl(target);
      return true;
    }
    if (kind !== 'search' && (direction === 'left' || direction === 'right')) moveAlong(current, direction);
    return kind !== 'search' || direction === 'up' || direction === 'down';
  }
  function settingsRows(card) {
    var rows = [], selector = '.focusable:not([disabled])';
    Array.prototype.forEach.call(card.children, function (child) {
      var row = child.classList.contains('focusable') && !child.disabled ? [child] :
        Array.prototype.slice.call(child.querySelectorAll(selector));
      if (row.length) rows.push(row);
    });
    return rows;
  }
  function moveSettingsFocus(current, direction) {
    var qr = $('openQrSetup'), cards = $('view-settings').querySelectorAll('.settings-card'), index = 0;
    if (current === qr) {
      if (direction === 'up') focusControl(activeNav());
      else if (direction === 'down') focusControl(settingsRows(cards[0])[0][0]);
      return true;
    }
    while (index < cards.length && !cards[index].contains(current)) index++;
    if (index === cards.length) return false;
    var rows = settingsRows(cards[index]), rowIndex = 0, column = -1;
    while (rowIndex < rows.length && (column = rows[rowIndex].indexOf(current)) < 0) rowIndex++;
    if (column < 0) return false;
    var step = direction === 'up' || direction === 'left' ? -1 : 1;
    if (direction === 'up' || direction === 'down') {
      var row = rows[rowIndex + step];
      if (row) focusControl(row[Math.min(column, row.length - 1)]);
      else if (step < 0) focusControl(qr);
      return true;
    }
    var sibling = rows[rowIndex][column + step], card = cards[index + step];
    if (sibling) focusControl(sibling);
    else if (card) {
      var adjacent = settingsRows(card), target = adjacent[Math.min(rowIndex, adjacent.length - 1)];
      focusControl(target[step < 0 ? target.length - 1 : 0]);
    }
    return true;
  }
  function moveFocus(direction) {
    var current = document.activeElement, kind = state.view;
    var modal = state.pinOpen || state.favoriteDialog || $('voiceDialog').classList.contains('open') || $('qrOverlay').classList.contains('open');
    if (!modal) {
      if (current.parentNode === $('mainNav')) {
        if (direction === 'left' || direction === 'right') moveAlong(current, direction);
        else if (direction === 'down') {
          var targetView = current.getAttribute('data-view');
          if (targetView && targetView !== kind) switchView(targetView);
          else focusViewContent();
        }
        return;
      }
      if (kind === 'tv' && moveTvFocus(current, direction)) return;
      if (kind === 'preferences') {
        var controls = Array.prototype.slice.call($('view-preferences').querySelectorAll('.focusable'));
        var at = controls.indexOf(current);
        var right = current === $('languageSwitch') || current === $('checkUpdates') || current === $('onlyStart') || current === $('openGeneral');
        if (direction === 'right' && !right) focusControl($('languageSwitch'));
        else if (direction === 'left' && right) focusViewContent();
        else if (direction === 'up') focusControl(at <= 0 || current === $('languageSwitch') ? activeNav() : controls[at - 1]);
        else if (direction === 'down' && controls[at + 1]) focusControl(controls[at + 1]);
        return;
      }
      if (kind === 'settings' && moveSettingsFocus(current, direction)) return;
      if ((kind === 'search' || kind === 'movies' || kind === 'series') && moveMediaFocus(kind, current, direction)) return;
      if (kind === 'history' || kind === 'archive') {
        var top = kind === 'history' ? historyTab() : $('archiveClose');
        if (current.parentNode === $(kind + 'Grid')) {
          if (direction === 'down' || direction === 'up') moveAlong(current, direction, direction === 'up' ? top : null);
          return;
        }
        if (current === top || current === $('historyResume') || current === $('historyAll')) {
          if (direction === 'up') { focusControl(activeNav()); return; }
          if (direction === 'down') { focusViewContent(); return; }
        }
      }
    }
    var items = visibleFocusables(), origin = current && current.getBoundingClientRect ? current.getBoundingClientRect() : null, best = null, score = Infinity, i;
    if (!origin || items.indexOf(current) < 0) { if (items[0]) focusControl(items[0]); return; }
    var currentList = focusList(current);
    var ox = origin.left + origin.width / 2, oy = origin.top + origin.height / 2;
    for (i = 0; i < items.length; i++) {
      if (items[i] === current) continue;
      var rect = items[i].getBoundingClientRect(), candidateList = focusList(items[i]);
      if (candidateList && candidateList !== currentList) {
        var clip = candidateList.getBoundingClientRect();
        if (rect.bottom <= clip.top || rect.top >= clip.bottom || rect.right <= clip.left || rect.left >= clip.right) continue;
      }
      var x = rect.left + rect.width / 2, y = rect.top + rect.height / 2, dx = x - ox, dy = y - oy, valid = false, primary, secondary;
      if (direction === 'left' && dx < -5) { valid = true; primary = -dx; secondary = Math.abs(dy); }
      if (direction === 'right' && dx > 5) { valid = true; primary = dx; secondary = Math.abs(dy); }
      if (direction === 'up' && dy < -5) { valid = true; primary = -dy; secondary = Math.abs(dx); }
      if (direction === 'down' && dy > 5) { valid = true; primary = dy; secondary = Math.abs(dx); }
      if (valid && primary + secondary * 2.4 < score) { score = primary + secondary * 2.4; best = items[i]; }
    }
    if (best) focusControl(best);
  }
  function focusList(element) {
    for (var parent = element.parentNode; parent && parent !== document.body; parent = parent.parentNode) {
      if (/\b(channel-list|category-list|archive-list|history-list|library-categories|favorites-dialog-list|search-rows|settings-card)\b/.test(parent.className)) return parent;
    }
    return null;
  }
  function focusControl(element) {
    var list = focusList(element);
    if (list) {
      var row = element.getBoundingClientRect(), box = list.getBoundingClientRect();
      if (row.bottom > box.bottom - 6 * stageScale) list.scrollTop += (row.bottom - box.bottom + 6 * stageScale) / stageScale;
      else if (row.top < box.top + 6 * stageScale) list.scrollTop += (row.top - box.top - 6 * stageScale) / stageScale;
      if (row.right > box.right - 6 * stageScale) list.scrollLeft += (row.right - box.right + 6 * stageScale) / stageScale;
      else if (row.left < box.left + 6 * stageScale) list.scrollLeft += (row.left - box.left - 6 * stageScale) / stageScale;
    }
    element.focus();
    pinViewport();
  }
  function pinViewport() {
    var app = $('app');
    if (app.scrollTop) app.scrollTop = 0;
    if (app.scrollLeft) app.scrollLeft = 0;
    var root = document.documentElement, body = document.body;
    if (root.scrollTop) root.scrollTop = 0;
    if (root.scrollLeft) root.scrollLeft = 0;
    if (body.scrollTop) body.scrollTop = 0;
    if (body.scrollLeft) body.scrollLeft = 0;
    if (window.pageYOffset || window.pageXOffset) window.scrollTo(0, 0);
  }
  var searchViewportFrame = null;
  function pinSearchViewport() {
    if (state.view !== 'search' || searchViewportFrame !== null) return;
    pinViewport();
    searchViewportFrame = window.requestAnimationFrame(function () { searchViewportFrame = null; pinViewport(); });
  }
  function confirmExit() {
    returnTo = document.activeElement;
    var stay = $('releaseYes'), exit = $('releaseNo');
    $('releaseTitle').textContent = 'Выйти из VIO PLAY?';
    $('releaseText').textContent = '';
    $('releaseQR').innerHTML = '';
    stay.hidden = false;
    stay.textContent = 'Остаться';
    exit.textContent = 'Выйти';
    stay.onclick = dismissRelease;
    exit.onclick = function () {
      dismissRelease();
      if (window.webOS && webOS.platformBack) webOS.platformBack();
      else if (document.getElementById('msxStage') && window.history.length > 1) window.history.back();
      else window.close();
    };
    $('releaseBox').hidden = false;
    focusControl(stay);
  }
  function back() {
    if (!$('releaseBox').hidden) { dismissRelease(); return; }
    if (state.view==='preferences' && themeLevel && !state.pinOpen) { showStyles(themeLevel-1,true);return; }
    if (state.favoriteDialog) { closeFavoriteDialog(); return; }
    if ($('voiceDialog').classList.contains('open')) { closeVoiceDialog(); return; }
    if ($('qrOverlay').className.indexOf('open') >= 0) { closeQrSetup(); return; }
    if ($('playerOverlay').className.indexOf('open') >= 0) { closePlayer(); return; }
    var active = document.activeElement;
    if (active && /^(search|movies|series)Details$/.test(active.id) && active.selectedRow) {
      focusControl(active.selectedRow); return;
    }
    if (state.view === 'search' && restoreSearchResults()) return;
    if (state.view === 'settings') { switchView('preferences', false); focusControl($('openGeneral')); return; }
    if (state.view === 'archive') { exitArchive(); return; }
    if (state.view === 'history' && (state.historySection || state.historyGroup)) { backHistory(); return; }
    if ((state.view === 'movies' || state.view === 'series') && restoreLibrary(state.view)) return;
    if (state.view === 'tv' && (active === $('playCurrent') || active === $('openArchive')) && focusChannelRow(state.currentChannel)) return;
    if (active.parentNode !== $('mainNav')) { focusControl(activeNav()); return; }
    if (state.view !== 'tv') switchView('tv'); else confirmExit();
  }

  var onlyKey = 'vio.onlyTV', onlyMode = false, onlyList = 0, onlyIndex = 0;
  function onlyText(ru, et) { return document.documentElement.lang === 'et' ? et : ru; }
  function onlyShow(list, index) {
    var box = $('onlyTV'), available = Object.create(null);
    var channels = state.iedemChannels.concat(state.tvTeamChannels).filter(channelAllowed);
    channels.forEach(function (channel) { available[favoriteKey(channel)] = channel; });
    var last = available[state.recentChannels[0]];
    var rows = list === 1 ? state.favoriteMembership.map(function (key) { return available[key]; }).filter(Boolean) : channels;
    onlyList = list;
    onlyIndex = Math.max(0, Math.min(index, list ? rows.length : 3));
    box.hidden = false;
    box.textContent = onlyText('Только ТВ', 'Ainult TV');
    function add(label, index, action) {
      var button = document.createElement('button');
      button.textContent = label;
      button.onfocus = function () { onlyIndex = index; };
      button.onclick = function () { onlyIndex = index; action(); };
      box.appendChild(button);
      if (index === onlyIndex && $('releaseBox').hidden && !state.pinOpen) button.focus();
    }
    function play(channel) {
      if (!channel || !channel.url || !channelAllowed(channel)) {
        showToast(onlyText('Канал недоступен', 'Kanal pole saadaval'));
        return;
      }
      box.hidden = true;
      openPlayer(channel, 'tv');
    }
    if (!list) {
      add(onlyText('Последний канал', 'Viimane kanal') + ' · ' + (last ? last.name : '—'), 0, function () { play(last); });
      add(onlyText('★ Избранное', '★ Lemmikud'), 1, function () { onlyShow(1, 0); });
      add(onlyText('Все каналы', 'Kõik kanalid'), 2, function () { onlyShow(2, 0); });
      add(onlyText('Вернуться в обычный режим', 'Tagasi tavavaatesse'), 3, function () {
        store.removeItem(onlyKey);
        onlyMode = false;
        box.hidden = true;
        focusViewContent();
      });
    } else {
      var start = Math.floor(Math.min(onlyIndex, Math.max(0, rows.length - 1)) / 5) * 5;
      box.textContent += rows.length ? ' · ' + (start + 1) + ' / ' + rows.length : onlyText(' · Пусто', ' · Tühi');
      rows.slice(start, start + 5).forEach(function (channel, offset) {
        add(channel.name, start + offset, function () { play(channel); });
      });
      add(onlyText('Назад', 'Tagasi'), rows.length, function () { onlyShow(0, list); });
    }
  }
  function onlyMove(event, code) {
    event.preventDefault();
    var box = $('onlyTV');
    if (code === 13 && !event.repeat && box.contains(document.activeElement)) document.activeElement.click();
    else if (code === 461 || code === 27 || code === 8) {
      if (!event.repeat) { if (onlyList) onlyShow(0, onlyList); else confirmExit(); }
    } else if (code >= 37 && code <= 40) {
      var step = onlyList && (code === 37 || code === 39) ? 5 : 1;
      onlyShow(onlyList, onlyIndex + (code < 39 ? -step : step));
    }
  }
  function bind() {
    $('onlyStart').onclick = function () {
      store.setItem(onlyKey, '1');
      onlyMode = true;
      stopPreview();
      onlyShow(0, 0);
    };
    $('app').addEventListener('scroll', pinViewport, false);
    window.addEventListener('scroll', pinViewport, false);
    $('channelList').addEventListener('scroll', refreshChannelLogos, false);
    $('channelPageBack').onclick = function () { pageChannels(-1); };
    $('channelPageForward').onclick = function () { pageChannels(1); };
    $('historyGrid').addEventListener('scroll', refreshHistoryPosters, false);
    '1234567890'.split('').forEach(function (digit) {
      var button = document.createElement('button');
      button.className = 'focusable'; button.textContent = digit;
      button.onclick = function () { enterPinDigit(digit); };
      $('pinKeypad').appendChild(button);
    });
    $('pinCancel').onclick = function () { closeSettingsPin(true); };
    $('pinErase').onclick = erasePinDigit;
    var nav = document.querySelectorAll('.nav-item'), i;
    for (i = 0; i < nav.length; i++) nav[i].onclick = function () { switchView(this.getAttribute('data-view')); };
    $('playCurrent').onclick = function () { activateChannel(state.currentChannel); };
    $('saveIedem').onclick = saveIedem; $('saveTvTeam').onclick = saveTvTeam; $('savePortal').onclick = savePortal; $('savePlayback').onclick = savePlayback; $('clearData').onclick = clearData;
    $('openGeneral').onclick = openSettingsPin;
    $('stylesList').lastElementChild.id='themeFolder';
    rootStyles=$('stylesList').innerHTML; showStyles(0);
    $('lightMode').onchange = function () {
      config.light = this.checked;
      saveConfig();
      applyTheme();
    };
    $('checkUpdates').onclick = function () { checkUpdates(true); };
    $('sourceIedem').onclick = function () { activateSource('iedem'); }; $('sourceTvTeam').onclick = function () { activateSource('tvteam'); };
    $('sourceFavorites').onclick = openFavorites;
    $('manageFavorites').onclick = function () { if (state.favoritesMode) openFavoriteDialog('manage'); };
    $('favoritesDialogClose').onclick = closeFavoriteDialog;
    $('openArchive').onclick = openArchive; $('archiveClose').onclick = exitArchive;
    $('historyResume').onclick = function () { setHistoryMode('resume'); };
    $('historyAll').onclick = function () { setHistoryMode('all'); };
    $('adultEnabled').onchange = saveAdultSetting;
    $('sideClockEnabled').onchange = $('sideClockStyle').onchange = saveSideClock;
    $('sideClockEnabled').onkeydown = function (event) {
      if ((event.keyCode || event.which) !== 13) return;
      event.preventDefault();
      if (!event.repeat) { this.checked = !this.checked; saveSideClock(); }
    };
    Array.prototype.forEach.call(document.querySelectorAll('[data-channel-order]'), function (button) {
      button.onclick = function () { saveChannelOrder(button.getAttribute('data-channel-order')); };
    });
    $('adultEnabled').onkeydown = function (event) {
      if ((event.keyCode || event.which) !== 13) return;
      event.preventDefault();
      if (!event.repeat) this.click();
    };
    $('openQrSetup').onclick = openQrSetup; $('newQrCode').onclick = newPairing; $('closeQrSetup').onclick = closeQrSetup;
    $('openVoice').onclick = function () {
      if ($('voiceDialog').classList.contains('open')) return;
      state.voiceReturnFocus = document.activeElement;
      state.voiceKeyboardHiddenAt = 0;
      state.voiceKeyboardCommitUntil = 0;
      $('voiceCommand').value = '';
      $('voiceDialog').className = 'voice-overlay open';
      listenForVoiceCommand();
    };
    $('closeVoice').onclick = closeVoiceDialog;
    $('voiceListen').onclick = listenForVoiceCommand;
    $('runVoiceCommand').onclick = function () { executeVoiceCommand($('voiceCommand').value); };
    $('voiceCommand').onfocus = function () {
      clearTimeout(state.voiceSubmitTimer);
      state.voiceKeyboardText = this.value;
      if (!state.voiceRecognition) return;
      stopVoiceRecording();
      $('voiceListen').hidden = false;
      $('voiceStatus').textContent = 'Можно использовать микрофон пульта через клавиатуру LG.';
    };
    document.addEventListener('keyboardStateChange', function (event) {
      if (event.detail && state.view === 'settings') state.settingsKeyboardOpen = !!event.detail.visibility;
      if (document.activeElement !== $('voiceCommand') || !event.detail) return;
      // LG briefly hides and reopens its keyboard when switching to voice input.
      if (!event.detail.visibility) state.voiceKeyboardHiddenAt = Date.now();
      else if (Date.now() - state.voiceKeyboardHiddenAt < 1200) {
        state.voiceKeyboardCommitUntil = Date.now() + 15000;
        state.voiceKeyboardHiddenAt = 0;
      }
    });
    $('voiceCommand').oninput = function (event) {
      clearTimeout(state.voiceSubmitTimer);
      var command = this.value.trim(), now = Date.now(), previous = state.voiceKeyboardText || '';
      var multiCharacter = (typeof event.data === 'string' && event.data.length > 1) || this.value.length - previous.length > 1;
      state.voiceKeyboardText = this.value;
      if (command && !event.isComposing && (event.inputType === 'insertFromDictation' ||
          (state.voiceKeyboardCommitUntil > now && multiCharacter && (!event.inputType || event.inputType === 'insertText')))) {
        state.voiceKeyboardCommitUntil = 0;
        acceptVoiceTranscript(command);
      } else $('voiceStatus').textContent = 'Нажмите «Выполнить», чтобы отправить команду.';
    };
    $('voiceCommand').onkeydown = function (event) { if (!event.isComposing && (event.keyCode || event.which) === 13) { event.preventDefault(); executeVoiceCommand(this.value); } };
    $('searchButton').onclick = searchLibrary;
    $('searchAll').onclick = function () { setSearchScope('all'); };
    $('searchMedia').onclick = function () { setSearchScope('media'); };
    $('searchChannels').onclick = function () { setSearchScope('channels'); };
    $('searchInput').onkeydown = function (event) {
      if ((event.keyCode || event.which) !== 13 || event.isComposing) return;
      if (event.vioRemote && !event.repeat) return;
      event.preventDefault();
      if (!event.repeat) searchLibrary();
    };
    $('searchInput').onclick = function () { if (window.VIOAndroid) window.VIOAndroid.editSearch(); };
    ['focus', 'blur', 'input'].forEach(function (event) { $('searchInput').addEventListener(event, pinSearchViewport, false); });
    $('playerClose').onclick = closePlayer; $('playerRetry').onclick = retryPlayer;
    $('playerRewind').onclick = function () { seekHorizontal(-1); };
    $('playerForward').onclick = function () { seekHorizontal(1); };
    $('video').onerror = videoFailed;
    $('video').onpause = updateEpisodeCountdown;
    $('video').onloadedmetadata = $('video').oncanplay = applyResume;
    $('video').onseeked = function () { state.activeSeek = null; updatePlayerTime(); updateEpisodeCountdown(); rememberWatch(false, true); };
    $('video').ontimeupdate = function () {
      applyResume(); updatePlayerTime(); updateEpisodeCountdown();
      if (!state.watchEnded) rememberWatch(false, false);
    };
    $('video').onended = function () {
      if (state.playerSource !== 'library' || state.watchEnded) return;
      var player = state.playerItem, next = player && player.nextEpisode;
      state.watchEnded = true; rememberWatch(true, true); updateEpisodeCountdown();
      if (next) resolveMedia(next.item, player.watch.series, next, player);
      else showHud();
    };
    window.addEventListener('pagehide', function () { rememberWatch(state.watchEnded, true); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) rememberWatch(state.watchEnded, true); });
    window.addEventListener('resize', function () {
      if (state.previewChannel && $('video').className === 'preview-video') layoutVideo('preview');
      pinSearchViewport();
    });
    $('video').onplaying = function () {
      resetReconnect();
      updateEpisodeCountdown();
      if (state.playerItem) $('playerMessage').className = 'player-message';
      if (state.playerSource === 'tv') rememberChannel(state.playerItem);
      if (state.playerSource === 'library') { state.watchedStarted = true; applyResume(); rememberWatch(false, false); }
      if (state.previewChannel && this.videoWidth) {
        rememberChannel(state.previewChannel);
        clearTimeout(state.previewTimer);
        $('previewPlaceholder').className = 'preview-placeholder hidden';
      }
    };
    ['keydown', 'keyup', 'keypress', 'mousedown', 'click', 'dblclick', 'wheel', 'contextmenu'].forEach(function (type) {
      window.addEventListener(type, handlePlayerInput, true);
    });
    document.addEventListener('keydown', function (event) {
      var code = event.keyCode || event.which;
      if (!$('releaseBox').hidden) {
        event.preventDefault(); event.stopPropagation();
        if (code === 13 && !event.repeat) (document.activeElement === $('releaseYes') && !$('releaseYes').hidden ? $('releaseYes') : $('releaseNo')).click();
        if (code === 37 && !$('releaseYes').hidden) focusControl($('releaseYes'));
        if (code === 39) focusControl($('releaseNo'));
        if (!event.repeat && (code === 461 || code === 27 || code === 8)) dismissRelease();
        return;
      }
      if (state.pinOpen) { handlePinKey(event, code); return; }
      if (onlyMode && !$('onlyTV').hidden && !state.favoriteDialog) { onlyMove(event, code); return; }
      if (state.favoriteDialog) {
        var editing = document.activeElement === $('favoriteGroupName');
        if (code === 461 || code === 27 || (code === 8 && !editing) || code === 405) { event.preventDefault(); closeFavoriteDialog(); }
        else if (code >= 37 && code <= 40 && (!editing || code === 38 || code === 40)) {
          event.preventDefault(); moveFocus(['left', 'up', 'right', 'down'][code - 37]);
        }
        return;
      }
      if (event.repeat && (code === 13 || code === 461)) { event.preventDefault(); return; }
      if (code === 405 && state.view === 'tv' && (!state.playerItem || state.playerSource === 'tv') &&
          !$('qrOverlay').classList.contains('open') && !$('voiceDialog').classList.contains('open')) {
        event.preventDefault();
        if (!event.repeat) toggleFavorite($('playerOverlay').classList.contains('open') ? state.playerItem : state.currentChannel);
        return;
      }
      if ($('playerOverlay').className.indexOf('open') >= 0) {
        showHud();
        if (state.playerSource !== 'tv') {
          if (code === 461 || code === 27 || code === 8 || code === 413) { event.preventDefault(); closePlayer(); }
          else if (code === 415) { event.preventDefault(); resumeVideo($('video')); }
          else if (code === 19) { event.preventDefault(); $('video').pause(); }
          else if (code === 13) {
            event.preventDefault();
            if (!event.repeat) { if ($('video').paused) resumeVideo($('video')); else $('video').pause(); }
          }
          return;
        }
        if (code >= 48 && code <= 57) { event.preventDefault(); jumpChannelNumber(String.fromCharCode(code)); }
        else if (code >= 96 && code <= 105) { event.preventDefault(); jumpChannelNumber(String(code - 96)); }
        else if (code === 461 || code === 27 || code === 8 || code === 413) { event.preventDefault(); closePlayer(); }
        else if (code === 37 || code === 427) { event.preventDefault(); changeChannel(-1); }
        else if (code === 39 || code === 428) { event.preventDefault(); changeChannel(1); }
        else if (code === 38 || code === 40) event.preventDefault();
        else if (code === 415) { event.preventDefault(); try { $('video').play(); } catch (e) {} }
        else if (code === 19) { event.preventDefault(); $('video').pause(); }
        else if (code === 13) {
          event.preventDefault();
          closePlayer();
        }
        return;
      }
      var active = document.activeElement;
      if (state.view === 'tv' && (code === 427 || code === 428) &&
          (active.parentNode === $('channelList') || active === $('channelPageBack') || active === $('channelPageForward'))) {
        event.preventDefault(); pageChannels(code === 427 ? -1 : 1); return;
      }
      if (code === 13 && state.view === 'history' && active.parentNode === $('historyGrid')) {
        event.preventDefault();
        if (!event.repeat) active.click();
        return;
      }
      var typing = active && (active.tagName === 'TEXTAREA' ||
        (active.tagName === 'INPUT' && /^(text|search|url|password|tel|email)$/.test(active.type)));
      var settingsControl = $('view-settings').contains(active) && state.view === 'settings' &&
        !$('qrOverlay').classList.contains('open');
      if (settingsControl && code === 13 && active.tagName === 'SELECT') {
        event.preventDefault();
        active.selectedIndex = (active.selectedIndex + 1) % active.options.length;
        var change = document.createEvent('Event');
        change.initEvent('change', true, false);
        active.dispatchEvent(change);
        return;
      }
      if (settingsControl && typing && state.settingsKeyboardOpen && code >= 37 && code <= 40) return;
      // Editing keys belong to the field, not to the app-wide remote navigation.
      var searchRemote = state.view === 'search' && active === $('searchInput') && event.vioRemote;
      if (typing && (code === 8 || code === 46 || (!settingsControl && !searchRemote && (code === 37 || code === 39)))) return;
      if (state.view === 'search' && active === $('searchInput') && (code === 461 || code === 27)) {
        event.preventDefault(); focusControl($('searchButton')); return;
      }
      if (code === 37) { event.preventDefault(); moveFocus('left'); } else if (code === 38) { event.preventDefault(); moveFocus('up'); } else if (code === 39) { event.preventDefault(); moveFocus('right'); } else if (code === 40) { event.preventDefault(); moveFocus('down'); } else if (code === 461 || code === 27 || code === 8) { event.preventDefault(); back(); }
      else if (code >= 403 && code <= 406 && !$('qrOverlay').classList.contains('open') && !$('voiceDialog').classList.contains('open')) {
        event.preventDefault();
        if (!event.repeat) switchView(['tv', 'movies', 'series', 'search'][code - 403]);
      }
    }, false);
  }

  function initLanguage() {
    var et = store.getItem('vio.msx.language') === 'et';
    $('languageSwitch').textContent = et ? 'Русский' : 'Eesti';
    $('languageSwitch').onclick = function(){store.setItem('vio.msx.language',et?'ru':'et');location.reload();};
    if (!et) return;
    document.documentElement.lang = 'et';
    var dict = {'Тематические ›':'Teemad ›','ФИЛЬМЫ':'FILMID','СЕРИАЛЫ':'SARJAD','фильмы':'filmid','мультфильмы':'animafilmid','Телепередачи':'Telesaated','ФИЛЬМЫ VIO':'VIO FILMID','Общие':'Üldkanalid',"Телеканалы":"Telekanalid","Фильмы":"Filmid","Сериалы":"Sarjad","Поиск":"Otsing","История":"Ajalugu","Настройки":"Seaded","Микрофон":"Mikrofon","★ Избранное":"★ Lemmikud","Избранное":"Lemmikud","Категории":"Kategooriad","Править":"Muuda","ПРЯМОЙ ЭФИР":"OTSE","Все каналы":"Kõik kanalid","Общие":"Üldkanalid","Новости":"Uudised","Кино":"Filmid","Спорт":"Sport","Детские":"Lastele","Музыка":"Muusika","Познавательные":"Haridus","Развлекательные":"Meelelahutus","Региональные":"Piirkondlikud","Перелистывание каналов":"Kanalite sirvimine","На экран каналов назад":"Eelmine leht","На экран каналов вперёд":"Järgmine leht","Цветные кнопки пульта":"Puldi värvinupud","Введите четыре цифры":"Sisesta neli numbrit","В избранное":"Lisa lemmikuks","В ЭФИРЕ":"OTSE","Выберите канал и нажмите OK":"Vali kanal ja vajuta OK","Включить предпросмотр":"Eelvaade","На весь экран":"Täisekraan","Архив передач":"Saadete arhiiv","Архив":"Arhiiv","Загружаем эфир…":"Saate laadimine…","Загружаем телепрограмму…":"Telekava laadimine…","Для канала нет телепрограммы":"Telekava puudub","Нет изображения. Нажмите OK для полного экрана":"Pilt puudub. Vajuta OK täisekraani avamiseks","Не удалось воспроизвести поток. Попробуйте другой канал или формат в настройках.":"Esitus ebaõnnestus. Proovi teist kanalit või muuda seadetes vormingut.","Восстанавливаем соединение…":"Ühenduse taastamine…","Добавьте IPTV-плейлист":"Lisa IPTV esitusloend","Программа передач появится здесь":"Siia ilmub telekava","Настройки → Плейлисты":"Seaded → Esitusloendid","МЕДИАТЕКА VIO":"VIO MEEDIAKOGU","Медиатека":"Meediakogu","Фильмы медиатеки":"Meediakogu filmid","Сериалы медиатеки":"Meediakogu sarjad","Выберите строку в таблице":"Vali tabelist rida","Название":"Pealkiri","Характеристики":"Andmed","Описание":"Kirjeldus","Подробности":"Üksikasjad","Найти":"Otsi","Поиск по каналам и медиатеке":"Otsi kanalitest ja meediakogust","Название канала, фильма или сериала":"Kanali, filmi või sarja nimi","Где искать":"Kust otsida","Везде":"Kõikjalt","Каналы":"Kanalid","Результаты поиска":"Otsingutulemused","Подробности результата":"Tulemuse andmed","История просмотра":"Vaatamisajalugu","Записи истории":"Ajaloo kirjed","Продолжить":"Jätka","Продолжить просмотр":"Jätka vaatamist","Вся история":"Kogu ajalugu","Назад":"Tagasi","К телеканалам":"Kanalite juurde","СИСТЕМА":"SÜSTEEM","Оформление":"Kujundus","Фиолетовое":"Lilla","Классическое":"Klassikaline","Графит":"Grafiit","Облегчённый режим":"Lihtrežiim","Обновления":"Uuendused","Проверить обновления":"Kontrolli uuendusi","Общие настройки":"Üldseaded","Подписки, медиатека, воспроизведение и доступ к каналам 18+":"Tellimused, meediakogu, taasesitus ja 18+ kanalid","Открыть по PIN":"Ava PIN-koodiga","PIN для настроек":"Seadete PIN-kood","Стереть":"Kustuta","Телефон / компьютер · QR":"Telefon / arvuti · QR","Телеканалы iEdem":"iEdemi kanalid","Ключ из раздела «Доступ»":"Võti jaotisest „Juurdepääs“","Ключ iEdem":"iEdemi võti","Сервер потоков":"Voogedastusserver","Общий сервер VIO (необязательно)":"VIO ühine server (valikuline)","TV.Team · токен или HTTPS M3U":"TV.Team · pääsukood või HTTPS M3U","Токен или ссылка из кабинета":"Pääsukood või konto link","Открыть iEdem":"Ava iEdem","Открыть TV.Team":"Ava TV.Team","Если указан общий сервер, каналы и EPG берутся из его /api/channels. Иначе используется оригинальный каталог VIO: 2543 канала.":"Ühise serveri korral laaditakse kanalid ja telekava sellelt serverilt. Muidu kasutatakse VIO kataloogi.","Персональная ссылка из кабинета":"Isiklik link kontolt","Подключить медиатеку":"Ühenda meediakogu","Категории, фильмы, сериалы и поиск загружаются напрямую из медиатеки.":"Kategooriad, filmid, sarjad ja otsing laaditakse otse meediakogust.","Порядок телеканалов":"Kanalite järjestus","Как есть":"Algne","По алфавиту":"Tähestiku järgi","Релевантные":"Olulisuse järgi","Релевантные: избранное, затем недавние просмотры.":"Esmalt lemmikud, seejärel hiljuti vaadatud kanalid.","Воспроизведение":"Taasesitus","Формат потока":"Voo vorming","Авто":"Automaatne","Повтор без MIME при ошибке":"Vea korral proovi ilma MIME-tüübita","Автозапуск выбранного канала":"Käivita valitud kanal automaatselt","Разрешить каналы 18+":"Luba 18+ kanalid","Всегда показывать часы справа":"Kuva kell alati paremal","Вид часов":"Kella välimus","Время":"Kellaaeg","Прозрачный":"Läbipaistev","Белый":"Valge","Серый":"Hall","Сохранить":"Salvesta","Сбросить подключение":"Lähtesta ühendus","Защита от детей":"Lapselukk","БЫСТРОЕ ПОДКЛЮЧЕНИЕ":"KIIRÜHENDUS","Настройка с телефона или компьютера":"Seadistamine telefonist või arvutist","Телефон: наведите камеру на QR-код":"Telefonis suuna kaamera QR-koodile","Компьютер: откройте персональную ссылку ниже":"Arvutis ava allolev isiklik link","Введите iEdem, TV.Team и медиатеку":"Sisesta iEdemi, TV.Teami ja meediakogu andmed","Нажмите «Отправить на телевизор»":"Vajuta „Saada telerisse“","Создаём защищённый код…":"Turvakoodi loomine…","Создаём ссылку…":"Lingi loomine…","Новый код":"Uus kood","Персональная ссылка для компьютера":"Isiklik link arvutile","Закрыть":"Sulge","Разделы избранного":"Lemmikute kaustad","Голосовой помощник":"Häälassistent","Команда":"Käsk","Повторить диктовку":"Dikteeri uuesti","Выполнить":"Käivita","Готово":"Valmis","Повторить":"Proovi uuesti","+15 с":"+15 s","−15 с":"−15 s","Загружаем разделы медиатеки…":"Meediakogu laadimine…","Медиатека подключена":"Meediakogu on ühendatud","Сеть недоступна":"Võrk pole saadaval","Тип":"Tüüp","Год":"Aasta","Длительность":"Kestus","Видео":"Video","Сериал":"Sari","Фильм":"Film","Пауза":"Paus","Смотреть":"Vaata","С начала":"Algusest","Следующая серия":"Järgmine osa","Неверный PIN":"Vale PIN-kood","В этой категории нет каналов":"Selles kategoorias pole kanaleid","Ничего не найдено":"Tulemusi ei leitud","Загрузка…":"Laadimine…","Выберите канал и нажмите жёлтую кнопку":"Vali kanal ja vajuta kollast nuppu"};
    function translate(s) {
      var t = s.trim();
      if (Object.prototype.hasOwnProperty.call(dict,t)) return s.replace(t,dict[t]);
      return s.replace(/^Сейчас в эфире · /,'Praegu · ').replace(/^Далее · /,'Järgmisena · ').replace(/(\d+) мин($| · )/g,'$1 min$2').replace(/^Следующая серия через (\d+).*/,'Järgmine osa algab $1 s pärast');
    }
    function visit(n) {
      if(n.nodeType===3){var a=n.nodeValue,b=translate(a);if(a!==b)n.nodeValue=b;return;}
      if(n.nodeType!==1 || /^(SCRIPT|TEXTAREA|STYLE|VIDEO|SVG)$/.test(n.tagName))return;
      if(n.tagName==='OPTION'&&!n.hasAttribute('value'))n.value=n.textContent;
      ['placeholder','title','aria-label'].forEach(function(k){var v=n.getAttribute(k);if(v&&v!==translate(v))n.setAttribute(k,translate(v));});
      for(var c=n.firstChild;c;c=c.nextSibling)visit(c);
    }
    visit($('msxStage'));
    new MutationObserver(function(changes){changes.forEach(function(m){if(m.type==='characterData')visit(m.target);else for(var i=0;i<m.addedNodes.length;i++)visit(m.addedNodes[i]);});}).observe($('msxStage'),{childList:true,subtree:true,characterData:true});
  }
  function init() {
    initLanguage();
    onlyMode = store.getItem(onlyKey) === '1';
    bind(); fillSettings(); applyTheme(); clock(); setInterval(clock, 30000); state.portal = parsePortal(config.portal); state.source = config.source;
    setInterval(function(){ if (!document.hidden && !state.playerItem && $('releaseBox').hidden) checkUpdates(false); },1800000);
    setTimeout(showChanges, 1100);
    setTimeout(function () { checkUpdates(false); }, 2000);
    try { var savedTeam = JSON.parse(store.getItem('vio.webos.tvteamCatalog') || 'null'); if (Array.isArray(savedTeam)) state.tvTeamChannels = savedTeam; } catch (e) {}
    state.tvTeamChannels.forEach(function (channel) { channel.provider = 'tvteam'; });
    var legacyFavorites = [], savedFavoriteLists = null;
    try { legacyFavorites = JSON.parse(store.getItem('vio.webos.favorites') || '[]'); } catch (error) {}
    try { savedFavoriteLists = JSON.parse(store.getItem('vio.webos.favoriteLists') || 'null'); } catch (error) {}
    var restoredFavorites = favoriteLists.restore(savedFavoriteLists, legacyFavorites);
    state.favorites = restoredFavorites.all; state.favoriteGroups = restoredFavorites.groups;
    state.favoriteMembership = favoriteLists.membership(restoredFavorites);
    try { var savedRecent = JSON.parse(store.getItem('vio.webos.recentChannels') || '[]'); if (Array.isArray(savedRecent)) state.recentChannels = savedRecent.filter(function (key) { return typeof key === 'string'; }).slice(0, 100); } catch (e) {}
    try { var history = JSON.parse(store.getItem('vio.webos.viewing') || '[]'); if (Array.isArray(history)) state.viewingHistory = history.filter(function (group) { return group && Array.isArray(group.entries) && group.entries.length; }).slice(0, 31); } catch (e) {}
    try { state.tvGuideUrl = guideUrl(store.getItem('vio.webos.tvGuideUrl')); } catch (e) {}
    $('sourceIedem').className = 'source-tab focusable' + (state.source === 'iedem' ? ' selected' : ''); $('sourceTvTeam').className = 'source-tab focusable' + (state.source === 'tvteam' ? ' selected' : '');
    renderEmpty($('moviesGrid'), 'Подключение к медиатеке…'); renderEmpty($('seriesGrid'), 'Подключение к медиатеке…'); renderEmpty($('searchGrid'), $('searchInput').placeholder);
    if (state.source === 'tvteam') { loadTvTeam(); loadBundledCatalog(); } else if (!loadSharedServer()) loadBundledCatalog();
    $('onlyStart').textContent = onlyText('Только ТВ', 'Ainult TV');
    if (onlyMode) onlyShow(0, 0);
    setTimeout(function () { if (state.view === 'tv' && document.activeElement === document.body) focusViewContent(); }, 250);
  }
  function personalTV() {
    var all = 'Все каналы', prefix = 'vio.personal.1.';
    function providerId(channel, provider) {
      var id = provider === 'iedem' && channel.id && !/^vio_\d+$/.test(channel.id) && channel.id;
      return id ? 'id:' + id : channel.epgId ? 'epg:' + channel.epgId : '';
    }
    function normalize(value) {
      return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
    }
    function identity(channel, id) {
      var name = normalize(channel.name), group = normalize(channel.category), epg = normalize(channel.epgId);
      if (!name || !id.slice(id.indexOf(':') + 1).trim() ||
          /(:\/\/|[?&](token|key|auth)=)/i.test([id,name,group,epg].join(' '))) return '';
      return JSON.stringify([2,id,name,group,epg]);
    }
    function load(provider) {
      try {
        var saved = JSON.parse(store.getItem(prefix + provider));
        if (saved && Array.isArray(saved.order) && Array.isArray(saved.hidden)) {
          return {order:saved.order, hidden:saved.hidden.filter(function (value) {
            return typeof value === 'string' && value.indexOf('[2,') === 0;
          })};
        }
      } catch (ignore) {}
      return {order:[],hidden:[]};
    }
    function model(provider, preferences) {
      var channels = sourceChannels(provider), counts = Object.create(null);
      var groups = [], visibleGroups = Object.create(null), rows = [], visible = [];
      channels.forEach(function (channel) {
        var id = providerId(channel,provider);
        counts[id] = (counts[id] || 0) + 1;
      });
      channels.filter(channelAllowed).forEach(function (channel) {
        var id = providerId(channel,provider), group = channel.category || 'Общие';
        var key = id && counts[id] === 1 ? identity(channel,id) : '';
        var hidden = !!key && preferences.hidden.indexOf(key) >= 0;
        rows.push({channel:channel,key:key,hidden:hidden});
        if (group !== all && groups.indexOf(group) < 0) groups.push(group);
        if (!hidden) { visible.push(channel); visibleGroups[group] = true; }
      });
      var ordered = [];
      preferences.order.concat(groups).forEach(function (group) {
        if (groups.indexOf(group) >= 0 && ordered.indexOf(group) < 0) ordered.push(group);
      });
      return {groups:ordered,visibleGroups:visibleGroups,rows:rows,visible:visible};
    }
    function apply() {
      var view = model(state.source,load(state.source));
      state.allChannels = view.visible;
      state.categories = [all].concat(view.groups.filter(function (group) { return view.visibleGroups[group]; }));
      if (state.categories.indexOf(state.category) < 0) state.category = all;
    }
    var button = document.createElement('button'), updates = $('checkUpdates');
    button.id = 'personalOpen'; button.className = 'secondary focusable';
    button.textContent = 'Группы и скрытие';
    updates.parentNode.insertBefore(button,updates.nextSibling);
    button.onclick = function () {
      var provider = state.source, draft = load(provider), view = model(provider,draft);
      var dialog = document.createElement('section'), at = 0, mode = 0, moving = false, error = '';
      dialog.id = 'personalTV'; dialog.setAttribute('role','dialog'); dialog.setAttribute('aria-modal','true');
      dialog.style.cssText = 'position:fixed;z-index:2147483647;inset:6% 9%;background:#12192b;color:white;padding:3vh 4vw;font:3vh/1.4 sans-serif;box-shadow:0 0 0 200vw rgba(0,0,0,.8)';
      document.body.appendChild(dialog);
      function close(save) {
        if (save) {
          if (state.source !== provider) { error = 'Источник изменён. Нажмите Назад'; return draw(); }
          try { store.setItem(prefix + provider,JSON.stringify(draft)); }
          catch (ignore) { error = 'Ошибка сохранения'; return draw(); }
          if (!state.favoritesMode) {
            apply();
            if (state.previewChannel && state.allChannels.indexOf(state.previewChannel)<0) stopPreview();
            filterChannels(); renderCategories();
            if (state.channels.indexOf(state.currentChannel)<0) selectChannel(state.channels[0] || null,false);
          }
        }
        document.body.removeChild(dialog);
        window.removeEventListener('keydown',handle,true);
        button.focus();
      }
      function items() { return mode ? view.rows : view.groups; }
      function activate() {
        if (at === 0) return close(true);
        if (at === 1) return close(false);
        if (at === 2) mode = 1-mode;
        else if (at === 3) { draft = {order:[],hidden:[]}; view = model(provider,draft); }
        else if (!mode) moving = !moving;
        else {
          var row = view.rows[at-4];
          if (row.key) {
            row.hidden = !row.hidden;
            if (row.hidden) draft.hidden.push(row.key);
            else draft.hidden = draft.hidden.filter(function (key) { return key !== row.key; });
          }
        }
        draw();
      }
      function handle(event) {
        event.preventDefault(); event.stopImmediatePropagation();
        var key = event.keyCode || event.which;
        if ([4,8,27,166,461,10009].indexOf(key)>=0 || event.key === 'GoBack') return close(false);
        if (key === 13 && !event.repeat) return activate();
        if (!moving && (key === 37 || key === 39)) { mode = key === 39 ? 1 : 0; at = items().length ? 4 : 2; }
        if (key === 38 || key === 40) {
          var next = Math.max(moving ? 4 : 0,Math.min(items().length+3,at+(key===38 ? -1 : 1)));
          if (moving && next !== at) {
            view.groups.splice(next-4,0,view.groups.splice(at-4,1)[0]);
            draft.order = view.groups.slice();
          }
          at = next;
        }
        draw();
      }
      function draw() {
        dialog.textContent = '';
        var heading = document.createElement('div');
        heading.textContent = error || (provider === 'iedem' ? 'iEdem' : 'TV.Team') +
          (mode ? ' · Каналы · OK скрыть или показать' : ' · Группы · OK взять или отпустить') + ' · Назад отменяет';
        dialog.appendChild(heading);
        var labels = ['Сохранить','Отменить',mode ? '← Группы' : 'Каналы →','Сбросить порядок и скрытие'];
        function line(index) {
          var control = document.createElement('button'), row = items()[index-4];
          control.textContent = index < 4 ? labels[index] : !mode ? (moving && index===at ? '↕ ' : '') + row :
            (row.key ? (row.hidden ? 'Скрыт' : 'Виден') : 'Виден · нет уникального ID') +
            ' · ' + row.channel.number + ' · ' + row.channel.name + ' / ' + row.channel.category;
          control.style.cssText = 'display:block;width:100%;height:6vh;margin:.5vh 0;text-align:left;font:inherit;color:white;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:'+(at===index?'#6841c7':'#243049');
          control.onclick = function () { if (!moving || at===index) { at=index; activate(); } };
          dialog.appendChild(control);
          if (index===at) control.focus();
        }
        for (var index=0;index<4;index++) line(index);
        var start = Math.max(4,Math.min(at-3,items().length-3));
        for (index=start;index<Math.min(start+7,items().length+4);index++) line(index);
      }
      window.addEventListener('keydown',handle,true);
      draw();
    };
    return apply;
  }
  var personalApply = personalTV();
  function smartCollections(state, sourceChannels, filter, render, select, order) {
  var names = ['Спорт сейчас', 'Новости утром', 'Недавно добавленные'];
  var rules = names.map(function (name) { return {toString:function () { return name; }}; });
  var expanded = false;
  var timer;
  function active() { return !state.favoritesMode && rules.indexOf(state.category) !== -1; }
  function visible() { return active() && state.view === 'tv' && !state.playerItem && !document.hidden; }
  function fold(value) { return String(value == null ? '' : value).trim().toLowerCase(); }
  function time(value) {
    var text = String(value);
    if (/^\d{10}$/.test(text)) return +text * 1000;
    if (/^\d{13}$/.test(text)) return +text;
    if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(text)) return NaN;
    var day = new Date(text.slice(0,10)+'T00:00:00Z');
    return isFinite(+day) && day.toISOString().slice(0,10) === text.slice(0,10) ? Date.parse(text) : NaN;
  }
  function rows(list) {
    var now = Date.now(), hour = new Date(now).getHours(), kind = rules.indexOf(state.category);
    if (kind === 1 && (hour < 6 || hour >= 12)) return [];
    var source = state.source, job = state.guides[source], seen = Object.create(null);
    function live(p) {
      return p && (!p.provider || p.provider === source) && time(p.start || p.begin) <= now && now < time(p.stop || p.end);
    }
    function matches(channel) {
      if (kind === 2) {
        var age = now - time(channel.addedAt || channel.added_at);
        return age >= 0 && age < 604800000;
      }
      var current;
      if (job && job.channels === sourceChannels(source) && job.expires > now) {
        job.lookups.some(function (get) {
          return get(channel).some(function (p) { if (!live(p)) return false; current = p; return true; });
        });
      }
      current = current || (live(channel.now) ? channel.now : live(channel.next) ? channel.next : null);
      if (!current) return false;
      var type = fold(current.category || current.genre) || fold(current.title).split(/[\s:.,!–—-]/)[0];
      return (kind === 1 ? /^(новости|news|uudised|вести)$/ : /^(спорт|sport|sports|футбол|хоккей|football|hockey|tennis|теннис)$/).test(type);
    }
    return list.filter(function (channel) {
      if (channel.provider !== source) return false;
      var id = fold(channel.id);
      if (!id || /^(tvteam-(qr-)?\d+(-\d+)?|vio_\d+)$/.test(id))
        id = fold(channel.epgId) || JSON.stringify([fold(channel.name), fold(channel.category)]);
      if (seen[id] || !matches(channel)) return false;
      seen[id] = true;
      return true;
    });
  }
  function tick() {
    if (!visible()) return;
    var next = order(rows(state.allChannels));
    if (next.length !== state.channels.length || next.some(function (c,i) { return c !== state.channels[i]; })) {
      filter();
      if (state.channels.indexOf(state.currentChannel) < 0) select(null,false);
    }
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (visible()) timer = setTimeout(tick,10000);
  }
  document.addEventListener('visibilitychange',schedule);
  function categories(box,add) {
    state.categories.forEach(function (category,index) {
      add(category);
      if (index) return;
      var toggle = document.createElement('button');
      toggle.className = 'category focusable';
      toggle.textContent = (expanded ? '− ' : '+ ') + 'Умные коллекции';
      toggle.setAttribute('aria-expanded',String(expanded));
      toggle.onclick = function () {
        expanded = !expanded;
        if (active()) { state.category = category; filter(); }
        render();
        box.children[1].focus();
      };
      box.appendChild(toggle);
      if (expanded) rules.forEach(add);
    });
  }
  function empty() { return active() ? 'Нет подтверждённых данных для коллекции' : 'В этой категории нет каналов'; }
  return {active:active,rows:rows,categories:categories,schedule:schedule,empty:empty};
}

var smart=smartCollections(state,sourceChannels,filterChannels,renderCategories,selectChannel,orderChannels);
window.VIOWebOSTest = { parsePortal: parsePortal, tvTeamUrl: tvTeamUrl, parseM3u: parseM3u, mimeFor: mimeFor, convertTvTeam: convertTvTeam, convertIedem: convertIedem, b64: b64, unb64: unb64 };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}());