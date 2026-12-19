import Link from "next/link";
import { ownerCtx, loadCostData, loadProducts, isMissingTable, MIGRATION_HINT } from "@/lib/gestao/server";
import { analyze, money, pctFmt } from "@/lib/gestao/calc";

const KIND: Record<string, string> = { produto: "Revenda", preparado: "Preparado", combo: "Combo", servico: "Serviço" };

export default async function Fichas({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ f?: string; q?: string }> }) {
  const { id } = await params;
  const { f, q } = await searchParams;
  const { supabase } = await ownerCtx(id, "gestao");
  const [data, products] = await Promise.all([loadCostData(supabase, id), loadProducts(supabase, id)]);
  if (data.error && isMissingTable(data.error)) return <><h2>Fichas de custo</h2><p className="err">{MIGRATION_HINT}</p></>;

  const rows = products.map((p) => {
    const has = data.costs.has(p.id) || (data.lines.get(p.id)?.length ?? 0) > 0;
    return { p, has, a: analyze(p.price, p.id, data) };
  });
  const target = data.finance.target_margin_pct;
  const without = rows.filter((r) => !r.has).length;
  const loss = rows.filter((r) => r.has && r.a.price > 0 && r.a.profit < 0).length;
  const low = rows.filter((r) => r.has && r.a.price > 0 && r.a.profit >= 0 && r.a.margin < target).length;
  const needle = (q ?? "").toLowerCase().trim();
  const shown = rows.filter((r) => (!needle || r.p.name.toLowerCase().includes(needle)) && (f === "sem" ? !r.has : f === "baixa" ? r.has && r.a.price > 0 && r.a.margin < target : true));

  return (
    <>
      <h2>Fichas de custo</h2>
      <p className="muted">Para cada item, diga quanto custa fazer ou comprar e veja <b>quanto sobra</b> no preço. O cliente nunca vê estes números.</p>

      <div className="g-kpis">
        <div className="g-kpi"><span>Itens no catálogo</span><b>{products.length}</b></div>
        <div className={`g-kpi${without ? " warn" : ""}`}><span>Sem ficha de custo</span><b>{without}</b></div>
        <div className={`g-kpi${low + loss ? " warn" : ""}`}><span>Margem abaixo da meta ({pctFmt(target)})</span><b>{low + loss}</b></div>
        <div className={`g-kpi${loss ? " bad" : ""}`}><span>Vendendo no prejuízo</span><b>{loss}</b></div>
      </div>

      <form className="toolbar" action="">
        <input name="q" defaultValue={q ?? ""} placeholder="Buscar item…" aria-label="Buscar item" />
        <div className="g-chips">
          <Link className={!f ? "on" : ""} href={`/painel/${id}/fichas`}>Todos</Link>
          <Link className={f === "sem" ? "on" : ""} href={`/painel/${id}/fichas?f=sem`}>Sem ficha ({without})</Link>
          <Link className={f === "baixa" ? "on" : ""} href={`/painel/${id}/fichas?f=baixa`}>Margem baixa ({low + loss})</Link>
        </div>
      </form>

      {products.length === 0 ? (
        <p className="muted">Nenhum item ainda. <Link href={`/painel/${id}/modelos`}>Aplique um modelo de negócio</Link> ou <Link href={`/painel/${id}/importar`}>importe suas fotos</Link>.</p>
      ) : (
        <section className="card g-card">
          <div className="table-scroll">
            <table className="g-table">
              <thead><tr><th>Item</th><th>Tipo</th><th className="r">Preço</th><th className="r">Custo</th><th className="r">Sobra</th><th className="r">Margem</th><th></th></tr></thead>
              <tbody>
                {shown.map(({ p, has, a }) => (
                  <tr key={p.id} className={p.active ? "" : "off"}>
                    <td><b>{p.name}</b>{!p.active && <div className="g-sub">escondido do catálogo</div>}</td>
                    <td><span className={`g-kind k-${p.kind}`}>{KIND[p.kind]}</span></td>
                    <td className="r">{p.price ? money(p.price) : "—"}</td>
                    <td className="r">{has ? money(a.direct) : <span className="g-sub">sem ficha</span>}</td>
                    <td className="r">{has && a.price > 0 ? <b className={a.profit < 0 ? "neg" : ""}>{money(a.profit)}</b> : "—"}</td>
                    <td className="r">{has && a.price > 0 ? <span className={`g-pill ${a.profit < 0 ? "falta" : a.margin < target ? "acabando" : "ok"}`}>{pctFmt(a.margin)}</span> : "—"}</td>
                    <td className="r"><Link className="btn sm" href={`/painel/${id}/fichas/${p.id}`}>{has ? "Abrir" : "Montar ficha"}</Link></td>
                  </tr>
                ))}
                {shown.length === 0 && <tr><td colSpan={7} className="muted">Nada encontrado com esse filtro.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
