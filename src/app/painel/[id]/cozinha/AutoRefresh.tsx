"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Atualiza a tela sozinha (os pedidos chegam de outro aparelho). Pausa com a aba escondida. */
export default function AutoRefresh({ every = 6000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, every);
    const v = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", v);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", v); };
  }, [router, every]);
  return null;
}
