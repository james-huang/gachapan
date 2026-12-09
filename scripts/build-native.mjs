import {spawnSync} from 'node:child_process';
import {mkdir, copyFile, access} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const platform = process.argv[2];
const output = path.join(root, 'output/native');
await mkdir(output, {recursive: true});
function run(command, args, cwd = root, env = process.env) {
  const result = spawnSync(command, args, {cwd, env, stdio: 'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
if (platform === 'android') {
  const env = {...process.env};
  env.ANDROID_HOME ||= path.join(process.env.HOME, 'Library/Android/sdk');
  // Prefer JAVA_HOME or Android Studio's bundled JDK. Do not hardcode a developer's JDK.
  if (!env.JAVA_HOME) {
    const java = spawnSync('/usr/libexec/java_home', ['-v', '21'], {encoding: 'utf8'});
    if (java.status === 0) env.JAVA_HOME = java.stdout.trim();
    else {
      const studio = '/Applications/Android Studio.app/Contents/jbr/Contents/Home';
      try { await access(studio); env.JAVA_HOME = studio; } catch {}
    }
  }
  run('./gradlew', ['--no-daemon', 'assembleDebug', 'lintDebug'], path.join(root, 'android'), env);
  const apk = path.join(output, 'Gachapan-debug.apk');
  await copyFile(path.join(root, 'android/app/build/outputs/apk/debug/app-debug.apk'), apk);
  console.log(`Android debug APK: ${apk}`);
} else if (platform === 'ios') {
  const env = {...process.env};
  let result = spawnSync('xcodebuild', ['-version'], {encoding: 'utf8', env});
  // Installing Xcode does not replace an existing Command Line Tools selection.
  // Prefer the full app for this build without requiring sudo or global changes.
  if (result.status !== 0 && !env.DEVELOPER_DIR) {
    const developer = '/Applications/Xcode.app/Contents/Developer';
    try {
      await access(developer);
      env.DEVELOPER_DIR = developer;
      result = spawnSync('xcodebuild', ['-version'], {encoding: 'utf8', env});
    } catch {}
  }
  if (result.status !== 0) {
    console.error('Install the full Xcode app, select it with xcode-select, and install an iOS Simulator runtime. Command Line Tools alone cannot build iOS.');
    process.exit(1);
  }
  run('xcodebuild', ['-project', 'ios/App/App.xcodeproj', '-scheme', 'App',
    '-configuration', 'Debug', '-sdk', 'iphonesimulator', '-destination', 'generic/platform=iOS Simulator',
    '-derivedDataPath', path.join(output, 'ios'), 'CODE_SIGNING_ALLOWED=NO', 'build'], root, env);
  const app = path.join(output, 'ios/Build/Products/Debug-iphonesimulator/App.app');
  run('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, path.join(output, 'Gachapan-simulator.zip')]);
  console.log(`iOS Simulator app: ${app}`);
  console.log(`iOS Simulator archive: ${path.join(output, 'Gachapan-simulator.zip')}`);
} else {
  console.error('Usage: node scripts/build-native.mjs android|ios');
  process.exit(1);
}
