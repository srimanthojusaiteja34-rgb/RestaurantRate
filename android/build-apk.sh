#!/usr/bin/env bash
set -euo pipefail

# Standalone DineFlow Android APK Builder (zero Gradle/Chrome/TWA dependency)
# Requires: ANDROID_HOME (default /opt/android-sdk), JDK 17/21 (javac), build-tools 35.0.0
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

ANDROID_SDK="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="$ANDROID_SDK/build-tools/35.0.0"
ANDROID_JAR="$ANDROID_SDK/platforms/android-35/android.jar"

BUILD_DIR="$SCRIPT_DIR/build"
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex"

# Keep offline fallback synced with latest root offline.html
cp "$ROOT_DIR/offline.html" "$SCRIPT_DIR/assets/offline.html"
python3 - <<PY
p = "$SCRIPT_DIR/assets/offline.html"
t = open(p).read()
t = t.replace('window.location.href = "/";', 'window.location.href = "https://restaurant-rate-513495301489.asia-southeast1.run.app/";')
open(p, "w").write(t)
PY

echo "[1/6] Compiling resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$SCRIPT_DIR/res" -o "$BUILD_DIR/res.zip"

echo "[2/6] Linking APK and generating R.java..."
"$BUILD_TOOLS/aapt2" link \
  -o "$BUILD_DIR/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$SCRIPT_DIR/AndroidManifest.xml" \
  -A "$SCRIPT_DIR/assets" \
  --java "$BUILD_DIR/gen" \
  --auto-add-overlay \
  "$BUILD_DIR/res.zip"

echo "[3/6] Compiling Java sources..."
javac --release 11 \
  -cp "$ANDROID_JAR" \
  -d "$BUILD_DIR/classes" \
  "$BUILD_DIR/gen/app/dineflow/restaurant/R.java" \
  "$SCRIPT_DIR/src/app/dineflow/restaurant/MainActivity.java"

echo "[4/6] Converting bytecode to DEX with d8..."
"$BUILD_TOOLS/d8" \
  --lib "$ANDROID_JAR" \
  --min-api 24 \
  --output "$BUILD_DIR/dex" \
  "$BUILD_DIR"/classes/app/dineflow/restaurant/*.class

echo "[5/6] Packaging & aligning APK..."
cp "$BUILD_DIR/base.apk" "$BUILD_DIR/unsigned.apk"
(cd "$BUILD_DIR/dex" && zip -q "$BUILD_DIR/unsigned.apk" classes.dex)
"$BUILD_TOOLS/zipalign" -f -p 4 "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/aligned.apk"

KEYSTORE_PATH="${KEYSTORE_PATH:-$SCRIPT_DIR/dineflow-release.jks}"
KEY_ALIAS="${KEY_ALIAS:-dineflow}"
KEY_PASS="${KEY_PASS:-}"

if [[ -n "${KEYSTORE_ENV_FILE:-}" && -f "$KEYSTORE_ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$KEYSTORE_ENV_FILE"
  KEY_PASS="${KEY_PASS:-${STORE_PASS:-}}"
fi

if [[ ! -f "$KEYSTORE_PATH" ]]; then
  echo "Generating local debug/release keystore at $KEYSTORE_PATH..."
  KEY_PASS="${KEY_PASS:-dineflow-local-keystore}"
  keytool -genkeypair -v \
    -keystore "$KEYSTORE_PATH" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$KEY_PASS" -keypass "$KEY_PASS" \
    -dname "CN=DineFlow, OU=Mobile, O=DineFlow, L=Hyderabad, ST=Telangana, C=IN" >/dev/null
fi

OUT_APK="${OUT_APK:-$BUILD_DIR/DineFlow.apk}"
echo "[6/6] Signing APK..."
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE_PATH" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:${KEY_PASS}" \
  --key-pass "pass:${KEY_PASS}" \
  --out "$OUT_APK" \
  "$BUILD_DIR/aligned.apk"

"$BUILD_TOOLS/apksigner" verify --print-certs "$OUT_APK"
echo "DONE: $OUT_APK ($(du -h "$OUT_APK" | cut -f1))"
