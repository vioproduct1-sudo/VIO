(function (root) {
'use strict';

function exactKey(value) {
  return String(value || '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

function nameKey(value) {
  return String(value || '').toLowerCase().replace(/ё/g, 'е')
    .replace(/(?:\s+(?:hd|sd|uhd|fhd|4k|hevc))+\s*$/i, '').replace(/[^a-zа-я0-9]/g, '');
}

function xmlTime(value) {
  var match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4}|Z)?$/.exec(value || '');
  if (!match) return NaN;
  var time = Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +(match[6] || 0));
  var zone = match[7];
  if (zone && zone !== 'Z') time -= (zone[0] === '+' ? 1 : -1) * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(3))) * 60000;
  return time;
}

function parseGuide(buffer, channels, onComplete, pastHours) {
  var ids = Object.create(null), names = Object.create(null), aliases = Object.create(null);
  var exact = Object.create(null);
  var rows = Object.create(null), output = Object.create(null), bytes = new Uint8Array(buffer);
  channels.forEach(function (channel) {
    if (channel.epgId) ids[channel.epgId] = true;
    names[nameKey(channel.name)] = true;
    if (channel.epgName) names[nameKey(channel.epgName)] = true;
  });
  var parser = sax.parser(true), now = Date.now(), limit = now + 18 * 3600000, size = 0;
  var earliest = now - (Number(pastHours) || 0) * 3600000;
  var root = false, channelId = '', programme = null, field = '', value = '';
  parser.ondoctype = function (doctype) { if (/[\[\]]|<!ENTITY/i.test(doctype)) throw Error('Unsupported XMLTV'); };
  parser.onopentag = function (tag) {
    var attrs = tag.attributes;
    if (tag.name === 'tv') root = true;
    if (tag.name === 'channel') channelId = attrs.id;
    if (tag.name === 'programme' && ids[attrs.channel]) {
      var start = xmlTime(attrs.start), stop = xmlTime(attrs.stop);
      if (stop > earliest && start < limit && stop > start) programme = {id: attrs.channel, start: start, stop: stop, title: ''};
    }
    if ((channelId && tag.name === 'display-name') || (programme && ((!programme.title && tag.name === 'title') || tag.name === 'category'))) {
      field = tag.name; value = '';
    }
  };
  parser.ontext = parser.oncdata = function (chunk) { if (field) value = (value + chunk).slice(0, 250); };
  parser.onclosetag = function (tag) {
    if (field && field === tag) {
      if (tag === 'display-name') {
        var key = nameKey(value);
        if (key && names[key]) {
          var label = exactKey(value);
          if (exact[label] === undefined) exact[label] = channelId;
          else if (exact[label] !== channelId) exact[label] = null;
          if (aliases[key] === undefined) aliases[key] = channelId;
          else if (aliases[key] !== channelId) aliases[key] = null;
          ids[channelId] = true;
        }
      } else programme[field] = value.trim();
      field = '';
    }
    if (tag === 'channel') channelId = '';
    if (tag === 'programme' && programme) {
      var id = programme.id;
      if (!rows[id]) rows[id] = [];
      if (programme.title && rows[id].length < (pastHours ? 2000 : 200)) rows[id].push(programme);
      programme = null;
    }
  };
  var pending = '', startedProgrammes = false;
  function write(chunk) {
    size += chunk.length;
    if (size > (pastHours > 24 ? 600 : 192) * 1024 * 1024) throw Error('XMLTV too large');
    pending += chunk;
    if (!startedProgrammes) {
      var first = pending.search(/<programme[\s>]/);
      if (first < 0) {
        if (pending.length > 4 * 1024 * 1024) throw Error('Invalid XMLTV header');
        return;
      }
      parser.write(pending.slice(0, first));
      pending = pending.slice(first);
      startedProgrammes = true;
    }
    var close = '</programme>', boundary = pending.lastIndexOf(close);
    if (boundary < 0) {
      if (pending.length > 1024 * 1024) throw Error('Invalid XMLTV programme');
      return;
    }
    boundary += close.length;
    var complete = pending.slice(0, boundary);
    pending = pending.slice(boundary);
    var programmeTag = /<programme\s[^>]*>/g, match;
    while ((match = programmeTag.exec(complete))) {
      var end = complete.indexOf(close, programmeTag.lastIndex);
      if (end < 0) break;
      var contentStart = programmeTag.lastIndex;
      programmeTag.lastIndex = end + close.length;
      var channel = /\bchannel\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(match[0]);
      if (channel && !ids[channel[1] || channel[2]] && !/&/.test(channel[1] || channel[2])) continue;
      var title = /<title(?:\s[^>]*)?>[\s\S]*?<\/title>/.exec(complete.slice(contentStart, end));
      if (title) { var cat = /<category(?:\s+lang=["\x27][\w-]{1,16}["\x27])?\s*>[^<&]{1,80}<\/category>/.exec(complete.slice(contentStart,end)); parser.write(match[0] + title[0] + (cat ? cat[0] : "") + close); }
    }
  }
  var gzip = bytes[0] === 31 && bytes[1] === 139;
  var inflate = gzip ? new pako.Inflate({to: 'string'}) : null;
  var decoder = gzip ? null : new TextDecoder(), offset = 0;
  if (inflate) inflate.onData = write;
  function readChunk() {
    var end = Math.min(offset + 131072, bytes.length), slice = bytes.subarray(offset, end);
    if (inflate) {
      inflate.push(slice, end === bytes.length);
      if (inflate.err || (end === bytes.length && !inflate.ended)) throw Error('Invalid gzip');
    } else write(decoder.decode(slice, {stream: end < bytes.length}));
    offset = end;
  }
  function finish() {
    parser.write(pending);
    parser.close();
    if (!root) throw Error('Invalid XMLTV');
    Object.keys(rows).forEach(function (id) { rows[id].sort(function (a, b) { return a.start - b.start; }); });
    channels.forEach(function (channel) {
      var listing = rows[channel.epgId] || rows[exact[exactKey(channel.epgName)]] || rows[exact[exactKey(channel.name)]] || rows[aliases[nameKey(channel.epgName)]] || rows[aliases[nameKey(channel.name)]];
      if (listing) output[channel.id] = listing;
    });
    return output;
  }
  if (!onComplete) {
    while (offset < bytes.length) readChunk();
    return finish();
  }
  function step() {
    var result;
    try {
      var deadline = Date.now() + 8;
      while (offset < bytes.length && Date.now() < deadline) readChunk();
      if (offset < bytes.length) { setTimeout(step, 0); return; }
      result = finish();
    } catch (error) { result = null; }
    onComplete(result);
  }
  step();
}

root.parseVioGuide = parseGuide;
}(this));
