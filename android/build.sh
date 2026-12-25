#!/usr/bin/env bash
# Build the unsigned Tallypot APK with the plain Android SDK tools (no Gradle).
#   android/build.sh <web-dir> <out-dir> <versionCode> <versionName>
# <web-dir> is the folder holding index.html. Only the app's own files are packed from it.
set -euo pipefail
trap 'echo "build.sh: failed at line $LINENO" >&2' ERR
die() { echo "build.sh: $*" >&2; exit 1; }

[ $# -eq 4 ] || die "usage: build.sh <web-dir> <out-dir> <versionCode> <versionName>"
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
web=$(cd "$1" && pwd)
mkdir -p "$2"; out=$(cd "$2" && pwd)
code=$3 name=$4 min=26 target=35
[[ $code =~ ^[1-9][0-9]{0,8}$ ]] || die "versionCode must be a whole number above 0"
[[ $name =~ ^[0-9A-Za-z._-]+$ ]] || die "versionName may only hold letters, digits, dots and dashes"

sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}
[ -d "$sdk" ] || die "ANDROID_HOME is not set to an Android SDK"
jar=$sdk/platforms/android-$target/android.jar
[ -f "$jar" ] || die "platform android-$target is not installed"
# The newest release build-tools from 35 up (preview versions have a dash in the name).
tools=$(find "$sdk/build-tools" -mindepth 1 -maxdepth 1 -printf '%f\n' | { grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' || true; } | sort -V | tail -n 1)
[ -n "$tools" ] && [ "${tools%%.*}" -ge "$target" ] || die "build-tools $target or newer is not installed"
bt=$sdk/build-tools/$tools
for t in aapt2 d8 zipalign; do [ -x "$bt/$t" ] || die "$t is missing from build-tools $tools"; done
for t in javac zip unzip; do command -v "$t" >/dev/null || die "$t is not installed"; done
echo "build-tools $tools, $(javac -version 2>&1)"

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
export TZ=UTC
www=$work/assets/www; mkdir -p "$www" "$work/gen" "$work/classes" "$work/dex"
for i in index.html js css data fonts icons sw.js manifest.webmanifest; do
  [ -e "$web/$i" ] || die "$web has no $i"
  cp -R "$web/$i" "$www/"
done

"$bt/aapt2" compile --dir "$here/res" -o "$work/res.zip"
# Already-compressed files are stored as they are, so they open faster and are not squeezed twice.
"$bt/aapt2" link -o "$work/app.apk" -I "$jar" --manifest "$here/AndroidManifest.xml" \
  --min-sdk-version $min --target-sdk-version $target --version-code "$code" --version-name "$name" --replace-version \
  -A "$work/assets" -0 woff2 -0 png --java "$work/gen" "$work/res.zip"

mapfile -d '' src < <(find "$here/java" "$work/gen" -name '*.java' -print0 | sort -z)
[ "${#src[@]}" -gt 0 ] || die "no Java sources"
stubs=$bt/core-lambda-stubs.jar
[ -f "$stubs" ] || die "core-lambda-stubs.jar is missing from build-tools $tools"
javac -source 8 -target 8 -encoding UTF-8 -g -Xlint:all,-options,-deprecation -bootclasspath "$jar:$stubs" -d "$work/classes" "${src[@]}"
mapfile -d '' cls < <(find "$work/classes" -name '*.class' -print0 | sort -z)
"$bt/d8" --release --min-api $min --lib "$jar" --output "$work/dex" "${cls[@]}"
touch -d '2020-01-01 00:00:00' "$work/dex/classes.dex"
(cd "$work/dex" && zip -q -X "$work/app.apk" classes.dex)

apk=$out/tallypot-unsigned.apk
rm -f "$apk"
"$bt/zipalign" -f -p 4 "$work/app.apk" "$apk"    # no native code, so 4 bytes is all that is needed
"$bt/zipalign" -c -p 4 "$apk"

# Every web file is in the APK, byte for byte, and nothing else is.
mkdir "$work/check"; unzip -q "$apk" -d "$work/check"
diff -r "$www" "$work/check/assets/www"
"$bt/aapt2" dump badging "$apk" > "$work/badging"
grep -q "^package: name='io.github.nardom6.tallypot' versionCode='$code' versionName='$name'" "$work/badging" || die "wrong package or version: $(head -n 1 "$work/badging")"
grep -Eq "^(sdkVersion|minSdkVersion):'$min'" "$work/badging" || die "wrong minimum Android version"
grep -q "^targetSdkVersion:'$target'" "$work/badging" || die "wrong target Android version"
if grep -q "android.permission.INTERNET'" "$work/badging"; then die "the app must not ask for internet access"; fi
if grep -q '^application-debuggable' "$work/badging"; then die "the app must not be debuggable"; fi
echo "Built $apk ($(stat -c %s "$apk") bytes), version $name ($code)"
