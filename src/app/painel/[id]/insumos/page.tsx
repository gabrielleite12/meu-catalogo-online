import { ownerCtx, loadCostData, isMissingTable, MIGRATION_HINT } from "@/lib/gestao/server";
import { fmtQty, money, moneyFine, stockLevel } from "@/lib/gestao/calc";
import SubmitButton from "@/components/SubmitButton";
import { EntryForm, FactorField, NewSupplyForm, type SupplyLite } from "./SupplyForms";
import { ajustarInsumo, removerInsumo, salvarInsumo } from "./actions";

const KIND: Record<string, string> = { entrada: "Entrada", venda: "Venda", perda: "Perda", ajuste: "Ajuste" };

export default async function Insumos({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string; entrada?: string }> }) {
  const { id } = await params;
  const { ok, erro, entrada } = await searchParams;
  const { supabase } = await ownerCtx(id, "gestao");
  const data = await loadCostData(supabase, id);
  if (data.error && isMissingTable(data.error)) return <><h2>Insumos e estoque</h2><p className="err">{MIGRATION_HINT}</p></>;

  const supplies = [...data.supplies.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const { data: movesRaw } = await supabase.from("supply_moves").select("id,supply_id,kind,qty,buy_qty,total_cost,supplier,created_at").eq("store_id", id).order("created_at", { ascending: false }).limit(12);
  const moves = movesRaw ?? [];
  const stockValue = supplies.reduce((a, s) => a + Math.max(0, s.stock) * s.avg_cost, 0);
  const low = supplies.filter((s) => s.active && stockLevel(s) !== "ok").length;
  const lite: SupplyLite[] = supplies.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name, unit: s.unit, buy_unit: s.buy_unit, factor: s.factor, stock: s.stock, avg_cost: s.avg_cost }));

  return (
    <>
      <h2>Insumos e estoque</h2>
      <p className="muted">Insumo é tudo o que você <b>compra</b> para vender: alface, gilete, farinha, tecido. Diga como compra (caixa, kg, cabeça) e como usa (folha, g, unidade): o <b>fator de conversão</b> faz a ponte e o custo de cada pedacinho aparece sozinho nas fichas.</p>
      {ok && <p className="ok">✓ {ok}</p>}
      {erro && <p className="err">{erro}</p>}

      <div className="g-kpis">
        <div className="g-kpi"><span>Insumos</span><b>{supplies.length}</b></div>
        <div className="g-kpi"><span>Dinheiro parado no estoque</span><b>{money(stockValue)}</b></div>
        <div className={`g-kpi${low ? " warn" : ""}`}><span>Acabando ou em falta</span><b>{low}</b></div>
      </div>

      <div className="g-two">
        <section className="card g-card">
          <h3 className="g-h">Seu estoque</h3>
          {supplies.length === 0 ? (
            <p className="muted">Nada por aqui ainda. Crie o primeiro insumo ao lado — ou aplique um <a href={`/painel/${id}/modelos`}>modelo de negócio</a> que já traz uma lista pronta.</p>
          ) : (
            <div className="table-scroll">
              <table className="g-table">
                <thead><tr><th>Insumo</th><th className="r">Estoque</th><th className="r">Custo médio</th><th></th></tr></thead>
                <tbody>
                  {supplies.map((s) => {
                    const lv = stockLevel(s);
                    return (
                      <tr key={s.id} className={s.active ? "" : "off"}>
                        <td>
                          <b>{s.name}</b>
                          <div className="g-sub">1 {s.buy_unit} = {fmtQty(s.factor)} {s.unit}</div>
                        </td>
                        <td className="r">
                          <span className={`g-pill ${lv}`}>{fmtQty(s.stock)} {s.unit}</span>
                          {s.factor > 1 && <div className="g-sub">≈ {fmtQty(s.stock / s.factor)} {s.buy_unit}</div>}
                        </td>
                        <td className="r">{moneyFine(s.avg_cost)}<div className="g-sub">por {s.unit}</div></td>
                        <td className="r"><a className="btn sm" href={`?entrada=${s.id}#entrada`}>+ Entrada</a></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {supplies.length > 0 && (
            <div className="g-edit">
              <h4>Ajustar, corrigir ou apagar</h4>
              {supplies.map((s) => (
                <details key={s.id} className="g-det">
                  <summary>{s.name}</summary>
                  <form action={salvarInsumo} className="form g-form">
                    <input type="hidden" name="store" value={id} /><input type="hidden" name="supply" value={s.id} />
                    <label>Nome<input name="name" defaultValue={s.name} required maxLength={80} /></label>
                    <div className="row2">
                      <label>Unidade de uso<input name="unit" defaultValue={s.unit} maxLength={20} /></label>
                      <label>Unidade de compra<input name="buy_unit" defaultValue={s.buy_unit} maxLength={30} /></label>
                    </div>
                    <FactorField unit={s.unit} buyUnit={s.buy_unit} initial={s.factor} />
                    <label>Avisar quando restar menos de<input name="min_stock" inputMode="decimal" defaultValue={s.min_stock ?? ""} /></label>
                    <label className="check"><input type="checkbox" name="active" defaultChecked={s.active} /> <span>Em uso (desmarque para esconder das receitas novas)</span></label>
                    <SubmitButton className="btn primary sm" pendingText="Salvando…">Salvar insumo</SubmitButton>
                  </form>
                  <form action={ajustarInsumo} className="form g-form g-inline">
                    <input type="hidden" name="store" value={id} /><input type="hidden" name="supply" value={s.id} />
                    <label>Quantidade ({s.unit})<input name="delta" inputMode="decimal" placeholder="Ex.: 20" required /></label>
                    <label>O que foi
                      <select name="kind" defaultValue="perda">
                        <option value="perda">Perda ou sobra estragada (tira do estoque)</option>
                        <option value="ajuste">Ajuste de contagem (use − para tirar)</option>
                      </select>
                    </label>
                    <label>Observação<input name="note" maxLength={120} placeholder="opcional" /></label>
                    <SubmitButton className="btn sm" pendingText="Registrando…">Registrar</SubmitButton>
                  </form>
                  <form action={removerInsumo}>
                    <input type="hidden" name="store" value={id} /><input type="hidden" name="supply" value={s.id} />
                    <SubmitButton className="btn danger sm" confirm={`Apagar “${s.name}”? Se ele estiver em alguma receita, o sistema avisa.`} pendingText="Apagando…">Apagar insumo</SubmitButton>
                  </form>
                </details>
              ))}
            </div>
          )}

          {moves.length > 0 && (
            <div className="g-edit">
              <h4>Últimos movimentos</h4>
              <ul className="g-moves">
                {moves.map((m) => {
                  const s = data.supplies.get(m.supply_id);
                  const q = Number(m.qty);
                  return (
                    <li key={m.id}>
                      <span className={`g-kind ${m.kind}`}>{KIND[m.kind] ?? m.kind}</span>
                      <span><b>{s?.name ?? "—"}</b> {q > 0 ? "+" : ""}{fmtQty(q)} {s?.unit}{m.total_cost != null ? ` · pagou ${money(Number(m.total_cost))}` : ""}{m.supplier ? ` · ${m.supplier}` : ""}</span>
                      <time>{new Date(m.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}</time>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        <aside className="g-side">
          <section className="card g-card">
            <h3 className="g-h">Registrar entrada</h3>
            <p className="muted g-note">Comprou mais? O estoque sobe e o custo médio é recalculado.</p>
            <EntryForm key={entrada ?? "x"} store={id} supplies={lite} selected={entrada} />
          </section>
          <section className="card g-card">
            <h3 className="g-h">Novo insumo</h3>
            <NewSupplyForm store={id} />
          </section>
        </aside>
      </div>
    </>
  );
}
