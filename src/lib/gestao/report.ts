// Resultados do negócio: junta vendas de balcão e pedidos do catálogo. Puro, sem acesso a banco.
// Regras: pedido só conta depois de aprovado (novo ainda não é venda; cancelado e devolvido não contam);
// o custo das vendas de balcão fica gravado na hora; o custo dos pedidos usa o custo atual do item (estimativa).
// Gastos fixos em dinheiro são divididos por 30 e proporcionais aos dias do período.
import { directCost, round2, type CostData } from "./calc";

export type RangeKey = "hoje" | "7d" | "mes" | "mes_passado";
export const RANGES: [RangeKey, string][] = [["hoje", "Hoje"], ["7d", "7 dias"], ["mes", "Este mês"], ["mes_passado", "Mês passado"]];

const DAY = 86_400_000;
const BR = "-03:00"; // o Brasil não tem horário de verão desde 2019

/** Início e fim (exclusivo) do período, em instantes UTC, a partir da data de hoje em Brasília (AAAA-MM-DD). */
export function rangeBounds(key: RangeKey, todayISO: string): { from: Date; to: Date; days: number } {
  const [y, m, d] = todayISO.split("-").map(Number);
  const start = (yy: number, mm: number, dd: number) => new Date(`${String(yy).padStart(4, "0")}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}T00:00:00${BR}`);
  const tomorrow = new Date(start(y, m, d).getTime() + DAY);
  let from: Date, to: Date = tomorrow;
  if (key === "hoje") from = start(y, m, d);
  else if (key === "7d") from = new Date(tomorrow.getTime() - 7 * DAY);
  else if (key === "mes") from = start(y, m, 1);
  else {
    const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
    from = start(py, pm, 1);
    to = start(y, m, 1);
  }
  return { from, to, days: Math.max(1, Math.round((to.getTime() - from.getTime()) / DAY)) };
}

export type SaleIn = { id: string; total: number; cost_total: number; payment: string; status: string; created_at: string };
export type SaleItemIn = { sale_id: string; product_id: string | null; name: string; qty: number; unit_price: number; unit_cost: number };
export type OrderIn = { id: string; status: string; created_at: string; order_items: { product_id: string | null; name: string; price: number | null; qty: number; qty_returned: number }[] };

export interface ItemRank { key: string; name: string; qty: number; revenue: number; cost: number; profit: number }
export interface Report {
  salesCount: number; ordersCount: number; revenue: number; cogs: number; fees: number; percentFixed: number; fixedMoney: number; profit: number;
  ticket: number; marginPct: number; cashSpent: number; ranking: ItemRank[]; series: { label: string; profit: number }[];
}

const COUNTED = new Set(["aprovado", "enviado", "finalizado"]);

export function buildReport(i: { sales: SaleIn[]; saleItems: SaleItemIn[]; orders: OrderIn[]; data: CostData; from: Date; days: number; cashSpent?: number }): Report {
  const { data } = i;
  const tax = data.finance.tax_pct / 100, card = data.finance.card_fee_pct / 100;
  const pctFixed = data.fixed.filter((f) => f.active && f.kind === "percentual").reduce((a, f) => a + f.amount, 0) / 100;
  const fixedMonthly = data.fixed.filter((f) => f.active && f.kind === "valor").reduce((a, f) => a + f.amount, 0);
  const perDay = fixedMonthly / 30;

  const rank = new Map<string, ItemRank>();
  const bump = (key: string, name: string, qty: number, revenue: number, cost: number) => {
    const r = rank.get(key) ?? { key, name, qty: 0, revenue: 0, cost: 0, profit: 0 };
    r.qty += qty; r.revenue += revenue; r.cost += cost; r.profit = r.revenue - r.cost;
    rank.set(key, r);
  };

  // série por dia, depois agrupada em até 8 barras
  const dayRows = Array.from({ length: i.days }, () => ({ revenue: 0, cogs: 0, fees: 0 }));
  const dayOf = (iso: string) => Math.min(i.days - 1, Math.max(0, Math.floor((new Date(iso).getTime() - i.from.getTime()) / DAY)));

  let revenue = 0, cogs = 0, fees = 0, salesCount = 0, ordersCount = 0;
  const live = i.sales.filter((s) => s.status !== "cancelada");
  const byId = new Map(live.map((s) => [s.id, s]));
  for (const s of live) {
    salesCount++;
    const f = Number(s.total) * (tax + (s.payment === "cartao" ? card : 0));
    revenue += Number(s.total); cogs += Number(s.cost_total); fees += f;
    const b = dayRows[dayOf(s.created_at)];
    b.revenue += Number(s.total); b.cogs += Number(s.cost_total); b.fees += f;
  }
  for (const it of i.saleItems) {
    if (!byId.has(it.sale_id)) continue;
    bump(it.product_id ?? `n:${it.name}`, it.name, it.qty, it.qty * Number(it.unit_price), it.qty * Number(it.unit_cost));
  }
  for (const o of i.orders) {
    if (!COUNTED.has(o.status)) continue;
    ordersCount++;
    let rev = 0, cost = 0;
    for (const it of o.order_items) {
      const q = it.qty - (it.qty_returned ?? 0);
      if (q <= 0) continue;
      const r = q * Number(it.price ?? 0), c = q * (it.product_id ? directCost(it.product_id, data) : 0);
      rev += r; cost += c;
      bump(it.product_id ?? `n:${it.name}`, it.name, q, r, c);
    }
    const f = rev * tax;
    revenue += rev; cogs += cost; fees += f;
    const b = dayRows[dayOf(o.created_at)];
    b.revenue += rev; b.cogs += cost; b.fees += f;
  }

  const percentFixed = revenue * pctFixed;
  const fixedMoney = perDay * i.days;
  const profit = revenue - cogs - fees - percentFixed - fixedMoney;

  const groups = Math.min(8, i.days), size = Math.ceil(i.days / groups);
  const series: Report["series"] = [];
  for (let g = 0; g < i.days; g += size) {
    const part = dayRows.slice(g, g + size);
    const rev = part.reduce((a, x) => a + x.revenue, 0);
    const p = rev - part.reduce((a, x) => a + x.cogs + x.fees, 0) - rev * pctFixed - perDay * part.length;
    const d1 = new Date(i.from.getTime() + g * DAY), d2 = new Date(i.from.getTime() + (g + part.length - 1) * DAY);
    const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
    series.push({ label: part.length === 1 ? fmt(d1) : `${fmt(d1)} a ${fmt(d2)}`, profit: round2(p) });
  }

  return {
    salesCount, ordersCount, revenue: round2(revenue), cogs: round2(cogs), fees: round2(fees), percentFixed: round2(percentFixed), fixedMoney: round2(fixedMoney),
    profit: round2(profit), ticket: salesCount + ordersCount ? round2(revenue / (salesCount + ordersCount)) : 0,
    marginPct: revenue > 0 ? (profit / revenue) * 100 : 0, cashSpent: round2(i.cashSpent ?? 0),
    ranking: [...rank.values()].sort((a, b) => b.profit - a.profit),
    series,
  };
}
