import Link from "next/link";
import { ownerCtx } from "@/lib/gestao/server";
import SubmitButton from "@/components/SubmitButton";
import { atenderChamado, mudarPedido } from "../mesas/actions";
import { MIGRATION_SALAO } from "../mesas/util";
import AutoRefresh from "./AutoRefresh";

export const dynamic = "force-dynamic";
type Item = { nome: string; variante: string | null; qtd: number; obs: string | null; cancelado: boolean };
type Ped = { id: string; status: string; obs: string | null; origem: string; created_at: string; mesas: { numero: number; nome: string | null } | null; mesa_itens: Item[] };
const COLS: { k: string; t: string; next?: [string, string] }[] = [
  { k: "recebido", t: "Recebido", next: ["em_preparo", "Começar"] },
  { k: "em_preparo", t: "Em preparo", next: ["pronto", "Pronto"] },
  { k: "pronto", t: "Pronto para levar", next: ["entregue", "Entregue"] },
];
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const minutos = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

export default async function Cozinha({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await ownerCtx(id, "salao");
  const [{ data, error }, { data: chamados }] = await Promise.all([
    supabase.from("mesa_pedidos").select("id,status,obs,origem,created_at,mesas(numero,nome),mesa_itens(nome,variante,qtd,obs,cancelado)")
      .eq("store_id", id).in("status", ["recebido", "em_preparo", "pronto"]).order("created_at").limit(200),
    supabase.from("mesa_chamados").select("id,tipo,created_at,mesas(numero,nome)").eq("store_id", id).eq("atendido", false).order("created_at"),
  ]);
  const peds = ((data ?? []) as unknown as Ped[]).filter((p) => p.origem === "cliente" || p.status !== "entregue");
  const rot = (m: { numero: number; nome: string | null } | null) => (m ? m.nome || `Mesa ${m.numero}` : "Mesa");

  return (
    <>
      <AutoRefresh every={5000} />
      <div className="between"><h2>Cozinha</h2><Link className="btn" href={`/painel/${id}/mesas`}>Mesas</Link></div>
      <p className="muted">Os pedidos feitos pelo celular na mesa aparecem aqui sozinhos. Avance cada pedido conforme for preparando.</p>
      {error && <p className="err">{/does not exist|schema cache|relation|Could not find/i.test(error.message) ? MIGRATION_SALAO : error.message}</p>}

      {(chamados ?? []).length > 0 && (
        <div className="g-calls" role="alert">
          {((chamados ?? []) as unknown as { id: string; tipo: string; created_at: string; mesas: { numero: number; nome: string | null } | null }[]).map((c) => (
            <form action={atenderChamado} key={c.id} className="g-alert">
              <input type="hidden" name="store" value={id} /><input type="hidden" name="chamado" value={c.id} />
              <span>🔔 <b>{rot(c.mesas)}</b> {c.tipo === "conta" ? "pediu a conta" : "chamou o garçom"} · há {minutos(c.created_at)} min</span>
              <SubmitButton className="btn sm" pendingText="…">Atendido</SubmitButton>
            </form>
          ))}
        </div>
      )}

      <div className="g-kds">
        {COLS.map((col) => {
          const list = peds.filter((p) => p.status === col.k);
          return (
            <section key={col.k} className={`g-kcol ${col.k}`} aria-label={col.t}>
              <h3>{col.t} <span>{list.length}</span></h3>
              {list.length === 0 && <p className="g-empty">Nada aqui.</p>}
              {list.map((p) => {
                const atraso = col.k !== "pronto" && minutos(p.created_at) >= 15;
                return (
                  <article key={p.id} className={`g-kcard${atraso ? " late" : ""}`}>
                    <header><b>{rot(p.mesas)}</b><small>{hhmm(p.created_at)} · {minutos(p.created_at)} min{p.origem === "garcom" ? " · garçom" : ""}</small></header>
                    <ul>{p.mesa_itens.filter((i) => !i.cancelado).map((i, n) => <li key={n}><b>{i.qtd}×</b> {i.nome}{i.variante ? ` · ${i.variante}` : ""}{i.obs ? <em> — {i.obs}</em> : null}</li>)}</ul>
                    {p.obs && <p className="g-note">“{p.obs}”</p>}
                    <div className="g-kact">
                      {col.next && (
                        <form action={mudarPedido}><input type="hidden" name="store" value={id} /><input type="hidden" name="pedido" value={p.id} /><input type="hidden" name="status" value={col.next[0]} />
                          <SubmitButton className="btn primary sm" pendingText="…">{col.next[1]}</SubmitButton></form>
                      )}
                      <form action={mudarPedido}><input type="hidden" name="store" value={id} /><input type="hidden" name="pedido" value={p.id} /><input type="hidden" name="status" value="cancelado" />
                        <SubmitButton className="btn sm danger" confirm="Cancelar este pedido? Ele sai da conta da mesa." pendingText="…">Cancelar</SubmitButton></form>
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
    </>
  );
}
