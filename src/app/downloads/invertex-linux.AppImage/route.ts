import { NextResponse } from "next/server";
/** Instalador desktop hospedado na release oficial do GitHub (gratuito). */
export async function GET() {
  return NextResponse.redirect(
    "https://github.com/PablloSpit/invertex-solutions-os/releases/download/desktop-v1.0.0/InVertex-Solutions-Linux-1.0.0.AppImage",
    302,
  );
}
