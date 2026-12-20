import { supabaseServer } from "@/lib/supabase/server";
import SubmitButton from "@/components/SubmitButton";
import { brl } from "@/lib/utils";
import Link from "next/link";
import { contratarPlano, cancelarPlano, mudarPlano } from "./actions";
import BotConnect from "./BotConnect";
import { cookies } from "next/headers";
import { COOKIE_PLANO, normalizarPlano } from "@/lib/afiliados/config";

const ROTULO: Record<string, string> = {
  pendente: "Aguardando o primeiro pagamento",
  ativo: "Ativo",
  inadimplente: "Pagamento em atraso: recursos pausados",
  cancelado: "Cancelado",
};

interface Plano { codigo: string; nome: string; preco: number; max_produtos: number; bot_nivel: number }
const NIVEL = ["", "Gauss Essencial", "Gauss Profissional", "Gauss Premium"];

export default async function PlanoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; erro?: string }>;
}) {
  const { id } = await params;
  const { ok, erro } = await searchParams;
  const supabase = await supabaseServer();
  const [{ data: sub }, { data: planos }, { count }] = await Promise.all([
    supabase.from("assinaturas").select("plano,status,valor,fatura_url,ativo_ate").eq("store_id", id).maybeSingle(),
    supabase.from("planos").select("codigo,nome,preco,max_produtos,bot_nivel").eq("ativo", true).order("preco"),
    supabase.from("products").select("id", { count: "exact", head: true }).eq("store_id", id),
  ]);
  const lista = (planos ?? []) as Plano[];
  const atual = lista.find((p) => p.codigo === sub?.plano);
  const emAndamento = !!sub && sub.status !== "cancelado";
  const comBotAtivo = sub?.status === "ativo" && (atual?.bot_nivel ?? 0) > 0;
  // Veio de um link de venda de um plano específico (/r/CODIGO?p=plano)? Já deixa esse plano marcado.
  const sugerido = normalizarPlano((await cookies()).get(COOKIE_PLANO)?.value);
  const pagos = lista.filter((p) => p.preco > 0);
  const marcado = pagos.some((p) => p.codigo === sugerido) ? sugerido : pagos[0]?.codigo;

  return (
    <div>
      <h2>Plano e Bot de WhatsApp</h2>
      <p className="muted">
        Escolha só o Gauss Bot (robô de atendimento no WhatsApp), só o catálogo com mais produtos, ou os dois juntos.
        Pagamento mensal por Pix, boleto ou cartão. Você usa {count ?? 0} produto(s).
      </p>
      {ok && <p className="ok">✓ {ok}</p>}
      {erro && <p className="err">{erro}</p>}

      {sub && (
        <div className="card" style={{ padding: "14px 18px", margin: "16px 0" }}>
          <small className="muted">Seu plano</small>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{atual?.nome ?? sub.plano}: {ROTULO[sub.status]}</div>
          {sub.status === "ativo" && sub.ativo_ate && (
            <small className="muted">Pago até {new Date(sub.ativo_ate).toLocaleDateString("pt-BR")}</small>
          )}
          {sub.fatura_url && (sub.status === "pendente" || sub.status === "inadimplente") && (
            <p><a className="btn" href={sub.fatura_url} target="_blank" rel="noreferrer">Pagar agora ↗</a></p>
          )}
        </div>
      )}

      {!emAndamento && (
        <form action={contratarPlano} className="card" style={{ padding: "14px 18px", marginBottom: 16 }}>
          <input type="hidden" name="store" value={id} />
          <fieldset style={{ border: 0, padding: 0, margin: "0 0 12px" }}>
            <legend>Plano</legend>
            {pagos.map((p) => (
              <label key={p.codigo} style={{ display: "block", margin: "6px 0" }}>
                <input type="radio" name="plano" value={p.codigo} defaultChecked={p.codigo === marcado} required />{" "}
                <strong>{p.nome}</strong>: {brl(p.preco)}/mês, até {p.max_produtos} produtos{p.bot_nivel ? `, com ${NIVEL[p.bot_nivel]}` : ""}
              </label>
            ))}
          </fieldset>
          <label>Nome ou razão social <input name="nome" placeholder="Como aparece no documento" /></label>
          <label>CPF ou CNPJ (só números) * <input name="cpfCnpj" inputMode="numeric" required /></label>
          <SubmitButton pendingText="Criando…">Assinar</SubmitButton>
        </form>
      )}

      {comBotAtivo && (
        <div className="card" style={{ padding: "14px 18px", marginBottom: 16 }}>
          <h3>Seu robô: {NIVEL[atual!.bot_nivel]}</h3>
          <p>
            <Link className="btn" href={`/painel/${id}/bot/configurar`}>Configurar o robô</Link>{" "}
            {(atual?.bot_nivel ?? 0) >= 2 && <Link className="btn" href={`/painel/${id}/bot/agenda`}>Ver a agenda do robô</Link>}
          </p>
          <h3>Conectar o WhatsApp da loja</h3>
          <BotConnect store={id} />
        </div>
      )}

      {sub && (sub.status === "ativo" || sub.status === "pendente") && (
        <form action={mudarPlano} className="card" style={{ padding: "14px 18px", marginBottom: 16 }}>
          <input type="hidden" name="store" value={id} />
          <h3>Trocar de plano</h3>
          <select name="plano" defaultValue="">
            <option value="" disabled>Escolha o novo plano</option>
            {lista.filter((p) => p.preco > 0 && p.codigo !== sub.plano).map((p) => (
              <option key={p.codigo} value={p.codigo}>{p.nome}: {brl(p.preco)}/mês</option>
            ))}
          </select>
          <SubmitButton pendingText="Trocando…" confirm="Trocar de plano? O novo valor vale a partir da próxima cobrança e o robô se ajusta ao novo nível.">Trocar plano</SubmitButton>
        </form>
      )}

      {emAndamento && (
        <form action={cancelarPlano}>
          <input type="hidden" name="store" value={id} />
          <SubmitButton className="btn danger" pendingText="Cancelando…" confirm="Cancelar a assinatura? O bot (se houver) é desligado e o limite de produtos volta ao do plano grátis.">
            Cancelar assinatura
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
