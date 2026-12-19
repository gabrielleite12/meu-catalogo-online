import Link from "next/link";
import { ownerCtx, loadCostData, isMissingTable, MIGRATION_HINT } from "@/lib/gestao/server";
import { fmtQty, money, pctFmt } from "@/lib/gestao/calc";
import { buildReport, rangeBounds, RANGES, type OrderIn, type RangeKey, type SaleIn, type SaleItemIn } from "@/lib/gestao/report";
import { todayBR } from "@/lib/orders";

export default async function Negocio({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string }> }) {
  const { id } = await params;
  const { p } = await searchParams;
  const key = (RANGES.some(([k]) => k === p) ? p : "mes") as RangeKey;
  const { supabase } = await ownerCtx(id, "gestao");
  const data = await loadCostData(supabase, id);
  if (data.error && isMissingTable(data.error)) return <><h2>Resultados</h2><p className="err">{MIGRATION_HINT}</p></>;

  const { from, to, days } = rangeBounds(key, todayBR());
  const [salesQ, ordersQ, movesQ] = await Promise.all([
    supabase.from("sales").select("id,total,cost_total,payment,status,created_at,sale_items(sale_id,product_id,name,qty,unit_price,unit_cost)")
      .eq("store_id", id).gte("created_at", from.toISOString()).lt("created_at", to.toISOString()).limit(2000),
    supabase.from("orders").select("id,status,created_at,order_items(product_id,name,price,qty,qty_returned)")
      .eq("store_id", id).gte("created_at", from.toISOString()).lt("created_at", to.toISOString()).limit(2000),
    supabase.from("supply_moves").select("total_cost").eq("store_id", id).eq("kind", "entrada").gte("created_at", from.toISOString()).lt("created_at", to.toISOString()).limit(2000),
  ]);
  const salesRaw = (salesQ.data ?? []) as (SaleIn & { sale_items: SaleItemIn[] })[];
  const r = buildReport({
    sales: salesRaw, saleItems: salesRaw.flatMap((s) => s.sale_items ?? []), orders: (ordersQ.data ?? []) as unknown as OrderIn[],
    data, from, days, cashSpent: (movesQ.data ?? []).reduce((a, m) => a + Number(m.total_cost ?? 0), 0),
  });
  const truncated = (salesQ.data?.length ?? 0) >= 2000 || (ordersQ.data?.length ?? 0) >= 2000;
  const maxBar = Math.max(1, ...r.series.map((s) => Math.abs(s.profit)));
  const top = r.ranking.slice(0, 8);
  const maxProfit = Math.max(1, ...top.map((x) => Math.abs(x.profit)));
  const hasData = r.salesCount + r.ordersCount > 0;
  const out = [
    ["Custo dos itens vendidos", r.cogs], ["Taxas (cartão e imposto)", r.fees], ["Porcentagens fixas (sócio, ponto…)", r.percentFixed], [`Gastos fixos de ${days} dia(s)`, r.fixedMoney],
  ] as const;

  return (
    <>
      <div className="between">
        <h2>Resultados</h2>
        <div className="g-chips">{RANGES.map(([k, l]) => <Link key={k} className={k === key ? "on" : ""} href={`/painel/${id}/negocio?p=${k}`}>{l}</Link>)}</div>
      </div>
      <p className="muted">Junta as vendas do balcão e os pedidos aprovados do catálogo. Só você vê estes números.</p>

      <div className="g-kpis">
        <div className="g-kpi"><span>Faturamento</span><b>{money(r.revenue)}</b><small>{r.salesCount} balcão · {r.ordersCount} pedidos</small></div>
        <div className={`g-kpi ${r.profit >= 0 ? "good" : "bad"}`}><span>Lucro</span><b>{money(r.profit)}</b><small>depois de custos, taxas e gastos fixos</small></div>
        <div className="g-kpi"><span>Margem</span><b>{r.revenue > 0 ? pctFmt(r.marginPct) : "—"}</b><small>do que entrou sobra de lucro</small></div>
        <div className="g-kpi"><span>Ticket médio</span><b>{money(r.ticket)}</b><small>por venda ou pedido</small></div>
      </div>

      {!hasData && <p className="muted">Ainda não há vendas neste período. Registre no <Link href={`/painel/${id}/balcao`}>Balcão</Link> ou aprove os pedidos do catálogo para ver o lucro aqui.</p>}

      <div className="g-two">
        <section className="card g-card">
          <h3 className="g-h">Lucro {days > 1 ? "ao longo do período" : "de hoje"}</h3>
          <div className="g-bars" role="img" aria-label={`Lucro por ${days > 1 ? "intervalo" : "dia"}: ${r.series.map((s) => `${s.label} ${money(s.profit)}`).join("; ")}`}>
            {r.series.map((s) => (
              <div className="g-bar" key={s.label}>
                <div className="up">{s.profit > 0 && <i style={{ height: `${(s.profit / maxBar) * 100}%` }} />}</div>
                <div className="dn">{s.profit < 0 && <i className="neg" style={{ height: `${(-s.profit / maxBar) * 100}%` }} />}</div>
                <b className={s.profit < 0 ? "neg" : ""}>{money(s.profit)}</b>
                <span>{s.label}</span>
              </div>
            ))}
          </div>
          <p className="g-hint">Os gastos fixos entram divididos por 30 dias; por isso dias sem venda aparecem no vermelho.</p>
        </section>

        <aside className="g-side">
          <section className="card g-card">
            <h3 className="g-h">Para onde foi o dinheiro</h3>
            <dl className="g-sum">
              <div><dt>Entrou</dt><dd>{money(r.revenue)}</dd></div>
              {out.map(([n, v]) => <div key={n}><dt>{n}</dt><dd>− {money(v)}</dd></div>)}
              <div className="hl"><dt>Sobrou</dt><dd className={r.profit < 0 ? "neg" : ""}>{money(r.profit)}</dd></div>
            </dl>
            {r.cashSpent > 0 && <p className="g-hint">Você também comprou <b>{money(r.cashSpent)}</b> em insumos neste período. Isso já entra no lucro conforme os itens são vendidos.</p>}
            {r.ordersCount > 0 && <p className="g-hint">O custo dos pedidos do catálogo usa o custo atual de cada item (estimativa); o das vendas de balcão fica gravado na hora.</p>}
          </section>
        </aside>
      </div>

      <section className="card g-card" style={{ marginTop: 16 }}>
        <h3 className="g-h">Quem dá mais lucro</h3>
        {top.length === 0 ? <p className="muted">Sem itens vendidos no período.</p> : (
          <div className="table-scroll">
            <table className="g-table">
              <thead><tr><th>Item</th><th className="r">Vendeu</th><th className="r">Faturou</th><th className="r">Lucro bruto</th><th></th></tr></thead>
              <tbody>
                {top.map((x) => (
                  <tr key={x.key}>
                    <td><b>{x.name}</b></td>
                    <td className="r">{fmtQty(x.qty)}</td>
                    <td className="r">{money(x.revenue)}</td>
                    <td className="r"><b className={x.profit < 0 ? "neg" : ""}>{money(x.profit)}</b></td>
                    <td style={{ width: "22%" }}><span className="g-meter"><i className={x.profit < 0 ? "neg" : ""} style={{ width: `${(Math.abs(x.profit) / maxProfit) * 100}%` }} /></span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="g-hint">Lucro bruto = o que o item faturou menos o custo dele. Os gastos fixos e taxas entram só no lucro final acima.</p>
        {truncated && <p className="err">Há muitas vendas neste período e só parte delas entrou na conta (limite de 2.000). Escolha um período menor.</p>}
      </section>
    </>
  );
}
