"use client";
import { useMemo, useState } from "react";
import SubmitButton from "@/components/SubmitButton";
import { costPerUseUnit, factorFromLevels, fmtQty, money, moneyFine } from "@/lib/gestao/calc";
import { entradaInsumo, criarInsumo } from "./actions";

const toNum = (v: string) => { let t = v.trim(); if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); const n = Number(t); return t !== "" && isFinite(n) ? n : 0; };
export type SupplyLite = { id: string; name: string; unit: string; buy_unit: string; factor: number; stock: number; avg_cost: number };

/** Fator de conversão: número direto ou "12 pacotes × 50 por pacote". Mostra o resultado em palavras. */
export function FactorField({ unit, buyUnit, initial = 1 }: { unit: string; buyUnit: string; initial?: number }) {
  const [f, setF] = useState(String(initial));
  const [a, setA] = useState(""), [b, setB] = useState("");
  const levels = factorFromLevels(toNum(a), toNum(b));
  const result = toNum(a) > 0 && toNum(b) > 0 ? levels : toNum(f);
  return (
    <fieldset className="g-fieldset">
      <legend>Fator de conversão</legend>
      <label>1 {buyUnit || "unidade de compra"} tem quantos(as) {unit || "unidades de uso"}?
        <input name="factor" inputMode="decimal" value={f} onChange={(e) => setF(e.target.value)} />
      </label>
      <div className="g-or"><span>ou conte em dois níveis:</span>
        <input name="lvl_a" inputMode="decimal" placeholder="12" value={a} onChange={(e) => setA(e.target.value)} aria-label="Quantos pacotes por caixa" />
        <span>×</span>
        <input name="lvl_b" inputMode="decimal" placeholder="50" value={b} onChange={(e) => setB(e.target.value)} aria-label="Quantas unidades por pacote" />
      </div>
      <p className="g-hint">{result > 0 ? <>Cada {buyUnit || "compra"} rende <b>{fmtQty(result)} {unit}</b>.</> : "Informe o fator."}</p>
    </fieldset>
  );
}

export function NewSupplyForm({ store }: { store: string }) {
  const [unit, setUnit] = useState("un"), [buy, setBuy] = useState("caixa");
  const [qty, setQty] = useState(""), [paid, setPaid] = useState("");
  return (
    <form action={criarInsumo} className="form g-form">
      <input type="hidden" name="store" value={store} />
      <label>Nome do insumo<input name="name" required maxLength={80} placeholder="Ex.: Alface, Gilete, Farinha" /></label>
      <div className="row2">
        <label>Como você USA (unidade)<input name="unit" value={unit} onChange={(e) => setUnit(e.target.value)} list="unidades" maxLength={20} placeholder="g, ml, un, folha…" /></label>
        <label>Como você COMPRA<input name="buy_unit" value={buy} onChange={(e) => setBuy(e.target.value)} list="compras" maxLength={30} placeholder="kg, caixa, cabeça…" /></label>
      </div>
      <FactorField unit={unit} buyUnit={buy} />
      <label>Avisar quando restar menos de ({unit})<input name="min_stock" inputMode="decimal" placeholder="opcional" /></label>
      <fieldset className="g-fieldset">
        <legend>Primeira compra (opcional)</legend>
        <div className="row2">
          <label>Quantos {buy || "compra"}(s) comprou<input name="buy_qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
          <label>Total pago (R$)<input name="total_cost" inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} /></label>
        </div>
        <label>Fornecedor<input name="supplier" maxLength={80} /></label>
      </fieldset>
      <datalist id="unidades">{["g", "kg", "ml", "litro", "un", "folha", "fatia", "dose", "porção", "colher", "par"].map((u) => <option key={u} value={u} />)}</datalist>
      <datalist id="compras">{["kg", "litro", "caixa", "pacote", "fardo", "cabeça", "lata", "garrafa", "saco", "dúzia", "unidade"].map((u) => <option key={u} value={u} />)}</datalist>
      <SubmitButton className="btn primary" pendingText="Criando…">Criar insumo</SubmitButton>
    </form>
  );
}

/** Registrar entrada: mostra, antes de salvar, quanto entra no estoque e como o custo médio muda. */
export function EntryForm({ store, supplies, selected }: { store: string; supplies: SupplyLite[]; selected?: string }) {
  const [sid, setSid] = useState(selected && supplies.some((s) => s.id === selected) ? selected : supplies[0]?.id ?? "");
  const [qty, setQty] = useState("1"), [paid, setPaid] = useState("");
  const s = supplies.find((x) => x.id === sid);
  const calc = useMemo(() => {
    if (!s) return null;
    const q = toNum(qty), p = toNum(paid);
    const use = q * s.factor;
    const perUnit = costPerUseUnit(p, q, s.factor);
    const after = s.stock + use;
    const avg = use > 0 ? (s.stock <= 0 ? p / use : (s.stock * s.avg_cost + p) / after) : s.avg_cost;
    return { use, perUnit, after, avg, q };
  }, [s, qty, paid]);
  if (!supplies.length) return <p className="muted">Crie o primeiro insumo para registrar entradas.</p>;
  return (
    <form action={entradaInsumo} className="form g-form" id="entrada">
      <input type="hidden" name="store" value={store} />
      <label>Insumo
        <select name="supply" value={sid} onChange={(e) => setSid(e.target.value)}>
          {supplies.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      {s && <p className="g-hint">Cada {s.buy_unit} tem <b>{fmtQty(s.factor)} {s.unit}</b>.</p>}
      <div className="row2">
        <label>Quantos {s?.buy_unit ?? "compra"}(s) comprou<input name="buy_qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} required /></label>
        <label>Total pago (R$)<input name="total_cost" inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} required placeholder="0,00" /></label>
      </div>
      <label>Fornecedor (opcional)<input name="supplier" maxLength={80} /></label>
      <input type="hidden" name="note" value="" />
      {s && calc && calc.q > 0 && (
        <dl className="g-sum">
          <div><dt>Entram no estoque</dt><dd>{fmtQty(calc.use)} {s.unit}</dd></div>
          <div><dt>Custo desta compra</dt><dd>{moneyFine(calc.perUnit)} por {s.unit}</dd></div>
          <div><dt>Estoque depois</dt><dd>{fmtQty(calc.after)} {s.unit}</dd></div>
          <div className="hl"><dt>Custo médio novo</dt><dd>{moneyFine(calc.avg)} por {s.unit}{paid ? ` (${money(calc.avg * s.factor)} por ${s.buy_unit})` : ""}</dd></div>
        </dl>
      )}
      <SubmitButton className="btn primary" pendingText="Guardando…">Guardar entrada</SubmitButton>
    </form>
  );
}
