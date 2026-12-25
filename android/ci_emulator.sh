#!/usr/bin/env bash
# On a GitHub runner: check a signed APK with the SDK's own tools, then boot an emulator and run emulator_test.py on it.
#   android/ci_emulator.sh <signed.apk> <api> <google_apis|default> <results-dir> [--old-webview]
set -euo pipefail
apk=$1 api=$2 image=$3 out=$4; shift 4
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
mkdir -p "$out/screens"
bt=$ANDROID_HOME/build-tools/$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -printf '%f\n' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1)

"$bt/apksigner" verify --verbose --print-certs "$apk" | tee "$out/apksigner.txt"
grep -q 'v2 scheme (APK Signature Scheme v2): true' "$out/apksigner.txt"
grep -q 'v3 scheme (APK Signature Scheme v3): true' "$out/apksigner.txt"
"$bt/zipalign" -c -p 4 "$apk"
"$bt/aapt2" dump badging "$apk" | tee "$out/badging.txt"
grep -q "^package: name='io.github.nardom6.tallypot'" "$out/badging.txt"
if grep -q "android.permission.INTERNET'" "$out/badging.txt"; then echo "The app asks for internet access" >&2; exit 1; fi

echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules >/dev/null
sudo udevadm control --reload-rules; sudo udevadm trigger --name-match=kvm; sleep 1
[ -w /dev/kvm ] || { echo "This runner has no KVM" >&2; exit 1; }

bin=$ANDROID_HOME/cmdline-tools/latest/bin
pkg="system-images;android-$api;$image;x86_64"
"$bin/sdkmanager" --install platform-tools emulator "$pkg" </dev/null >"$out/sdkmanager.txt" 2>&1 || { tail -n 20 "$out/sdkmanager.txt"; exit 1; }
export ANDROID_AVD_HOME=${RUNNER_TEMP:-/tmp}/avd PATH="$ANDROID_HOME/platform-tools:$PATH"
mkdir -p "$ANDROID_AVD_HOME"
"$bin/avdmanager" create avd -n test -k "$pkg" -d pixel_6 --force </dev/null

# Keep the phone's clock near the middle of the day, so midnight (and a new week) can't fall inside the test.
off=$(( 10#$(date -u +%H) - 10 )); [ $off -le 12 ] || off=12
if [ $off -ge 0 ]; then zone=Etc/GMT+$off; else zone=Etc/GMT$off; fi

"$ANDROID_HOME/emulator/emulator" -avd test -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -gpu swiftshader_indirect \
  -memory 4096 -cores 4 -timezone "$zone" >"$out/emulator.txt" 2>&1 &
emu=$!
finish() {
  adb logcat -d -v threadtime >"$out/logcat.txt" 2>/dev/null || true
  adb emu kill >/dev/null 2>&1 || true
  kill "$emu" 2>/dev/null || true
}
trap finish EXIT
for ((i = 0; i < 300; i++)); do
  kill -0 "$emu" 2>/dev/null || { echo "The emulator stopped" >&2; tail -n 30 "$out/emulator.txt"; exit 1; }
  [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break
  sleep 2
done
[ "$i" -lt 300 ] || { echo "The emulator did not start in time" >&2; tail -n 30 "$out/emulator.txt"; exit 1; }
# Just after the first start, Google Play services updates and restarts itself, and Android then closes every app that shows
# web pages, because they borrow fonts from it. Wait until it has kept running for a minute and a half.
sleep 20; was=""; same=0
for ((i = 0; i < 40 && same < 9; i++)); do
  now=$(adb shell pidof com.google.android.gms.persistent 2>/dev/null | tr -d '\r' || true)
  if [ "$now" = "$was" ]; then same=$((same + 1)); else same=0; was=$now; fi
  sleep 10
done
echo "Play services settled after $((i * 10 + 20))s"
adb shell date
python3 "$here/emulator_test.py" "$apk" --out "$out/screens" "$@"
