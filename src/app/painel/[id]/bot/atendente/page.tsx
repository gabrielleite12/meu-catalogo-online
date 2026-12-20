import Link from "next/link";
import { ownerCtx } from "@/lib/gestao/server";
import { botFicha } from "@/lib/gaussbot";
import AtendenteForm from "./AtendenteForm";
import { salvarAtendente } from "./actions";

export default async function Atendente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const { id } = await params;
  const { ok, erro } = await searchParams;
  const { supabase, store } = await ownerCtx(id);
  const { data: prefs } = await supabase.from("bot_prefs").select("name_mode,names").eq("store_id", id).maybeSingle();

  // nome que o servidor do robô usa agora (se ele estiver fora do ar, a tela segue com o que está salvo no site)
  let serverName = "";
  try { serverName = String(((await botFicha(id)).config as unknown as Record<string, unknown>).atendente_nome ?? ""); } catch { /* servidor fora do ar */ }

  const mode = (prefs?.name_mode ?? "fixo") as "fixo" | "sorteio" | "sem";
  const names = (prefs?.names as string[] | undefined) ?? (serverName ? [serverName] : []);

  return (
    <>
      <h2>Atendente virtual</h2>
      <p className="muted">Como o Gauss se apresenta aos seus clientes no WhatsApp. Um nome faz o cliente se sentir atendido por alguém da sua equipe.</p>
      {ok && <p className="ok">✓ {ok}</p>}
      {erro && <p className="err">{erro}</p>}
      <AtendenteForm action={salvarAtendente} store={id} storeName={store.name} mode={mode} names={names} />
      <p className="g-hint">Quer ver as conversas? <Link href={`/painel/${id}/atendimentos`}>Abra os Atendimentos</Link>. Mensagens, menu e horários ficam em <Link href={`/painel/${id}/bot/configurar`}>Configurar o robô</Link>.</p>
    </>
  );
}
