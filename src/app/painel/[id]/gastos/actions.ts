"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { num } from "@/lib/products";
import { ownerCtx } from "@/lib/gestao/server";

const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const back = (id: string, k: "ok" | "erro", msg: string): never => redirect(`/painel/${id}/gastos?${k}=${encodeURIComponent(msg)}`);
const pct = (v: unknown) => { const n = num(v); return n == null ? 0 : Math.min(100, Math.max(0, Math.round(n * 100) / 100)); };

export async function salvarFinanceiro(fd: FormData) {
  const id = t(fd, "store");
  const { supabase } = await ownerCtx(id, "gestao");
  const units = Math.max(0, Math.min(1_000_000, Math.round(num(fd.get("expected_monthly_units")) ?? 0)));
  const hour = Math.max(0, Math.min(100000, Math.round((num(fd.get("hour_value")) ?? 0) * 100) / 100));
  const { error } = await supabase.from("store_finance").upsert({
    store_id: id, expected_monthly_units: units, hour_value: hour,
    card_fee_pct: pct(fd.get("card_fee_pct")), tax_pct: pct(fd.get("tax_pct")), target_margin_pct: Math.min(90, pct(fd.get("target_margin_pct"))),
    updated_at: new Date().toISOString(),
  }, { onConflict: "store_id" });
  if (error) back(id, "erro", error.message);
  revalidatePath(`/painel/${id}`, "layout");
  back(id, "ok", "Configurações salvas. As fichas já usam os novos números.");
}

export async function criarGasto(fd: FormData) {
  const id = t(fd, "store");
  const { supabase } = await ownerCtx(id, "gestao");
  const name = t(fd, "name");
  const amount = num(fd.get("amount"));
  const kind = t(fd, "kind") === "percentual" ? "percentual" : "valor";
  if (!name) back(id, "erro", "Dê um nome ao gasto (ex.: Aluguel).");
  if (amount == null || amount < 0 || (kind === "percentual" && amount > 100)) back(id, "erro", kind === "percentual" ? "A porcentagem deve ficar entre 0 e 100." : "Informe um valor válido.");
  const { error } = await supabase.from("fixed_costs").insert({ store_id: id, name: name.slice(0, 80), kind, amount: Math.round(amount! * 100) / 100 });
  if (error) back(id, "erro", error.message);
  revalidatePath(`/painel/${id}`, "layout");
  back(id, "ok", `“${name}” adicionado.`);
}

export async function salvarGasto(fd: FormData) {
  const id = t(fd, "store");
  const { supabase } = await ownerCtx(id, "gestao");
  const name = t(fd, "name");
  const amount = num(fd.get("amount"));
  const kind = t(fd, "kind") === "percentual" ? "percentual" : "valor";
  if (!name || amount == null || amount < 0 || (kind === "percentual" && amount > 100)) back(id, "erro", "Confira o nome e o valor.");
  const { error } = await supabase.from("fixed_costs").update({ name: name.slice(0, 80), kind, amount: Math.round(amount! * 100) / 100, active: fd.get("active") === "on" }).eq("id", t(fd, "cost")).eq("store_id", id);
  if (error) back(id, "erro", error.message);
  revalidatePath(`/painel/${id}`, "layout");
  back(id, "ok", "Gasto salvo.");
}

export async function apagarGasto(fd: FormData) {
  const id = t(fd, "store");
  const { supabase } = await ownerCtx(id, "gestao");
  const { error } = await supabase.from("fixed_costs").delete().eq("id", t(fd, "cost")).eq("store_id", id);
  if (error) back(id, "erro", error.message);
  revalidatePath(`/painel/${id}`, "layout");
  back(id, "ok", "Gasto apagado.");
}
