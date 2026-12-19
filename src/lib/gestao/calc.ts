// Lógica pura de custos e preços (sem Next, sem Supabase): usada pelas telas, pelas Server Actions e pelos testes.
// Vocabulário: "insumo" = o que se compra (alface, gilete, farinha); "ficha" = custos de um item vendido;
// "receita" = linhas de insumos de uma ficha; "fator" = quantas unidades de uso vêm em 1 unidade de compra.

export type SupplyRow = {
  id: string; name: string; unit: string; buy_unit: string; factor: number;
  stock: number; avg_cost: number; min_stock: number | null; active: boolean;
};
export type CostRow = {
  product_id: string; buy_cost: number; freight_cost: number; labor_cost: number; other_cost: number;
  pct_cost: number; recipe_yield: number; show_recipe: boolean;
};
export type LineRow = {
  id: string; product_id: string; supply_id: string | null; component_id: string | null;
  qty: number; public_visible: boolean; position: number;
};
export type FinanceRow = {
  expected_monthly_units: number; hour_value: number; card_fee_pct: number; tax_pct: number; target_margin_pct: number;
};
export type FixedRow = { id: string; name: string; kind: "valor" | "percentual"; amount: number; active: boolean };

export const EMPTY_FINANCE: FinanceRow = { expected_monthly_units: 0, hour_value: 0, card_fee_pct: 0, tax_pct: 0, target_margin_pct: 30 };
export const EMPTY_COST = { buy_cost: 0, freight_cost: 0, labor_cost: 0, other_cost: 0, pct_cost: 0, recipe_yield: 1, show_recipe: false };

export interface CostData {
  supplies: Map<string, SupplyRow>;
  costs: Map<string, CostRow>;
  lines: Map<string, LineRow[]>; // por produto
  finance: FinanceRow;
  fixed: FixedRow[];
}

const n = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
export const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** Converte linhas do banco (numeric chega como string) para números. */
export function buildCostData(input: {
  supplies: Record<string, unknown>[]; costs: Record<string, unknown>[]; lines: Record<string, unknown>[];
  finance: Record<string, unknown> | null; fixed: Record<string, unknown>[];
}): CostData {
  const supplies = new Map<string, SupplyRow>();
  for (const s of input.supplies) {
    supplies.set(String(s.id), {
      id: String(s.id), name: String(s.name), unit: String(s.unit ?? "un"), buy_unit: String(s.buy_unit ?? "un"),
      factor: n(s.factor) || 1, stock: n(s.stock), avg_cost: n(s.avg_cost),
      min_stock: s.min_stock == null ? null : n(s.min_stock), active: s.active !== false,
    });
  }
  const costs = new Map<string, CostRow>();
  for (const c of input.costs) {
    costs.set(String(c.product_id), {
      product_id: String(c.product_id), buy_cost: n(c.buy_cost), freight_cost: n(c.freight_cost), labor_cost: n(c.labor_cost),
      other_cost: n(c.other_cost), pct_cost: n(c.pct_cost), recipe_yield: n(c.recipe_yield) || 1, show_recipe: !!c.show_recipe,
    });
  }
  const lines = new Map<string, LineRow[]>();
  for (const l of input.lines) {
    const row: LineRow = {
      id: String(l.id), product_id: String(l.product_id), supply_id: (l.supply_id as string | null) ?? null,
      component_id: (l.component_id as string | null) ?? null, qty: n(l.qty), public_visible: l.public_visible !== false, position: n(l.position),
    };
    const arr = lines.get(row.product_id) ?? [];
    arr.push(row);
    lines.set(row.product_id, arr);
  }
  for (const arr of lines.values()) arr.sort((a, b) => a.position - b.position);
  const f = input.finance;
  const finance: FinanceRow = f
    ? { expected_monthly_units: n(f.expected_monthly_units), hour_value: n(f.hour_value), card_fee_pct: n(f.card_fee_pct), tax_pct: n(f.tax_pct), target_margin_pct: n(f.target_margin_pct) }
    : EMPTY_FINANCE;
  const fixed: FixedRow[] = input.fixed.map((x) => ({
    id: String(x.id), name: String(x.name), kind: x.kind === "percentual" ? "percentual" : "valor", amount: n(x.amount), active: x.active !== false,
  }));
  return { supplies, costs, lines, finance, fixed };
}

/** Custo de UMA unidade do item: (insumos da receita ÷ rendimento) + compra + frete + mão de obra + outros.
 *  Um combo usa o custo dos itens que ele leva (só um nível; o banco impede combo dentro de combo). */
export function directCost(productId: string, data: CostData, depth = 0): number {
  const c = data.costs.get(productId);
  const yieldQty = c?.recipe_yield && c.recipe_yield > 0 ? c.recipe_yield : 1;
  let recipe = 0;
  for (const l of data.lines.get(productId) ?? []) {
    if (l.supply_id) recipe += l.qty * (data.supplies.get(l.supply_id)?.avg_cost ?? 0);
    else if (l.component_id && depth === 0) recipe += l.qty * directCost(l.component_id, data, 1);
  }
  return recipe / yieldQty + n(c?.buy_cost) + n(c?.freight_cost) + n(c?.labor_cost) + n(c?.other_cost);
}

/** Insumos gastos para vender UMA unidade (soma os de um combo). Vai para o banco abater o estoque. */
export function consumption(productId: string, data: CostData, qty = 1, depth = 0, acc = new Map<string, number>()): { supply_id: string; qty: number }[] {
  const yieldQty = data.costs.get(productId)?.recipe_yield || 1;
  for (const l of data.lines.get(productId) ?? []) {
    if (l.supply_id) acc.set(l.supply_id, (acc.get(l.supply_id) ?? 0) + (l.qty / yieldQty) * qty);
    else if (l.component_id && depth === 0) consumption(l.component_id, data, (l.qty / yieldQty) * qty, 1, acc);
  }
  return [...acc].map(([supply_id, q]) => ({ supply_id, qty: Math.round(q * 1e6) / 1e6 }));
}

/** Quanto dos gastos fixos em dinheiro cabe em cada unidade vendida (0 se não informou quantas vende por mês). */
export function fixedPerUnit(finance: FinanceRow, fixed: FixedRow[]): number {
  if (!(finance.expected_monthly_units > 0)) return 0;
  const total = fixed.filter((f) => f.active && f.kind === "valor").reduce((a, f) => a + f.amount, 0);
  return total / finance.expected_monthly_units;
}

/** Soma das porcentagens que saem do preço: cartão, imposto, comissão do item e % fixas (sócio, ponto...). */
export function percentOfPrice(finance: FinanceRow, cost: Pick<CostRow, "pct_cost"> | undefined, fixed: FixedRow[]): number {
  return n(finance.card_fee_pct) + n(finance.tax_pct) + n(cost?.pct_cost) + fixed.filter((f) => f.active && f.kind === "percentual").reduce((a, f) => a + f.amount, 0);
}

export interface Analysis { price: number; direct: number; fixedUnit: number; pct: number; pctValue: number; profit: number; margin: number }

export function analyze(price: number | null, productId: string, data: CostData): Analysis {
  const p = price != null && price > 0 ? price : 0;
  const direct = directCost(productId, data);
  const fixedUnit = fixedPerUnit(data.finance, data.fixed);
  const pct = percentOfPrice(data.finance, data.costs.get(productId), data.fixed);
  const pctValue = (p * pct) / 100;
  const profit = p - direct - fixedUnit - pctValue;
  return { price: p, direct, fixedUnit, pct, pctValue, profit, margin: p > 0 ? (profit / p) * 100 : 0 };
}

/** Preço que deixa a margem desejada depois de custos e porcentagens. null se as porcentagens somam demais. */
export function suggestPrice(directPlusFixed: number, pct: number, targetMargin: number): number | null {
  const d = 1 - pct / 100 - targetMargin / 100;
  if (d <= 0.05 || directPlusFixed <= 0) return null;
  return Math.ceil((directPlusFixed / d) * 100) / 100;
}

/** Custo por unidade de uso a partir do que se pagou: 2 caixas × 600 giletes por R$ 504 → R$ 0,42 cada. */
export const costPerUseUnit = (totalPaid: number, buyQty: number, factor: number) => (buyQty > 0 && factor > 0 ? totalPaid / (buyQty * factor) : 0);

/** Fator a partir de níveis: 1 caixa = 12 pacotes × 50 giletes → 600. */
export const factorFromLevels = (...levels: number[]) => levels.filter((x) => x > 0).reduce((a, b) => a * b, 1);

/** Lote de revenda: R$ 760 por 20 peças + R$ 50 de frete → custo e frete por peça. */
export function lotPerUnit(lotCost: number, lotFreight: number, pieces: number) {
  return pieces > 0 ? { buy: lotCost / pieces, freight: lotFreight / pieces } : { buy: 0, freight: 0 };
}

/** Mão de obra por tempo: minutos × valor da hora. */
export const laborFromTime = (minutes: number, hourValue: number) => (minutes > 0 && hourValue > 0 ? (minutes / 60) * hourValue : 0);

export const stockLevel = (s: Pick<SupplyRow, "stock" | "min_stock">): "falta" | "acabando" | "ok" =>
  s.stock <= 0 ? "falta" : s.min_stock != null && s.stock <= s.min_stock ? "acabando" : "ok";

// ── formatação ──
const nf = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
export const fmtQty = (x: number) => nf.format(Math.round(x * 1000) / 1000);
export const money = (x: number) => x.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** Custos pequenos (R$ 0,0175 por ml) mostram mais casas. */
export const moneyFine = (x: number) =>
  Math.abs(x) >= 1 || x === 0 ? money(x) : x.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 });
export const pctFmt = (x: number) => `${(Math.round(x * 10) / 10).toLocaleString("pt-BR")}%`;
