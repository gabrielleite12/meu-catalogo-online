"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { marcarLida, resolverConversa, responder, trocarModo } from "./actions";

export type Conv = {
  id: string; contact: string; contact_name: string | null; mode: "robo" | "humano"; needs_human: boolean; resolved: boolean;
  unread: number; attendant: string | null; last_text: string | null; last_message_at: string;
};
export type Msg = { id: string; conversa_id: string; direction: "in" | "out"; author: "cliente" | "robo" | "dono"; kind: string; body: string | null; status: string; created_at: string };
type Filter = "todas" | "voce" | "robo" | "resolvidas";

const FILTERS: [Filter, string][] = [["todas", "Todas"], ["voce", "Precisam de você"], ["robo", "Robô"], ["resolvidas", "Resolvidas"]];
const KIND_LABEL: Record<string, string> = { audio: "🎤 Áudio", imagem: "📷 Foto", documento: "📄 Documento" };

export function fmtPhone(d: string) {
  const n = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return `+${d}`;
}
const title = (c: Conv) => c.contact_name || fmtPhone(c.contact);
const BR = "America/Sao_Paulo";
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: BR });
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: BR });
function when(iso: string) {
  const d = dayKey(iso), today = dayKey(new Date().toISOString()), yest = dayKey(new Date(Date.now() - 86_400_000).toISOString());
  if (d === today) return hhmm(iso);
  if (d === yest) return "Ontem";
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: BR });
}
function dayLabel(iso: string) {
  const d = dayKey(iso);
  if (d === dayKey(new Date().toISOString())) return "Hoje";
  if (d === dayKey(new Date(Date.now() - 86_400_000).toISOString())) return "Ontem";
  return new Date(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: BR });
}
const sortConvs = (xs: Conv[]) => [...xs].sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));

export default function Inbox({ store, initial, selected, initialMsgs }: { store: string; initial: Conv[]; selected?: string; initialMsgs?: Msg[] }) {
  const sb = useMemo(() => supabaseBrowser(), []);
  const [convs, setConvs] = useState<Conv[]>(initial);
  const [sel, setSel] = useState<string | null>(selected && initial.some((c) => c.id === selected) ? selected : null);
  const [msgs, setMsgs] = useState<Msg[]>(initialMsgs ?? []);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [filter, setFilter] = useState<Filter>("todas");
  const [q, setQ] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [live, setLive] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const selRef = useRef<string | null>(sel);
  selRef.current = sel;

  const cur = convs.find((c) => c.id === sel) ?? null;
  const counts = useMemo(() => ({
    todas: convs.filter((c) => !c.resolved).length, voce: convs.filter((c) => c.needs_human && !c.resolved).length,
    robo: convs.filter((c) => c.mode === "robo" && !c.resolved).length, resolvidas: convs.filter((c) => c.resolved).length,
  }), [convs]);
  const shown = useMemo(() => {
    const n = q.toLowerCase().trim(), digits = n.replace(/\D/g, "");
    return sortConvs(convs).filter((c) => {
      const f = filter === "todas" ? !c.resolved : filter === "voce" ? c.needs_human && !c.resolved : filter === "robo" ? c.mode === "robo" && !c.resolved : c.resolved;
      return f && (!n || (c.contact_name ?? "").toLowerCase().includes(n) || (digits && c.contact.includes(digits)) || (c.last_text ?? "").toLowerCase().includes(n));
    });
  }, [convs, filter, q]);

  const upsertConv = useCallback((c: Conv) => setConvs((xs) => (xs.some((x) => x.id === c.id) ? xs.map((x) => (x.id === c.id ? { ...x, ...c } : x)) : [c, ...xs])), []);
  const loadMsgs = useCallback(async (id: string) => {
    const { data } = await sb.from("bot_mensagens").select("id,conversa_id,direction,author,kind,body,status,created_at").eq("conversa_id", id).order("created_at", { ascending: false }).limit(300);
    if (data && selRef.current === id) setMsgs((data as Msg[]).reverse()); // erro de rede: mantém o que já está na tela
  }, [sb]);
  const refreshList = useCallback(async () => {
    const { data } = await sb.from("bot_conversas").select("*").eq("store_id", store).order("last_message_at", { ascending: false }).limit(200);
    if (data) setConvs(data as Conv[]);
  }, [sb, store]);

  // abrir conversa: carrega mensagens e marca como lida
  useEffect(() => {
    if (!sel) { setMsgs([]); return; }
    if (!(initialMsgs?.length && initialMsgs[0].conversa_id === sel)) setMsgs([]);
    setLoadingMsgs(true);
    loadMsgs(sel).finally(() => setLoadingMsgs(false));
    const c = convs.find((x) => x.id === sel);
    if (c && c.unread > 0) { setConvs((xs) => xs.map((x) => (x.id === sel ? { ...x, unread: 0 } : x))); void marcarLida(store, sel); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);

  // tempo real (instantâneo) + sondagem de segurança a cada 12 s (cobre rede instável e Realtime desligado)
  useEffect(() => {
    const ch = sb.channel(`atend-${store}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "bot_conversas", filter: `store_id=eq.${store}` }, (p) => {
        if (p.eventType === "DELETE") return;
        const c = p.new as Conv;
        upsertConv(selRef.current === c.id ? { ...c, unread: 0 } : c);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "bot_mensagens", filter: `store_id=eq.${store}` }, (p) => {
        const m = p.new as Msg;
        if (selRef.current === m.conversa_id) setMsgs((xs) => (xs.some((x) => x.id === m.id) ? xs : [...xs.filter((x) => !(x.id.startsWith("tmp-") && x.body === m.body)), m]));
      })
      .subscribe((s) => setLive(s === "SUBSCRIBED"));
    const t = setInterval(() => { void refreshList(); if (selRef.current) void loadMsgs(selRef.current); }, 12_000);
    return () => { clearInterval(t); void sb.removeChannel(ch); };
  }, [sb, store, upsertConv, refreshList, loadMsgs]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [msgs.length, sel]);

  async function send() {
    const body = text.trim();
    if (!body || !cur || sending) return;
    setSending(true); setNote(null);
    const tmp: Msg = { id: `tmp-${Date.now()}`, conversa_id: cur.id, direction: "out", author: "dono", kind: "texto", body, status: "pendente", created_at: new Date().toISOString() };
    setMsgs((xs) => [...xs, tmp]); setText("");
    const r = await responder(store, cur.id, body);
    setSending(false);
    if (r.ok) {
      upsertConv({ ...cur, last_text: body, last_message_at: tmp.created_at, mode: "humano", needs_human: false, unread: 0 });
      void loadMsgs(cur.id);
      if (r.aviso) setNote({ ok: false, text: r.aviso });
    } else {
      setMsgs((xs) => xs.map((x) => (x.id === tmp.id ? { ...x, status: "falhou" } : x)));
      setText(body); setNote({ ok: false, text: r.erro });
    }
  }
  async function mode(m: "robo" | "humano") {
    if (!cur) return;
    const r = await trocarModo(store, cur.id, m);
    if (r.ok) { upsertConv({ ...cur, mode: m, needs_human: m === "humano" ? false : cur.needs_human }); setNote(r.aviso ? { ok: false, text: r.aviso } : { ok: true, text: m === "humano" ? "Você assumiu a conversa." : "Conversa devolvida ao robô." }); }
    else setNote({ ok: false, text: r.erro });
  }
  async function resolve(v: boolean) {
    if (!cur) return;
    const r = await resolverConversa(store, cur.id, v);
    if (r.ok) upsertConv({ ...cur, resolved: v, needs_human: v ? false : cur.needs_human, unread: v ? 0 : cur.unread });
    else setNote({ ok: false, text: r.erro });
  }

  const grouped = useMemo(() => {
    const out: { day: string; label: string; items: Msg[] }[] = [];
    for (const m of msgs) {
      const d = dayKey(m.created_at);
      const last = out[out.length - 1];
      if (last && last.day === d) last.items.push(m); else out.push({ day: d, label: dayLabel(m.created_at), items: [m] });
    }
    return out;
  }, [msgs]);

  return (
    <div className={`g-inbox${sel ? " chat-open" : ""}`}>
      <section className="g-ilist" aria-label="Conversas">
        <div className="g-ihead">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, telefone ou texto" aria-label="Buscar conversa" />
          <span className={`g-live${live ? " on" : ""}`} title={live ? "Ao vivo" : "Atualizando a cada poucos segundos"}>{live ? "● ao vivo" : "○ atualiza sozinho"}</span>
        </div>
        <div className="g-ifilters" role="tablist">
          {FILTERS.map(([k, l]) => (
            <button type="button" role="tab" aria-selected={filter === k} key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>
              {l}{counts[k] > 0 && <span className={k === "voce" ? "n hot" : "n"}>{counts[k]}</span>}
            </button>
          ))}
        </div>
        <ul className="g-ilist-items">
          {shown.map((c) => (
            <li key={c.id}>
              <button type="button" className={c.id === sel ? "on" : ""} onClick={() => { setSel(c.id); setNote(null); }}>
                <span className="av" aria-hidden="true">{(c.contact_name || "#")[0].toUpperCase()}</span>
                <span className="mid">
                  <b>{title(c)}</b>
                  <span className="last">{c.last_text || "…"}</span>
                  <span className="tags">
                    {c.needs_human && !c.resolved && <i className="t hot">pediu uma pessoa</i>}
                    {c.mode === "humano" && !c.resolved && <i className="t">você assumiu</i>}
                    {c.mode === "robo" && !c.needs_human && !c.resolved && <i className="t bot">robô{c.attendant ? ` · ${c.attendant}` : ""}</i>}
                    {c.resolved && <i className="t done">resolvida</i>}
                  </span>
                </span>
                <span className="end"><time>{when(c.last_message_at)}</time>{c.unread > 0 && <span className="badge-n">{c.unread}</span>}</span>
              </button>
            </li>
          ))}
          {shown.length === 0 && (
            <li className="g-iempty">{convs.length === 0
              ? "Nenhuma conversa ainda. Quando o Gauss atender um cliente no WhatsApp, a conversa aparece aqui em tempo real."
              : "Nenhuma conversa neste filtro."}</li>
          )}
        </ul>
      </section>

      <section className="g-ichat" aria-label="Conversa">
        {!cur ? (
          <div className="g-ichat-empty">
            <b>Atendimentos do Gauss</b>
            <p>Escolha uma conversa à esquerda para ler o que o robô falou com o cliente e responder por aqui, pelo WhatsApp da loja.</p>
          </div>
        ) : (
          <>
            <header className="g-chead">
              <button type="button" className="back" onClick={() => setSel(null)} aria-label="Voltar para a lista">←</button>
              <span className="av lg" aria-hidden="true">{(cur.contact_name || "#")[0].toUpperCase()}</span>
              <div className="who2"><b>{title(cur)}</b><span>{fmtPhone(cur.contact)}{cur.attendant ? ` · atendente ${cur.attendant}` : ""}</span></div>
              <div className="acts">
                {cur.mode === "robo"
                  ? <button type="button" className="btn sm primary" onClick={() => mode("humano")}>Assumir conversa</button>
                  : <button type="button" className="btn sm" onClick={() => mode("robo")}>Devolver ao robô</button>}
                <button type="button" className="btn sm" onClick={() => resolve(!cur.resolved)}>{cur.resolved ? "Reabrir" : "Marcar resolvida"}</button>
                <a className="btn sm ghost" href={`https://wa.me/${cur.contact}`} target="_blank" rel="noreferrer">Abrir no WhatsApp ↗</a>
              </div>
            </header>
            <div className="g-cbody" role="log" aria-live="polite">
              {loadingMsgs && msgs.length === 0 && <p className="muted center-text">Carregando…</p>}
              {grouped.map((g) => (
                <div key={g.day}>
                  <div className="g-day"><span>{g.label}</span></div>
                  {g.items.map((m) => (
                    <div key={m.id} className={`g-msg ${m.direction} ${m.author}${m.status === "falhou" ? " fail" : ""}`}>
                      {m.direction === "out" && <small className="by">{m.author === "robo" ? `🤖 ${cur.attendant || "Gauss"}` : "Você"}</small>}
                      <p>{m.body || KIND_LABEL[m.kind] || "(mídia)"}</p>
                      <time>{hhmm(m.created_at)}{m.status === "pendente" ? " · enviando…" : m.status === "falhou" ? " · não enviada" : ""}</time>
                    </div>
                  ))}
                </div>
              ))}
              <div ref={bottom} />
            </div>
            {note && <p className={`g-cnote ${note.ok ? "ok" : "warn"}`} role="status">{note.text}</p>}
            {cur.mode === "robo" && !cur.resolved && <p className="g-chint">O robô está atendendo. Ao responder aqui você assume a conversa.</p>}
            <form className="g-composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={1500} placeholder="Escreva uma resposta…"
                aria-label="Mensagem" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
              <button type="submit" className="btn primary" disabled={!text.trim() || sending}>{sending ? "Enviando…" : "Enviar"}</button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
