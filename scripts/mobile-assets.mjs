// Render the existing code-native capsule art at the platform asset sizes.
import {chromium} from 'playwright';
import {readFile, readdir, writeFile, rm} from 'node:fs/promises';
const capsule = await readFile(new URL('../assets/capsule.svg', import.meta.url), 'utf8');
const src = `data:image/svg+xml;base64,${Buffer.from(capsule).toString('base64')}`;
const browser = await chromium.launch();
const page = await browser.newPage({deviceScaleFactor: 1});
async function render(path, size, {transparent = false, inset = 0.17} = {}) {
  await page.setViewportSize({width: size, height: size});
  await page.setContent(`<style>body{margin:0;width:100vw;height:100vh;background:${transparent ? 'transparent' : '#e7f3f6'};display:grid;place-items:center}img{width:${(1-inset*2)*100}%;height:auto}</style><img src="${src}">`);
  await page.locator('img').evaluate(img => img.decode());
  await page.screenshot({path, omitBackground: transparent});
}
try {
  await render('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 1024);
  for (const file of await readdir('ios/App/App/Assets.xcassets/Splash.imageset')) {
    if (file.endsWith('.png')) await render(`ios/App/App/Assets.xcassets/Splash.imageset/${file}`, 2732, {inset: .43});
  }
  for (const [density, size] of Object.entries({mdpi:48,hdpi:72,xhdpi:96,xxhdpi:144,xxxhdpi:192})) {
    const folder = `android/app/src/main/res/mipmap-${density}`;
    await render(`${folder}/ic_launcher.png`, size);
    await render(`${folder}/ic_launcher_round.png`, size);
    await render(`${folder}/ic_launcher_foreground.png`, Math.round(size*2.25), {transparent:true, inset:.28});
  }
  // A simple drawable works at every launch-screen density and orientation.
  for (const folder of await readdir('android/app/src/main/res')) {
    if (folder.startsWith('drawable')) await rm(`android/app/src/main/res/${folder}/splash.png`, {force: true});
  }
  await writeFile('android/app/src/main/res/drawable/splash.xml', `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item android:drawable="@color/ic_launcher_background" />
  <item android:width="128dp" android:height="128dp" android:gravity="center" android:drawable="@mipmap/ic_launcher" />
</layer-list>\n`);
  await writeFile('android/app/src/main/res/values/ic_launcher_background.xml', `<?xml version="1.0" encoding="utf-8"?>
<resources><color name="ic_launcher_background">#e7f3f6</color></resources>\n`);
} finally { await browser.close(); }
