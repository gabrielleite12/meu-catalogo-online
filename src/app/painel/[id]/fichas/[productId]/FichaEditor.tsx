"use client";
import { useMemo, useState } from "react";
import SubmitButton from "@/components/SubmitButton";
import {
  analyze, buildCostData, directCost, fmtQty, laborFromTime, lotPerUnit, money, moneyFine, pctFmt, suggestPrice,
  type CostRow, type FinanceRow, type FixedRow, type LineRow, type SupplyRow,
} from "@/lib/gestao/calc";
import { salvarFicha } from "../actions";

const toNum = (v: string) => { let s = String(v ?? "").trim(); if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); const n = Number(s); return s !== "" && isFinite(n) ? n : 0; };
type Kind = "produto" | "preparado" | "combo" | "servico";
type L = { key: number; kind: "supply" | "component"; ref: string; qty: string; vis: boolean };
export type Cand = { id: string; name: string; hasItems: boolean };

const KINDS: { k: Kind; t: string; d: string }[] = [
  { k: "produto", t: "Produto que revendo", d: "Roupa, calçado, cosmético: eu compro pronto" },
  { k: "preparado", t: "Eu preparo", d: "Lanche, bolo, drink: tem receita" },
  { k: "combo", t: "Combo", d: "Lanche + bebida + porção" },
  { k: "servico", t: "Serviço", d: "Corte, barba, banho: tem mão de obra" },
];

export default function FichaEditor(p: {
  store: string; product: { id: string; name: string; price: number | null; kind: Kind; duration_min: number | null; price_from: boolean };
  cost: CostRow | null; lines: LineRow[]; supplies: SupplyRow[]; candidates: Cand[];
  allCosts: CostRow[]; allLines: LineRow[]; finance: FinanceRow; fixed: FixedRow[]; publicUrl: string | null;
}) {
  const c = p.cost;
  const [kind, setKind] = useState<Kind>(p.product.kind);
  const [price, setPrice] = useState(p.product.price == null ? "" : String(p.product.price).replace(".", ","));
  const [priceFrom, setPriceFrom] = useState(p.product.price_from);
  const [duration, setDuration] = useState(p.product.duration_min ? String(p.product.duration_min) : "");
  const f = (x?: number) => (x ? String(x).replace(".", ",") : "");
  const [buy, setBuy] = useState(f(c?.buy_cost)), [freight, setFreight] = useState(f(c?.freight_cost));
  const [labor, setLabor] = useState(f(c?.labor_cost)), [other, setOther] = useState(f(c?.other_cost));
  const [pct, setPct] = useState(f(c?.pct_cost)), [yieldQty, setYield] = useState(String(c?.recipe_yield ?? 1).replace(".", ","));
  const [showRecipe, setShowRecipe] = useState(c?.show_recipe ?? false);
  const [lines, setLines] = useState<L[]>(p.lines.map((l, i) => ({ key: i, kind: l.supply_id ? "supply" : "component", ref: (l.supply_id ?? l.component_id)!, qty: String(l.qty).replace(".", ","), vis: l.public_visible })));
  const [seq, setSeq] = useState(p.lines.length);
  // ajudantes
  const [lot, setLot] = useState({ cost: "", freight: "", pieces: "" });
  const [mins, setMins] = useState("");

  const sup = useMemo(() => new Map(p.supplies.map((s) => [s.id, s])), [p.supplies]);
  const cand = useMemo(() => new Map(p.candidates.map((s) => [s.id, s])), [p.candidates]);

  // o que realmente vai para o banco depende do tipo: revenda não tem receita nem mão de obra; só "preparado" tem rendimento
  const isProd = kind === "produto", isPrep = kind === "preparado";
  const eff = {
    lines: isProd ? [] : lines.filter((l) => l.ref && toNum(l.qty) > 0),
    buy: isProd ? toNum(buy) : 0, freight: isProd ? toNum(freight) : 0, labor: isProd ? 0 : toNum(labor),
    yq: isPrep && toNum(yieldQty) > 0 ? toNum(yieldQty) : 1, show: !isProd && showRecipe,
  };

  // dados com a ficha EM EDIÇÃO no lugar da salva: a análise muda enquanto digita
  const view = useMemo(() => {
    const data = buildCostData({ supplies: p.supplies as never[], costs: p.allCosts as never[], lines: p.allLines as never[], finance: p.finance as never, fixed: p.fixed as never[] });
    data.lines.set(p.product.id, eff.lines.map((l, i) => ({ id: String(l.key), product_id: p.product.id, supply_id: l.kind === "supply" ? l.ref : null, component_id: l.kind === "component" ? l.ref : null, qty: toNum(l.qty), public_visible: l.vis, position: i })));
    data.costs.set(p.product.id, {
      product_id: p.product.id, buy_cost: eff.buy, freight_cost: eff.freight, labor_cost: eff.labor, other_cost: toNum(other),
      pct_cost: toNum(pct), recipe_yield: eff.yq, show_recipe: eff.show,
    });
    const a = analyze(toNum(price) || null, p.product.id, data);
    const perLine = eff.lines.map((l) => {
      const unit = l.kind === "supply" ? sup.get(l.ref)?.avg_cost ?? 0 : directCost(l.ref, data, 1);
      return { key: l.key, cost: (toNum(l.qty) * unit) / eff.yq };
    });
    const sug = suggestPrice(a.direct + a.fixedUnit, a.pct, p.finance.target_margin_pct);
    return { a, perLine, sug };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, lines, buy, freight, labor, other, pct, yieldQty, showRecipe, price, sup, kind]);

  const set = (key: number, patch: Partial<L>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const add = (k: "supply" | "component") => { setLines((ls) => [...ls, { key: seq, kind: k, ref: "", qty: "", vis: true }]); setSeq((n) => n + 1); };
  const { a } = view;
  const usedRecipe = kind === "preparado" || kind === "servico" || kind === "combo";
  const comboOnly = kind === "combo";
  const goodMargin = a.margin >= p.finance.target_margin_pct;

  return (
    <form action={salvarFicha} className="g-ficha">
      <input type="hidden" name="store" value={p.store} /><input type="hidden" name="product" value={p.product.id} />
      <input type="hidden" name="lines" value={JSON.stringify(eff.lines.map((l) => ({ kind: l.kind, ref: l.ref, qty: l.qty, vis: l.vis })))} />
      <input type="hidden" name="kind" value={kind} />

      <div className="g-formcol">
        <section className="card g-card">
          <h3 className="g-h">O que é “{p.product.name}”?</h3>
          <div className="g-seg" role="radiogroup" aria-label="Tipo de item">
            {KINDS.map((o) => (
              <button type="button" key={o.k} role="radio" aria-checked={kind === o.k} className={kind === o.k ? "on" : ""} onClick={() => setKind(o.k)}>
                <b>{o.t}</b><span>{o.d}</span>
              </button>
            ))}
          </div>
        </section>

        {kind === "produto" && (
          <section className="card g-card form g-form">
            <h3 className="g-h">Quanto custa para você</h3>
            <div className="row2">
              <label>Custo de compra (R$ por peça)<input name="buy_cost" inputMode="decimal" value={buy} onChange={(e) => setBuy(e.target.value)} placeholder="0,00" /></label>
              <label>Frete e embalagem (R$ por peça)<input name="freight_cost" inputMode="decimal" value={freight} onChange={(e) => setFreight(e.target.value)} placeholder="0,00" /></label>
            </div>
            <details className="g-det flat">
              <summary>Comprei um lote? Calcule o custo por peça</summary>
              <div className="row2">
                <label>Paguei pelo lote (R$)<input inputMode="decimal" value={lot.cost} onChange={(e) => setLot({ ...lot, cost: e.target.value })} /></label>
                <label>Frete do lote (R$)<input inputMode="decimal" value={lot.freight} onChange={(e) => setLot({ ...lot, freight: e.target.value })} /></label>
              </div>
              <label>Quantas peças vieram<input inputMode="decimal" value={lot.pieces} onChange={(e) => setLot({ ...lot, pieces: e.target.value })} /></label>
              {toNum(lot.pieces) > 0 && (() => { const r = lotPerUnit(toNum(lot.cost), toNum(lot.freight), toNum(lot.pieces)); return (
                <div className="g-sum"><div><dt>Cada peça custa</dt><dd>{money(r.buy)} + {money(r.freight)} de frete</dd></div>
                  <button type="button" className="btn sm" onClick={() => { setBuy(r.buy.toFixed(2).replace(".", ",")); setFreight(r.freight.toFixed(2).replace(".", ",")); }}>Usar estes valores</button></div>); })()}
            </details>
            <label>Outros custos por peça (etiqueta, sacola…) <input name="other_cost" inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} placeholder="0,00" /></label>
          </section>
        )}

        {usedRecipe && (
          <section className="card g-card">
            <h3 className="g-h">{kind === "servico" ? "O que você gasta para atender" : kind === "combo" ? "O que o combo leva" : "Receita"}</h3>
            {kind === "preparado" && (
              <label className="g-inl">Esta receita inteira rende
                <input name="recipe_yield" inputMode="decimal" value={yieldQty} onChange={(e) => setYield(e.target.value)} style={{ width: 90 }} /> unidade(s)
                <small className="muted">(1 forma de bolo = 12 fatias → digite 12 e as quantidades abaixo são da forma inteira)</small>
              </label>
            )}
            {kind !== "preparado" && <input type="hidden" name="recipe_yield" value="1" />}
            {lines.length === 0 && <p className="muted">{kind === "combo" ? "Adicione os itens do combo e, se quiser, a embalagem." : kind === "servico" ? "Ex.: lâmina de barbear, toalha, produtos usados no atendimento." : "Adicione os insumos. O custo de cada um vem do estoque (custo médio)."}</p>}
            <div className="g-lines">
              {lines.map((l) => {
                const s = l.kind === "supply" ? sup.get(l.ref) : null;
                const pc = view.perLine.find((x) => x.key === l.key);
                return (
                  <div className="g-line" key={l.key}>
                    <select value={l.ref} onChange={(e) => set(l.key, { ref: e.target.value })} aria-label={l.kind === "supply" ? "Insumo" : "Item do combo"}>
                      <option value="">{l.kind === "supply" ? "Escolha o insumo…" : "Escolha o item…"}</option>
                      {l.kind === "supply"
                        ? p.supplies.filter((x) => x.active || x.id === l.ref).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.unit})</option>)
                        : p.candidates.filter((x) => !x.hasItems || x.id === l.ref).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                    <div className="g-qty"><input inputMode="decimal" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} placeholder="Qtd" aria-label="Quantidade" /><span>{s?.unit ?? (l.kind === "component" ? "un" : "")}</span></div>
                    <span className="g-cost" title="Custo desta linha">{pc && l.ref && toNum(l.qty) > 0 ? moneyFine(pc.cost) : "—"}</span>
                    <label className="g-vis" title="Mostrar este item na receita pública"><input type="checkbox" checked={l.vis} onChange={(e) => set(l.key, { vis: e.target.checked })} />cliente vê</label>
                    <button type="button" className="x" aria-label="Remover linha" onClick={() => setLines((ls) => ls.filter((z) => z.key !== l.key))}>×</button>
                  </div>
                );
              })}
            </div>
            <div className="actions wrapx">
              {comboOnly && <button type="button" className="btn sm" onClick={() => add("component")}>+ Item do combo</button>}
              <button type="button" className="btn sm" onClick={() => add("supply")}>+ Insumo{comboOnly ? " (embalagem…)" : ""}</button>
            </div>
            {p.supplies.length === 0 && <p className="g-hint">Você ainda não tem insumos. <a href={`/painel/${p.store}/insumos`}>Crie o primeiro</a> ou aplique um modelo de negócio.</p>}
            {p.supplies.length > 0 && <p className="g-hint">Dica: se a unidade de uso for “folha”, digite 2 para 2 folhas; o sistema usa o fator de conversão do insumo para achar o custo.</p>}
          </section>
        )}

        {(kind === "preparado" || kind === "servico" || kind === "combo") && (
          <section className="card g-card form g-form">
            <h3 className="g-h">{kind === "servico" ? "Mão de obra" : "Mão de obra e outros"}</h3>
            <div className="row2">
              <label>{kind === "servico" ? "Mão de obra por atendimento (R$)" : "Mão de obra por unidade (R$)"}<input name="labor_cost" inputMode="decimal" value={labor} onChange={(e) => setLabor(e.target.value)} placeholder="0,00" /></label>
              <label>Embalagem e outros (R$)<input name="other_cost" inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} placeholder="0,00" /></label>
            </div>
            {(kind === "servico" || kind === "preparado") && (
              <div className="g-or2">
                <span>Calcular pelo tempo:</span>
                <input inputMode="decimal" value={mins} onChange={(e) => setMins(e.target.value)} placeholder="minutos" aria-label="Minutos" style={{ width: 100 }} />
                <span>× {p.finance.hour_value > 0 ? `${money(p.finance.hour_value)}/hora` : <a href={`/painel/${p.store}/gastos`}>defina o valor da sua hora</a>}</span>
                {toNum(mins) > 0 && p.finance.hour_value > 0 && <button type="button" className="btn sm" onClick={() => setLabor(laborFromTime(toNum(mins), p.finance.hour_value).toFixed(2).replace(".", ","))}>= {money(laborFromTime(toNum(mins), p.finance.hour_value))} · usar</button>}
              </div>
            )}
          </section>
        )}
        {kind === "produto" && <><input type="hidden" name="labor_cost" value="0" /><input type="hidden" name="recipe_yield" value="1" /></>}
        {kind === "combo" && null}

        <section className="card g-card form g-form">
          <h3 className="g-h">Preço de venda</h3>
          <div className="row2">
            <label>Preço (R$)<input name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" /></label>
            {kind === "servico" && <label>Duração (minutos)<input name="duration_min" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="30" /></label>}
          </div>
          <label className="check"><input type="checkbox" name="price_from" checked={priceFrom} onChange={(e) => setPriceFrom(e.target.checked)} /> <span>Mostrar como “a partir de” (o valor varia)</span></label>
          <label>Comissão ou % para outra pessoa (do preço)<input name="pct_cost" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} placeholder="0" /></label>
          {kind !== "preparado" && kind !== "combo" && kind !== "servico" ? null : (
            <label className="check"><input type="checkbox" name="show_recipe" checked={showRecipe} onChange={(e) => setShowRecipe(e.target.checked)} /> <span><b>Mostrar “o que leva” ao cliente</b> — só os nomes e as quantidades, <u>nunca</u> custos ou lucro</span></label>
          )}
          {kind === "produto" && <input type="hidden" name="show_recipe" value="" />}
        </section>
      </div>

      <aside className="g-sticky">
        <section className="card g-card g-result">
          <h3 className="g-h">Quanto sobra</h3>
          <dl className="g-sum">
            <div><dt>Preço de venda</dt><dd>{a.price > 0 ? money(a.price) : "—"}</dd></div>
            <div><dt>Custo direto</dt><dd>− {money(a.direct)}</dd></div>
            {a.fixedUnit > 0 && <div><dt>Parte dos gastos fixos</dt><dd>− {money(a.fixedUnit)}</dd></div>}
            {a.pct > 0 && <div><dt>{pctFmt(a.pct)} (cartão, imposto, comissão)</dt><dd>− {money(a.pctValue)}</dd></div>}
            <div className="hl"><dt>Sobra no bolso</dt><dd className={a.profit < 0 ? "neg" : ""}>{a.price > 0 ? money(a.profit) : "—"}</dd></div>
          </dl>
          {a.price > 0 && (
            <p className={`g-margin ${a.profit < 0 ? "bad" : goodMargin ? "good" : "mid"}`}>
              Margem de <b>{pctFmt(a.margin)}</b> {a.profit < 0 ? "· está vendendo no prejuízo" : goodMargin ? "· dentro da sua meta" : `· abaixo da meta de ${pctFmt(p.finance.target_margin_pct)}`}
            </p>
          )}
          {view.sug != null && (
            <div className="g-sug">
              <span>Para ter {pctFmt(p.finance.target_margin_pct)} de margem, venda por</span>
              <b>{money(view.sug)}</b>
              <button type="button" className="btn sm" onClick={() => setPrice(view.sug!.toFixed(2).replace(".", ","))}>Usar este preço</button>
            </div>
          )}
          {a.direct === 0 && <p className="g-hint">Preencha os custos ao lado para ver o lucro e o preço sugerido.</p>}
          {p.finance.expected_monthly_units === 0 && p.fixed.length > 0 && <p className="g-hint">Dica: informe quantas unidades vende por mês em <a href={`/painel/${p.store}/gastos`}>Gastos fixos</a> para ratear aluguel e afins no preço.</p>}
        </section>
        <div className="g-actions">
          <SubmitButton className="btn primary block" pendingText="Salvando…">Salvar ficha</SubmitButton>
          {p.publicUrl && <a className="btn block" href={p.publicUrl} target="_blank" rel="noreferrer">Ver como o cliente vê ↗</a>}
        </div>
        <p className="g-hint">Só você vê custos e lucro. O cliente vê, no máximo, o nome e a quantidade do que o item leva.</p>
      </aside>
    </form>
  );
}
