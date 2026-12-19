import { exigirAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { atualizarPedido } from "./actions";

export const dynamic = "force-dynamic";

interface Pedido {
  id: string; nome: string; contato: string; segmento: string | null; descricao: string; orcamento: string | null;
  status: string; anotacao: string | null; created_at: string; user_id: string | null;
}
const ROTULO: Record<string, string> = { novo: "Novo", em_contato: "Em contato", proposta: "Proposta enviada", fechado: "Fechado", perdido: "Perdido" };

/** Link de WhatsApp quando o contato é um telefone (assume Brasil se vier sem o 55). */
function linkContato(c: string) {
  const d = c.replace(/\D/g, "");
  if (d.length >= 10 && !c.includes("@")) return `https://wa.me/${d.startsWith("55") && d.length >= 12 ? d : `55${d}`}`;
  return c.includes("@") ? `mailto:${c}` : null;
}

export default async function ChatbotsAdmin() {
  await exigirAdmin();
  const { data, error } = await supabaseAdmin().from("chatbot_pedidos").select("*").order("created_at", { ascending: false }).limit(300);
  const pedidos = (data ?? []) as Pedido[];
  const abertos = pedidos.filter((p) => p.status === "novo" || p.status === "em_contato" || p.status === "proposta").length;

  return (
    <div>
      <h2>Pedidos de chatbot sob medida</h2>
      <p className="muted">Chegam pela página /lojistas. Atualize o andamento e anote o combinado; o cliente não vê esta tela. {pedidos.length > 0 && <b>{abertos} em andamento.</b>}</p>
      {error && <p className="err">Não consegui ler os pedidos ({error.message}). Se a tabela não existe, rode a migração 018_ofertas_promocao.sql no Supabase.</p>}
      {!error && pedidos.length === 0 && <div className="card" style={{ padding: 18, marginTop: 14 }}>Nenhum pedido ainda.</div>}
      <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
        {pedidos.map((p) => {
          const href = linkContato(p.contato);
          return (
            <form key={p.id} action={atualizarPedido} className="card" style={{ padding: "16px 18px", display: "grid", gap: 10 }}>
              <input type="hidden" name="id" value={p.id} />
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <div>
                  <b>{p.nome}</b> · {href ? <a href={href} target="_blank" rel="noreferrer">{p.contato}</a> : p.contato}
                  <br /><small className="muted">{new Date(p.created_at).toLocaleString("pt-BR")}{p.segmento ? ` · ${p.segmento}` : ""}{p.orcamento ? ` · investimento: ${p.orcamento}` : ""}{p.user_id ? " · tem conta" : ""}</small>
                </div>
                <span className="g-pill">{ROTULO[p.status] ?? p.status}</span>
              </div>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{p.descricao}</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
                <select name="status" defaultValue={p.status} aria-label="Andamento">
                  {Object.entries(ROTULO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <textarea name="anotacao" defaultValue={p.anotacao ?? ""} rows={2} maxLength={2000} placeholder="Anotações: valor combinado, prazo, o que falta…" style={{ flex: "1 1 260px" }} />
                <button className="btn primary" type="submit">Salvar</button>
              </div>
            </form>
          );
        })}
      </div>
    </div>
  );
}
