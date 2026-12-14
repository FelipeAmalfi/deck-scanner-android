#!/bin/bash
set -euo pipefail
tmp=${1:?Temp workspace required}
sdk=${ANDROID_HOME:?}
export PATH="$sdk/platform-tools:$sdk/emulator:$sdk/cmdline-tools/latest/bin:$PATH"
export ANDROID_AVD_HOME="$tmp/avd"
mkdir -p "$ANDROID_AVD_HOME"
printf 'no\n' | avdmanager create avd --name ManaCI --package 'system-images;android-35;google_apis;x86_64' --device pixel_2 --force
emulator -help-camera-back | grep -q videofile
adb start-server
emulator -avd ManaCI -accel on -no-window -no-audio -no-snapshot -no-boot-anim -gpu software -camera-front none -camera-back "videofile:$tmp/camera.mp4" >"$tmp/emulator.log" 2>&1 &
pid=$!
cleanup() {
  status=$?
  trap - EXIT
  if (( status != 0 )); then
    tail -60 "$tmp/emulator.log" || true
    timeout 12 adb logcat -d -t 300 -s ManaCV:V AndroidRuntime:E CameraClient:D chromium:I || true
  fi
  kill "$pid" 2>/dev/null || true
  exit "$status"
}
trap cleanup EXIT
for _ in {1..65}; do
  kill -0 "$pid"
  if [[ $(timeout 4 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true) == 1 ]]; then break; fi
  sleep 2
done
[[ $(timeout 8 adb shell getprop sys.boot_completed | tr -d '\r') == 1 ]]
adb shell input keyevent 82
adb install -g "$tmp/mana.apk"
# Keep the scan local and exercise offline review. adb stays connected over emulator transport.
adb shell svc wifi disable
adb shell svc data disable
app=br.app.manascanner.visiondiagnostic
adb logcat -c
adb shell am start -W -n "$app/br.app.manascanner.Main"

ui() {
  adb shell uiautomator dump /sdcard/mana-view.xml >/dev/null 2>&1 || return 1
  adb exec-out cat /sdcard/mana-view.xml >"$tmp/view.xml"
}
tap() {
  local xy
  for _ in {1..8}; do
    if ui; then
      xy=$(python3 - "$tmp/view.xml" "$1" <<'PY'
import re,sys,unicodedata,xml.etree.ElementTree as ET
norm=lambda s: unicodedata.normalize("NFKC",s).casefold()
for n in ET.parse(sys.argv[1]).iter("node"):
    if norm(sys.argv[2]) in norm(n.get("text","")):
        a,b,c,d=map(int,re.findall(r"\d+",n.get("bounds","")))
        print((a+c)//2,(b+d)//2)
        break
PY
)
      if [[ -n $xy ]]; then adb shell input tap $xy; return; fi
    fi
    sleep 1
  done
  echo "Could not find: $1" >&2
  return 1
}
camera_log(){ adb logcat -d -s ManaCV:V; }
wait_log(){
  local pattern=$1 seconds=$2 start=$SECONDS
  until camera_log | grep -F "$pattern" >/dev/null; do
    if (( SECONDS-start>=seconds )); then echo "Missing: $pattern"; return 1; fi
    sleep 1
  done
}
tap '+ Adicionar'
tap 'Escanear ao vivo'
wait_log 'Camera preview started' 8
wait_log 'Buscando a carta.' 8
if camera_log | grep -F 'Carta reconhecida · ' >/dev/null; then echo 'Blank produced a recognition'; exit 1; fi
wait_log 'Carta reconhecida · 1 na sessão' 35
sleep 6
if camera_log | grep -F 'Carta reconhecida · 2 na sessão' >/dev/null; then echo 'Duplicate during hold'; exit 1; fi
wait_log 'Carta reconhecida · 2 na sessão' 32
sleep 6
[[ $(camera_log | grep -Fc 'Carta reconhecida · ') == 2 ]]
tap 'Revisar'
ui
grep -qF 'Carta 1 reconhecida' "$tmp/view.xml"
grep -qF 'Carta 2 reconhecida' "$tmp/view.xml"
echo 'PASS: Android virtual camera, blank frame, two distinct reads, no duplicates, offline review.'
