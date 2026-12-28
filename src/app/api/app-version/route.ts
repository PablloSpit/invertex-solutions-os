import { NextResponse } from "next/server";
/** Versões públicas (sem dado sensível). APK, extensão e desktop consultam
    aqui e mostram pop-up Atualizar. Desktop por enquanto só Windows. */
export async function GET() {
  return NextResponse.json({
    android: {
      versionCode: 11, versionName: "2.9",
      apkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? "https://invertex-solutions-os.vercel.app/downloads/invertex-android.apk",
      notes: "Notificações dentro do aplicativo: ative em Configurações → Notificações, sem precisar do Chrome.",
    },
    extension: { version: "2.4.0", notes: "Bolinha no canto: clicar abre o painelzinho WhatsApp IA na própria página, sem janela. Minimizar/fechar volta a bolinha." },
    desktop: {
      version: "1.4.0",
      notes: "Windows: instalador .exe com a logo InVertex, atalho na Área de Trabalho e Menu Iniciar.",
      downloads: { windows: "/downloads/invertex-windows.exe" },
    },
  }, { headers: { "Cache-Control": "public, max-age=300" } });
}
