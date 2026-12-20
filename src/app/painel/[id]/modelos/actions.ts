"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ownerCtx, MIGRATION_HINT, isMissingTable } from "@/lib/gestao/server";
import { templateById } from "@/lib/gestao/templates";

const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Aplica um modelo de negócio: cria insumos, itens (DESATIVADOS), fichas, receitas e gastos fixos de exemplo.
 *  Não altera nem apaga nada que já existe: itens e insumos com o mesmo nome são reaproveitados. Se algo falhar, desfaz o que criou. */
export async function aplicarModelo(fd: FormData) {
  const id = t(fd, "store"), tplId = t(fd, "template");
  const go = (k: "ok" | "erro", msg: string, extra = ""): never => redirect(`/painel/${id}/modelos?${k}=${encodeURIComponent(msg)}${extra}`);
  const { supabase } = await ownerCtx(id, "gestao");
  const tpl = templateById(tplId);
  if (!tpl) go("erro", "Modelo não encontrado.");
  const T = tpl!;
  const withFixed = fd.get("fixed") === "on", withBooking = fd.get("booking") === "on";

  const createdSupplies: string[] = [], createdProducts: string[] = [];
  const undo = async () => {
    if (createdProducts.length) await supabase.from("products").delete().in("id", createdProducts); // leva fichas e receitas junto
    if (createdSupplies.length) await supabase.from("supplies").delete().in("id", createdSupplies);
  };
  const fail = async (m: string): Promise<never> => { await undo(); return go("erro", m); };

  // o que já existe (para reaproveitar e não duplicar)
  const [ex, exs] = await Promise.all([
    supabase.from("products").select("id,name").eq("store_id", id).limit(1000),
    supabase.from("supplies").select("id,name").eq("store_id", id).limit(1000),
  ]);
  if (exs.error) return go("erro", isMissingTable(exs.error.message) ? MIGRATION_HINT : exs.error.message);
  const prodByName = new Map((ex.data ?? []).map((p) => [norm(p.name), p.id as string]));
  const supByName = new Map((exs.data ?? []).map((s) => [norm(s.name), s.id as string]));

  // 1) insumos (o custo médio já nasce do preço de exemplo; estoque começa em zero)
  const supplyId = new Map<string, string>();
  const newSupplies = T.supplies.filter((s) => { const e = supByName.get(norm(s.name)); if (e) supplyId.set(s.key, e); return !e; });
  if (newSupplies.length) {
    const { data, error } = await supabase.from("supplies").insert(newSupplies.map((s) => ({
      store_id: id, name: s.name, unit: s.unit, buy_unit: s.buyUnit, factor: s.factor, avg_cost: Math.round((s.cost / s.factor) * 1e6) / 1e6,
    }))).select("id,name");
    if (error) return fail(error.message);
    for (const row of data ?? []) { createdSupplies.push(row.id); const s = newSupplies.find((x) => norm(x.name) === norm(row.name)); if (s) supplyId.set(s.key, row.id); }
  }

  // 2) itens, sempre desativados: preço e custo são exemplos
  const newItems = T.items.filter((i) => !prodByName.has(norm(i.name)));
  const itemId = new Map<string, string>(); // por nome normalizado
  for (const [n, pid] of prodByName) itemId.set(n, pid);
  if (newItems.length) {
    const { data, error } = await supabase.from("products").insert(newItems.map((i, k) => ({
      store_id: id, name: i.name, description: i.description ?? null, price: i.price > 0 ? i.price : null, category: i.category,
      kind: i.kind, duration_min: i.duration ?? null, price_from: !!i.priceFrom, active: false, position: k,
    }))).select("id,name");
    if (error) {
      return fail(/limite_produtos/.test(error.message)
        ? `O plano da loja não comporta mais ${newItems.length} itens. Faça upgrade ou apague itens que não usa e tente de novo. Nada foi criado.`
        : error.message);
    }
    for (const row of data ?? []) { createdProducts.push(row.id); itemId.set(norm(row.name), row.id); }
  }

  // 3) fichas e receitas só dos itens criados agora
  const costs = [], lines: Record<string, unknown>[] = [];
  for (const i of newItems) {
    const pid = itemId.get(norm(i.name));
    if (!pid) continue;
    costs.push({
      product_id: pid, store_id: id, buy_cost: i.buy ?? 0, freight_cost: i.freight ?? 0, labor_cost: i.labor ?? 0, other_cost: i.other ?? 0,
      pct_cost: i.pct ?? 0, recipe_yield: i.yield ?? 1, show_recipe: !!i.showRecipe,
    });
    let pos = 0;
    for (const [key, qty] of i.lines ?? []) { const sid = supplyId.get(key); if (sid) lines.push({ product_id: pid, store_id: id, supply_id: sid, qty, position: pos++ }); }
    for (const [name, qty] of i.components ?? []) { const cid = itemId.get(norm(name)); if (cid) lines.push({ product_id: pid, store_id: id, component_id: cid, qty, position: pos++ }); }
  }
  if (costs.length) { const { error } = await supabase.from("product_costs").insert(costs); if (error) return fail(error.message); }
  if (lines.length) { const { error } = await supabase.from("recipe_lines").insert(lines); if (error) return fail(error.message); }

  // 4) gastos fixos, metas e forma de atender
  let fixedAdded = 0;
  if (withFixed) {
    const { data: have } = await supabase.from("fixed_costs").select("name").eq("store_id", id);
    const names = new Set((have ?? []).map((f) => norm(f.name)));
    const add = T.fixed.filter((f) => !names.has(norm(f.name)));
    if (add.length) {
      const { error } = await supabase.from("fixed_costs").insert(add.map((f) => ({ store_id: id, name: f.name, kind: f.kind, amount: f.amount })));
      if (error) return fail(error.message);
      fixedAdded = add.length;
    }
    const { data: fin } = await supabase.from("store_finance").select("store_id").eq("store_id", id).maybeSingle();
    if (!fin) await supabase.from("store_finance").insert({ store_id: id, ...T.finance }); // só preenche se ainda não tinha metas
  }
  const patch: Record<string, string> = { business_type: T.type };
  if (withBooking && T.booking) patch.booking_mode = T.booking;
  const { error: se } = await supabase.from("stores").update(patch).eq("id", id);
  if (se) return fail(se.message);

  revalidatePath(`/painel/${id}`, "layout");
  go("ok", `Modelo “${T.name}” aplicado.`, `&feito=${T.id}&i=${createdProducts.length}&s=${createdSupplies.length}&g=${fixedAdded}`);
}
