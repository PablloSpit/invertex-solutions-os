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
