import Link from "next/link";
import { ownerCtx } from "@/lib/gestao/server";
import { money } from "@/lib/gestao/calc";
import SubmitButton from "@/components/SubmitButton";
import { criarMesas, salvarSalao } from "./actions";
import { MIGRATION_SALAO } from "./util";
import AutoRefresh from "../cozinha/AutoRefresh";

export const dynamic = "force-dynamic";

export default async function Mesas({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const { id } = await params;
  const { ok, erro } = await searchParams;
  const { supabase } = await ownerCtx(id, "salao");
  const [mesas, contas, chamados, fin] = await Promise.all([
    supabase.from("mesas").select("id,numero,nome,lugares,ativa").eq("store_id", id).order("numero"),
    supabase.from("mesa_contas").select("id,mesa_id,aberta_em,mesa_itens(qtd,preco,cancelado)").eq("store_id", id).eq("status", "aberta"),
    supabase.from("mesa_chamados").select("mesa_id,tipo").eq("store_id", id).eq("atendido", false),
    supabase.from("store_finance").select("service_fee_pct,pix_key,pix_name,pix_city").eq("store_id", id).maybeSingle(),
  ]);
  const semTabelas = !!mesas.error;
  const contaDe = new Map((contas.data ?? []).map((c) => [c.mesa_id, c]));
  const chamadoDe = new Map<string, Set<string>>();
  (chamados.data ?? []).forEach((c) => { (chamadoDe.get(c.mesa_id) ?? chamadoDe.set(c.mesa_id, new Set()).get(c.mesa_id)!).add(c.tipo); });
  const f = fin.data;

  return (
    <>
      <AutoRefresh every={8000} />
      <div className="between">
        <h2>Salão e mesas</h2>
        <div className="g-actions">
          <Link className="btn" href={`/painel/${id}/cozinha`}>Cozinha</Link>
          <Link className="btn" href={`/painel/${id}/mesas/qr`}>Imprimir QR Codes</Link>
        </div>
      </div>
      <p className="muted">Cada mesa tem um QR Code. O cliente escaneia, vê o cardápio e pede pelo celular; o pedido cai na Cozinha e a conta da mesa vai somando. Você fecha a conta aqui e a venda entra nos Resultados.</p>
      {ok && <p className="ok">✓ {ok}</p>}
      {erro && <p className="err">{erro}</p>}
      {semTabelas && <p className="err">{/does not exist|schema cache|relation|Could not find/i.test(mesas.error!.message) ? MIGRATION_SALAO : mesas.error!.message}</p>}

      {!semTabelas && (
        <section className="g-tables" aria-label="Mesas">
          {(mesas.data ?? []).length === 0 && <p className="muted">Nenhuma mesa ainda. Crie as mesas abaixo.</p>}
          {(mesas.data ?? []).map((m) => {
            const c = contaDe.get(m.id);
            const ch = chamadoDe.get(m.id);
            const total = c ? (c.mesa_itens ?? []).filter((i) => !i.cancelado).reduce((a, i) => a + i.qtd * Number(i.preco), 0) : 0;
            const estado = !m.ativa ? "off" : ch?.has("conta") ? "conta" : ch?.has("garcom") ? "chama" : c ? "ocupada" : "livre";
            const rotulo = { off: "desativada", conta: "pediu a conta", chama: "chamando", ocupada: "ocupada", livre: "livre" }[estado];
            return (
              <Link key={m.id} href={`/painel/${id}/mesas/${m.id}`} className={`g-table-card ${estado}`}>
                <span className="gn">{m.numero}</span>
                <b>{m.nome || `Mesa ${m.numero}`}</b>
                <span className="gs">{rotulo}</span>
                <span className="gt">{c ? money(total) : `${m.lugares} lugares`}</span>
              </Link>
            );
          })}
        </section>
      )}

      <div className="g-two">
        <form action={criarMesas} className="card g-card form">
          <h3 className="g-h">Criar mesas</h3>
          <input type="hidden" name="store" value={id} />
          <div className="row2">
            <label>Quantas mesas<input name="qtd" inputMode="numeric" defaultValue="10" required /></label>
            <label>Lugares em cada<input name="lugares" inputMode="numeric" defaultValue="4" required /></label>
          </div>
          <p className="g-hint">As novas continuam a numeração. Depois você pode dar nome (ex.: “Varanda 1”) e desativar mesas.</p>
          <SubmitButton className="btn primary" pendingText="Criando…">Criar mesas</SubmitButton>
        </form>

        <form action={salvarSalao} className="card g-card form">
          <h3 className="g-h">Configurações do salão</h3>
          <input type="hidden" name="store" value={id} />
          <label>Taxa de serviço (%)<input name="taxa" inputMode="decimal" defaultValue={String(f?.service_fee_pct ?? 10).replace(".", ",")} /></label>
          <p className="g-hint">Entra na conta da mesa (você pode tirar na hora de cobrar). É repassada à equipe: não conta como receita da loja nos Resultados.</p>
          <label>Chave Pix da loja<input name="pix_key" defaultValue={f?.pix_key ?? ""} maxLength={80} placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória" /></label>
          <div className="row2">
            <label>Nome no Pix<input name="pix_name" defaultValue={f?.pix_name ?? ""} maxLength={25} placeholder="Como aparece no banco" /></label>
            <label>Cidade<input name="pix_city" defaultValue={f?.pix_city ?? ""} maxLength={15} /></label>
          </div>
          <p className="g-hint">Com a chave, o Balcão e a conta da mesa mostram o QR do Pix com o valor. A confirmação do pagamento é sua, no app do banco.</p>
          <SubmitButton className="btn primary" pendingText="Salvando…">Salvar</SubmitButton>
        </form>
      </div>
    </>
  );
}
