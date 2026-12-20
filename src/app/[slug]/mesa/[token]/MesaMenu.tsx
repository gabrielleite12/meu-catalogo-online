"use client";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { brl } from "@/lib/utils";
import { chamar, enviarPedido, statusMesa, type Status } from "./actions";

export type MenuItem = {
  id: string; name: string; desc: string | null; category: string; img: string | null; price: number | null;
  variants: { id: string; name: string; price: number }[]; out: boolean; order: number;
};
type Line = { key: string; item: MenuItem; variant: { id: string; name: string; price: number } | null; qtd: number; obs: string };
const ST: Record<string, string> = { recebido: "Recebido", em_preparo: "Preparando", pronto: "Pronto, já vai para a mesa", entregue: "Entregue" };

export default function MesaMenu({ token, loja, logo, numero, nome, menu }: { token: string; loja: string; logo: string | null; numero: number; nome: string | null; menu: MenuItem[] }) {
  const storeKey = `mesa:${token}`;
  const [lines, setLines] = useState<Line[]>([]);
  const [cat, setCat] = useState("");
  const [pick, setPick] = useState<MenuItem | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [obs, setObs] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [pending, start] = useTransition();

  // carrinho salvo no aparelho (se a página recarregar, nada se perde)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) || "[]") as { id: string; v: string | null; q: number; o: string }[];
      const back: Line[] = [];
      for (const s of saved) {
        const item = menu.find((m) => m.id === s.id); if (!item) continue;
        const variant = s.v ? item.variants.find((v) => v.id === s.v) ?? null : null;
        if (item.variants.length && !variant) continue;
        back.push({ key: `${s.id}:${s.v ?? ""}`, item, variant, qtd: s.q, obs: s.o || "" });
      }
      setLines(back);
    } catch { /* sem armazenamento: segue sem carrinho salvo */ }
  }, [storeKey, menu]);
  useEffect(() => {
    try { localStorage.setItem(storeKey, JSON.stringify(lines.map((l) => ({ id: l.item.id, v: l.variant?.id ?? null, q: l.qtd, o: l.obs })))); } catch { /* ignore */ }
  }, [lines, storeKey]);

  const refresh = useCallback(() => { statusMesa(token).then(setStatus).catch(() => {}); }, [token]);
  useEffect(() => {
    refresh();
    const t = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 8000);
    return () => clearInterval(t);
  }, [refresh]);

  const cats = useMemo(() => [...new Set(menu.map((m) => m.category))], [menu]);
  const shown = useMemo(() => menu.filter((m) => !cat || m.category === cat).sort((a, b) => a.order - b.order), [menu, cat]);
  const total = lines.reduce((a, l) => a + l.qtd * (l.variant?.price ?? l.item.price ?? 0), 0);
  const count = lines.reduce((a, l) => a + l.qtd, 0);

  function add(item: MenuItem, variant: Line["variant"]) {
    const key = `${item.id}:${variant?.id ?? ""}`;
    setLines((ls) => (ls.some((l) => l.key === key) ? ls.map((l) => (l.key === key ? { ...l, qtd: Math.min(20, l.qtd + 1) } : l)) : [...ls, { key, item, variant, qtd: 1, obs: "" }]));
    setPick(null); setMsg(null);
  }
  const step = (key: string, d: number) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, qtd: Math.min(20, l.qtd + d) } : l)).filter((l) => l.qtd > 0));
  const note = (key: string, o: string) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, obs: o.slice(0, 120) } : l)));

  function send() {
    start(async () => {
      const r = await enviarPedido(token, lines.map((l) => ({ product_id: l.item.id, variant_id: l.variant?.id ?? null, qtd: l.qtd, obs: l.obs })), obs);
      if (r.ok) { setLines([]); setObs(""); setCartOpen(false); setMsg({ ok: true, text: "Pedido enviado! A cozinha já recebeu." }); refresh(); }
      else setMsg({ ok: false, text: r.error });
    });
  }
  function call(tipo: "garcom" | "conta") {
    start(async () => {
      const r = await chamar(token, tipo);
      setMsg(r.ok ? { ok: true, text: tipo === "conta" ? "Pedimos a conta para você. Já já o garçom chega." : "O garçom já foi avisado." } : { ok: false, text: r.error ?? "Não foi possível chamar agora." });
      if (r.ok) refresh();
    });
  }
  const calling = (t: string) => !!status?.chamados?.includes(t);

  return (
    <main className="mz">
      <header className="mz-head">
        {logo ? <img src={logo} alt="" width={44} height={44} /> : <span className="ph">{loja[0]}</span>}
        <div><b>{loja}</b><small>{nome || `Mesa ${numero}`}</small></div>
      </header>

      {msg && <p className={`mz-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}

      <div className="mz-quick">
        <button type="button" className="btn" disabled={pending || calling("garcom")} onClick={() => call("garcom")}>{calling("garcom") ? "🔔 Garçom a caminho" : "🔔 Chamar garçom"}</button>
        <button type="button" className="btn" disabled={pending || calling("conta") || !status?.aberta} onClick={() => call("conta")}>{calling("conta") ? "🧾 Conta pedida" : "🧾 Pedir a conta"}</button>
      </div>

      {status?.aberta && status.pedidos.length > 0 && (
        <section className="mz-orders" aria-label="Seus pedidos">
          <h2>Seus pedidos</h2>
          {status.pedidos.map((p) => (
            <article key={p.id} className={`mz-ord ${p.status}`}>
              <span className="st">{ST[p.status] ?? p.status}</span>
              <ul>{p.itens.map((i, n) => <li key={n}>{i.qtd}× {i.nome}{i.variante ? ` · ${i.variante}` : ""}</li>)}</ul>
            </article>
          ))}
          <p className="mz-total">Consumo até agora: <b>{brl(status.total)}</b>{status.taxa_pct ? <small> (+ {status.taxa_pct}% de serviço na conta)</small> : null}</p>
        </section>
      )}

      <h2 className="mz-h">Cardápio</h2>
      {cats.length > 1 && (
        <div className="mz-cats" role="tablist">
          <button type="button" className={!cat ? "on" : ""} onClick={() => setCat("")}>Tudo</button>
          {cats.map((c) => <button type="button" key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      )}
      <div className="mz-list">
        {shown.length === 0 && <p className="mz-empty">O cardápio ainda está vazio.</p>}
        {shown.map((m) => {
          const from = m.variants.length ? Math.min(...m.variants.map((v) => v.price)) : m.price ?? 0;
          return (
            <article key={m.id} className={`mz-item${m.out ? " out" : ""}`}>
              <div className="tx"><b>{m.name}</b>{m.desc && <p>{m.desc}</p>}<span className="pr">{m.variants.length > 1 ? "a partir de " : ""}{brl(from)}</span></div>
              {m.img && <img src={`/api/img/${m.img}?s=200`} alt="" loading="lazy" />}
              <button type="button" disabled={m.out} onClick={() => (m.variants.length ? setPick(m) : add(m, null))} aria-label={`Adicionar ${m.name}`}>{m.out ? "Esgotado" : "+"}</button>
            </article>
          );
        })}
      </div>

      {count > 0 && (
        <button type="button" className="mz-bar" onClick={() => setCartOpen(true)}>
          <span>{count} {count === 1 ? "item" : "itens"}</span><b>Ver pedido · {brl(total)}</b>
        </button>
      )}

      {pick && (
        <div className="mz-sheet-bg" onClick={() => setPick(null)}>
          <div className="mz-sheet" role="dialog" aria-modal="true" aria-label={pick.name} onClick={(e) => e.stopPropagation()}>
            <h3>{pick.name}</h3>
            {pick.variants.map((v) => <button type="button" key={v.id} className="btn block" onClick={() => add(pick, v)}><span>{v.name}</span><b>{brl(v.price)}</b></button>)}
            <button type="button" className="btn ghost block" onClick={() => setPick(null)}>Cancelar</button>
          </div>
        </div>
      )}

      {cartOpen && (
        <div className="mz-sheet-bg" onClick={() => setCartOpen(false)}>
          <div className="mz-sheet" role="dialog" aria-modal="true" aria-label="Seu pedido" onClick={(e) => e.stopPropagation()}>
            <h3>Seu pedido · {nome || `Mesa ${numero}`}</h3>
            <ul className="mz-cart">
              {lines.map((l) => (
                <li key={l.key}>
                  <div><b>{l.item.name}</b>{l.variant && <small> · {l.variant.name}</small>}<input value={l.obs} onChange={(e) => note(l.key, e.target.value)} placeholder="Observação (sem cebola…)" maxLength={120} aria-label={`Observação para ${l.item.name}`} /></div>
                  <div className="mz-step"><button type="button" onClick={() => step(l.key, -1)} aria-label="Menos">−</button><span>{l.qtd}</span><button type="button" onClick={() => step(l.key, 1)} aria-label="Mais">+</button></div>
                  <b>{brl(l.qtd * (l.variant?.price ?? l.item.price ?? 0))}</b>
                </li>
              ))}
            </ul>
            <label className="mz-obs">Recado para a cozinha<textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} maxLength={300} /></label>
            <p className="mz-total">Total deste pedido: <b>{brl(total)}</b></p>
            <button type="button" className="btn primary block" disabled={pending || !lines.length} onClick={send}>{pending ? "Enviando…" : "Enviar pedido"}</button>
            <button type="button" className="btn ghost block" onClick={() => setCartOpen(false)}>Continuar escolhendo</button>
            <small className="mz-fine">Você paga ao garçom no final. A taxa de serviço, se houver, entra na conta.</small>
          </div>
        </div>
      )}
    </main>
  );
}
