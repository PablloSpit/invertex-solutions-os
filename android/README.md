# APK Android InVertex

Código-fonte do aplicativo Android (WebView do sistema + bolinha
WhatsApp IA + notificações nativas por busca periódica dos avisos da
central, sem Firebase).

Build sem Gradle (JDK 17 + Android SDK 34 em `$ANDROID_HOME`):

```bash
export JAVA_HOME=~/jdk17 ANDROID_HOME=~/android-sdk
export PATH="$JAVA_HOME/bin:$PATH"
bash build.sh
```

Gera `invertex-android.apk` assinado com a keystore de debug local
(nunca commitar keystore nem APK). O binário distribuído vai em
`src/lib/downloads/invertex-android.apk.b64` e a versão pública em
`src/app/api/app-version/route.ts` — os três sobem juntos.
