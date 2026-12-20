import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { botAgenda, type BotAgendamento } from "@/lib/gaussbot";

export const dynamic = "force-dynamic";

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
// "2026-12-21T15:00" -> chave do dia, rótulo do dia e hora (sem fuso: o robô já grava no horário da loja)
const partes = (iso: string) => {
  const [dia, hora = ""] = iso.split("T");
  const [a, m, d] = dia.split("-").map(Number);
  const sem = SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return { dia, rotulo: `${sem}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`, hora };
};
const fone = (t: string) => t.replace(/\D/g, "");

export default async function AgendaDoRobo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) redirect("/login");
  const { data: store } = await supabase.from("stores").select("id,owner_id").eq("id", id).maybeSingle();
  if (!store || store.owner_id !== u.user.id) redirect("/painel");
  const { data: sub } = await supabaseAdmin().from("assinaturas").select("status, planos(bot_nivel)").eq("store_id", id).maybeSingle();
  const nivel = (sub?.planos as unknown as { bot_nivel: number } | null)?.bot_nivel ?? 0;
  if (sub?.status !== "ativo" || !nivel) redirect(`/painel/${id}/bot`);

  let lista: BotAgendamento[] | null = null;
  try {
    lista = (await botAgenda(id)).agendamentos;
  } catch {
    /* servidor do robô fora do ar: a tela avisa abaixo */
  }

  const dias = new Map<string, { rotulo: string; itens: (BotAgendamento & { hora: string })[] }>();
  for (const a of lista ?? []) {
    const p = partes(a.inicio);
    if (!dias.has(p.dia)) dias.set(p.dia, { rotulo: p.rotulo, itens: [] });
    dias.get(p.dia)!.itens.push({ ...a, hora: p.hora });
  }

  return (
    <div>
      <p><Link href={`/painel/${id}/bot`}>← Plano e Bot</Link></p>
      <h2>Agenda do robô</h2>
      <p className="muted">Horários que os clientes marcaram pelo WhatsApp. Para cancelar ou remarcar, o cliente escreve ao robô, ou você fala com ele pelo próprio WhatsApp.</p>
      {lista === null && <p className="err">Não consegui falar com o servidor do robô agora. Tente de novo em instantes.</p>}
      {lista && lista.length === 0 && <p className="muted">Nenhum horário marcado daqui para frente.</p>}
      {[...dias.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([dia, g]) => (
        <div key={dia} className="card" style={{ padding: "12px 18px", marginBottom: 12 }}>
          <h3 style={{ marginTop: 0 }}>{g.rotulo}</h3>
          {g.itens.map((a) => (
            <div key={a.id} style={{ display: "flex", gap: 12, padding: "6px 0", borderTop: "1px solid var(--line)", flexWrap: "wrap" }}>
              <strong style={{ minWidth: 52 }}>{a.hora}</strong>
              <span style={{ flex: 1 }}>{a.servico} — {a.cliente || "Cliente"}</span>
              {fone(a.telefone) && <a href={`https://wa.me/${fone(a.telefone)}`} target="_blank" rel="noreferrer">WhatsApp ↗</a>}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
