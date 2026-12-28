import { NextResponse } from "next/server";
/** Versão pública do aplicativo Android (sem dado sensível). O APK
    consulta aqui e mostra pop-up Atualizar. iOS instala pelo Safari
    (Adicionar à Tela de Início), sem versão própria. */
export async function GET() {
  return NextResponse.json({
    android: {
      versionCode: 12, versionName: "2.10",
      apkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? "https://invertex-solutions-os.vercel.app/downloads/invertex-android.apk",
      notes: "Notificações push Firebase (FCM) dentro do aplicativo: ative em Configurações → Notificações.",
    },
  }, { headers: { "Cache-Control": "public, max-age=300" } });
}
