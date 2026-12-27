import { NextResponse } from "next/server";
/** Versao publica do app Android e da extensao (sem dado sensivel).
    APK/extensao consultam aqui e mostram pop-up Atualizar. */
export async function GET() {
  return NextResponse.json({
    android: {
      versionCode: 2, versionName: "2.0",
      apkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? "/downloads/invertex-android.apk",
      notes: "Sistema completo + bolinha WhatsApp IA sobre outros apps.",
    },
    extension: { version: "2.0.0", notes: "Painel WhatsApp IA, selo aguardando e Alt+W." },
  }, { headers: { "Cache-Control": "public, max-age=300" } });
}
