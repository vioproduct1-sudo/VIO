(function (root) {
  'use strict';
  var commands = {
    'телеканалы': 'tv', 'открой телеканалы': 'tv', 'фильмы': 'movies', 'открой фильмы': 'movies',
    'сериалы': 'series', 'открой сериалы': 'series', 'история': 'history', 'открой историю': 'history'
  };
  var numbers = ['ноль', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять'];
  var ordinals = ['', 'первый', 'второй', 'третий', 'четвертый', 'пятый', 'шестой', 'седьмой', 'восьмой', 'девятый', 'десятый'];
  function normalize(value) {
    return String(value || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9+]+/g, ' ').trim();
  }
  function parse(value) {
    if (typeof value !== 'string' || value.length > 160) return null;
    var command = normalize(value), match;
    if (!command) return null;
    if (Object.prototype.hasOwnProperty.call(commands, command)) return {action: commands[command]};
    match = /^включи (?:случайный )?(фильм|сериал)$/.exec(command);
    if (match) return {action: 'random', kind: match[1] === 'фильм' ? 'movies' : 'series'};
    match = /^(?:найди|найти|поищи) (?:телеканал|канал) (?:номер )?(.+)$/.exec(command);
    if (match) return {action: 'search', scope: 'channels', query: channelNumber(match[1])};
    match = /^(?:включи )?(?:телеканал|канал) (?:номер )?(.+)$/.exec(command) || /^включи (.+) (?:телеканал|канал)$/.exec(command);
    if (match) {
      return {action: 'channel', query: channelNumber(match[1])};
    }
    return {action: 'search', query: value.trim().replace(/^(?:найди|найти|поищи)(?:[\s,:]+|$)/i, '').trim()};
  }
  function channelNumber(value) {
    var numbered = /^(\d+) (?:й|ый|ой|ий)$/.exec(value);
    if (numbered) return numbered[1];
    var index = numbers.indexOf(value);
    if (index < 0) index = ordinals.indexOf(value);
    return index >= 0 ? String(index) : value;
  }
  function chooseTranscript(alternatives) {
    var first = '';
    for (var i = 0; i < alternatives.length; i++) {
      var value = String(alternatives[i].transcript || '').trim().slice(0, 160);
      if (!first && value) first = value;
      if (/[а-яё]/i.test(value)) return value;
    }
    return first;
  }
  root.VIOVoice = {parse: parse, normalize: normalize, chooseTranscript: chooseTranscript};
}(this));
