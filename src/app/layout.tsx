import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";

export const metadata: Metadata = {
  title: { default: "InVertex Solutions", template: "%s · InVertex Solutions" },
  description: "Sistema interno InVertex Solutions: prospecção, Studio, financeiro e estoque.",
  manifest: "/manifest.webmanifest?v=3",
  applicationName: "InVertex Solutions",
  appleWebApp: { capable: true, title: "InVertex Solutions", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/favicon.ico?v=3", sizes: "16x16 32x32 48x48 64x64", type: "image/x-icon" },
      { url: "/pwa-icons/favicon-32.png?v=3", sizes: "32x32", type: "image/png" },
      { url: "/pwa-icons/favicon-64.png?v=3", sizes: "64x64", type: "image/png" },
      { url: "/pwa-icons/icon-192.png?v=3", sizes: "192x192", type: "image/png" },
      { url: "/pwa-icons/icon-512.png?v=3", sizes: "512x512", type: "image/png" },
    ],
    shortcut: [{ url: "/favicon.ico?v=3", type: "image/x-icon" }],
    apple: [{ url: "/pwa-icons/apple-touch-icon.png?v=3", sizes: "180x180", type: "image/png" }],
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
    <html lang="pt-BR">
      <body>
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
