import { NextResponse } from "next/server";
/** Versão pública do aplicativo Android (sem dado sensível). O APK
    consulta aqui e mostra pop-up Atualizar. iOS instala pelo Safari
    (Adicionar à Tela de Início), sem versão própria.

    TEMPORÁRIO (28/12/2026): anunciar 2.11/13, que é o binário que o
    download realmente serve. O APK 2.12/14 já está no código (PR #142),
    mas o limite diário de deploys do plano Hobby impediu o deployment
    completo de produção; anunciar 2.12 com download 2.11 fazia o pop-up
    de atualização entrar em loop no aparelho. Quando o limite liberar,
    redeployar produção a partir da main e voltar aqui para 14/"2.12"
    (o teste em tests/apk-notificacoes.test.mjs acompanha). */
export async function GET() {
  return NextResponse.json({
    android: {
      versionCode: 13, versionName: "2.11",
      apkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? "https://invertex-solutions-os.vercel.app/downloads/invertex-android.apk",
      notes: "Notificações corrigidas: título e texto em todas, grupos WhatsApp IA e InVertex Solutions.",
    },
  }, { headers: { "Cache-Control": "public, max-age=60" } });
}
