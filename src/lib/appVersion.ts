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
 * Versionamento (Pabllo, 29/12/2026): voltou ao antigo, sem 1.0.
 * Atual: 2.17/versionCode 19. Próxima versão: 2.18/versionCode 20,
 * sempre uma acima da última, só anunciada com o binário no download.
 *
 * Ao subir APK novo: atualizar manifesto, partes do binário E este
 * arquivo (versão + hash) no mesmo commit/PR. Ver docs/PADRAO-VERSAO-APK.md.
 */
export const ANDROID_APP_VERSION = {
  versionCode: 19,
  officialVersionName: "2.17",
  apkVersionName: "2.17",
  apkSha256: "405656bc2d46ebfa74dccd2912a296dee1d32ac482382b33ec1a44fcacf0f72c",
  notes: "Notificacao de versao nova com Instalar agora e instalacao corrigida.",
} as const;
