import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import PwaRegister from "@/components/PwaRegister";
import AppBottomNav from "@/components/AppBottomNav";

export const metadata: Metadata = {
  title: "0800 — catálogo online, PDV e atendimento no WhatsApp",
  description: "Monte seu catálogo com as fotos do Google Drive e receba pedidos pelo WhatsApp.",
  applicationName: "0800",
  appleWebApp: { capable: true, title: "0800", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icons/icon-192.png", sizes: "192x192" }, { url: "/icons/icon-512.png", sizes: "512x512" }], apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f97316" };

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        {children}
        <PwaRegister />
        <AppBottomNav />
        <footer className="foot">
          <Link href="/ajuda">Como funciona</Link>
          <Link href="/seja-afiliado">Seja afiliado</Link>
          <Link href="/privacidade">Privacidade</Link>
          <Link href="/termos">Termos</Link>
        </footer>
      </body>
    </html>
  );
}
