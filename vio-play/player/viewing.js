(function (root) {
  'use strict';
  var adultGroup = /(?:18\s*\+|\+\s*18|\uD83D\uDD1E|взросл|доросл|эрот|ерот|порно|erotik|erotic|adult|\bxxx\b|\bsex\b)/i;
  var adultName = /(?:18\s*\+|\+\s*18|\uD83D\uDD1E)/;
  function isAdult(channel) {
    return !!(channel && (channel.adult === true || adultGroup.test(channel.category || '') ||
      adultName.test(channel.name || '') || /^(?:18|18\+|TV-MA|NC-17)$/i.test(channel.rating || '')));
  }
  function isUkrainian(channel) {
    if (!channel) return false;
    var labels = [channel.category, channel.channelName || channel.name, channel.epgName].join(' ');
    var tags = [channel.country, channel.language, channel.epgId].join(' ');
    return /укра[иї]н|\bukrain\w*|\bua\b|\bukr\b|\uD83C\uDDFA\uD83C\uDDE6/i.test(labels) ||
      /(?:^|[\s\W_])(?:ua|ukr)(?:$|[\s\W_])/i.test(tags) ||
      /(?:^|[\s,;|])uk(?:$|[\s,;|-])/i.test(channel.language || '');
  }
  var channelCollator = null;
  try { channelCollator = new Intl.Collator('ru', {sensitivity: 'base', numeric: true}); } catch (error) {}
  function sortChannels(channels, order, key, favorites, recent) {
    if (order !== 'alphabet' && order !== 'relevance') return channels.slice();
    var favoriteIndex = Object.create(null), recentIndex = Object.create(null);
    if (order === 'relevance') {
      favorites.forEach(function (value) { favoriteIndex[value] = true; });
      recent.forEach(function (value, index) { recentIndex[value] = recent.length - index; });
    }
    return channels.map(function (channel, index) {
      var id = order === 'relevance' ? key(channel) : '';
      return {channel: channel, index: index, favorite: favoriteIndex[id] ? 1 : 0, recent: recentIndex[id] || 0};
    }).sort(function (a, b) {
      if (order === 'relevance') return b.favorite - a.favorite || b.recent - a.recent || a.index - b.index;
      var left = String(a.channel.name || ''), right = String(b.channel.name || '');
      return (channelCollator ? channelCollator.compare(left, right) : left.toLowerCase().localeCompare(right.toLowerCase())) || a.index - b.index;
    }).map(function (row) { return row.channel; });
  }
  function archiveChronological(rows) {
    return rows.slice().sort(function (a, b) { return a.start - b.start || a.stop - b.stop; });
  }
  function mediaDetails(item) {
    var info = item.info && typeof item.info === 'object' ? item.info : {};
    function field(names) {
      var source, value, i, j;
      for (i = 0; i < 2; i++) {
        source = i === 0 ? info : item;
        for (j = 0; j < names.length; j++) {
          value = source[names[j]];
          if (Array.isArray(value)) value = value.filter(function (part) { return typeof part === 'string' || typeof part === 'number'; }).join(', ');
          if ((typeof value === 'string' || typeof value === 'number') && String(value).trim()) return String(value).trim();
        }
      }
      return '';
    }
    var year = field(['year', 'releaseYear', 'release_year']), duration = field(['duration', 'length', 'runtime']);
    if (/^\d+$/.test(duration) && Number(duration) <= 300) duration += ' мин';
    var age = field(['age', 'ageRating', 'age_rating']);
    if (/^\d+$/.test(age)) age += '+';
    var details = [
      ['Год', year], ['Жанр', field(['genre', 'genres'])], ['Страна', field(['country', 'countries'])],
      ['Длительность', duration], ['Возраст', age], ['Рейтинг', field(['rating', 'imdb_rating', 'kp_rating', 'score'])],
      ['Режиссёр', field(['director', 'directors'])], ['В ролях', field(['actors', 'cast'])],
      ['Язык', field(['language', 'lang'])], ['Сезон', field(['season'])], ['Серия', field(['episode'])]
    ].filter(function (row) { return row[1]; });
    var description = field(['description', 'desc', 'plot', 'synopsis', 'annotation', 'summary', 'overview']).replace(/<br\s*\/?\s*>|<\/p\s*>/gi, '\n')
      .replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').replace(/&quot;/gi, '"').replace(/&#39;/g, "'").replace(/&amp;/gi, '&').trim();
    return {title: item.title || info.title || 'Видео', kind: field(['kind', 'contentType', 'content_type']) ||
      (item.type === 'multistream' ? 'Сериал / подборка' : (item.type === 'category' ? 'Раздел' : 'Видео')),
      summary: [year, field(['genre', 'genres']), duration, age].filter(Boolean).join(' · '), details: details, description: description};
  }
  function seekTarget(video, position) {
    if (!isFinite(position)) return null;
    var ranges = video.seekable, duration = Number(video.duration), i;
    if (ranges && ranges.length) {
      for (i = 0; i < ranges.length; i++) {
        if (position <= ranges.end(i)) return Math.max(ranges.start(i), position);
      }
      return ranges.end(ranges.length - 1);
    }
    return isFinite(duration) && duration > 0 ? Math.max(0, Math.min(duration, position)) : null;
  }
  function itemKey(item) {
    if (item.id !== undefined && item.id !== '') return 'id:' + String(item.id);
    if (item.video_id !== undefined && item.video_id !== '') return 'video:' + String(item.video_id);
    if (item.request) return 'request:' + JSON.stringify(item.request, Object.keys(item.request).sort());
    return 'media:' + String(item.title || '') + ':' + String(item.url || '').split(/[?#]/)[0];
  }
  function nextEpisode(items, current) {
    var streams = items.filter(function (item) { return item && item.type === 'stream'; });
    var key = itemKey(current), index = -1;
    streams.some(function (item, position) {
      if (item === current || itemKey(item) === key) { index = position; return true; }
      return false;
    });
    if (index < 0) return null;
    function number(item) {
      var explicit = item.episode || (item.info && item.info.episode);
      var match = /(?:серия|эпизод|episode)\s*(\d+)/i.exec(String(item.title || ''));
      return Number(explicit || (match && match[1])) || 0;
    }
    var currentNumber = number(streams[index]);
    if (!currentNumber || streams.some(function (item) { return !number(item); })) return streams[index + 1] || null;
    var next = null;
    streams.forEach(function (item) {
      var episode = number(item);
      if (episode > currentNumber && (!next || episode < number(next))) next = item;
    });
    return next;
  }
  function episodeSeconds(duration, current) {
    var seconds = Math.ceil(duration - current);
    return isFinite(seconds) && seconds > 0 && seconds <= 20 ? seconds : 0;
  }
  function copyMedia(item) {
    var copy = {title: String(item.title || 'Видео'), type: item.type || 'stream'};
    var description = mediaDetails(item).description;
    if (description) copy.description = description;
    if (item.id !== undefined) copy.id = item.id;
    if (item.video_id !== undefined) copy.video_id = item.video_id;
    if (item.request) copy.request = item.request;
    else if (item.url) copy.url = item.url;
    else if (item.variants) copy.variants = item.variants;
    return copy;
  }
  function mediaSeekStep(previous, direction, time) {
    var count = previous && previous.direction === direction && time - previous.time <= 700 ? previous.count + 1 : 1;
    return {direction: direction, time: time, count: count, seconds: direction * [15, 60, 600][Math.min(count, 3) - 1]};
  }
  function putWatch(groups, entry) {
    var key = entry.series ? itemKey(entry.series) : itemKey(entry.item);
    var groupKey = (entry.series ? 'series:' : 'film:') + key;
    var group, result = groups.filter(function (candidate) {
      if (candidate.key !== groupKey) return true;
      group = candidate;
      return false;
    });
    var episodes = (group ? group.entries : []).filter(function (candidate) { return candidate.key !== entry.key; });
    episodes.unshift(entry);
    result.unshift({key: groupKey, title: entry.series ? entry.series.title : entry.item.title, series: entry.series || null, entries: episodes.slice(0, 100)});
    return result.slice(0, 31);
  }
  function resumable(groups) {
    var result = [];
    groups.forEach(function (group) {
      group.entries.forEach(function (entry) {
        if (!entry.done && entry.position >= 2) result.push(entry);
      });
    });
    return result.sort(function (a, b) { return b.at - a.at; }).slice(0, 10);
  }
  function normalizeArchive(mode, template, days) {
    mode = String(mode || '').toLowerCase();
    template = String(template || '');
    days = Number(days || 7);
    var type = mode || (/^[?&]/.test(template) ? 'append' : 'default');
    if (['default', 'append', 'shift', 'flussonic', 'fs'].indexOf(type) < 0 ||
      (!(days > 0)) || template.length > 4096 || (!template && /^(default|append)$/.test(type))) return null;
    return {type: type, template: template, days: Math.min(days, 7)};
  }
  function mergeQuery(url, query) {
    var parts = url.split('#')[0].split('?'), names = Object.create(null);
    query.replace(/^[?&]/, '').split('&').forEach(function (part) { if (part) names[part.split('=')[0]] = true; });
    var existing = (parts[1] || '').split('&').filter(function (part) { return part && !names[part.split('=')[0]]; });
    return parts[0] + '?' + existing.concat(query.replace(/^[?&]/, '')).join('&');
  }
  function archiveUrl(channel, programme, now) {
    var live = channel.url, catchup = channel.archive;
    now = Number(now || Date.now());
    var start = Math.floor(programme.start / 1000), stop = Math.floor(programme.stop / 1000), current = Math.floor(now / 1000);
    var days = channel.provider === 'iedem' ? 4 : (catchup && catchup.days);
    if (!/^https?:\/\//i.test(live || '') || !days || start >= stop || stop > current || start < current - days * 86400) return '';
    // iEdem computes the live delay from lutc - utc, not the programme duration.
    var utc = 'utc=' + start + '&lutc=' + (channel.provider === 'iedem' ? current : stop);
    if (channel.provider === 'iedem' || (catchup.type === 'shift' && !catchup.template)) return mergeQuery(live, utc);
    if (!catchup.template) {
      return /\/[^/?]+\.m3u8(?:[?#]|$)/i.test(live) ?
        live.replace(/\/[^/?]+\.m3u8(?=[?#]|$)/i, '/archive-' + start + '-' + (stop - start) + '.m3u8') : '';
    }
    var values = {start: start, utc: start, end: stop, utcend: stop, lutc: stop, duration: stop - start, offset: current - start, timestamp: current};
    var path = catchup.template.replace(/\$?\{(start|utc|end|utcend|lutc|duration|offset|timestamp)\}/g, function (_, name) { return values[name]; });
    if (/[{}]/.test(path)) return '';
    if (catchup.type === 'append' || /^[?&]/.test(path)) return mergeQuery(live, path);
    if (/^https?:\/\//i.test(path)) return path;
    if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(path)) return '';
    var base = live.split(/[?#]/)[0];
    return path.charAt(0) === '/' ? base.match(/^https?:\/\/[^/]+/i)[0] + path : base.slice(0, base.lastIndexOf('/') + 1) + path;
  }
  root.VIOViewing = {isAdult: isAdult, isUkrainian: isUkrainian, sortChannels: sortChannels, archiveChronological: archiveChronological, mediaDetails: mediaDetails, mediaSeekStep: mediaSeekStep, seekTarget: seekTarget, itemKey: itemKey, nextEpisode: nextEpisode, episodeSeconds: episodeSeconds, copyMedia: copyMedia, putWatch: putWatch, resumable: resumable, normalizeArchive: normalizeArchive, archiveUrl: archiveUrl};
}(this));
