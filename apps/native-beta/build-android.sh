#!/usr/bin/env bash
set -euo pipefail

project=$(cd "$(dirname "$0")" && pwd)
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}
: "${sdk:?Set ANDROID_SDK_ROOT or ANDROID_HOME to the Android SDK directory.}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"

for file in "$platform" "$tools/aapt2" "$tools/d8" "$tools/zipalign" "$tools/apksigner"; do
  if [[ ! -f "$file" ]]; then
    printf 'Missing %s. Install Android SDK Platform 35 and Build-Tools 35.0.0.\n' "$file" >&2
    exit 1
  fi
done

mkdir -p "${1:-"$project/build/android"}"
output=$(cd "${1:-"$project/build/android"}" && pwd)
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/classes" "$stage/dex" "$stage/assets"
cp "$project/shared/demo.json" "$stage/assets/"
cp -R "$project/android/src/main/assets/." "$stage/assets/"

mkdir -p "$stage/generated"
"$tools/aapt2" compile --dir "$project/android/src/main/res" -o "$stage/resources.zip"
"$tools/aapt2" link -I "$platform" -A "$stage/assets" --java "$stage/generated" \
  --manifest "$project/android/src/main/AndroidManifest.xml" -o "$stage/base.apk" "$stage/resources.zip"

mapfile -d '' sources < <(find "$project/android/src/main/java" "$stage/generated" -name '*.java' -print0)
javac --release 8 -encoding UTF-8 -classpath "$platform" -d "$stage/classes" "${sources[@]}"
jar --create --file "$stage/classes.jar" -C "$stage/classes" .
"$tools/d8" --min-api 23 --lib "$platform" --output "$stage/dex" "$stage/classes.jar"
(cd "$stage/dex" && zip -q "$stage/base.apk" classes.dex)
"$tools/zipalign" -f -p 4 "$stage/base.apk" "$stage/aligned.apk"

if [[ -n "${FINTRACK_RELEASE_KEYSTORE:-}" ]]; then
  : "${FINTRACK_RELEASE_KEY_ALIAS:?Set the existing release key alias.}"
  : "${FINTRACK_RELEASE_STORE_PASS:?Set the release keystore password.}"
  : "${FINTRACK_RELEASE_KEY_PASS:?Set the release key password.}"
  test -f "$FINTRACK_RELEASE_KEYSTORE"
  "$tools/apksigner" sign --ks "$FINTRACK_RELEASE_KEYSTORE" --ks-key-alias "$FINTRACK_RELEASE_KEY_ALIAS" \
    --ks-pass env:FINTRACK_RELEASE_STORE_PASS --key-pass env:FINTRACK_RELEASE_KEY_PASS \
    --out "$output/FinTrack-Native-Beta-Android.apk" "$stage/aligned.apk"
else
  if [[ ! -f "$output/beta-debug.keystore" ]]; then
    keytool -genkeypair -keystore "$output/beta-debug.keystore" -storepass android -keypass android \
      -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=FinTrack Native Beta' >/dev/null
  fi
  "$tools/apksigner" sign --ks "$output/beta-debug.keystore" --ks-pass pass:android --key-pass pass:android \
    --out "$output/FinTrack-Native-Beta-Android.apk" "$stage/aligned.apk"
fi
"$tools/apksigner" verify "$output/FinTrack-Native-Beta-Android.apk"
printf '%s\n' "$output/FinTrack-Native-Beta-Android.apk"
