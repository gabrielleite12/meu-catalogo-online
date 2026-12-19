import { ownerCtx, loadCostData, isMissingTable, MIGRATION_HINT } from "@/lib/gestao/server";
import { fixedPerUnit, money, percentOfPrice, pctFmt } from "@/lib/gestao/calc";
import SubmitButton from "@/components/SubmitButton";
import { apagarGasto, criarGasto, salvarFinanceiro, salvarGasto } from "./actions";

const v = (x: number) => (x ? String(x).replace(".", ",") : "");

export default async function Gastos({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const { id } = await params;
  const { ok, erro } = await searchParams;
  const { supabase, store } = await ownerCtx(id, "gestao");
  const data = await loadCostData(supabase, id);
  if (data.error && isMissingTable(data.error)) return <><h2>Gastos fixos</h2><p className="err">{MIGRATION_HINT}</p></>;

  const { finance: f, fixed } = data;
  const monthly = fixed.filter((x) => x.active && x.kind === "valor").reduce((a, x) => a + x.amount, 0);
  const pctFixed = fixed.filter((x) => x.active && x.kind === "percentual").reduce((a, x) => a + x.amount, 0);
  const perUnit = fixedPerUnit(f, fixed);
  const totalPct = percentOfPrice(f, undefined, fixed);
  const service = store.business_type === "servicos";

  return (
    <>
      <h2>Gastos fixos e metas</h2>
      <p className="muted">O que você paga todo mês independente de vender (aluguel, luz, internet) e o que sai de cada venda em porcentagem (sócio, taxa da maquininha). O sistema divide isso no preço de cada item para você saber o lucro de verdade.</p>
      {ok && <p className="ok">✓ {ok}</p>}
      {erro && <p className="err">{erro}</p>}

      <div className="g-kpis">
        <div className="g-kpi"><span>Gastos fixos por mês</span><b>{money(monthly)}</b></div>
        <div className="g-kpi"><span>Rateio em cada {service ? "atendimento" : "venda"}</span><b>{perUnit > 0 ? money(perUnit) : "—"}</b><small>{f.expected_monthly_units > 0 ? `com ${f.expected_monthly_units} ${service ? "atendimentos" : "vendas"}/mês` : "informe quanto vende por mês"}</small></div>
        <div className="g-kpi"><span>Sai do preço em %</span><b>{pctFmt(totalPct)}</b><small>cartão + imposto + % fixos{pctFixed ? ` (${pctFmt(pctFixed)} de sócio/ponto)` : ""}</small></div>
      </div>

      <div className="g-two">
        <section className="card g-card">
          <h3 className="g-h">Seus gastos</h3>
          {fixed.length === 0 && <p className="muted">Nenhum gasto cadastrado. Adicione o aluguel, a luz ou uma porcentagem para outra pessoa.</p>}
          <div className="g-list">
            {fixed.map((x) => (
              <details key={x.id} className={`g-det${x.active ? "" : " off"}`}>
                <summary><span>{x.name}</span><b>{x.kind === "percentual" ? `${pctFmt(x.amount)} do preço` : `${money(x.amount)}/mês`}</b></summary>
                <form action={salvarGasto} className="form g-form">
                  <input type="hidden" name="store" value={id} /><input type="hidden" name="cost" value={x.id} />
                  <label>Nome<input name="name" defaultValue={x.name} required maxLength={80} /></label>
                  <div className="row2">
                    <label>Tipo
                      <select name="kind" defaultValue={x.kind}><option value="valor">Valor por mês (R$)</option><option value="percentual">Porcentagem do que vendo (%)</option></select>
                    </label>
                    <label>Valor<input name="amount" inputMode="decimal" defaultValue={v(x.amount)} required /></label>
                  </div>
                  <label className="check"><input type="checkbox" name="active" defaultChecked={x.active} /> <span>Contar este gasto nas contas</span></label>
                  <SubmitButton className="btn primary sm" pendingText="Salvando…">Salvar</SubmitButton>
                </form>
                <form action={apagarGasto}>
                  <input type="hidden" name="store" value={id} /><input type="hidden" name="cost" value={x.id} />
                  <SubmitButton className="btn danger sm" confirm={`Apagar “${x.name}”?`} pendingText="Apagando…">Apagar</SubmitButton>
                </form>
              </details>
            ))}
          </div>
          <form action={criarGasto} className="form g-form g-inline">
            <input type="hidden" name="store" value={id} />
            <h4 className="g-h sm">Adicionar gasto</h4>
            <label>Nome<input name="name" required maxLength={80} placeholder="Aluguel, luz, internet, 20% do sócio…" /></label>
            <div className="row2">
              <label>Tipo
                <select name="kind" defaultValue="valor"><option value="valor">Valor por mês (R$)</option><option value="percentual">Porcentagem do que vendo (%)</option></select>
              </label>
              <label>Valor<input name="amount" inputMode="decimal" required placeholder="1500,00 ou 20" /></label>
            </div>
            <SubmitButton className="btn primary sm" pendingText="Adicionando…">Adicionar</SubmitButton>
          </form>
        </section>

        <aside className="g-side">
          <form action={salvarFinanceiro} className="card g-card form g-form">
            <input type="hidden" name="store" value={id} />
            <h3 className="g-h">Metas e taxas</h3>
            <label>Quantas {service ? "atendimentos" : "vendas"} você espera por mês?
              <input name="expected_monthly_units" inputMode="numeric" defaultValue={f.expected_monthly_units || ""} placeholder="Ex.: 400" />
              <small>Os gastos fixos em R$ são divididos por esse número. Deixe em branco para não ratear.</small>
            </label>
            <label>Quanto vale a sua hora (R$)
              <input name="hour_value" inputMode="decimal" defaultValue={v(f.hour_value)} placeholder="Ex.: 40" />
              <small>Usado para calcular a mão de obra pelo tempo (30 min × valor da hora).</small>
            </label>
            <div className="row2">
              <label>Taxa do cartão (%)<input name="card_fee_pct" inputMode="decimal" defaultValue={v(f.card_fee_pct)} placeholder="Ex.: 3,5" /></label>
              <label>Imposto (%)<input name="tax_pct" inputMode="decimal" defaultValue={v(f.tax_pct)} placeholder="Ex.: 6" /></label>
            </div>
            <label>Margem de lucro desejada (%)
              <input name="target_margin_pct" inputMode="decimal" defaultValue={v(f.target_margin_pct)} placeholder="30" />
              <small>Usada para sugerir o preço de venda em cada ficha.</small>
            </label>
            <SubmitButton className="btn primary" pendingText="Salvando…">Salvar metas</SubmitButton>
          </form>
        </aside>
      </div>
    </>
  );
}
