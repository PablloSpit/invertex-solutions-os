import { NextResponse } from "next/server";
/** Versões públicas (sem dado sensível). APK, extensão e desktop consultam
    aqui e mostram pop-up Atualizar. Desktop por enquanto só Windows. */
export async function GET() {
  return NextResponse.json({
    android: {
      versionCode: 9, versionName: "2.7",
      apkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? "https://invertex-solutions-os.vercel.app/downloads/invertex-android.apk",
      notes: "App sempre abre no Dashboard. Bolinha abre painel isolado estilo WhatsApp, só conversas.",
    },
    extension: { version: "2.1.0", notes: "Caixinha do WhatsApp IA com QR ou código quando desconectado." },
    desktop: {
      version: "1.2.0",
      notes: "Windows: bolinha abre só a caixinha do WhatsApp IA, com QR ou código.",
      downloads: { windows: "/downloads/invertex-windows.exe" },
    },
  }, { headers: { "Cache-Control": "public, max-age=300" } });
}
