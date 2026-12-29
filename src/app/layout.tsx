import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import "./visual.css";
import { AppOpening } from "@/components/AppOpening";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { CookieConsent } from "@/components/CookieConsent";
import { RecoverFromStaleVersion } from "@/components/RecoverFromStaleVersion";

// Peso máximo 600: o que pede 700 ou 800 cai no semibold, sem negrito falso.
const archivo = Archivo({
  subsets: ["latin"], weight: ["400", "500", "600"],
  variable: "--font-archivo", display: "swap",
});

export const metadata: Metadata = {
  title: { default: "InVertex Solutions", template: "%s · InVertex Solutions" },
  description: "Sistema interno InVertex Solutions: prospecção, Studio, financeiro e estoque.",
  applicationName: "InVertex Solutions",
  // Sem manifest ligado: o Chrome Android travava em "Instalando..."
  // gerando o WebAPK (29/12/2026) mesmo com manifest/ícones/SW válidos.
  // Android instala só pelo APK oficial; iOS pelo Safari (abaixo).
  appleWebApp: { capable: true, title: "InVertex", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/favicon.ico?v=4", sizes: "16x16 32x32 48x48 64x64", type: "image/x-icon" },
      { url: "/pwa-icons/favicon-32.png?v=4", sizes: "32x32", type: "image/png" },
      { url: "/pwa-icons/favicon-64.png?v=4", sizes: "64x64", type: "image/png" },
      { url: "/pwa-icons/icon-192.png?v=4", sizes: "192x192", type: "image/png" },
      { url: "/pwa-icons/icon-512.png?v=4", sizes: "512x512", type: "image/png" },
    ],
    shortcut: [{ url: "/favicon.ico?v=4", type: "image/x-icon" }],
    apple: [{ url: "/pwa-icons/apple-touch-icon.png?v=4", sizes: "180x180", type: "image/png" }],
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0A1628",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={archivo.variable} suppressHydrationWarning>
      <body>
        <AppOpening />
        {children}
        <ServiceWorkerRegister />
        <CookieConsent />
        <RecoverFromStaleVersion />
      </body>
    </html>
  );
}
