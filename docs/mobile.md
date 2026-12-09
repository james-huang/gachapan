# iOS and Android apps

Gachapan uses Capacitor 8.6.3 to package the same nine-game arcade into native iOS and Android projects. The complete game code, illustrations, rules and local bots are bundled; local play needs no network. Online rooms still need signaling and internet access. Saves are specific to the installed app or browser; use Export save and Import a save to transfer them.

## Build

Install Node 22+, then `npm ci`. The app ID is `com.gachapan.arcade`, with display name Gachapan. The app targets iOS 15.4+ and Android 7+ with Android System WebView 105+ (required for the game's modern JavaScript and CSS). `npm run mobile:sync` builds `dist/` and copies it into both projects. Native assets are generated from the existing capsule illustration; to regenerate them, install Playwright Chromium (`npx playwright install chromium`) and run `npm run mobile:assets`.

Android requires JDK 21 and the Android SDK with platform 36. Set `JAVA_HOME` and `ANDROID_HOME` when using command-line tools. The Gradle wrapper downloads its dependencies and may request additional build-tools packages.

```sh
npm run build:android
```

This assembles a debug APK and runs Android lint. The installable result is `output/native/Gachapan-debug.apk`. To open the project in Android Studio, use `npm run mobile:android`. Release signing is intentionally left for the app owner's keystore and store account.

iOS requires the full Xcode app and an installed iOS Simulator runtime; Command Line Tools alone do not include the iOS SDK. Follow [Capacitor's iOS prerequisites](https://capacitorjs.com/docs/v8/getting-started/environment-setup).

```sh
npm run build:ios
```

This builds an unsigned Simulator app under `output/native/ios/Build/Products/Debug-iphonesimulator/App.app` and a portable `output/native/Gachapan-simulator.zip`. The build automatically finds `/Applications/Xcode.app` when the system still selects Command Line Tools. `npm run mobile:ios` opens Xcode. Choose the App scheme and an iPhone/iPad Simulator. For physical devices or App Store archives, choose your Apple development team and signing settings in Xcode. No store upload is performed by these commands.

## Native behavior

- Share invite opens the native share sheet (or Web Share in supported browsers); Copy invite remains available, and unsupported sharing falls back to copying. Canceling does not copy an invite.
- Export save opens the system share sheet with a JSON file from the app cache; importing uses the platform file picker. Saves contain private hands.
- Copy invite uses the native clipboard. Links always point to `https://gachapan.com/?room=CODE`, so friends can join in a browser. The custom app route `gachapan://room?room=CODE` also opens Join a room. An incoming link never replaces an active table.
- Android Back closes an open dialog, returns a local game to the collection, prompts before leaving an online room, or minimizes the collection.
- Backgrounding saves local progress and covers local private screens before resuming. Online hosts must keep the app active; mobile operating systems can suspend background WebRTC connections.
- Native guest seat credentials survive an app process restart, so a guest can reopen the app and join the same room code to recover the original seat while the host remains online. Browser credentials stay isolated per tab.
- Insets keep controls clear of cutouts and system bars. Scores, seats and action choices wrap; long content scrolls vertically. Hand cards can be swiped or spread and opened for their complete rules text.

## Test

```sh
npm run check
npm test
npx playwright install chromium webkit
npm run test:mobile
```

The mobile matrix runs all nine games with maximum seats and 24-character names in WebKit and Chromium at 320×568, 360×800, 390×844, 412×915, 667×375 and 768×1024. It checks setup, private curtains, legal first moves, rules, hand previews, saved state, document overflow and clipping of key game text. Word Hive also advances through opening letters and a judged claim. Requests to external services are blocked during these local-play tests. Results and screenshots are in `output/mobile/`.

Nine additional mobile Chromium tests play complete matches through results and rematches, including privacy handoffs and reload/resume. Word Hive also exports a mid-judgment save, replaces the table and imports that save before finishing. These use scripted human decisions for conversation, performances and word judgment; they do not assess the quality of real-world performances.

## Native iOS checks

Install the small Web Inspector transport outside the project:

```sh
npm install --prefix "$HOME/Library/Caches/gachapan-ios-tools" appium-remote-debugger@18.1.1
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
xcrun simctl list devices available
```

Boot an iPhone Simulator, install the built app, and run the native checks. Use its UDID if multiple Simulators are booted:

```sh
export IOS_SIMULATOR_UDID=YOUR_SIMULATOR_UDID
xcrun simctl boot "$IOS_SIMULATOR_UDID"
xcrun simctl install "$IOS_SIMULATOR_UDID" output/native/ios/Build/Products/Debug-iphonesimulator/App.app
npm run test:ios
```

The suite drives the actual debug app's WKWebView and native plugins. It checks all nine games, rules, privacy curtains, full card previews, autosave after process restart, background privacy, system sharing, clipboard, room links and the real software keyboard. iOS may show an **Open in Gachapan?** confirmation for room-link tests; choose Open while the script waits. Reports and Simulator screenshots are in `output/ios-tests/`. This uses debug-only Web Inspector access; release builds do not enable it.

`GACHAPAN_IOS_OUTPUT` changes the report folder. After rotating the Simulator, use `GACHAPAN_IOS_ORIENTATION=landscape GACHAPAN_IOS_GAMEPLAY_ONLY=1 npm run test:ios` for the nine-game landscape checks without repeating the native integration flows.

## Cross-platform rooms

With the iOS and Android test devices running and the latest apps installed:

```sh
npm run test:cross-platform
```

The suite puts an iOS host, Android guest and Chromium guest in each of the nine games, plays complete matches through the visible controls, checks synchronized status after every move, and starts a rematch. It uses public signaling and its own local web server. `GACHAPAN_GAME=bahamut GACHAPAN_HOST=android npm run test:cross-platform` or `GACHAPAN_HOST=web` changes the host for a focused run. Reports and result screenshots are in `output/cross-platform/`.

Add `GACHAPAN_REJOIN=1` with a web host to terminate and relaunch both native guest processes, recover their original seats, then finish and rematch the game.

For the actual Android app, boot an emulator or connect a device with USB debugging, then:

```sh
adb install -r output/native/Gachapan-debug.apk
npm run test:android
```

This uses Playwright's Android WebView support and the real native bridge. It disables the test device's Wi-Fi and mobile data while testing local play, then reenables them in cleanup; use a dedicated emulator. It checks all nine games in portrait and landscape, native Back, clipboard, custom room links, save sharing, background privacy and cold autosave resume, with screenshots and JSON in `output/android-tests/`. Set `ANDROID_SERIAL` if more than one device is connected.

`npm run test:android:bots` checks the compact Bahamut layout in portrait and landscape, History/Discard dialogs, menu bot controls, and solo-bot privacy after backgrounding and cold resume. It restores the previous save and hand layout, and writes screenshots and results to `output/android-bots/`. The shared web layout puts Reserve books/Turn history left of player status and Deck/Discard left of the hand; the browser suite checks these positions across phone and tablet sizes, with a separate desktop check.

`npm run test:android:online` tests a real Android host and Chromium guest through public signaling: room creation, joining, starting, and synchronized turns including hand-limit discards. It starts its own local guest server and writes evidence to `output/android-online/`. This test needs internet access and runs separately from the offline suite.

Browser WebKit tests verify shared rendering but do not replace running the iOS binary in a Simulator. Physical devices, store submission and restrictive-network TURN behavior need additional testing.
