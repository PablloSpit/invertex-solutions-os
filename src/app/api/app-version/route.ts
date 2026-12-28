import { NextResponse } from "next/server";
/** Versões públicas (sem dado sensível). APK, extensão e desktop consultam
    aqui e mostram pop-up Atualizar. Desktop por enquanto só Windows. */
export async function GET() {
  return NextResponse.json({
    android: {
      versionCode: 4, versionName: "2.2",
      apkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? "https://invertex-solutions-os.vercel.app/downloads/invertex-android.apk",
      notes: "Ícone corrigido, atualização dentro do app, notificações nativas e abertura com a logo.",
    },
    extension: { version: "2.0.0", notes: "Só WhatsApp IA: ícone flutuante, painel de conversas e Alt+W." },
    desktop: {
      version: "1.1.0",
      notes: "Windows: sistema completo + bolinha WhatsApp IA sobre os programas.",
      downloads: { windows: "/downloads/invertex-windows.exe" },
    },
  }, { headers: { "Cache-Control": "public, max-age=300" } });
}
