import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { botFicha, botModelos, type BotFicha, type BotModelos } from "@/lib/gaussbot";
import SubmitButton from "@/components/SubmitButton";
import { aplicarModelo, salvarNegocio, salvarMenu, salvarItens, salvarHorarios, sincronizarCatalogo } from "./actions";

const DIAS: [string, string][] = [["seg", "Segunda"], ["ter", "Terça"], ["qua", "Quarta"], ["qui", "Quinta"], ["sex", "Sexta"], ["sab", "Sábado"], ["dom", "Domingo"]];
const MSGS: Record<string, string> = {
  saudacao: "Boas-vindas (use {nome} e {negocio})",
  fora_horario: "Fora do horário (opcional)",
  nao_entendi: "Quando não entende",
  atendente: "Ao chamar atendente",
  pedido_pergunta: "Pergunta do pedido",
  pedido_recebido: "Pedido recebido",
  agendamento_confirmado: "Horário confirmado ({servico}, {data}, {hora})",
  lembrete: "Lembrete de horário",
};
const card = { padding: "14px 18px", marginBottom: 16 } as const;

export default async function ConfigurarPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; erro?: string }>;
}) {
  const { id } = await params;
  const { ok, erro } = await searchParams;
  const supabase = await supabaseServer();
  const { data: u } = await supabase.auth.getUser();
  const { data: store } = await supabase.from("stores").select("id,owner_id").eq("id", id).maybeSingle();
  if (!u.user || !store || store.owner_id !== u.user.id) redirect("/painel");
  const { data: sub } = await supabaseAdmin().from("assinaturas").select("status, planos(bot_nivel)").eq("store_id", id).maybeSingle();
  const nivel = (sub?.planos as unknown as { bot_nivel: number } | null)?.bot_nivel ?? 0;
  if (sub?.status !== "ativo" || !nivel) redirect(`/painel/${id}/bot`);

  let ficha: BotFicha | null = null;
  let modelos: BotModelos | null = null;
  try {
    [ficha, modelos] = await Promise.all([botFicha(id), botModelos()]);
  } catch {
    /* o servidor do robô pode estar fora do ar; a tela avisa abaixo */
  }
  if (!ficha || !modelos) {
    return (
      <div>
        <p><Link href={`/painel/${id}/bot`}>← Plano e Bot</Link></p>
        <h2>Configurar o robô</h2>
        <p className="err">Não consegui falar com o servidor do robô agora. Se você acabou de pagar, espere um minuto e atualize. Se continuar, avise o suporte.</p>
      </div>
    );
  }

  const cap = modelos.niveis[String(nivel)];
  const c = ficha.config;
  const profissional = nivel >= 2;
  const itens = [...c.itens, ...Array.from({ length: 5 }, () => null)];
  const menu = [...c.menu, ...Array.from({ length: Math.max(0, Math.min(9, c.menu.length + 2) - c.menu.length) }, () => null)];

  return (
    <div>
      <p><Link href={`/painel/${id}/bot`}>← Plano e Bot</Link></p>
      <h2>Configurar o robô <small className="muted">({cap.nome})</small></h2>
      {ok && <p className="ok">✓ {ok}</p>}
      {erro && <p className="err">{erro}</p>}
      {ficha.pendencias.length > 0 && (
        <div className="card" style={card}>
          <strong>Falta ajustar:</strong>
          <ul>{ficha.pendencias.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      )}

      <form action={aplicarModelo} className="card" style={card}>
        <input type="hidden" name="store" value={id} />
        <h3>1. Comece por um modelo pronto</h3>
        <p className="muted">Troca o menu, as mensagens e os serviços de exemplo. Seu endereço e WhatsApp são mantidos.</p>
        <select name="segmento" defaultValue="">
          <option value="" disabled>Escolha o tipo de negócio</option>
          {Object.entries(modelos.segmentos).map(([k, s]) => {
            const precisaPro = s.tipo !== "loja" && !cap.acoes.includes("agendar");
            return <option key={k} value={k} disabled={precisaPro}>{s.nome}{precisaPro ? " (precisa do Gauss Profissional)" : ""}</option>;
          })}
        </select>
        <SubmitButton pendingText="Aplicando…" confirm="Aplicar o modelo? Substitui o menu, as mensagens e os itens atuais.">Aplicar modelo</SubmitButton>
      </form>

      <form action={salvarNegocio} className="card" style={card}>
        <input type="hidden" name="store" value={id} />
        <h3>2. Seu negócio e as mensagens</h3>
        <label>Endereço <input name="endereco" defaultValue={c.endereco} maxLength={200} /></label>
        <label>WhatsApp do dono (recebe os avisos) <input name="whatsapp_dono" defaultValue={c.whatsapp_dono} inputMode="numeric" placeholder="11 99999-8888" /></label>
        {Object.entries(MSGS).filter(([k]) => k in c.mensagens && (profissional || !["agendamento_confirmado", "lembrete"].includes(k))).map(([k, rot]) => (
          <label key={k}>{rot}<textarea name={`msg_${k}`} defaultValue={c.mensagens[k]} rows={2} maxLength={1000} /></label>
        ))}
        {profissional ? (
          <label>Lembrar o cliente quantas horas antes do horário (0 desliga)
            <input name="lembrete_horas" type="number" min={0} max={168} defaultValue={c.agenda.lembrete_horas} />
          </label>
        ) : (
          <p className="muted">🔒 Marcação de horário e lembretes são do <strong>Gauss Profissional</strong>.</p>
        )}
        <SubmitButton pendingText="Salvando…">Salvar</SubmitButton>
      </form>

      <form action={salvarMenu} className="card" style={card}>
        <input type="hidden" name="store" value={id} />
        <h3>3. Menu do WhatsApp</h3>
        <p className="muted">Até 9 opções. O cliente responde com o número. Deixe o nome em branco para remover.</p>
        {menu.map((o, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 2fr 3fr", gap: 8, marginBottom: 8 }}>
            <input name={`titulo_${i}`} defaultValue={o?.titulo ?? ""} placeholder="Nome da opção" maxLength={60} />
            <select name={`acao_${i}`} defaultValue={o?.acao ?? ""}>
              <option value="">O que faz…</option>
              {Object.entries(modelos.acoes).map(([k, rot]) => (
                <option key={k} value={k} disabled={!cap.acoes.includes(k)}>{rot}{cap.acoes.includes(k) ? "" : " 🔒 Profissional"}</option>
              ))}
            </select>
            <input name={`texto_${i}`} defaultValue={o?.texto ?? ""} placeholder="Só para “texto fixo”" maxLength={1500} />
          </div>
        ))}
        <SubmitButton pendingText="Salvando…">Salvar menu</SubmitButton>
      </form>

      <form action={salvarItens} className="card" style={card}>
        <input type="hidden" name="store" value={id} />
        <h3>4. Produtos e serviços</h3>
        <p className="muted">Até {cap.max_itens} itens. {profissional ? "Informe a duração (minutos) dos serviços que podem ser marcados." : ""} Deixe o nome em branco para remover.</p>
        {itens.map((it, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "3fr 1fr 1fr 3fr auto", gap: 8, marginBottom: 8, alignItems: "center" }}>
            <input type="hidden" name={`id_${i}`} defaultValue={it?.id ?? ""} />
            <input name={`nome_${i}`} defaultValue={it?.nome ?? ""} placeholder="Nome" maxLength={80} />
            <input name={`preco_${i}`} defaultValue={it?.preco ?? ""} placeholder="Preço" inputMode="decimal" />
            {profissional ? <input name={`duracao_${i}`} defaultValue={it?.duracao_min || ""} placeholder="Minutos" inputMode="numeric" /> : <input name={`duracao_${i}`} type="hidden" defaultValue={0} />}
            <input name={`descricao_${i}`} defaultValue={it?.descricao ?? ""} placeholder="Descrição" maxLength={300} />
            <label><input type="checkbox" name={`disp_${i}`} defaultChecked={it ? it.disponivel : true} /> ativo</label>
          </div>
        ))}
        <SubmitButton pendingText="Salvando…">Salvar itens</SubmitButton>
      </form>

      <form action={sincronizarCatalogo} className="card" style={card}>
        <input type="hidden" name="store" value={id} />
        <h3>Usar os produtos do meu catálogo</h3>
        <p className="muted">Copia os produtos ativos (nome, preço e descrição) para o robô. Os serviços com duração são mantidos.</p>
        <SubmitButton pendingText="Sincronizando…" confirm="Substituir os produtos do robô pelos do catálogo?">Sincronizar catálogo</SubmitButton>
      </form>

      <form action={salvarHorarios} className="card" style={card}>
        <input type="hidden" name="store" value={id} />
        <h3>5. Horário de funcionamento</h3>
        {DIAS.map(([d, rot]) => {
          const p = c.horarios[d] ?? [];
          return (
            <div key={d} style={{ display: "grid", gridTemplateColumns: "90px repeat(4, 1fr)", gap: 8, marginBottom: 6, alignItems: "center" }}>
              <span>{rot}</span>
              <input name={`${d}_a1`} defaultValue={p[0]?.[0] ?? ""} placeholder="abre 09:00" />
              <input name={`${d}_f1`} defaultValue={p[0]?.[1] ?? ""} placeholder="fecha 12:00" />
              <input name={`${d}_a2`} defaultValue={p[1]?.[0] ?? ""} placeholder="abre 14:00" />
              <input name={`${d}_f2`} defaultValue={p[1]?.[1] ?? ""} placeholder="fecha 18:00" />
            </div>
          );
        })}
        {cap.datas_fechadas ? (
          <label>Datas fechadas (AAAA-MM-DD, separadas por vírgula)
            <input name="datas_fechadas" defaultValue={c.datas_fechadas.join(", ")} />
          </label>
        ) : <p className="muted">🔒 Feriados e datas fechadas são do Gauss Profissional.</p>}
        <SubmitButton pendingText="Salvando…">Salvar horários</SubmitButton>
      </form>
    </div>
  );
}
