import assert from 'node:assert/strict';
import {test} from 'node:test';
import {inviteURL, roomFromAppURL, copyText, shareSave} from '../js/native.js';

test('native room links accept only the app route and a four-character code', () => {
  assert.equal(roomFromAppURL('gachapan://room?room=ab23'), 'AB23');
  for (const url of ['https://gachapan.com/?room=AB23', 'gachapan://other?room=AB23',
    'gachapan://room?room=AB23evil', 'gachapan://room?room=<x>', 'invalid']) {
    assert.equal(roomFromAppURL(url), null);
  }
});

test('native invites use the public playable website instead of the private app origin', () => {
  globalThis.Capacitor = {isNativePlatform: () => true};
  try { assert.equal(inviteURL('AB23').href, 'https://gachapan.com/?room=AB23'); }
  finally { delete globalThis.Capacitor; }
});

test('web invites preserve a deployed project path and replace stale parameters', () => {
  globalThis.location = {href: 'https://example.test/gachapan/?old=value#collection'};
  try { assert.equal(inviteURL('AB23').href, 'https://example.test/gachapan/?room=AB23'); }
  finally { delete globalThis.location; }
});

test('native plugin proxies survive async loading and export a UTF-8 cache file to the share sheet', async () => {
  const calls = [];
  globalThis.androidBridge = {};
  globalThis.Capacitor = {
    isNativePlatform: () => true,
    PluginHeaders: [
      {name: 'Clipboard', methods: [{name: 'write', rtype: 'promise'}]},
      {name: 'Filesystem', methods: [{name: 'writeFile', rtype: 'promise'}]},
      {name: 'Share', methods: [{name: 'share', rtype: 'promise'}]},
    ],
    async nativePromise(plugin, method, options) {
      calls.push({plugin, method, options});
      return plugin === 'Filesystem' ? {uri: 'file:///cache/save.json'} : {};
    },
  };
  try {
    await copyText('https://gachapan.com/?room=AB23');
    await shareSave('save.json', '{"version":1}');
    assert.deepEqual(calls.map(x => `${x.plugin}.${x.method}`), ['Clipboard.write', 'Filesystem.writeFile', 'Share.share']);
    assert.deepEqual(calls[1].options, {path: 'save.json', data: '{"version":1}', directory: 'CACHE', encoding: 'utf8'});
    assert.deepEqual(calls[2].options.files, ['file:///cache/save.json']);
  } finally {
    delete globalThis.Capacitor;
    delete globalThis.androidBridge;
  }
});
