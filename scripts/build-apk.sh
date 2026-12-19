#!/usr/bin/env bash
# Build the RICOCORE release APK.
#
# Requirements:
#   - JDK 17+ (set JAVA_HOME)
#   - Android SDK with platform 35 + build-tools 35 (set ANDROID_HOME)
#   - Gradle 8.9+ via ./android/gradlew (preferred) or GRADLE_BIN
#
# Usage: npm run apk
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="$ROOT/android"

if [ -z "${JAVA_HOME:-}" ]; then
  echo "ERROR: JAVA_HOME is not set. Point it at a JDK 17 or newer." >&2
  exit 1
fi

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -z "$SDK" ]; then
  echo "ERROR: ANDROID_HOME is not set. Point it at the Android SDK." >&2
  exit 1
fi
printf 'sdk.dir=%s\n' "$SDK" > "$ANDROID_DIR/local.properties"

GRADLE="${GRADLE_BIN:-}"
if [ -z "$GRADLE" ]; then
  if [ -x "$ANDROID_DIR/gradlew" ]; then
    GRADLE="$ANDROID_DIR/gradlew"
  else
    GRADLE="$(command -v gradle || true)"
  fi
fi
if [ -z "$GRADLE" ]; then
  echo "ERROR: Gradle not found. Install Gradle 8.9+ or run from a machine with Android Studio." >&2
  exit 1
fi

VERSION="$(sed -n "s/.*versionName '\([^']*\)'.*/\1/p" "$ANDROID_DIR/app/build.gradle" | head -1)"
VERSION="${VERSION:-1.0.0}"
OUT_DIR="$ROOT/dist"
OUT_APK="$OUT_DIR/Ricocore-v${VERSION}.apk"

cd "$ANDROID_DIR"
"$GRADLE" --no-daemon :app:assembleRelease "$@"

BUILT="$ANDROID_DIR/app/build/outputs/apk/release/app-release.apk"
if [ ! -f "$BUILT" ]; then
  echo "ERROR: build finished without an APK at $BUILT" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
cp "$BUILT" "$OUT_APK"
echo "Release APK: $OUT_APK"
ls -lh "$OUT_APK"
