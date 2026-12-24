#!/usr/bin/env bash
set -euo pipefail

project=$(cd "$(dirname "$0")" && pwd)
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}
: "${sdk:?Set ANDROID_SDK_ROOT or ANDROID_HOME to the Android SDK directory.}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"

for file in "$platform" "$tools/aapt" "$tools/aapt2" "$tools/d8" "$tools/zipalign" "$tools/apksigner"; do
  if [[ ! -f "$file" ]]; then
    printf 'Missing %s. Install Android SDK Platform 35 and Build-Tools 35.0.0.\n' "$file" >&2
    exit 1
  fi
done

for tool in curl unzip python3 sha256sum java javac jar keytool; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    printf 'Missing required tool: %s.\n' "$tool" >&2
    exit 1
  fi
done
java_major=$(java -version 2>&1 | awk -F '"' 'NR == 1 { split($2, version, "."); print version[1] }')
if [[ -z "$java_major" || "$java_major" -lt 17 ]]; then
  printf 'Use JDK 17 or newer. Detected Java major version: %s.\n' "${java_major:-unknown}" >&2
  exit 1
fi

mkdir -p "${1:-"$project/build/android"}"
output=$(cd "${1:-"$project/build/android"}" && pwd)
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/classes" "$stage/dex" "$stage/assets"
cp "$project/shared/demo.json" "$stage/assets/"
cp -R "$project/android/src/main/assets/." "$stage/assets/"

dependency_cache="$project/build/android-dependency-cache"
mkdir -p "$dependency_cache" "$stage/dependencies"
declare -a dependency_jars=()
while read -r type coordinate checksum; do
  [[ -z "${type:-}" || "$type" == \#* ]] && continue
  group=${coordinate%%:*}
  remainder=${coordinate#*:}
  artifact=${remainder%%:*}
  version=${remainder##*:}
  extension=jar
  [[ "$type" == aar ]] && extension=aar
  [[ "$type" == pom ]] && extension=pom
  relative_path="${group//./\/}/$artifact/$version/$artifact-$version.$extension"
  cached="$dependency_cache/$checksum.$extension"
  if [[ -f "$cached" ]]; then
    actual=$(sha256sum "$cached" | cut -d ' ' -f 1)
    if [[ "$actual" != "$checksum" ]]; then rm -f "$cached"; fi
  fi
  if [[ ! -f "$cached" ]]; then
    temporary="$cached.tmp.$$"
    if ! curl -fsSL --connect-timeout 10 --max-time 120 --retry 2 "https://dl.google.com/dl/android/maven2/$relative_path" -o "$temporary" 2>/dev/null; then
      curl -fsSL --connect-timeout 10 --max-time 120 --retry 2 "https://repo.maven.apache.org/maven2/$relative_path" -o "$temporary"
    fi
    actual=$(sha256sum "$temporary" | cut -d ' ' -f 1)
    if [[ "$actual" != "$checksum" ]]; then
      rm -f "$temporary"
      printf 'SHA-256 mismatch for %s.\n' "$coordinate" >&2
      exit 1
    fi
    mv "$temporary" "$cached"
  fi
  if [[ "$type" == jar ]]; then
    dependency_jars+=("$cached")
  elif [[ "$type" == aar ]]; then
    aar_dir="$stage/dependencies/$artifact-$version"
    mkdir -p "$aar_dir"
    unzip -q "$cached" -d "$aar_dir"
    if [[ -f "$aar_dir/classes.jar" ]]; then dependency_jars+=("$aar_dir/classes.jar"); fi
    while IFS= read -r -d '' jar_file; do dependency_jars+=("$jar_file"); done < <(find "$aar_dir/libs" -type f -name '*.jar' -print0 2>/dev/null || true)
  fi
done < "$project/android-dependencies.lock"

mkdir -p "$stage/generated"
"$tools/aapt2" compile --dir "$project/android/src/main/res" -o "$stage/resources-main.zip"
declare -a resource_archives=("$stage/resources-main.zip")
resource_index=0
for res_dir in "$stage"/dependencies/*/res; do
  if [[ -d "$res_dir" ]] && find "$res_dir" -type f -print -quit | grep -q .; then
    archive="$stage/resources-library-$resource_index.zip"
    "$tools/aapt2" compile --dir "$res_dir" -o "$archive"
    resource_archives+=("$archive")
    resource_index=$((resource_index + 1))
  fi
done
merged_manifest="$stage/AndroidManifest.xml"
extra_packages=$(python3 "$project/merge-android-dependencies.py" \
  "$project/android/src/main/AndroidManifest.xml" "$stage/dependencies" "$merged_manifest")
extra_package_args=()
if [[ -n "$extra_packages" ]]; then extra_package_args=(--extra-packages "$extra_packages"); fi
"$tools/aapt2" link -I "$platform" -A "$stage/assets" --java "$stage/generated" \
  "${extra_package_args[@]}" --manifest "$merged_manifest" -o "$stage/base.apk" "${resource_archives[@]}"

mapfile -d '' sources < <(find "$project/android/src/main/java" "$stage/generated" -name '*.java' -print0)
classpath="$platform"
if [[ "${#dependency_jars[@]}" -gt 0 ]]; then
  classpath="$classpath:$(IFS=:; printf '%s' "${dependency_jars[*]}")"
fi
javac --release 8 -encoding UTF-8 -classpath "$classpath" -d "$stage/classes" "${sources[@]}"
mapfile -d '' test_sources < <(find "$project/android/src/test/java" -name '*.java' -print0 2>/dev/null || true)
if [[ "${#test_sources[@]}" -gt 0 ]]; then
  mkdir -p "$stage/test-classes"
  javac --release 8 -encoding UTF-8 -classpath "$classpath:$stage/classes" -d "$stage/test-classes" "${test_sources[@]}"
  java -classpath "$platform:$classpath:$stage/classes:$stage/test-classes" app.fintrack.nativebeta.GoogleAccountFlowTest
  printf 'Passed Android test: GoogleAccountFlowTest\n'
fi
jar --create --file "$stage/classes.jar" -C "$stage/classes" .
"$tools/d8" --min-api 23 --lib "$platform" --output "$stage/dex" "$stage/classes.jar" "${dependency_jars[@]}"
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
manifest_dump=$("$tools/aapt" dump xmltree "$output/FinTrack-Native-Beta-Android.apk" AndroidManifest.xml)
if [[ "$manifest_dump" != *"androidx.credentials.playservices.CredentialProviderMetadataHolder"* || "$manifest_dump" != *"androidx.credentials.playservices.HiddenActivity"* ]]; then
  printf 'Credential Manager AAR manifest components are missing from the APK.\n' >&2
  exit 1
fi
printf 'APK SHA-256: %s\n' "$(sha256sum "$output/FinTrack-Native-Beta-Android.apk" | cut -d ' ' -f 1)"
printf '%s\n' "$output/FinTrack-Native-Beta-Android.apk"
