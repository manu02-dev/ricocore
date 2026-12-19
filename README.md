# RICOCORE

**One thumb. Endless ricochets. Pure overdrive.**

RICOCORE is a neon roguelite brick-breaker built for your phone. Drag to move your core, swipe in the upper field to bank a shot, and ride a chain of ricochets through endless sectors that rebuild themselves every run. Clear a sector, draft a mutation, break the boss, go again.

Fully offline. No accounts, no ads, no analytics, no nonsense.

## Download and install (Android 8.0+)

**Fastest way on your phone:** open the download page at **[ricocore-0k8qnl-preview.freebuff.site/download](https://ricocore-0k8qnl-preview.freebuff.site/download)** and tap **Download APK**.

Prefer this repo? Grab **[dist/Ricocore-v1.0.0.apk](dist/Ricocore-v1.0.0.apk)** directly (1.1 MB, SHA-256 `df53aba2853e68ba40c9adecc746d2535f90b11630dd502651440b0b223c09dd`).

1. Tap **Download APK**. If Chrome warns about this file type, choose **Download anyway**.
2. Open the downloaded file. When Android asks, allow your browser to install unknown apps, then tap **Install**.
3. Open **RICOCORE** from your home screen.

The app requests only the **Vibrate** permission for haptics. It has no internet permission at all.

**Play in a browser:** [ricocore-0k8qnl-preview.freebuff.site](https://ricocore-0k8qnl-preview.freebuff.site/) (same game, no install).

## How to play

- **Move** — drag anywhere in the lower field. Your core follows your thumb.
- **Aim and launch** — when the orb waits on your core, drag in the upper field. A dotted line previews every bounce. Release to fire.
- **Catch** — meet the orb with your core to send it back. If it falls past you, you lose a heart.
- **Chain** — break bricks quickly to build a combo. Every 5 hits raises your score multiplier. Let the timer run dry and the chain resets.
- **Overdrive** — every hit charges the meter. At 100%, tap the bolt button. Overdrive doubles score and damage, speeds the orb up, pierces bricks, and burns boss fire.
- **Crystals** — catch falling shards with your core. Shards are banked at the end of the run and buy permanent upgrades.
- **Mutate** — every cleared sector offers 1 of 3 upgrades. Stack them into a build.
- **Bosses** — every fifth sector opens a boss gate. Hit the boss, swat its fire, survive phase two, or break its guard core and clear the whole grid at once.

## What is inside

- **4 cores, each a different game**
  - **NOVA** — the all-rounder. Three hearts, balanced everything.
  - **VESPER** — twin-star gunner. Extra orb on every serve, +10% score, two hearts.
  - **TITAN** — immovable bulwark. Four hearts and a 30% wider core.
  - **WRAITH** — glass assassin. 30% of hits pierce straight through, +15% score.
- **14 mutations** with common, rare, and epic drafts: Twin Flare, Heavy Core, Wide Core, Shatter, Volt Core, Scavenger, Extra Heart, Magnet Core, Critical Mass, Aegis, Overclock, Tesla Link, Fission, and repeatable Surge.
- **5 permanent Lab perks** — extra starting heart, score tuning, shard lens, prime charge, and a once-per-run Second Wind revive.
- **Endless sectors** with a fresh seeded layout every run, five hand-tuned brick patterns, health pickups, armored bricks, bombs, shards, and a boss every fifth sector.
- **Procedural audio** — synthwave score and every sound effect are generated live in WebAudio. No audio files to download.
- **Haptics** — light taps on paddle hits, a thump on breaks and Overdrive, and a long buzz on a lost heart.
- **Built for phones** — true portrait play, safe-area aware, no zoom, no text selection, hardware back button support, pause on app switch, and an immersive full-screen view.

## Tech

- **Engine** — zero-dependency deterministic JavaScript (`web/js/engine.js`). All physics, bosses, drafting, and scoring are pure logic that runs headless in Node.
- **Renderer** — Canvas 2D (`web/js/renderer.js`) with parallax starfield, glow, trails, particles, screen shake, and a live attract-mode menu backdrop.
- **UI** — plain HTML/CSS screens with bundled Chakra Petch and Outfit fonts, so the app works with no network.
- **Android shell** — a small Java WebView activity (`android/app/src/main/java/io/ricocore/app/MainActivity.java`) that serves the bundled game from a local virtual HTTPS origin with `WebViewAssetLoader`. No network permission, no external navigation, no file access.
- **Progression** — saved locally in `localStorage` as a validated versioned profile.

## Project layout

```
web/                  The full game (also runs in any modern browser)
  index.html
  styles.css
  fonts/              Bundled OFL fonts
  js/                 data, engine, storage, audio, renderer, app
tests/engine.test.mjs Deterministic engine, storage, and autopilot fuzz tests
android/              Gradle project that packages web/ as the app's assets
scripts/serve.mjs     Zero-dependency local dev server
scripts/build-apk.sh  One-command release APK build
dist/                 Signed release APK
```

## Play in a browser locally

```bash
npm run serve        # http://localhost:3000
```

The phone layout fills the window; on a desktop browser use a narrow, tall window (or device toolbar at 390 × 844) for the intended view.

## Tests

```bash
npm test             # 23 engine/storage tests, including 12-seed autopilot fuzz runs
npm run check        # syntax checks for every module + the test suite
```

## Build the APK yourself

Requirements: JDK 17+, Android SDK platform 35, and Android SDK build-tools. The repo includes the Gradle wrapper (Gradle 8.9).

```bash
export JAVA_HOME=/path/to/jdk17
export ANDROID_HOME=/path/to/android-sdk
cd android
./gradlew :app:assembleRelease
# APK lands at android/app/build/outputs/apk/release/app-release.apk
```

Or run `npm run apk` from the repo root to build and copy the signed APK into `dist/Ricocore-v1.0.0.apk`. If your SDK lives somewhere non-standard, set `ANDROID_HOME`.

## Signing

Release builds are signed with the self-signed key in `android/keystore/ricocore-release.jks` using the values in `android/keystore.properties`. That makes it possible for anyone to rebuild this exact app. **Replace that key with your own and keep it private before publishing to an app store.**

## Privacy

RICOCORE has no network code, no trackers, no ads, and no accounts. Your progress, scores, and unlocks never leave your phone. Uninstalling the app deletes them.

## Credits and license

Game code and art direction by RICOCORE. Code is released under the [MIT License](LICENSE).

Bundled fonts are used under the SIL Open Font License 1.1; license texts live in `web/fonts/`.

- **Chakra Petch** — Cadson Demak
- **Outfit** — Smartsheet Inc. / Rodrigo Fuenzalida
