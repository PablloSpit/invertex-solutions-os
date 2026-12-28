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

## Firebase (FCM) — opcional, com a configuração do projeto

Sem Firebase, o APK recebe os avisos pela busca periódica nativa
(`NotificationPollReceiver`, ~2 min). Com o projeto Firebase criado:

1. No Firebase Console, adicione o app Android
   `br.com.invertex.whatsapp` e baixe o `google-services.json`.
2. Coloque as bibliotecas do Firebase Messaging em `android/fcm-libs/`
   (AARs/JARs) e os valores do `google-services.json` em
   `android/res/values/google-services.xml`
   (`google_app_id`, `gcm_defaultSenderId`, `project_id`,
   `google_api_key`).
3. Declare o serviço no `AndroidManifest.xml`:
   `InVertexMessagingService` com o intent-filter
   `com.google.firebase.MESSAGING_EVENT`.
4. `build.sh` compila `android/src-fcm/` junto quando `fcm-libs/`
   existe. A credencial privada (conta de serviço) nunca vai no APK:
   ela fica só nas variáveis da Vercel.

## APK 2.10 — FCM compilado (28/12/2026)

`google-services.json` do projeto `invertex-solutions` (app
`br.com.invertex.whatsapp`) integrado: valores em
`res/values/google-services.xml`, serviço `InVertexMessagingService`
declarado no manifesto e token buscado ao ativar avisos
(`PanelActivity.getFcmToken`). Build Gradle em `build.gradle`/
`settings.gradle` (firebase-bom + firebase-messaging, plugin
google-services); assinatura com a mesma chave da 2.9 via
`-PkeystoreFile=<caminho fora do repo>`. A credencial privada do
Firebase continua só na Vercel (`FIREBASE_SERVICE_ACCOUNT_JSON`),
nunca no APK/repo.
