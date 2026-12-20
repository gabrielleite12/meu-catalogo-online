import type { Metadata } from "next";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import { supabaseServer } from "@/lib/supabase/server";
import { brl } from "@/lib/utils";
import { afiliadoAtual } from "@/lib/afiliados/server";
import { CARENCIA_DIAS, COMISSAO_PADRAO, PAGAMENTO_MINIMO, comissaoDe } from "@/lib/afiliados/config";
import AfiliadoForm from "./AfiliadoForm";

export const metadata: Metadata = {
  title: "Seja afiliado: ganhe indicando o Vitrine Zap e o Gauss Bot",
  description: `Indique lojistas, venda os planos e o robô de WhatsApp Gauss Bot e receba ${COMISSAO_PADRAO}% de cada mensalidade paga, todo mês.`,
};

export const dynamic = "force-dynamic";

const NIVEL = ["Catálogo", "Gauss Essencial", "Gauss Profissional", "Gauss Premium"];

export default async function SejaAfiliadoPage() {
  const supabase = await supabaseServer();
  const [{ userId, afiliado }, { data: planos }, { data: u }] = await Promise.all([
    afiliadoAtual(),
    supabase.from("planos").select("codigo,nome,preco,bot_nivel").eq("ativo", true).gt("preco", 0).order("preco"),
    supabase.auth.getUser(),
  ]);
  const meta = (u.user?.user_metadata ?? {}) as { full_name?: string; name?: string };
  const nomeInicial = meta.full_name ?? meta.name ?? "";

  return (
    <>
      <SiteHeader />
      <main className="wrap">
        <section className="hero">
          <h1>Ganhe indicando o Vitrine Zap e o Gauss Bot</h1>
          <p style={{ fontSize: 18, maxWidth: 640, margin: "0 auto 16px" }}>
            Indique lojistas e venda os planos do catálogo e o robô de WhatsApp. Você recebe <b>{COMISSAO_PADRAO}% de cada mensalidade paga</b>,
            todo mês, enquanto o cliente continuar assinando.
          </p>
          {afiliado ? (
            <Link className="btn primary" href="/afiliado">Ir para meu painel de afiliado</Link>
          ) : userId ? (
            <a className="btn primary" href="#cadastro">Quero ser afiliado</a>
          ) : (
            <Link className="btn primary" href="/login?next=/seja-afiliado">Entrar com Google e começar</Link>
          )}
        </section>

        <h2>Como funciona</h2>
        <ol style={{ lineHeight: 1.9 }}>
          <li><b>Cadastre-se grátis.</b> Você ganha um código e um link só seu.</li>
          <li><b>Divulgue.</b> No painel há um link e uma mensagem pronta para o WhatsApp de cada plano e do Gauss Bot.</li>
          <li><b>O cliente assina.</b> Quem entra pelo seu link e paga um plano fica ligado a você.</li>
          <li><b>Você recebe por Pix.</b> A cada mensalidade confirmada você ganha a sua parte, mês após mês.</li>
        </ol>

        <h2>Quanto você ganha por cliente</h2>
        <p className="muted">Valor por mês, com a comissão de {COMISSAO_PADRAO}%. É um exemplo: o ganho total depende de quantos clientes assinarem.</p>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr style={{ textAlign: "left" }}><th>Plano</th><th>Cliente paga</th><th>Você ganha</th></tr></thead>
            <tbody>
              {(planos ?? []).map((p) => (
                <tr key={p.codigo}>
                  <td>{p.nome}{p.bot_nivel > 0 && <small className="muted"> · {NIVEL[p.bot_nivel]}</small>}</td>
                  <td>{brl(Number(p.preco))}/mês</td>
                  <td><b>{brl(comissaoDe(Number(p.preco), COMISSAO_PADRAO))}/mês</b></td>
                </tr>
              ))}
              {!planos?.length && <tr><td colSpan={3} className="muted">Os planos aparecem aqui assim que estiverem à venda.</td></tr>}
            </tbody>
          </table>
        </div>

        <h2 id="regras" style={{ marginTop: 28 }}>Regras do programa</h2>
        <ul style={{ lineHeight: 1.8 }}>
          <li>A comissão é de {COMISSAO_PADRAO}% sobre <b>cada pagamento confirmado</b> do cliente indicado, enquanto a assinatura estiver em dia. Se ele cancelar ou atrasar, não há comissão nova.</li>
          <li>O cliente fica ligado ao <b>primeiro afiliado</b> pelo qual entrou. Quem já assina um plano não pode ser indicado depois.</li>
          <li>Cada comissão fica em <b>carência de {CARENCIA_DIAS} dias</b> (prazo de estorno do pagamento) e depois fica disponível. Se o pagamento for devolvido, a comissão é cancelada.</li>
          <li>O repasse é feito por <b>Pix</b>, a partir de {brl(PAGAMENTO_MINIMO)} acumulados. Abaixo disso, o saldo segue acumulando.</li>
          <li>É proibido indicar a si mesmo, usar contas falsas ou divulgar com informação enganosa. O descumprimento suspende o cadastro e as comissões não pagas.</li>
          <li>O Vitrine Zap pode alterar o percentual e as regras para vendas futuras, avisando no painel. As comissões já geradas não mudam.</li>
        </ul>

        <div id="cadastro" style={{ marginTop: 28 }}>
          {afiliado ? (
            <p>Você já é afiliado. <Link href="/afiliado" style={{ textDecoration: "underline" }}>Abrir meu painel</Link></p>
          ) : userId ? (
            <AfiliadoForm nomeInicial={nomeInicial} />
          ) : (
            <p><Link className="btn primary" href="/login?next=/seja-afiliado">Entrar com Google para me cadastrar</Link></p>
          )}
        </div>
      </main>
    </>
  );
}
