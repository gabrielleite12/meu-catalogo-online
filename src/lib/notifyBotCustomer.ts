// Somente servidor. Conta ao Gauss Bot cada mudança de status do pedido: ele avisa o CLIENTE no WhatsApp
// ("saiu para entrega", "finalizado"...), responde "cadê meu pedido?" e, depois de finalizado, pede a nota da loja.
// Só envia se a loja tem plano com bot ATIVO. É um extra: nunca derruba a ação principal.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { botPedidoEvento, type PedidoEvento } from "@/lib/gaussbot";
import { fmtDeliveryDate } from "@/lib/orders";
import type { OrderEvent } from "@/lib/notify";

const MAPA: Record<OrderEvent, { evento: PedidoEvento; origem: "loja" | "cliente" }> = {
  placed: { evento: "novo", origem: "cliente" },
  approved: { evento: "aprovado", origem: "loja" },
  shipped: { evento: "enviado", origem: "loja" },
  scheduled: { evento: "agendado", origem: "loja" },
  delivered_by_owner: { evento: "finalizado", origem: "loja" },
  delivered_by_customer: { evento: "finalizado", origem: "cliente" },
  canceled_by_owner: { evento: "cancelado", origem: "loja" },
  canceled_by_customer: { evento: "cancelado", origem: "cliente" },
  returned: { evento: "devolvido", origem: "loja" },
};

type Linha = {
  id: string; code: number; store_id: string; customer_name: string; customer_phone: string | null; total: number | null;
  delivery_date: string | null; delivery_note: string | null; cancel_reason: string | null; shipping_label: string | null;
  order_items: { name: string; qty: number }[] | null;
};

export async function notifyBotCustomer(orderId: string, event: OrderEvent) {
  try {
    if (!process.env.GAUSS_BOT_URL || !process.env.GAUSS_BOT_API_KEY) return;
    const db = supabaseAdmin();
    const { data } = await db.from("orders")
      .select("id,code,store_id,customer_name,customer_phone,total,delivery_date,delivery_note,cancel_reason,shipping_label,order_items(name,qty)")
      .eq("id", orderId).maybeSingle();
    const o = data as unknown as Linha | null;
    if (!o?.customer_phone) return;
    const { data: sub } = await db.from("assinaturas").select("status, planos(bot_nivel)").eq("store_id", o.store_id).maybeSingle();
    const nivel = (sub?.planos as unknown as { bot_nivel: number } | null)?.bot_nivel ?? 0;
    if (sub?.status !== "ativo" || !nivel) return;
    const { evento, origem } = MAPA[event];
    const previsao = o.delivery_date ? `${fmtDeliveryDate(o.delivery_date)}${o.delivery_note ? ` (${o.delivery_note})` : ""}` : "";
    await botPedidoEvento(o.store_id, {
      pedidoId: o.id,
      codigo: o.code,
      evento,
      telefone: o.customer_phone,
      cliente: o.customer_name,
      total: o.total,
      itens: (o.order_items ?? []).map((i) => ({ nome: i.name, qty: i.qty })),
      previsao,
      motivo: o.cancel_reason ?? "",
      retirada: /^retirada/i.test(o.shipping_label ?? ""),
      origem,
    });
  } catch {
    /* aviso é um extra */
  }
}
