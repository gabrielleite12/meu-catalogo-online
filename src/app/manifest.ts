import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "0800 — catálogo, PDV e atendimento",
    short_name: "0800",
    description: "Catálogos online, pedidos pelo WhatsApp e controle de entregas.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f3f4f6",
    theme_color: "#f97316",
    lang: "pt-BR",
    categories: ["shopping", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Meus catálogos e pedidos", short_name: "Painel", url: "/painel", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Meus pedidos", short_name: "Pedidos", url: "/conta", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
