import Link from "next/link";
import { ownerCtx, isMissingTable } from "@/lib/gestao/server";
import Inbox, { type Conv, type Msg } from "./Inbox";

export default async function Atendimentos({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ c?: string }> }) {
  const { id } = await params;
  const { c } = await searchParams;
  const { supabase } = await ownerCtx(id);
  const { data, error } = await supabase.from("bot_conversas").select("*").eq("store_id", id).order("last_message_at", { ascending: false }).limit(200);
  if (error && isMissingTable(error.message)) {
    return <><h2>Atendimentos</h2><p className="err">As tabelas de atendimento ainda não existem no banco: rode a migração 017_gauss_conversas.sql no SQL Editor do Supabase.</p></>;
  }
  // se a URL já aponta uma conversa, entrega as mensagens dela prontas (sem "Carregando…")
  const convs = (data ?? []) as Conv[];
  let initialMsgs: Msg[] | undefined;
  if (c && convs.some((x) => x.id === c)) {
    const { data: ms } = await supabase.from("bot_mensagens").select("id,conversa_id,direction,author,kind,body,status,created_at").eq("conversa_id", c).order("created_at", { ascending: false }).limit(300);
    initialMsgs = ((ms ?? []) as Msg[]).reverse();
  }
  // mesma regra da página do plano: assinatura ativa num plano que inclui o robô
  const [{ data: assin }, { data: planos }] = await Promise.all([
    supabase.from("assinaturas").select("plano,status").eq("store_id", id).maybeSingle(),
    supabase.from("planos").select("codigo,bot_nivel"),
  ]);
  const hasBot = assin?.status === "ativo" && (planos ?? []).some((p) => p.codigo === assin.plano && (p.bot_nivel ?? 0) > 0);

  return (
    <>
      <div className="between">
        <h2>Atendimentos</h2>
        <Link className="btn sm" href={`/painel/${id}/bot/atendente`}>Nome e jeito do atendente</Link>
      </div>
      <p className="muted">As conversas do Gauss Bot no WhatsApp da loja, como no WhatsApp Web. Veja o que o robô respondeu, assuma quando o cliente pedir uma pessoa e responda por aqui.</p>
      {!hasBot && <p className="g-banner">O Gauss Bot ainda não está ativo nesta loja. <Link href={`/painel/${id}/bot`}>Ver planos e conectar o WhatsApp</Link></p>}
      <Inbox store={id} initial={convs} selected={c} initialMsgs={initialMsgs} />
    </>
  );
}
