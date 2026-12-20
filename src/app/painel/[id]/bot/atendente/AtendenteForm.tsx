"use client";
import { useState } from "react";
import SubmitButton from "@/components/SubmitButton";

type Mode = "fixo" | "sorteio" | "sem";
const OPTS: { k: Mode; t: string; d: string }[] = [
  { k: "fixo", t: "Sempre o mesmo nome", d: "Ex.: “Oi, eu sou a Duda”" },
  { k: "sorteio", t: "Sortear um nome por conversa", d: "Cada cliente fala com um nome da sua lista" },
  { k: "sem", t: "Sem nome", d: "“Assistente virtual da loja”" },
];

export default function AtendenteForm({ action, store, storeName, mode: m0, names }: { action: (fd: FormData) => void | Promise<void>; store: string; storeName: string; mode: Mode; names: string[] }) {
  const [mode, setMode] = useState<Mode>(m0);
  const [fixed, setFixed] = useState(m0 === "fixo" ? names[0] ?? "" : "");
  const [list, setList] = useState(m0 === "sorteio" ? names.join("\n") : "");
  const parsed = [...new Set(list.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean))];
  const shown = mode === "sem" ? null : mode === "fixo" ? fixed.trim() : parsed[0];
  const hello = shown ? `Oi! Eu sou ${shown}, atendente virtual da ${storeName}. Como posso ajudar?` : `Oi! Sou o assistente virtual da ${storeName}. Como posso ajudar?`;

  return (
    <form action={action} className="g-atend">
      <input type="hidden" name="store" value={store} /><input type="hidden" name="mode" value={mode} />
      <section className="card g-card form g-form">
        <h3 className="g-h">Como o robô se chama?</h3>
        <div className="g-seg" role="radiogroup" aria-label="Nome do atendente">
          {OPTS.map((o) => (
            <button type="button" key={o.k} role="radio" aria-checked={mode === o.k} className={mode === o.k ? "on" : ""} onClick={() => setMode(o.k)}>
              <b>{o.t}</b><span>{o.d}</span>
            </button>
          ))}
        </div>
        {mode === "fixo" && <label>Nome do atendente<input name="fixed" value={fixed} onChange={(e) => setFixed(e.target.value)} maxLength={40} placeholder="Duda, Léo, Atendimento Maria…" /></label>}
        {mode === "sorteio" && (
          <label>Nomes para sortear <small>(um por linha, de 2 a 10)</small>
            <textarea name="names" rows={5} value={list} onChange={(e) => setList(e.target.value)} placeholder={"Duda\nLéo\nMaria\nPedro"} />
            <small>{parsed.length} nome(s). O robô escolhe um quando uma conversa nova começa e mantém o mesmo até o fim dela.</small>
          </label>
        )}
        <SubmitButton className="btn primary" pendingText="Salvando…">Salvar</SubmitButton>
      </section>
      <aside className="g-phone" aria-label="Prévia no WhatsApp">
        <div className="g-phone-bar"><span className="av">{(shown || storeName)[0]?.toUpperCase()}</span><b>{storeName}</b></div>
        <div className="g-phone-body">
          <div className="g-msg in"><p>Oi, vocês estão abertos?</p><time>14:02</time></div>
          <div className="g-msg out robo"><small className="by">🤖 {shown || "Gauss"}</small><p>{hello}</p><time>14:02</time></div>
        </div>
        <p className="g-hint">Prévia de como o cliente vê a primeira resposta.</p>
      </aside>
    </form>
  );
}
