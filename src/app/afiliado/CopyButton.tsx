"use client";
import { useState } from "react";

/** Copia o texto para a área de transferência e mostra "Copiado" por 2 segundos. */
export default function CopyButton({ text, label = "Copiar link", className = "btn sm" }: { text: string; label?: string; className?: string }) {
  const [ok, setOk] = useState(false);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // navegadores sem permissão: cai para o método antigo
      const t = document.createElement("textarea");
      t.value = text;
      t.style.position = "fixed";
      t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setOk(true);
    setTimeout(() => setOk(false), 2000);
  }
  return <button type="button" className={className} onClick={copiar}>{ok ? "✓ Copiado" : label}</button>;
}
