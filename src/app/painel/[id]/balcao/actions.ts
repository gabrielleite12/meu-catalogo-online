"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ownerCtx } from "@/lib/gestao/server";
import { friendlyVendaErro, registrarVenda, UUID, type SaleInput, type SaleResult } from "@/lib/gestao/venda";

export type { SaleInput, SaleResult } from "@/lib/gestao/venda";

/** Fecha a venda no balcão. O custo e os insumos gastos são calculados no servidor (lib/gestao/venda.ts), com os dados salvos, e não vêm da tela. */
export async function finalizarVenda(storeId: string, input: SaleInput): Promise<SaleResult> {
  try {
    const { supabase } = await ownerCtx(storeId, "gestao");
    const r = await registrarVenda(supabase, storeId, input);
    if (r.ok) revalidatePath(`/painel/${storeId}`, "layout");
    return r;
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // redirects do ownerCtx
    return { ok: false, error: friendlyVendaErro(e instanceof Error ? e.message : "Não foi possível registrar a venda.") };
  }
}

/** Retirada ou entrega concluída. */
export async function marcarEntregue(fd: FormData) {
  const store = String(fd.get("store") ?? ""), sale = String(fd.get("sale") ?? "");
  const { supabase } = await ownerCtx(store, "gestao");
  if (UUID.test(sale)) await supabase.from("sales").update({ fulfillment_status: "entregue" }).eq("id", sale).eq("store_id", store);
  revalidatePath(`/painel/${store}/balcao`);
}

export async function cancelarVenda(fd: FormData) {
  const store = String(fd.get("store") ?? ""), sale = String(fd.get("sale") ?? "");
  const { supabase } = await ownerCtx(store, "gestao");
  const { error } = await supabase.rpc("cancel_sale", { p_sale: sale });
  revalidatePath(`/painel/${store}`, "layout");
  redirect(`/painel/${store}/balcao?${error ? "erro" : "ok"}=${encodeURIComponent(error ? friendlyVendaErro(error.message) : "Venda cancelada: estoque devolvido.")}`);
}
