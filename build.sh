#!/bin/bash
set -euo pipefail
sdk=${ANDROID_HOME:?}
b="$sdk/build-tools/35.0.0"
jar="$sdk/platforms/android-35/android.jar"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/classes"
sources=(src/*.java)
d8_deps=()
cp="$jar"
assetdir=assets
if [[ -n "${CV_DIR:-}" ]]; then
 # An explicit opt-in. The default APK contains no CollectorVision assets.
 CV_DIR="$(cd "$CV_DIR" && pwd)"
 mkdir -p "$work/assets/cv" "$work/native"
 cp -a assets/. "$work/assets/"
 cp "$CV_DIR"/{detector.onnx,milo.onnx,embeddings.bin,cards.json,oracle.json,LICENSE,ONNX-LICENSE,ONNX-NOTICES} "$work/assets/cv/"
 assetdir="$work/assets"
 unzip -qp "$CV_DIR/onnx.aar" classes.jar > "$work/ort.jar"
 cp="$cp:$work/ort.jar"
 d8_deps+=("$work/ort.jar")
 sources=()
 for path in src/*.java; do
  [[ "$path" == "src/CollectorEngine.java" ]] || sources+=("$path")
 done
 sources+=(cv_android/CollectorEngine.java)
 (cd "$work/native"; unzip -q "$CV_DIR/onnx.aar" 'jni/arm64-v8a/*' 'jni/x86_64/*'; mv jni lib)
fi
"$b/aapt2" compile --dir res -o "$work/res.zip"
"$b/aapt2" link -I "$jar" --manifest AndroidManifest.xml -A "$assetdir" -o "$work/app.apk" "$work/res.zip"
if [[ -n "${ECJ:-}" ]]; then
 java -jar "$ECJ" -8 -proc:none -classpath "$cp" -d "$work/classes" "${sources[@]}"
else
 javac -source 8 -target 8 -classpath "$cp" -d "$work/classes" "${sources[@]}"
fi
"$b/d8" --min-api 26 --lib "$jar" --output "$work" "$work"/classes/br/app/manascanner/*.class "${d8_deps[@]}"
(cd "$work"; zip -q app.apk classes*.dex)
if [[ -n "${CV_DIR:-}" ]]; then (cd "$work/native"; zip -qr -0 ../app.apk lib); fi
"$b/zipalign" -P 16 -f 4 "$work/app.apk" "$work/aligned.apk"
key=${MANA_KEY:-"$HOME/.mana-debug.jks"}
if [[ ! -f "$key" ]]; then
 keytool -genkeypair -keystore "$key" -alias mana -storepass android -keypass android -keyalg RSA -validity 8000 -dname CN=Mana
fi
"$b/apksigner" sign --ks "$key" --ks-pass pass:android --out Mana.apk "$work/aligned.apk"
"$b/apksigner" verify --verbose Mana.apk
