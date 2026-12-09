import assert from 'node:assert/strict';
import {test} from 'node:test';
import {inviteURL, roomFromAppURL, copyText, shareInvite, shareSave} from '../js/native.js';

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
  let shareError;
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
      if (plugin === 'Share' && shareError) throw shareError;
      return plugin === 'Filesystem' ? {uri: 'file:///cache/save.json'} : {};
    },
  };
  try {
    await copyText('https://gachapan.com/?room=AB23');
    await shareSave('save.json', '{"version":1}');
    assert.deepEqual(calls.map(x => `${x.plugin}.${x.method}`), ['Clipboard.write', 'Filesystem.writeFile', 'Share.share']);
    assert.deepEqual(calls[1].options, {path: 'save.json', data: '{"version":1}', directory: 'CACHE', encoding: 'utf8'});
    assert.deepEqual(calls[2].options.files, ['file:///cache/save.json']);
    assert.equal(await shareInvite('AB23'), 'shared');
    assert.equal(calls[3].options.url, 'https://gachapan.com/?room=AB23');
    assert.equal(calls[3].options.dialogTitle, 'Share game invite');
    shareError = new Error('Share canceled');
    assert.equal(await shareInvite('AB23'), 'cancelled');
    assert.equal(calls.length, 5, 'dismissing the native sheet must not copy an invite');
    shareError = new Error('Sharing unavailable');
    assert.equal(await shareInvite('AB23'), 'copied');
    assert.equal(calls.at(-1).plugin, 'Clipboard');
    assert.equal(calls.at(-1).options.string, 'https://gachapan.com/?room=AB23');
  } finally {
    delete globalThis.Capacitor;
    delete globalThis.androidBridge;
  }
});

test('web invites share, respect cancellation, and fall back to copying when sharing is unavailable', async () => {
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const copied = [];
  const shared = [];
  const browser = {clipboard: {writeText: async text => copied.push(text)}};
  Object.defineProperty(globalThis, 'navigator', {configurable: true, value: browser});
  globalThis.location = {href: 'https://example.test/arcade/?old=1#collection'};
  try {
    assert.equal(await shareInvite('AB23'), 'copied');
    assert.deepEqual(copied, ['https://example.test/arcade/?room=AB23']);
    browser.share = async data => shared.push(data);
    assert.equal(await shareInvite('AB23'), 'shared');
    assert.equal(shared[0].url, copied[0]);
    browser.share = async () => { throw new DOMException('Dismissed', 'AbortError'); };
    assert.equal(await shareInvite('AB23'), 'cancelled');
    assert.equal(copied.length, 1);
    browser.share = async () => { throw new Error('Not permitted'); };
    assert.equal(await shareInvite('AB23'), 'copied');
    assert.equal(copied.length, 2);
    browser.canShare = () => false;
    browser.share = async () => assert.fail('unsupported sharing must use the clipboard');
    assert.equal(await shareInvite('AB23'), 'copied');
    browser.clipboard.writeText = async () => { throw new Error('Clipboard denied'); };
    await assert.rejects(shareInvite('AB23'), /Clipboard denied/);
  } finally {
    if (previousNavigator) Object.defineProperty(globalThis, 'navigator', previousNavigator);
    else delete globalThis.navigator;
    delete globalThis.location;
  }
});
