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
    extension: { version: "2.2.0", notes: "Lotes 4, 5 e 6 no sistema. Caixinha do WhatsApp IA com QR ou código." },
    desktop: {
      version: "1.3.0",
      notes: "Windows: lotes 4, 5 e 6 no sistema. Bolinha abre só a caixinha do WhatsApp IA.",
      downloads: { windows: "/downloads/invertex-windows.exe" },
    },
  }, { headers: { "Cache-Control": "public, max-age=300" } });
}
