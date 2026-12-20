"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { num } from "@/lib/products";
import { ownerCtx } from "@/lib/gestao/server";

const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const KINDS = ["produto", "preparado", "combo", "servico"] as const;
const money = (v: unknown, max = 1_000_000) => { const n = num(v); return n != null && n >= 0 ? Math.min(Math.round(n * 100) / 100, max) : 0; };

type LineIn = { kind: "supply" | "component"; ref: string; qty: string | number; vis?: boolean };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const friendly = (m: string) =>
  /recipe_nested/.test(m) ? "Um combo só pode levar itens simples. Um dos itens escolhidos já é um combo."
  : /recipe_self/.test(m) ? "Um item não pode levar a si mesmo."
  : /recipe_(supply|component|product)_store/.test(m) ? "Algum insumo ou item não é desta loja."
  : m;

export async function salvarFicha(fd: FormData) {
  const store = t(fd, "store"), pid = t(fd, "product");
  const base = `/painel/${store}/fichas/${pid}`;
  const go = (k: "ok" | "erro", msg: string): never => redirect(`${base}?${k}=${encodeURIComponent(msg)}`);
  const { supabase } = await ownerCtx(store, "gestao");

  const { data: prod } = await supabase.from("products").select("id").eq("id", pid).eq("store_id", store).maybeSingle();
  if (!prod) redirect(`/painel/${store}/fichas`);

  const kind = (KINDS as readonly string[]).includes(t(fd, "kind")) ? t(fd, "kind") : "produto";
  const duration = Math.round(num(fd.get("duration_min")) ?? 0);
  const price = num(fd.get("price"));
  const { error: pe } = await supabase.from("products").update({
    kind,
    duration_min: kind === "servico" && duration >= 1 && duration <= 1440 ? duration : null,
    price_from: fd.get("price_from") === "on",
    price: price != null && price >= 0 ? Math.round(price * 100) / 100 : null,
  }).eq("id", pid).eq("store_id", store);
  if (pe) go("erro", pe.message);

  const yieldQty = num(fd.get("recipe_yield"));
  const { error: ce } = await supabase.from("product_costs").upsert({
    product_id: pid, store_id: store,
    buy_cost: money(fd.get("buy_cost")), freight_cost: money(fd.get("freight_cost")), labor_cost: money(fd.get("labor_cost")),
    other_cost: money(fd.get("other_cost")), pct_cost: Math.min(100, money(fd.get("pct_cost"), 100)),
    recipe_yield: yieldQty && yieldQty > 0 ? Math.min(yieldQty, 100000) : 1,
    show_recipe: fd.get("show_recipe") === "on", updated_at: new Date().toISOString(),
  }, { onConflict: "product_id" });
  if (ce) go("erro", ce.message);

  // linhas da receita: troca tudo; se a nova lista for recusada pelo banco, devolve a antiga
  let lines: LineIn[] = [];
  try { const j = JSON.parse(t(fd, "lines") || "[]"); if (Array.isArray(j)) lines = j.slice(0, 80); } catch { /* lista vazia */ }
  const rows = lines.flatMap((l, i) => {
    const q = num(l.qty);
    if (!q || q <= 0 || !UUID.test(String(l.ref))) return [];
    return [{
      product_id: pid, store_id: store, position: i, qty: Math.min(q, 1e8), public_visible: l.vis !== false,
      supply_id: l.kind === "supply" ? l.ref : null, component_id: l.kind === "component" ? l.ref : null,
    }];
  });
  const { data: old } = await supabase.from("recipe_lines").select("product_id,store_id,supply_id,component_id,qty,public_visible,position").eq("product_id", pid);
  const { error: de } = await supabase.from("recipe_lines").delete().eq("product_id", pid);
  if (de) go("erro", de.message);
  if (rows.length) {
    const { error: ie } = await supabase.from("recipe_lines").insert(rows);
    if (ie) {
      if (old?.length) await supabase.from("recipe_lines").insert(old);
      go("erro", `A receita não foi salva: ${friendly(ie.message)}`);
    }
  }
  revalidatePath(`/painel/${store}`, "layout");
  revalidatePath(`/painel/${store}/fichas`);
  go("ok", "Ficha salva.");
}
