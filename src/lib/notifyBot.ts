// Somente servidor. Avisa o dono no WhatsApp, pelo Gauss Bot, quando chega um pedido novo no catálogo.
// Só envia se a loja tem plano com bot ATIVO. É um extra: nunca derruba o pedido.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { botAvisar } from "@/lib/gaussbot";
import { brlFmt } from "@/lib/orders";

export async function notifyBotOwner(orderId: string) {
  try {
    if (!process.env.GAUSS_BOT_URL) return;
    const db = supabaseAdmin();
    const { data: o } = await db.from("orders").select("id,code,total,customer_name,store_id,stores(name,slug)").eq("id", orderId).maybeSingle();
    if (!o) return;
    const { data: sub } = await db.from("assinaturas").select("status, planos(bot_nivel)").eq("store_id", o.store_id).maybeSingle();
    const nivel = (sub?.planos as unknown as { bot_nivel: number } | null)?.bot_nivel ?? 0;
    if (sub?.status !== "ativo" || !nivel) return;
    const loja = o.stores as unknown as { name: string; slug: string } | null;
    const texto = `🛍️ Novo pedido #${o.code} em ${loja?.name ?? "sua loja"}\nCliente: ${o.customer_name}${o.total ? `\nTotal: ${brlFmt(o.total)}` : ""}\nVeja no painel: ${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/painel/${o.store_id}/pedidos`;
    await botAvisar(o.store_id, `pedido-${o.id}`, texto); // o destinatário é o WhatsApp do dono configurado no robô
  } catch {
    /* aviso é um extra */
  }
}
