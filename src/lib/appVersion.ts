/** FONTE ÚNICA DE VERDADE da versão do APK Android servido no download.
 *
 * Padrão permanente (Pabllo, 28/12/2026): nunca loop de atualização.
 * A versão anunciada em /api/app-version (pop-up Atualizar) só pode ser
 * a versão do binário realmente servido em /downloads/invertex-android.apk.
 *
 * Trava estrutural: tests/app-version-trava.test.mjs falha se
 *  1. android/AndroidManifest.xml divergir daqui;
 *  2. o SHA-256 do APK montado das partes em src/lib/downloads/
 *     divergir de apkSha256 (trocar o binário sem atualizar aqui quebra);
 *  3. a rota /api/app-version voltar a anunciar versão hardcoded.
 *
 * Versão oficial atual (Pabllo, 29/12/2026): 1.0, com as alterações
 * atuais, servindo o mesmo APK (versionCode/hash inalterados, sem loop).
 * Rodapé do menu e /api/app-version mostram 1.0.
 *
 * Ao subir APK novo: atualizar manifesto, partes do binário E este
 * arquivo (versão + hash) no mesmo commit/PR. Ver docs/PADRAO-VERSAO-APK.md.
 */
export const ANDROID_APP_VERSION = {
  versionCode: 17,
  officialVersionName: "1.0",
  apkVersionName: "2.15",
  apkSha256: "941e38f2ae795d5462fb2a7528c18f147d47b9943a0ea0fa924dd17850833f96",
  notes: "Abertura sem tela branca, IN mais lento, recentes e botoes corrigidos.",
} as const;
