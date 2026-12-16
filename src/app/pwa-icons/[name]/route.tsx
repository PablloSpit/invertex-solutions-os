import { ImageResponse } from "next/og";

const SIZES: Record<string, number> = {
  "icon-192.png": 192,
  "icon-512.png": 512,
  "icon-maskable-512.png": 512,
  "apple-touch-icon.png": 180,
};

export function generateStaticParams() {
  return Object.keys(SIZES).map((name) => ({ name }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  const size = SIZES[name];
  if (!size) return new Response("Não encontrado", { status: 404 });
  const maskable = name.includes("maskable");
  const pad = maskable ? size * 0.12 : 0;
  const inner = size - pad * 2;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0A1628",
        }}
      >
        <div
          style={{
            width: inner,
            height: inner,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: inner * 0.08,
            fontFamily: "Arial, sans-serif",
            fontSize: inner * 0.52,
            fontWeight: 800,
            letterSpacing: -inner * 0.04,
          }}
        >
          <span style={{ color: "#ffffff" }}>I</span>
          <span style={{ color: "#0057FF" }}>N</span>
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
