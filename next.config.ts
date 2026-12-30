import type { NextConfig } from "next";

/**
 * Espelho de SECURITY_HEADERS (src/lib/domain/security.ts). Ao mudar um,
 * mude o outro. 'unsafe-eval' entra só no desenvolvimento, que o React
 * exige para depurar; em produção a política é a mesma do arquivo acima.
 */
const devEval = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
const cspBase = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${devEval}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss:",
  "media-src 'self' blob: https:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "script-src-attr 'none'",
  "upgrade-insecure-requests",
  "base-uri 'self'",
  "form-action 'self' https:",
];
const contentSecurityPolicy = [...cspBase, "frame-ancestors 'none'"].join("; ");
// Só o painel WhatsApp IA pode ser enquadrado, e só pela extensão Chrome
// (painelzinho na página, pedido do Pabllo em 28/12). Resto segue 'none'.
const whatsappIaCsp = [...cspBase, "frame-ancestors 'self' chrome-extension:"].join("; ");
// A AI City abre em moldura dentro do próprio sistema (/ai-city).
const cidadeCsp = [...cspBase, "frame-ancestors 'self'"].join("; ");

const nextConfig: NextConfig = {
  images: { localPatterns: [{ pathname: "/brand/**" }] },
  async headers() {
    return [
      { source: "/sw.js", headers: [
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Service-Worker-Allowed", value: "/" },
      ]},
      { source: "/(.*)", headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload" },
        { key: "Permissions-Policy",
          value: "camera=(), microphone=(self), geolocation=(self), payment=(), usb=(), interest-cohort=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "X-DNS-Prefetch-Control", value: "off" },
        { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
      ]},
      // Sites de cliente em /preview ficam fora: o HTML gerado pode usar
      // fonte ou script externo, que esta política bloquearia.
      { source: "/((?!preview/).*)", headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
      ]},
      { source: "/whatsapp-ia", headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Content-Security-Policy", value: whatsappIaCsp },
      ]},
      { source: "/cidade-3d/index.html", headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Content-Security-Policy", value: cidadeCsp },
      ]},
      // Código da cidade sempre revalidado: mistura de versão velha/nova no
      // cache do celular já travou a abertura (85%).
      { source: "/cidade-3d/:path*", headers: [
        { key: "Cache-Control", value: "no-cache" },
      ]},
    ];
  },
};
export default nextConfig;
