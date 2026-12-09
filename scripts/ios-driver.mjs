import {execFile} from 'node:child_process';
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const toolsPath = process.env.GACHAPAN_IOS_TOOLS || path.join(homedir(), 'Library/Caches/gachapan-ios-tools');
const env = {
  ...process.env,
  DEVELOPER_DIR: process.env.DEVELOPER_DIR || '/Applications/Xcode.app/Contents/Developer',
};

async function simctl(...args) {
  const {stdout} = await execFileAsync('xcrun', ['simctl', ...args], {env, timeout: 30_000});
  return stdout.trim();
}

async function waitFor(check, description, timeout) {
  const deadline = Date.now() + timeout;
  do {
    const result = await check();
    if (result) return result;
    await delay(100);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${description}`);
}

export async function connectIOS({
  device = process.env.IOS_SIMULATOR_UDID || 'booted',
  bundleId = 'com.gachapan.arcade',
  timeout = 15_000,
} = {}) {
  let createRemoteDebugger;
  try {
    const debuggerPath = path.join(toolsPath, 'node_modules/appium-remote-debugger');
    ({createRemoteDebugger} = require(debuggerPath));
    const requireAppium = createRequire(path.join(debuggerPath, 'package.json'));
    const {logger} = requireAppium('@appium/support');
    // The debugger and its socket client share Appium's logger.
    logger.log.level = process.env.IOS_DEBUG === '1' ? 'verbose' : 'warn';
  } catch (error) {
    throw new Error(`Install iOS test tooling with npm install --prefix "${toolsPath}" appium-remote-debugger@18.1.1`, {cause: error});
  }

  const [socketPath, platformVersion] = await Promise.all([
    simctl('getenv', device, 'RWI_LISTEN_SOCKET'),
    simctl('getenv', device, 'SIMULATOR_RUNTIME_VERSION'),
  ]);
  if (!socketPath) throw new Error(`Simulator ${device} has no Web Inspector socket`);

  const inspector = createRemoteDebugger({
    bundleId, platformVersion, socketPath, isSafari: false, pageLoadMs: timeout,
    targetCreationTimeoutMs: timeout,
  }, false);

  try {
    await inspector.connect(timeout);
    const page = await waitFor(() => {
      for (const app of Object.values(inspector.appDict)) {
        if (app.bundleId !== bundleId && app.bundleId !== 'process-App') continue;
        const candidate = app.pageArray?.find(item => item.url.startsWith('capacitor://localhost'));
        if (candidate) return {...candidate, appId: app.id, bundleId: app.bundleId};
      }
      return null;
    }, `the inspectable ${bundleId} WebView`, timeout);
    await inspector.selectPage(page.appId, page.id);

    const evaluate = async (expression, arg, {emulateUserGesture = false} = {}) => {
      const source = typeof expression === 'function'
        ? `(${expression})(${JSON.stringify(arg)})`
        : expression;
      const result = await inspector.execute(`({result: (${source})})`, undefined, {emulateUserGesture});
      return result.result;
    };

    return {
      device,
      page,
      evaluate,
      waitFor: (expression, arg, options = {}) => waitFor(
        () => evaluate(expression, arg), options.description || 'the WebView condition', options.timeout || timeout,
      ),
      click: selector => waitFor(() => evaluate(query => {
        const element = document.querySelector(query);
        if (!element?.getClientRects().length || element.matches(':disabled')) return false;
        element.scrollIntoView({block: 'center', inline: 'center'});
        element.click();
        return true;
      }, selector, {emulateUserGesture: true}), selector, timeout),
      fill: (selector, value) => waitFor(() => evaluate(({selector, value}) => {
        const element = document.querySelector(selector);
        if (!element?.getClientRects().length || element.matches(':disabled, [readonly]')) return false;
        element.value = value;
        element.dispatchEvent(new Event('input', {bubbles: true}));
        element.dispatchEvent(new Event('change', {bubbles: true}));
        return true;
      }, {selector, value}), selector, timeout),
      content: () => evaluate(() => document.documentElement.outerHTML),
      screenshot: ({path: destination}) => simctl('io', device, 'screenshot', destination),
      onConsole: listener => inspector.startConsole((error, event) => {
        if (error) listener({level: 'error', text: error.message});
        if (event?.level) listener(event);
      }),
      close: () => inspector.disconnect(),
    };
  } catch (error) {
    await inspector.disconnect().catch(() => {});
    throw error;
  }
}
