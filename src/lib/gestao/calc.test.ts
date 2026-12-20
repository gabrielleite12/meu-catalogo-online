// Testes da lógica de custos. Rodar: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, buildCostData, consumption, costPerUseUnit, directCost, factorFromLevels, fixedPerUnit, laborFromTime, lotPerUnit, suggestPrice } from "./calc";
import { buildReport, rangeBounds } from "./report";

const near = (a: number, b: number, eps = 0.005) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

// Hambúrguer: alface vem em cabeça (20 folhas), carne por kg (1000 g), pão em pacote com 8
const data = buildCostData({
  supplies: [
    { id: "pao", name: "Pão", unit: "un", buy_unit: "pacote", factor: 8, stock: 40, avg_cost: 12.8 / 8 },
    { id: "carne", name: "Carne", unit: "g", buy_unit: "kg", factor: 1000, stock: 5000, avg_cost: 32 / 1000 },
    { id: "alface", name: "Alface", unit: "folha", buy_unit: "cabeça", factor: 20, stock: 60, avg_cost: 3.6 / 20 },
    { id: "refri", name: "Refri lata", unit: "un", buy_unit: "fardo", factor: 12, stock: 24, avg_cost: 3.0 },
  ],
  costs: [
    { product_id: "burger", other_cost: 0.8, labor_cost: 1.5, recipe_yield: 1, pct_cost: 0 },
    { product_id: "refri", buy_cost: 0, recipe_yield: 1 },
    { product_id: "bolo", recipe_yield: 12 },
    { product_id: "combo", recipe_yield: 1 },
  ],
  lines: [
    { id: "1", product_id: "burger", supply_id: "pao", qty: 1, position: 0 },
    { id: "2", product_id: "burger", supply_id: "carne", qty: 160, position: 1 },
    { id: "3", product_id: "burger", supply_id: "alface", qty: 2, position: 2 },
    { id: "4", product_id: "refri", supply_id: "refri", qty: 1, position: 0 },
    { id: "5", product_id: "bolo", supply_id: "carne", qty: 1200, position: 0 }, // receita inteira rende 12 fatias
    { id: "6", product_id: "combo", component_id: "burger", qty: 1, position: 0 },
    { id: "7", product_id: "combo", component_id: "refri", qty: 1, position: 1 },
  ],
  finance: { expected_monthly_units: 1000, hour_value: 18, card_fee_pct: 3.5, tax_pct: 4, target_margin_pct: 40 },
  fixed: [
    { id: "a", name: "Aluguel", kind: "valor", amount: 1800 },
    { id: "b", name: "Luz", kind: "valor", amount: 300 },
    { id: "c", name: "Sócio", kind: "percentual", amount: 5 },
  ],
});

test("fator de conversão: caixa com 12 pacotes de 50 giletes", () => {
  assert.equal(factorFromLevels(12, 50), 600);
  near(costPerUseUnit(504, 2, 600), 0.42);
});

test("custo do hambúrguer usa o custo por unidade de uso (folha, g, un)", () => {
  // pão 1,60 + carne 5,12 + alface 0,36 + embalagem 0,80 + mão de obra 1,50
  near(directCost("burger", data), 1.6 + 5.12 + 0.36 + 0.8 + 1.5);
});

test("receita que rende 12 fatias divide o custo", () => {
  near(directCost("bolo", data), (1200 * 0.032) / 12); // 3,20 por fatia
});

test("combo soma o custo dos itens que leva", () => {
  near(directCost("combo", data), directCost("burger", data) + 3.0);
});

test("consumo de insumos por unidade vendida (inclui combo e rendimento)", () => {
  const c = Object.fromEntries(consumption("combo", data, 2).map((x) => [x.supply_id, x.qty]));
  assert.equal(c.pao, 2);
  assert.equal(c.carne, 320);
  assert.equal(c.alface, 4);
  assert.equal(c.refri, 2);
  const bolo = consumption("bolo", data, 1);
  assert.equal(bolo[0].qty, 100); // 1200 g ÷ 12 fatias
});

test("gastos fixos rateados e porcentagens sobre o preço", () => {
  near(fixedPerUnit(data.finance, data.fixed), 2.1); // (1800 + 300) ÷ 1000
  const a = analyze(29.9, "burger", data);
  near(a.pct, 12.5); // cartão 3,5 + imposto 4 + sócio 5
  near(a.pctValue, 29.9 * 0.125);
  near(a.profit, 29.9 - a.direct - 2.1 - a.pctValue);
});

test("preço sugerido atinge a margem desejada", () => {
  const a = analyze(0, "burger", data);
  const p = suggestPrice(a.direct + a.fixedUnit, a.pct, 40)!;
  const check = analyze(p, "burger", data);
  assert.ok(check.margin >= 39.9 && check.margin < 41, `margem ${check.margin}`);
  assert.equal(suggestPrice(10, 70, 40), null); // porcentagens somam demais
});

test("lote de revenda e mão de obra por tempo", () => {
  const l = lotPerUnit(760, 50, 20);
  near(l.buy, 38); near(l.freight, 2.5);
  near(laborFromTime(50, 24), 20);
});

test("resultados: balcão + pedidos, cancelada fora, gastos fixos por dia", () => {
  const { from, days } = rangeBounds("7d", "2026-12-19");
  assert.equal(days, 7);
  const r = buildReport({
    from, days, data,
    sales: [
      { id: "s1", total: 100, cost_total: 40, payment: "cartao", status: "pago", created_at: "2026-12-18T15:00:00Z" },
      { id: "s2", total: 50, cost_total: 20, payment: "pix", status: "cancelada", created_at: "2026-12-18T15:00:00Z" },
    ],
    saleItems: [{ sale_id: "s1", product_id: "burger", name: "Hambúrguer", qty: 2, unit_price: 50, unit_cost: 20 }],
    orders: [
      { id: "o1", status: "finalizado", created_at: "2026-12-17T15:00:00Z", order_items: [{ product_id: "refri", name: "Refri", price: 6, qty: 5, qty_returned: 1 }] },
      { id: "o2", status: "novo", created_at: "2026-12-17T15:00:00Z", order_items: [{ product_id: "refri", name: "Refri", price: 6, qty: 9, qty_returned: 0 }] },
    ],
  });
  assert.equal(r.salesCount, 1); assert.equal(r.ordersCount, 1);
  near(r.revenue, 100 + 4 * 6);
  near(r.cogs, 40 + 4 * 3);
  near(r.fixedMoney, (2100 / 30) * 7);
  near(r.fees, 100 * 0.075 + 24 * 0.04);
  near(r.percentFixed, 124 * 0.05);
  near(r.profit, r.revenue - r.cogs - r.fees - r.percentFixed - r.fixedMoney);
  assert.equal(r.ranking[0].name, "Hambúrguer");
  assert.equal(r.series.length, 7);
});
