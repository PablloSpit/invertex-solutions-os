import { NextResponse } from "next/server";
/** Versões públicas (sem dado sensível). APK, extensão e desktop consultam
    aqui e mostram pop-up Atualizar. */
export async function GET() {
  return NextResponse.json({
    android: {
      versionCode: 2, versionName: "2.0",
      apkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? "/downloads/invertex-android.apk",
      notes: "Sistema completo + bolinha WhatsApp IA sobre outros apps.",
    },
    extension: { version: "2.0.0", notes: "Só WhatsApp IA: ícone flutuante, painel de conversas e Alt+W." },
    desktop: {
      version: "1.0.0",
      notes: "Sistema completo no computador + bolinha WhatsApp IA sobre os programas.",
      downloads: {
        windows: "/downloads/invertex-windows.exe",
        mac: "/downloads/invertex-mac.dmg",
        linux: "/downloads/invertex-linux.AppImage",
      },
    },
  }, { headers: { "Cache-Control": "public, max-age=300" } });
}
