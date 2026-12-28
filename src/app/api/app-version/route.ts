import { NextResponse } from "next/server";
/** Versões públicas (sem dado sensível). APK, extensão e desktop consultam
    aqui e mostram pop-up Atualizar. Desktop por enquanto só Windows. */
export async function GET() {
  return NextResponse.json({
    android: {
      versionCode: 5, versionName: "2.3",
      apkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? "https://invertex-solutions-os.vercel.app/downloads/invertex-android.apk",
      notes: "Abre direto no sistema, sem tela intermediária. Bolinha vira interruptor na aba WhatsApp Auto.",
    },
    extension: { version: "2.0.0", notes: "Só WhatsApp IA: ícone flutuante, painel de conversas e Alt+W." },
    desktop: {
      version: "1.1.0",
      notes: "Windows: sistema completo + bolinha WhatsApp IA sobre os programas.",
      downloads: { windows: "/downloads/invertex-windows.exe" },
    },
  }, { headers: { "Cache-Control": "public, max-age=300" } });
}
