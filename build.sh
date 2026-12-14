#!/bin/bash
set -euo pipefail
sdk=${ANDROID_HOME:?}
b="$sdk/build-tools/35.0.0"
jar="$sdk/platforms/android-35/android.jar"
work=$(mktemp -d)
mkdir "$work/classes"
"$b/aapt2" compile --dir res -o "$work/res.zip"
"$b/aapt2" link -I "$jar" --manifest AndroidManifest.xml -A assets -o "$work/app.apk" "$work/res.zip"
if [[ -n "${ECJ:-}" ]]; then
 java -jar "$ECJ" -8 -proc:none -classpath "$jar" -d "$work/classes" src/*.java
else
 javac -source 8 -target 8 -classpath "$jar" -d "$work/classes" src/*.java
fi
"$b/d8" --min-api 26 --lib "$jar" --output "$work" "$work"/classes/br/app/manascanner/*.class
(cd "$work"; zip -q app.apk classes.dex)
"$b/zipalign" -f 4 "$work/app.apk" "$work/aligned.apk"
key=${MANA_KEY:-"$HOME/.mana-debug.jks"}
if [[ ! -f "$key" ]]; then
 keytool -genkeypair -keystore "$key" -alias mana -storepass android -keypass android -keyalg RSA -validity 8000 -dname CN=Mana
fi
"$b/apksigner" sign --ks "$key" --ks-pass pass:android --out Mana.apk "$work/aligned.apk"
"$b/apksigner" verify --verbose Mana.apk
