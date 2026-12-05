#!/usr/bin/env bash
set -Eeuo pipefail

apk=${1:?Usage: smoke-android.sh /path/to/FinTrack.apk}
package=app.fintrack.android
activity="$package/.MainActivity"
remote_dump=/sdcard/fintrack-smoke.xml

if [[ $(adb shell getprop ro.kernel.qemu | tr -d '\r') != 1 ]]; then
  echo 'Use an isolated Android emulator for the FinTrack smoke test.' >&2
  exit 1
fi

ui_dump=$(mktemp)
airplane_mode=$(adb shell settings get global airplane_mode_on | tr -d '\r')
wifi=$(adb shell settings get global wifi_on | tr -d '\r')
data=$(adb shell settings get global mobile_data | tr -d '\r')

cleanup() {
  local status=$?
  if (( status != 0 )); then
    adb shell dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' || true
    adb logcat -d -t 350 -s AndroidRuntime:E chromium:W RustWebView:W | tail -100 || true
    python3 - "$ui_dump" <<'PYUI' || true
import sys
from xml.etree import ElementTree
for node in ElementTree.parse(sys.argv[1]).iter("node"):
    if node.get("text") or node.get("content-desc"):
        print(node.get("class"), node.get("text"), node.get("content-desc"), node.get("bounds"))
PYUI
  fi
  if [[ $airplane_mode == 1 ]]; then
    adb shell cmd connectivity airplane-mode enable >/dev/null || true
  else
    adb shell cmd connectivity airplane-mode disable >/dev/null || true
  fi
  [[ $wifi != 1 ]] || adb shell svc wifi enable || true
  [[ $data != 1 ]] || adb shell svc data enable || true
  adb shell wm size reset >/dev/null || true
  adb shell rm -f "$remote_dump" >/dev/null || true
  rm -f "$ui_dump"
}
trap cleanup EXIT

find_ui() {
  python3 - "$ui_dump" "$1" "${2:-}" <<'PY'
import re
import sys
from xml.etree import ElementTree

path, pattern, widget = sys.argv[1:]
try:
    tree = ElementTree.parse(path)
except ElementTree.ParseError:
    sys.exit(1)
for node in tree.iter("node"):
    if widget and node.get("class") != widget:
        continue
    if node.get("enabled") == "false" or not any(
        re.search(pattern, node.get(attribute, ""), re.I)
        for attribute in ("text", "content-desc")
    ):
        continue
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.get("bounds", "")))
    if x1 < x2 and y1 < y2:
        print((x1 + x2) // 2, (y1 + y2) // 2)
        break
else:
    sys.exit(1)
PY
}

wait_ui() {
  local stop=$((SECONDS + 65)) point
  while (( SECONDS < stop )); do
    if timeout 12s adb shell uiautomator dump "$remote_dump" >/dev/null 2>&1 &&
      adb exec-out cat "$remote_dump" >"$ui_dump" &&
      point=$(find_ui "$@"); then
      printf '%s\n' "$point"
      return
    fi
    sleep 1
  done
  printf 'Timed out waiting for UI pattern %s.\n' "$1" >&2
  return 1
}

tap() {
  local point x y
  point=$(wait_ui "$@")
  read -r x y <<<"$point"
  adb shell input tap "$x" "$y"
}

current_task() {
  adb shell dumpsys activity activities | tr -d '\r' |
    awk -v activity="$activity" '!found && /topResumedActivity|mResumedActivity/ && index($0, activity) {
      for (i = 1; i <= NF; i++) if ($i ~ /^t[0-9]+/) { sub(/[^a-z0-9]+$/, "", $i); print $i; found = 1; break }
    }'
}

assert_same_activity() {
  [[ $(current_task) == "$task" && $(adb shell pidof -s "$package" | tr -d '\r') == "$pid" ]] || {
    echo 'FinTrack did not stay in the original app activity and process.' >&2
    exit 1
  }
}

start_app() {
  adb shell am start -W -n "$activity"
  wait_ui 'Masuk ke akun web' >/dev/null
}

adb install -r "$apk"
adb shell pm clear "$package" >/dev/null
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard

start_app
wait_ui 'Mode lokal' >/dev/null
task=$(current_task)
pid=$(adb shell pidof -s "$package" | tr -d '\r')
[[ -n $task && -n $pid ]]

echo 'FinTrack launched directly into its bundled Android interface.'
# A wide viewport exposes the profile shortcut directly to UI Automator.
adb shell wm size 2200x1920
tap 'Buka pengaturan'
tap '.' android.widget.EditText
adb shell input keyevent KEYCODE_MOVE_END
adb shell input text '-QASmoke'
if adb shell dumpsys input_method | grep -E 'mInputShown=true|mIsInputViewShown=true' >/dev/null; then
  adb shell input keyevent KEYCODE_BACK
fi
tap 'Simpan perubahan'
tap 'FinTrack, buka dasbor'
wait_ui 'QASmoke' >/dev/null
adb shell wm size reset

tap 'Masuk ke akun web'
wait_ui 'Alamat email|nama@email\.com' >/dev/null
assert_same_activity
echo 'The production login is visible from the existing Android activity.'

adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
for (( attempt = 0; attempt < 20; attempt++ )); do
  if adb shell dumpsys connectivity | grep -E 'Active default network: (none|null|-1)' >/dev/null; then
    break
  fi
  sleep 1
done
if (( attempt == 20 )); then
  echo 'The emulator still has an active default network.' >&2
  exit 1
fi

tap '^Mode lokal$'
wait_ui 'Masuk ke akun web' >/dev/null
wait_ui 'QASmoke' >/dev/null
assert_same_activity
adb shell am force-stop "$package"
start_app
wait_ui 'QASmoke' >/dev/null
echo 'Android returned to its SQLite data in the same activity and reopened it while offline.'
