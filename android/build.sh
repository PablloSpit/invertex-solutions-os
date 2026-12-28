#!/usr/bin/env bash
# Compila o APK sem Gradle: aapt2 + javac + d8 + zipalign + apksigner.
# Requer JDK 17 e Android SDK (platforms;android-34, build-tools;34.0.0)
# em $ANDROID_HOME (padrao ~/android-sdk).
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$HOME/android-sdk}"
BT="$SDK/build-tools/34.0.0"
JAR="$SDK/platforms/android-34/android.jar"
OUT=build
rm -rf "$OUT"
mkdir -p "$OUT/res" "$OUT/gen" "$OUT/classes" "$OUT/dex"

"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/unsigned.apk" -I "$JAR" \
  --manifest AndroidManifest.xml --java "$OUT/gen" "$OUT/res.zip"

find src "$OUT/gen" -name '*.java' > "$OUT/sources.txt"
CP="$JAR"
# Firebase opcional: com as bibliotecas em fcm-libs/, compila o
# serviço FCM junto; sem elas, vale a busca periódica nativa.
if [ -d fcm-libs ]; then
  find src-fcm -name '*.java' >> "$OUT/sources.txt"
  for lib in fcm-libs/*.jar fcm-libs/*.aar; do
    [ -e "$lib" ] && CP="$CP:$lib"
  done
fi
javac -encoding UTF-8 -source 8 -target 8 -cp "$CP" \
  -d "$OUT/classes" @"$OUT/sources.txt"

"$BT/d8" --lib "$JAR" --output "$OUT/dex" \
  $(find "$OUT/classes" -name '*.class')

cp "$OUT/unsigned.apk" "$OUT/with-dex.apk"
(cd "$OUT/dex" && zip -q ../with-dex.apk classes.dex)
"$BT/zipalign" -f 4 "$OUT/with-dex.apk" "$OUT/aligned.apk"

if [ ! -f debug.keystore ]; then
  keytool -genkeypair -keystore debug.keystore -storepass android \
    -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 \
    -validity 10000 -dname "CN=InVertex Debug,O=InVertex,C=BR"
fi
"$BT/apksigner" sign --ks debug.keystore --ks-pass pass:android \
  --key-pass pass:android --out invertex-android.apk \
  "$OUT/aligned.apk"
"$BT/apksigner" verify invertex-android.apk
echo "APK pronto: $(pwd)/invertex-android.apk"
