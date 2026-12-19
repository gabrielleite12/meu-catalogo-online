"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { num } from "@/lib/products";
import { ownerCtx } from "@/lib/gestao/server";

const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const back = (id: string, k: "ok" | "erro", msg: string, extra = ""): never => redirect(`/painel/${id}/insumos?${k}=${encodeURIComponent(msg)}${extra}`);
const friendly = (m: string) =>
  /FORBIDDEN/.test(m) ? "Esse insumo não é da sua loja." : /QTY/.test(m) ? "Informe uma quantidade maior que zero." : /COST/.test(m) ? "Informe quanto você pagou."
  : /violates foreign key|restrict/i.test(m) ? "Esse insumo é usado em uma ficha. Tire-o da receita antes de apagar, ou apenas desative." : m;

/** Fator = quantas unidades de USO vêm em 1 unidade de COMPRA. Aceita o número direto ou "12 pacotes × 50 unidades". */
function factorOf(fd: FormData) {
  const a = num(fd.get("lvl_a")), b = num(fd.get("lvl_b"));
  if (a && a > 0 && b && b > 0) return a * b;
  const f = num(fd.get("factor"));
  return f && f > 0 ? f : 1;
}

export async function criarInsumo(fd: FormData) {
  const id = t(fd, "store");
  const { supabase } = await ownerCtx(id, "gestao");
  const name = t(fd, "name");
  if (!name) back(id, "erro", "Dê um nome ao insumo.");
  const { data, error } = await supabase.from("supplies").insert({
    store_id: id, name: name.slice(0, 80), unit: t(fd, "unit").slice(0, 20) || "un", buy_unit: t(fd, "buy_unit").slice(0, 30) || "un",
    factor: factorOf(fd), min_stock: num(fd.get("min_stock")),
  }).select("id").single();
  if (error) back(id, "erro", friendly(error.message));
  // primeira compra opcional: já cria o estoque e o custo
  const q = num(fd.get("buy_qty")), paid = num(fd.get("total_cost"));
  if (q && q > 0 && paid != null && paid >= 0) {
    const { error: e2 } = await supabase.rpc("supply_receive", { p_supply: data!.id, p_buy_qty: q, p_total_cost: paid, p_supplier: t(fd, "supplier") || null, p_note: null });
    if (e2) back(id, "erro", `Insumo criado, mas a entrada falhou: ${friendly(e2.message)}`);
  }
  revalidatePath(`/painel/${id}`, "layout");
  back(id, "ok", `Insumo “${name}” criado.`);
}

export async function entradaInsumo(fd: FormData) {
  const id = t(fd, "store");
  const { supabase } = await ownerCtx(id, "gestao");
  const q = num(fd.get("buy_qty")), paid = num(fd.get("total_cost"));
  if (!q || q <= 0) back(id, "erro", "Informe quanto você comprou.");
  if (paid == null || paid < 0) back(id, "erro", "Informe quanto você pagou no total.");
  const { error } = await supabase.rpc("supply_receive", { p_supply: t(fd, "supply"), p_buy_qty: q, p_total_cost: paid, p_supplier: t(fd, "supplier") || null, p_note: t(fd, "note") || null });
  if (error) back(id, "erro", friendly(error.message));
  revalidatePath(`/painel/${id}`, "layout");
  back(id, "ok", "Entrada registrada: estoque e custo médio atualizados.");
}

export async function ajustarInsumo(fd: FormData) {
  const id = t(fd, "store");
  const { supabase } = await ownerCtx(id, "gestao");
  const kind = t(fd, "kind") === "perda" ? "perda" : "ajuste";
  let delta = num(fd.get("delta")) ?? 0;
  if (kind === "perda") delta = -Math.abs(delta);
  if (!delta) back(id, "erro", "Informe a quantidade.");
  const { error } = await supabase.rpc("supply_adjust", { p_supply: t(fd, "supply"), p_delta: delta, p_kind: kind, p_note: t(fd, "note") || null });
  if (error) back(id, "erro", friendly(error.message));
  revalidatePath(`/painel/${id}`, "layout");
  back(id, "ok", kind === "perda" ? "Perda registrada." : "Estoque ajustado.");
}

export async function salvarInsumo(fd: FormData) {
  const id = t(fd, "store");
  const { supabase } = await ownerCtx(id, "gestao");
  const name = t(fd, "name");
  if (!name) back(id, "erro", "Dê um nome ao insumo.");
  const { error } = await supabase.from("supplies").update({
    name: name.slice(0, 80), unit: t(fd, "unit").slice(0, 20) || "un", buy_unit: t(fd, "buy_unit").slice(0, 30) || "un",
    factor: factorOf(fd), min_stock: num(fd.get("min_stock")), active: fd.get("active") === "on",
  }).eq("id", t(fd, "supply")).eq("store_id", id);
  if (error) back(id, "erro", friendly(error.message));
  revalidatePath(`/painel/${id}`, "layout");
  back(id, "ok", "Insumo salvo.");
}

export async function removerInsumo(fd: FormData) {
  const id = t(fd, "store");
  const { supabase } = await ownerCtx(id, "gestao");
  const { error } = await supabase.from("supplies").delete().eq("id", t(fd, "supply")).eq("store_id", id);
  if (error) back(id, "erro", friendly(error.message));
  revalidatePath(`/painel/${id}`, "layout");
  back(id, "ok", "Insumo apagado.");
}
