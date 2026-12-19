# RICOCORE

**One thumb. Endless ricochets. Pure overdrive.**

RICOCORE is a neon roguelite brick-breaker built for your phone. Drag to move your core, swipe in the upper field to bank a shot, and ride a chain of ricochets through endless sectors that rebuild themselves every run. Clear a sector, draft a mutation, break the boss, go again.

Fully offline. No accounts, no ads, no analytics, no nonsense.

## Download and install (Android 8.0+)

**Fastest way on your phone:** open the download page at **[ricocore-0k8qnl-preview.freebuff.site/download](https://ricocore-0k8qnl-preview.freebuff.site/download)** and tap **Download APK**.

Prefer this repo? Grab **[dist/Ricocore-v2.1.0.apk](dist/Ricocore-v2.1.0.apk)** directly (1.1 MB, SHA-256 `e8baf64fad2b439946238e7fe567f9f961e724fe77e50014914f7c434c9164ee`).

1. Tap **Download APK**. If Chrome warns about this file type, choose **Download anyway**.
2. Open the downloaded file. When Android asks, allow your browser to install unknown apps, then tap **Install**.
3. Open **RICOCORE** from your home screen.

The app requests only the **Vibrate** permission for haptics. It has no internet permission at all.

**Play in a browser:** [ricocore-0k8qnl-preview.freebuff.site](https://ricocore-0k8qnl-preview.freebuff.site/) (same game, no install).

## How to play

- **Move** — drag anywhere in the lower field. Your core follows your thumb.
- **Aim and launch** — when the orb waits on your core, drag in the upper field. A dotted line previews every bounce. Release to fire.
- **Catch** — meet the orb with your core to send it back. If it falls past you, you lose a heart.
- **Chain** — break bricks quickly to build a combo. Every 5 hits raises your score multiplier. Let the timer run dry and the chain resets. Every 10 hits fires a milestone callout.
- **Overdrive** — every hit charges the meter. At 100%, tap the bolt button. Overdrive doubles score and damage, speeds the orb up, pierces bricks, and burns boss fire.
- **Shards** — catch falling shards with your core. Shards are banked at the end of the run and buy permanent upgrades.
- **Mutate** — every cleared sector offers 1 of 3 upgrades. Stack them into a build.
- **Daily Run** — one date-seeded field for everyone. Your best daily score is saved for that day only.
- **Bosses** — every fifth sector opens a boss gate. Hit the boss, swat its fire, survive phase two, or break its guard core and clear the whole grid at once.

## Know the field

- **Crystals** drop shards. **Reactors** burst into shards and a small blast. **Bombs** blast their neighbours. **Armored** bricks take extra hits.
- **Monoliths** ignore plain orb hits. Crack them with bombs, reactors, arc lightning, Tesla bolts, supernova or Overdrive.
- **Turrets** fire slow shots at your core. Dodge them or swat them with an orb.
- **Sector modifiers** start at sector 3 and rotate: Surge Storm (faster Overdrive charge), Rush Hour (faster orbs, +15% score), Shard Rain (+50% shards), Fury (richer combos, faster decay), Glass Field (weaker armor, +10% score).
- **Bosses** get new attack patterns with every tier: straight volleys, aim-leading shots and three-way spreads, all faster in phase two.

## What is new in 2.1.0 — Impact

- **Comet orb trails** — every orb leaves a tapered, glowing ribbon that grows longer in Overdrive, with speed rays and shed sparks.
- **Chunkier breaks** — broken bricks throw tumbling shards, speed rays, layered shockwaves and score pop-ups. Bigger combos hit harder.
- **Camera punch and screen shake** — breaks, blasts, Supernova, boss kills and lost hearts kick the camera and rattle the field.
- **Sector pop-in** — bricks snap into place one by one when a sector starts, and recoil when they are hit.
- **Livelier core** — the core leaves afterimage streaks, bends on contact, throws thruster sparks, and wears a flame aura in Overdrive.
- **Richer field** — drifting aurora bands, shooting stars, moving energy pulses on the rails, breathing pickups, rotating hazard spikes, and rising embers in Overdrive.
- **Smarter HUD** — rolling score counter, heart and shard pops, a bouncing combo readout, a spinning Overdrive dial, and banners that land with a light burst.
- **New UI motion** — a flash and zoom on run start and draft picks, card cascades in the Hangar, Lab and Help sheets, a slamming score on the run-over screen, logo sheen, circling emblem dots and a Daily Run shimmer.
- **Effects keep playing behind menus** so drafts, pause and the run-over screen feel alive. Title and menu motion turns off with the system "reduce motion" setting.

## What is inside

- **6 cores, each a different game**
  - **NOVA** — the all-rounder. Three hearts, balanced everything.
  - **VESPER** — twin-star gunner. Extra orb on every serve, +10% score, two hearts.
  - **TITAN** — immovable bulwark. Four hearts and a 30% wider core.
  - **WRAITH** — glass assassin. 30% of hits pierce straight through, +15% score.
  - **VORTEX** — storm engine. Starts with Critical Mass and 35% Overdrive charge, +12% score.
  - **JUGGERNAUT** — walking siege. Starts with Heavy Core and Fission, four hearts, a 40% wider core, +15% score.
- **22 mutations** across common, rare, epic and mythic drafts: Twin Flare, Heavy Core, Wide Core, Shatter, Volt Core, Scavenger, Extra Heart, Magnet Core, Critical Mass, Aegis, Overclock, Tesla Link, Fission, repeatable Surge, Arc Lash, Pyre, Gravity Well, Leech Core, Shard Bloom, Supernova, Frenzy and Berserk.
- **7 permanent Lab perks** — extra starting heart, score tuning, shard lens, prime charge, Second Wind revive, Deflection Matrix (wider core) and Armory Link (free starting mutations).
- **Endless sectors** with 16 hand-tuned brick layouts, five rotating sector modifiers, shard pickups, and eight named bosses every fifth sector.
- **Procedural audio** — synthwave score and every sound effect are generated live in WebAudio. No audio files to download.
- **Haptics** — light taps on paddle hits, a thump on breaks and Overdrive, and a long buzz on a lost heart.
- **Built for phones** — true portrait play, safe-area aware, no zoom, no text selection, hardware back button support, pause on app switch, and an immersive full-screen view.

## Tech

- **Engine** — zero-dependency deterministic JavaScript (`web/js/engine.js`). All physics, bosses, drafting, and scoring are pure logic that runs headless in Node.
- **Renderer** — Canvas 2D (`web/js/renderer.js`) with parallax starfield, comet ribbons, shard debris, layered shockwaves, speed rays, camera punch, screen shake, and a live attract-mode menu backdrop.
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
npm test             # 33 engine/storage tests, including 12-seed autopilot fuzz runs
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

Or run `npm run apk` from the repo root to build and copy the signed APK into `dist/Ricocore-v2.1.0.apk`. If your SDK lives somewhere non-standard, set `ANDROID_HOME`.

## Signing

Release builds are signed with the self-signed key in `android/keystore/ricocore-release.jks` using the values in `android/keystore.properties`. That makes it possible for anyone to rebuild this exact app. **Replace that key with your own and keep it private before publishing to an app store.**

## Privacy

RICOCORE has no network code, no trackers, no ads, and no accounts. Your progress, scores, and unlocks never leave your phone. Uninstalling the app deletes them.

## Credits and license

Game code and art direction by RICOCORE. Code is released under the [MIT License](LICENSE).

Bundled fonts are used under the SIL Open Font License 1.1; license texts live in `web/fonts/`.

- **Chakra Petch** — Cadson Demak
- **Outfit** — Smartsheet Inc. / Rodrigo Fuenzalida
