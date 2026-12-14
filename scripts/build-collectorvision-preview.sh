#!/bin/bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
out=${1:-"$repo/Mana-CollectorVision-Preview.apk"}
[[ "$out" == /* ]] || out="$PWD/$out"
: "${CV_DIR:?Prepare the CollectorVision dependencies first}"
CV_DIR="$(cd "$CV_DIR" && pwd)"
export CV_DIR
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
cp -a "$repo"/{AndroidManifest.xml,assets,build.sh,cv_android,res,src} "$scratch/"
cd "$scratch"
sed -i -e 's/package="br.app.manascanner"/package="br.app.manascanner.visionpreview"/' \
 -e 's/android:name="\.Main"/android:name="br.app.manascanner.Main"/' \
 -e 's/android:name="\.Photo"/android:name="br.app.manascanner.Photo"/' \
 -e 's/br.app.manascanner.photo/br.app.manascanner.visionpreview.photo/' \
 -e 's/android:label="Mana"/android:label="Mana CollectorVision"/' AndroidManifest.xml
sed -i 's/br.app.manascanner.photo\/name.jpg/br.app.manascanner.visionpreview.photo\/name.jpg/' src/Photo.java
./build.sh
cp Mana.apk "$out"
