// Somente servidor: registra uma venda (Balcão ou conta de mesa). Custo e insumos gastos são calculados AQUI, com os dados salvos.
import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { consumption, directCost, round2 } from "./calc";
import { loadCostData, MIGRATION_HINT } from "./server";

export type Fulfillment = "balcao" | "retirada" | "entrega" | "mesa";
export type SaleInput = {
  items: { product_id: string; variant_id?: string | null; qty: number; unit_price: number }[];
  payment: "pix" | "dinheiro" | "cartao" | "fiado" | "outro";
  discount: number; customer_name?: string; seller_id?: string | null; notes?: string;
  fulfillment?: Fulfillment; customer_phone?: string; delivery_address?: string; received_amount?: number | null; mesa_label?: string;
};
export type SaleResult = { ok: true; code: number; total: number; cost: number; pickup?: string; warn?: string } | { ok: false; error: string };

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAY = ["pix", "dinheiro", "cartao", "fiado", "outro"];
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sem 0/O, 1/I/L: dá para ditar pelo telefone
const pickupCode = () => Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");

export const friendlyVendaErro = (m: string) =>
  /FORBIDDEN/.test(m) ? "Esta loja não é sua."
  : /EMPTY/.test(m) ? "Adicione pelo menos um item."
  : /PAYMENT/.test(m) ? "Escolha a forma de pagamento."
  : /VARIANT\|(.*)/.test(m) ? `A variação escolhida de “${m.split("VARIANT|")[1]}” não existe mais.`
  : /ITEM/.test(m) ? "Um dos itens não existe mais no catálogo."
  : /register_sale|does not exist|schema cache/i.test(m) ? MIGRATION_HINT
  : m;

/** Quem chama já confirmou que o usuário é o dono da loja (ownerCtx). */
export async function registrarVenda(supabase: SupabaseClient, storeId: string, input: SaleInput): Promise<SaleResult> {
  const items = (input.items ?? []).slice(0, 100);
  if (!items.length) return { ok: false, error: "Adicione pelo menos um item." };
  if (!PAY.includes(input.payment)) return { ok: false, error: "Escolha a forma de pagamento." };
  const fulfillment: Fulfillment = (["retirada", "entrega", "mesa"] as const).find((f) => f === input.fulfillment) ?? "balcao";
  const phone = (input.customer_phone ?? "").replace(/[^\d+() -]/g, "").slice(0, 25);
  const address = (input.delivery_address ?? "").trim().slice(0, 240);
  if (fulfillment === "entrega" && (!address || !(input.customer_name ?? "").trim())) return { ok: false, error: "Para entrega, informe o nome do cliente e o endereço." };
  const data = await loadCostData(supabase, storeId); // sem as tabelas de gestão, o custo fica 0 e a venda segue
  const costed = items.map((i) => {
    if (!UUID.test(String(i.product_id))) throw new Error("ITEM");
    const qty = Math.min(999, Math.max(1, Math.floor(Number(i.qty) || 1)));
    const price = Math.max(0, round2(Number(i.unit_price) || 0));
    return {
      product_id: i.product_id, variant_id: i.variant_id && UUID.test(i.variant_id) ? i.variant_id : null, qty, unit_price: price,
      unit_cost: Math.round(directCost(i.product_id, data) * 10000) / 10000, supplies: consumption(i.product_id, data, 1),
    };
  });
  const { data: res, error } = await supabase.rpc("register_sale", {
    p_store: storeId,
    p_sale: {
      items: costed, payment: input.payment, discount: Math.max(0, round2(Number(input.discount) || 0)),
      customer_name: (input.customer_name ?? "").slice(0, 80), seller_id: input.seller_id && UUID.test(input.seller_id) ? input.seller_id : null, notes: (input.notes ?? "").slice(0, 300),
    },
  });
  if (error) return { ok: false, error: friendlyVendaErro(error.message) };
  const r = res as { code: number; total: number; cost: number };
  const out: SaleResult = { ok: true, code: r.code, total: Number(r.total), cost: Number(r.cost) };

  // dados extras da migração 019 (retirada, entrega, troco, mesa). Venda comum de balcão não precisa deles.
  const extra: Record<string, unknown> = {};
  if (fulfillment !== "balcao") extra.fulfillment = fulfillment;
  if (fulfillment === "retirada" || fulfillment === "entrega") {
    extra.fulfillment_status = "pendente"; extra.customer_phone = phone || null;
    if (fulfillment === "retirada") { extra.pickup_code = pickupCode(); out.pickup = extra.pickup_code as string; }
    if (fulfillment === "entrega") extra.delivery_address = address;
  }
  if (input.received_amount != null && input.payment === "dinheiro" && Number(input.received_amount) > 0) extra.received_amount = round2(Number(input.received_amount));
  if (fulfillment === "mesa" && input.mesa_label) extra.mesa_label = input.mesa_label.slice(0, 40);
  if (Object.keys(extra).length) {
    const { error: e2 } = await supabase.from("sales").update(extra).eq("store_id", storeId).eq("code", r.code);
    if (e2) { out.warn = "Venda registrada, mas os dados de retirada/entrega/troco não foram salvos: rode a migração 019_salao_mesas.sql."; delete out.pickup; }
  }
  return out;
}
