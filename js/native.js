// The web build stays dependency-free; native plugins load only inside the app.
export const isNative = () => Boolean(globalThis.Capacitor?.isNativePlatform?.());
let core;
const plugins = new Map();
async function plugin(name) {
  core ??= import('../vendor/capacitor/core.js');
  if (!plugins.has(name)) plugins.set(name, (await core).registerPlugin(name));
  // Capacitor proxies synthesize every property, including `then`. Wrap the
  // proxy so async return-value assimilation does not call a fake native API.
  return {api: plugins.get(name)};
}

export function inviteURL(code) {
  const url = new URL(isNative() ? 'https://gachapan.com/' : location.href);
  url.hash = '';
  url.search = '';
  url.searchParams.set('room', code);
  return url;
}

export async function copyText(text) {
  if (isNative()) await (await plugin('Clipboard')).api.write({string: text});
  else await navigator.clipboard.writeText(text);
}

// Keep copying available when a browser or device cannot open its share sheet.
// Cancellation is intentional: do not silently copy after the player dismisses it.
export async function shareInvite(code) {
  const url = inviteURL(code).href;
  const data = {title: 'Join my Gachapan table', text: `Join my game with room code ${code}.`, url};
  try {
    if (isNative()) {
      await (await plugin('Share')).api.share({...data, dialogTitle: 'Share game invite'});
      return 'shared';
    }
    if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(data))) {
      await navigator.share(data);
      return 'shared';
    }
  } catch (error) {
    if (error.name === 'AbortError' || error.message === 'Share canceled') return 'cancelled';
  }
  await copyText(url);
  return 'copied';
}

export async function shareSave(filename, data) {
  const {api: fs} = await plugin('Filesystem');
  const file = await fs.writeFile({path: filename, data, directory: 'CACHE', encoding: 'utf8'});
  await (await plugin('Share')).api.share({title: 'Gachapan save', files: [file.uri], dialogTitle: 'Export private game save'});
}

export function roomFromAppURL(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'gachapan:' || url.hostname !== 'room') return null;
    const code = url.searchParams.get('room');
    return /^[A-Z2-9]{4}$/i.test(code || '') ? code.toUpperCase() : null;
  } catch { return null; }
}

export async function setupNative({onBack, onBackground, onRoom}) {
  if (!isNative()) return;
  document.documentElement.classList.add('native-app');
  const platform = globalThis.Capacitor.getPlatform();
  if (platform === 'ios' || platform === 'android') document.documentElement.classList.add(`native-${platform}`);
  const {api: app} = await plugin('App');
  await app.addListener('backButton', onBack);
  await app.addListener('appStateChange', ({isActive}) => { if (!isActive) onBackground(); });
  await app.addListener('appUrlOpen', ({url}) => { const code = roomFromAppURL(url); if (code) onRoom(code); });
  const launch = await app.getLaunchUrl();
  const code = roomFromAppURL(launch?.url);
  if (code) onRoom(code);
}

export async function minimizeApp() {
  await (await plugin('App')).api.minimizeApp();
}
