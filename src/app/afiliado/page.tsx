import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import SubmitButton from "@/components/SubmitButton";
import { brl } from "@/lib/utils";
import { afiliadoAtual, siteUrl } from "@/lib/afiliados/server";
import {
  CARENCIA_DIAS, PAGAMENTO_MINIMO, ROTULO_SITUACAO, comissaoDe, linkDeVenda, mensagemWhats, situacaoComissao,
} from "@/lib/afiliados/config";
import { salvarDadosAfiliado } from "./actions";
import CopyButton from "./CopyButton";

export const metadata: Metadata = { title: "Painel do afiliado" };
export const dynamic = "force-dynamic";

// cartões de venda: conteúdo colado no topo (a grade esticava os botões do cartão mais baixo)
const CARTAO = { padding: "14px 18px", display: "grid", gap: 8, alignContent: "start" } as const;
const ACOES = { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" } as const;

const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const ROTULO_ASSINATURA: Record<string, string> = {
  ativo: "Assinante ativo", pendente: "Aguardando o 1º pagamento", inadimplente: "Pagamento em atraso", cancelado: "Cancelou",
};
// qual situação mostrar quando o indicado tem mais de uma loja: a melhor primeiro
const ORDEM = ["ativo", "inadimplente", "pendente", "cancelado"];

export default async function AfiliadoPage({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string; bemvindo?: string }> }) {
  const sp = await searchParams;
  const { afiliado } = await afiliadoAtual();
  if (!afiliado) redirect("/seja-afiliado");

  const supabase = await supabaseServer(); // as comissões vêm pela RLS: só as do próprio afiliado
  const db = supabaseAdmin();
  const [site, { data: planosDb }, { data: comissoesDb }, { data: indicacoes }] = await Promise.all([
    siteUrl(),
    supabase.from("planos").select("codigo,nome,preco,bot_nivel").eq("ativo", true).gt("preco", 0).order("preco"),
    supabase.from("comissoes").select("id,loja_nome,plano,valor_pago,pct,valor,status,liberada_em,paga_em,created_at").order("created_at", { ascending: false }).limit(2000),
    db.from("indicacoes").select("user_id,created_at").eq("afiliado_id", afiliado.id).order("created_at", { ascending: false }).limit(500),
  ]);
  const planos = (planosDb ?? []).map((p) => ({ ...p, preco: Number(p.preco) }));
  const nomePlano = new Map(planos.map((p) => [p.codigo, p.nome]));
  const comissoes = (comissoesDb ?? []).map((c) => ({ ...c, valor: Number(c.valor), valor_pago: Number(c.valor_pago), pct: Number(c.pct) }));

  // indicados: lojas e assinaturas de cada um (só nome da loja e situação, nunca e-mail)
  const donos = (indicacoes ?? []).map((i) => i.user_id);
  const { data: lojas } = donos.length ? await db.from("stores").select("id,name,owner_id").in("owner_id", donos) : { data: [] };
  const lojaIds = (lojas ?? []).map((l) => l.id);
  const { data: assin } = lojaIds.length ? await db.from("assinaturas").select("store_id,plano,status").in("store_id", lojaIds) : { data: [] };
  const assinDe = new Map((assin ?? []).map((a) => [a.store_id, a]));
  const indicados = (indicacoes ?? []).map((i) => {
    const minhas = (lojas ?? []).filter((l) => l.owner_id === i.user_id);
    const status = minhas
      .map((l) => assinDe.get(l.id)?.status)
      .filter((s): s is string => !!s)
      .sort((a, b) => ORDEM.indexOf(a) - ORDEM.indexOf(b))[0];
    const planoCod = minhas.map((l) => assinDe.get(l.id)).find((a) => a?.status === status)?.plano;
    return { desde: i.created_at, lojas: minhas.map((l) => l.name), status, plano: planoCod ? nomePlano.get(planoCod) ?? planoCod : null };
  });

  const agora = new Date();
  const soma = (f: (c: (typeof comissoes)[number]) => boolean) => comissoes.filter(f).reduce((s, c) => s + c.valor, 0);
  const sit = (c: (typeof comissoes)[number]) => situacaoComissao(c, agora);
  const emCarencia = soma((c) => sit(c) === "carencia");
  const disponivel = soma((c) => sit(c) === "disponivel");
  const recebido = soma((c) => c.status === "paga");
  const ativos = indicados.filter((i) => i.status === "ativo").length;

  const linkGeral = linkDeVenda(site, afiliado.codigo);
  const linkGauss = linkDeVenda(site, afiliado.codigo, "gauss");
  const wa = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
  const msgGeral = `Oi! Conhece o Vitrine Zap? Você monta seu catálogo online, recebe pedidos pelo WhatsApp e ainda pode ter um robô que atende seus clientes (Gauss Bot). Comece grátis aqui: ${linkGeral}`;

  return (
    <>
      <div className="between">
        <div>
          <h1>Painel do afiliado</h1>
          <p className="muted" style={{ margin: 0 }}>
            Olá, {afiliado.nome.split(" ")[0]}! Seu código: <span className="chip">{afiliado.codigo}</span> · comissão de <b>{afiliado.comissao_pct}%</b> por mensalidade paga
          </p>
        </div>
        <Link className="btn sm" href="/seja-afiliado#regras">Regras do programa</Link>
      </div>

      {sp.bemvindo && <p className="ok">✓ Cadastro feito! Copie seu link abaixo e comece a divulgar.</p>}
      {sp.ok && <p className="ok">✓ {sp.ok}</p>}
      {sp.erro && <p className="err">{sp.erro}</p>}
      {!afiliado.ativo && <p className="err">Seu cadastro está suspenso: os links não geram comissão nova. Fale com o suporte.</p>}
      {!afiliado.chave_pix && <p className="err">Cadastre sua chave Pix em “Dados para receber” para conseguirmos fazer o repasse.</p>}

      <div className="stats" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
        <div className="card stat"><b>{afiliado.cliques}</b><span>visitas no seu link</span></div>
        <div className="card stat"><b>{indicados.length}</b><span>cadastros</span></div>
        <div className="card stat"><b>{ativos}</b><span>assinantes ativos</span></div>
        <div className="card stat"><b>{brl(disponivel)}</b><span>disponível para repasse</span></div>
        <div className="card stat"><b>{brl(emCarencia)}</b><span>em carência ({CARENCIA_DIAS} dias)</span></div>
        <div className="card stat"><b>{brl(recebido)}</b><span>já recebido</span></div>
      </div>
      <p className="muted" style={{ marginTop: -4 }}>
        Repasse por Pix a partir de {brl(PAGAMENTO_MINIMO)} disponíveis. Quando o saldo disponível passar disso, o pagamento sai para a sua chave Pix.
      </p>

      <h2 id="vender" style={{ marginTop: 24 }}>Divulgue e venda</h2>
      <p className="muted">Quem entrar por estes links e assinar fica ligado a você. Escolha o plano que quer vender: o link já abre a página dele.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
        <div className="card" style={CARTAO}>
          <strong>Link geral</strong>
          <small className="muted" style={{ wordBreak: "break-all" }}>{linkGeral}</small>
          <div style={ACOES}>
            <CopyButton text={linkGeral} />
            <a className="btn sm whats" href={wa(msgGeral)} target="_blank" rel="noreferrer">Enviar no WhatsApp</a>
          </div>
        </div>
        <div className="card" style={CARTAO}>
          <strong>Gauss Bot (página do robô)</strong>
          <small className="muted" style={{ wordBreak: "break-all" }}>{linkGauss}</small>
          <div style={ACOES}>
            <CopyButton text={linkGauss} />
            <a className="btn sm whats" href={wa(`Oi! Conhece o Gauss Bot? É um robô que atende seus clientes no WhatsApp, mostra produtos e recebe pedidos por você. Veja aqui: ${linkGauss}`)} target="_blank" rel="noreferrer">Enviar no WhatsApp</a>
          </div>
        </div>
        {planos.map((p) => {
          const link = linkDeVenda(site, afiliado.codigo, p.codigo);
          const texto = mensagemWhats({ nome: p.nome, preco: p.preco, link, bot: p.bot_nivel > 0 });
          return (
            <div key={p.codigo} className="card" style={CARTAO}>
              <strong>{p.nome}</strong>
              <span>{brl(p.preco)}/mês · você ganha <b className="ok">{brl(comissaoDe(p.preco, afiliado.comissao_pct))}/mês</b></span>
              <small className="muted" style={{ wordBreak: "break-all" }}>{link}</small>
              <div style={ACOES}>
                <CopyButton text={link} />
                <CopyButton text={texto} label="Copiar mensagem" />
                <a className="btn sm whats" href={wa(texto)} target="_blank" rel="noreferrer">WhatsApp</a>
              </div>
            </div>
          );
        })}
      </div>

      <h2 id="indicados" style={{ marginTop: 28 }}>Seus indicados</h2>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr style={{ textAlign: "left" }}><th>Desde</th><th>Catálogo</th><th>Situação</th><th>Plano</th></tr></thead>
          <tbody>
            {indicados.map((i, n) => (
              <tr key={n}>
                <td>{dia(i.desde)}</td>
                <td>{i.lojas.length ? i.lojas.join(", ") : <span className="muted">Ainda não criou catálogo</span>}</td>
                <td>{i.status ? ROTULO_ASSINATURA[i.status] ?? i.status : <span className="muted">Cadastrado (plano grátis)</span>}</td>
                <td>{i.plano ?? "—"}</td>
              </tr>
            ))}
            {!indicados.length && <tr><td colSpan={4} className="muted">Ninguém se cadastrou pelo seu link ainda. Copie um link acima e mande para um lojista.</td></tr>}
          </tbody>
        </table>
      </div>

      <h2 id="comissoes" style={{ marginTop: 28 }}>Comissões</h2>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr style={{ textAlign: "left" }}><th>Data</th><th>Catálogo</th><th>Plano</th><th>Pago</th><th>%</th><th>Você ganha</th><th>Situação</th></tr></thead>
          <tbody>
            {comissoes.slice(0, 100).map((c) => {
              const s = sit(c);
              return (
                <tr key={c.id}>
                  <td>{dia(c.created_at)}</td>
                  <td>{c.loja_nome ?? "—"}</td>
                  <td>{c.plano ? nomePlano.get(c.plano) ?? c.plano : "—"}</td>
                  <td>{brl(c.valor_pago)}</td>
                  <td>{c.pct}%</td>
                  <td><b>{brl(c.valor)}</b></td>
                  <td>
                    {ROTULO_SITUACAO[s]}
                    {s === "carencia" && <small className="muted"> · libera em {dia(c.liberada_em)}</small>}
                    {s === "paga" && c.paga_em && <small className="muted"> · {dia(c.paga_em)}</small>}
                  </td>
                </tr>
              );
            })}
            {!comissoes.length && <tr><td colSpan={7} className="muted">As comissões aparecem aqui quando um indicado pagar uma mensalidade.</td></tr>}
          </tbody>
        </table>
      </div>

      <h2 id="dados" style={{ marginTop: 28 }}>Dados para receber</h2>
      <form action={salvarDadosAfiliado} className="card form" style={{ padding: 20, maxWidth: 520 }}>
        <label>Seu nome<input name="nome" defaultValue={afiliado.nome} required minLength={2} maxLength={80} /></label>
        <label>Chave Pix <small>(CPF, e-mail, celular ou chave aleatória)</small>
          <input name="chave_pix" defaultValue={afiliado.chave_pix ?? ""} maxLength={140} placeholder="Onde depositamos suas comissões" />
        </label>
        <SubmitButton className="btn primary" pendingText="Salvando…">Salvar</SubmitButton>
      </form>
    </>
  );
}
