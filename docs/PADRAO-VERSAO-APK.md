# Padrão permanente — versão do APK sem loop de atualização

Definido pelo Pabllo em 28/12/2026, depois do loop do pop-up Atualizar
(anunciava 2.12, download servia 2.11, o app baixava e o pop-up voltava).

## Regra

A versão anunciada em `/api/app-version` só pode ser a versão do binário
realmente servido em `/downloads/invertex-android.apk`. Nunca anunciar
versão maior que a do download: isso repete o download anterior em loop.

## Trava estrutural

- Fonte única: `src/lib/appVersion.ts` (`ANDROID_APP_VERSION`).
- A rota `/api/app-version` lê só daí, sem versão hardcoded.
- `tests/app-version-trava.test.mjs` falha se:
  1. `android/AndroidManifest.xml` divergir da fonte única;
  2. o SHA-256 do APK montado das partes em `src/lib/downloads/`
     divergir do hash registrado (binário trocado sem atualizar a fonte);
  3. a rota voltar a anunciar versão hardcoded.

## Ao subir APK novo

No mesmo commit/PR: manifesto Android, partes do binário em
`src/lib/downloads/` e `src/lib/appVersion.ts` (versão + SHA-256).
Publicar e conferir em produção: `/api/app-version` igual à versão do
download e download respondendo 200, antes de avisar para atualizar.
Se o deploy completo travar (limite do plano), não anunciar a versão
nova enquanto o download servir a anterior.

## Rollback 2.12 -> 2.11 (28/12/2026, 23:55)
APK 2.12 instalado nao abria. Rollback: download e anuncio voltam ao
binario 2.11 (versionCode 13, SHA b69cd00a...), mantendo no servidor
FCM so-dados e grupos. Quem instalou 2.12 precisa desinstalar antes
de instalar 2.11 (Android nao aceita downgrade por cima).
Causa provavel do crash: build manual com libs Firebase/AndroidX
completas duplicadas (dex 9,7 MB + classes2, ~2x o 2.11) e
resources.arsc truncado (70 KB contra 161 KB do 2.11), manifesto
menor apesar de mais componentes. Nao reanunciar 2.12+ sem binario
validado abrindo (emulador/aparelho) e estrutura conferida.

## APK 2.13 (29/12/2026)
Binario 2.13/versionCode 15 = mesmo codigo e recursos do 2.11
comprovado abrindo (classes.dex e resources.arsc identicos, byte a
byte; unica diferenca no pacote e versionCode/versionName no
manifesto), mesma chave de assinatura. Instala por cima do 2.12
quebrado e do 2.11, sem desinstalar. SHA d2ff093f...

## Versão oficial 1.0 e manifest (29/12/2026)
Versão oficial atual: **1.0** (rodapé do menu e `/api/app-version`),
com as alterações atuais e o mesmo APK servido (versionCode 17,
hash inalterado): anunciar 1.0 não gera loop de download.
Padrão permanente: em toda publicação/app, conferir o arquivo de
instalação `public/manifest.webmanifest` (válido, ícones existentes,
público sem login, ligado no layout) e o service worker resiliente.
Trava: `tests/manifest-instalacao.test.mjs`.

## APK 2.18 (29/12/2026) — Play Protect "aplicativo nocivo"
2.16/2.17 nao instalavam no aparelho do Pabllo nem com "instalar
assim mesmo", mesmo desinstalando a anterior. Permissoes, package,
min/target e certificado eram identicos as versoes que instalavam;
assinatura v2+v3 valida. Causa: padrao dropper — permissao
REQUEST_INSTALL_PACKAGES + codigo que baixa o APK e abre o
instalador (DownloadManager + ACTION_VIEW package-archive), somado
a SYSTEM_ALERT_WINDOW/boot/FGS e certificado debug fora da Play.
Correcao 2.18/versionCode 20: permissao removida do manifesto e
UpdateChecker abre o download oficial no navegador (app nao baixa
nem instala APK). Mesma chave, v2+v3. Nao reintroduzir
REQUEST_INSTALL_PACKAGES nem instalador interno.

## APK 2.20 (30/12/2026)
2.20/versionCode 22, mesma chave, assinatura v2+v3, sem
REQUEST_INSTALL_PACKAGES. Binario derivado do 2.19 comprovado,
somente versao do manifesto alterada; sistema web atual (base de
integracoes) carrega no WebView. SHA 318e5cdb... Anunciar somente
com download servindo este binario (trava anti-loop).

## APK 2.21 (30/12/2026)
2.21/versionCode 23, mesma chave, assinatura v2+v3, sem
REQUEST_INSTALL_PACKAGES. Permissoes declaradas e pedidas so no
uso: RECORD_AUDIO, CAMERA, READ_MEDIA_IMAGES/VIDEO/AUDIO,
READ_EXTERNAL_STORAGE (maxSdk 32), ACCESS_FINE/COARSE_LOCATION,
READ/WRITE_CALENDAR. WebView trata onPermissionRequest
(microfone/camera), geolocalizacao e seletor de arquivo
(galeria/arquivos). Binario derivado do 2.20 comprovado (Firebase
preservado), trocando PanelActivity e manifesto. SHA 56b2fc86...
Anunciar somente com download servindo este binario (anti-loop).

## APK 2.22 (30/12/2026)
2.22/versionCode 24, mesma chave, assinatura v2+v3, sem
REQUEST_INSTALL_PACKAGES. Correcao da gravacao de audio: adicionada
MODIFY_AUDIO_SETTINGS (sem ela o WebView recusava getUserMedia mesmo
com RECORD_AUDIO liberado). Binario derivado do 2.21 comprovado
(Firebase preservado), manifesto e UA atualizados. SHA dee02130...
Anunciar somente com download servindo este binario (anti-loop).
