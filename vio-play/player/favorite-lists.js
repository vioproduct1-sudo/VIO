(function (root) {
  'use strict';
  function uniqueKeys(input) {
    var seen = Object.create(null);
    return Array.isArray(input) ? input.filter(function (key) {
      if (typeof key !== 'string' || !key || seen[key]) return false;
      seen[key] = true;
      return true;
    }) : [];
  }
  function nameFor(input) { return String(input || '').trim().replace(/\s+/g, ' '); }
  function restore(value, legacy) {
    var all = uniqueKeys(value && Array.isArray(value.all) ? value.all : legacy);
    var seen = Object.create(null), names = Object.create(null);
    var groups = [];
    (value && Array.isArray(value.groups) ? value.groups : []).forEach(function (group) {
      if (!group || typeof group.id !== 'string' || !group.id || seen[group.id]) return;
      var name = nameFor(group.name), key = name.toLowerCase();
      if (!name || name.length > 48 || key === 'все избранное' || key === 'общее избранное' || names[key]) return;
      seen[group.id] = true; names[key] = true;
      var channels = uniqueKeys(group.channels);
      groups.push({id: group.id, name: name, channels: channels});
    });
    if (groups.length) {
      var grouped = membership({all: [], groups: groups});
      all = all.filter(function (key) { return grouped.indexOf(key) < 0; });
    }
    return {version: 2, all: all, groups: groups};
  }
  function membership(value) {
    var keys = value.all.slice();
    value.groups.forEach(function (group) { keys = keys.concat(group.channels); });
    return uniqueKeys(keys);
  }
  function toggleAll(value, key) {
    var all = value.all.slice(), index = all.indexOf(key);
    if (index < 0 && value.groups.some(function (group) { return group.channels.indexOf(key) >= 0; })) return value;
    if (index < 0) all.push(key);
    else all.splice(index, 1);
    return {version: 2, all: all, groups: value.groups};
  }
  function toggleGroup(value, id, key) {
    var matched = false;
    var groups = value.groups.map(function (group) {
      if (group.id !== id) return group;
      matched = true;
      var channels = group.channels.slice(), index = channels.indexOf(key);
      if (index < 0) channels.push(key);
      else channels.splice(index, 1);
      return {id: group.id, name: group.name, channels: channels};
    });
    if (!matched) return value;
    var all = value.all.filter(function (item) { return item !== key; });
    return {version: 2, all: all, groups: groups};
  }
  function saveGroup(value, id, label) {
    var name = nameFor(label), normalized = name.toLowerCase();
    if (!name || name.length > 48 || normalized === 'все избранное' || normalized === 'общее избранное' || value.groups.some(function (group) {
      return group.id !== id && group.name.toLowerCase() === normalized;
    })) return null;
    var found = false;
    var groups = value.groups.map(function (group) {
      if (group.id !== id) return group;
      found = true;
      return {id: id, name: name, channels: group.channels};
    });
    if (!found) groups.push({id: id, name: name, channels: []});
    return {version: 2, all: value.all, groups: groups};
  }
  function removeGroup(value, id) {
    return {version: 2, all: value.all, groups: value.groups.filter(function (group) { return group.id !== id; })};
  }
  root.VIOFavoriteLists = {restore: restore, membership: membership, toggleAll: toggleAll, toggleGroup: toggleGroup, saveGroup: saveGroup, removeGroup: removeGroup};
}(this));
