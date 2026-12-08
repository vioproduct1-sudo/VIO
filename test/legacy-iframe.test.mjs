import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {legacyBundle} from '../scripts/build-legacy.mjs';

test('legacy MSX iframe answers the first request with protected Window properties and no Unicode regex flag', async () => {
  const code = await legacyBundle({entryPoints: ['direct/interaction.mjs']});
  let handler;
  let startPage;
  const context = vm.createContext({
    location: {href: 'https://vio.example/VIO/interaction.html'},
    localStorage: {getItem: () => null, setItem() {}},
    addEventListener() {},
    setTimeout,
    clearTimeout,
    setInterval() {},
    TVXPluginTools: {onReady(callback) { callback(); }},
    TVXInteractionPlugin: {
      setupHandler(value) { handler = value; },
      init() { handler.handleRequest('allChannels', null, value => { startPage = value; }); }
    }
  });
  vm.runInContext(`
    var window = globalThis;
    var frame = null;
    Object.getOwnPropertyDescriptors = undefined;
    var originalDescriptor = Object.getOwnPropertyDescriptor;
    Object.getOwnPropertyDescriptor = function (target, property) {
      if (target === window && property === 'frame') throw Error('Protected Window property');
      return originalDescriptor(target, property);
    };
    var modernRegExp = RegExp;
    RegExp = function (pattern, flags) {
      if (flags && flags.indexOf('u') >= 0) throw SyntaxError('Unsupported Unicode flag');
      return modernRegExp(pattern, flags);
    };
    RegExp.prototype = modernRegExp.prototype;
  `, context);
  vm.runInContext(code, context, {timeout: 10000});
  assert.ok(startPage?.pages?.[0]?.items?.length);
});
