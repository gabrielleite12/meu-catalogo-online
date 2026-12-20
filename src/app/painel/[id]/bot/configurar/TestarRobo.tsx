"use client";
import { useRef, useState, useTransition } from "react";
import { testarRobo } from "./actions";

type Msg = { de: "eu" | "robo"; texto?: string; foto?: string };

/** Chat de teste: mostra como o robô responde hoje, com a configuração salva. Nada é enviado ao WhatsApp. */
export default function TestarRobo({ store }: { store: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const fim = useRef<HTMLDivElement>(null);

  const rolar = () => setTimeout(() => fim.current?.scrollIntoView({ behavior: "smooth" }), 50);

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t || pendente) return;
    setTexto("");
    setErro("");
    setMsgs((m) => [...m, { de: "eu", texto: t }]);
    rolar();
    iniciar(async () => {
      const r = await testarRobo(store, t);
      if (r.erro) setErro(r.erro);
      setMsgs((m) => [
        ...m,
        ...r.fotos.map((foto): Msg => ({ de: "robo", foto })),
        ...r.respostas.map((x): Msg => ({ de: "robo", texto: x })),
        ...(r.anexos.length ? [{ de: "robo", texto: `📎 Enviaria também: ${r.anexos.join(", ")}` } as Msg] : []),
      ]);
      rolar();
    });
  }

  function recomecar() {
    setMsgs([]);
    setErro("");
    iniciar(async () => { await testarRobo(store, "", true); });
  }

  const balao = (de: Msg["de"]) => ({
    alignSelf: de === "eu" ? "flex-end" : "flex-start", maxWidth: "85%", padding: "8px 12px", borderRadius: 14, whiteSpace: "pre-wrap" as const,
    background: de === "eu" ? "var(--brand)" : "var(--card)", color: de === "eu" ? "#fff" : "var(--ink)", border: "1px solid var(--line)", fontSize: 14,
  });

  return (
    <div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, minHeight: 120, maxHeight: 340, overflowY: "auto", padding: 8, border: "1px solid var(--line)", borderRadius: 12 }}>
        {msgs.length === 0 && <span className="muted">Escreva como um cliente escreveria: “tem mizuno branco?”, “quero marcar amanhã às 15h”, “qual o pix?”…</span>}
        {msgs.map((m, i) => (
          <div key={i} style={balao(m.de)}>
            {m.foto ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.foto} alt="foto enviada pelo robô" style={{ maxWidth: 220, borderRadius: 8, display: "block" }} /> : m.texto}
          </div>
        ))}
        {pendente && <div style={balao("robo")}>…</div>}
        <div ref={fim} />
      </div>
      {erro && <p className="err">{erro}</p>}
      <form onSubmit={enviar} style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500} placeholder="Mensagem de teste" style={{ flex: 1 }} aria-label="Mensagem de teste" />
        <button className="btn primary" type="submit" disabled={pendente || !texto.trim()}>Enviar</button>
        <button className="btn" type="button" onClick={recomecar} disabled={pendente}>Recomeçar</button>
      </form>
    </div>
  );
}
