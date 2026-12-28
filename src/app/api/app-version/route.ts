import { NextResponse } from "next/server";
/** Versões públicas (sem dado sensível). APK, extensão e desktop consultam
    aqui e mostram pop-up Atualizar. Desktop por enquanto só Windows. */
export async function GET() {
  return NextResponse.json({
    android: {
      versionCode: 10, versionName: "2.8",
      apkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? "https://invertex-solutions-os.vercel.app/downloads/invertex-android.apk",
      notes: "Lotes 4, 5 e 6: menu, mapas, gráficos e caixas Adicionar em todas as abas. App sempre abre no Dashboard.",
    },
    extension: { version: "2.3.0", notes: "Ícone com a logo InVertex. Minimizar fecha o painel e volta a bolinha do WhatsApp." },
    desktop: {
      version: "1.4.0",
      notes: "Windows: instalador .exe com a logo InVertex, atalho na Área de Trabalho e Menu Iniciar.",
      downloads: { windows: "/downloads/invertex-windows.exe" },
    },
  }, { headers: { "Cache-Control": "public, max-age=300" } });
}
