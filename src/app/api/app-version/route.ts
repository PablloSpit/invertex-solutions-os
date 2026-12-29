import { NextResponse } from "next/server";
import { ANDROID_APP_VERSION } from "@/lib/appVersion";
/** Versão pública do aplicativo Android (sem dado sensível). O APK
    consulta aqui e mostra pop-up Atualizar. iOS instala pelo Safari
    (Adicionar à Tela de Início), sem versão própria.
    A versão vem só de src/lib/appVersion.ts (fonte única, travada por
    teste contra manifesto e hash do binário): nunca anunciar versão
    diferente da servida no download. Ver docs/PADRAO-VERSAO-APK.md. */
export async function GET() {
  return NextResponse.json({
    android: {
      versionCode: ANDROID_APP_VERSION.versionCode,
      versionName: ANDROID_APP_VERSION.officialVersionName,
      apkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? "https://invertex-solutions-os.vercel.app/downloads/invertex-android.apk",
      notes: ANDROID_APP_VERSION.notes,
    },
  }, { headers: { "Cache-Control": "public, max-age=60" } });
}
