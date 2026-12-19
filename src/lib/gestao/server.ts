// Somente servidor: confere o dono da loja e carrega os dados de custo. Os dados são privados (RLS) e o dono lê com a própria sessão.
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";
import { buildCostData, type CostData } from "./calc";
import { MSG_GESTAO, MSG_SALAO, recursosDaLoja } from "@/lib/planos/recursos";

export type StoreRow = {
  id: string; owner_id: string; slug: string; name: string; business_type: "produtos" | "alimentos" | "servicos";
  booking_mode: "anunciar" | "whatsapp"; whatsapp: string | null; category: string | null;
};

/** Só o dono da loja passa. Devolve o cliente Supabase da sessão (com RLS) e a loja.
 *  Com `modulo`, só passa quem tem um plano com aquele módulo (PDV ou Salão); os outros vão para a página de planos. */
export async function ownerCtx(storeId: string, modulo?: "gestao" | "salao") {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: store } = await supabase
    .from("stores").select("id,owner_id,slug,name,business_type,booking_mode,whatsapp,category").eq("id", storeId).maybeSingle();
  if (!store || store.owner_id !== data.user.id) redirect("/painel");
  if (modulo) {
    const r = await recursosDaLoja(supabase, storeId);
    if (modulo === "gestao" && !r.gestao) redirect(`/painel/${storeId}/bot?erro=${encodeURIComponent(MSG_GESTAO)}`);
    if (modulo === "salao" && !r.salao) redirect(`/painel/${storeId}/bot?erro=${encodeURIComponent(MSG_SALAO)}`);
  }
  return { supabase, user: data.user, store: store as StoreRow };
}

export type Prod = {
  id: string; name: string; price: number | null; kind: "produto" | "preparado" | "combo" | "servico"; active: boolean;
  category: string | null; duration_min: number | null; price_from: boolean; track_stock: boolean; stock: number | null;
};

/** Insumos, fichas, receitas, configurações e gastos fixos da loja, já convertidos em números. */
export async function loadCostData(supabase: SupabaseClient, storeId: string): Promise<CostData & { error?: string }> {
  const [s, c, l, f, x] = await Promise.all([
    supabase.from("supplies").select("*").eq("store_id", storeId).order("name"),
    supabase.from("product_costs").select("*").eq("store_id", storeId),
    supabase.from("recipe_lines").select("*").eq("store_id", storeId),
    supabase.from("store_finance").select("*").eq("store_id", storeId).maybeSingle(),
    supabase.from("fixed_costs").select("*").eq("store_id", storeId).order("created_at"),
  ]);
  const error = s.error?.message ?? c.error?.message ?? l.error?.message ?? f.error?.message ?? x.error?.message;
  const d = buildCostData({ supplies: s.data ?? [], costs: c.data ?? [], lines: l.data ?? [], finance: f.data ?? null, fixed: x.data ?? [] });
  return error ? { ...d, error } : d;
}

export async function loadProducts(supabase: SupabaseClient, storeId: string): Promise<Prod[]> {
  const { data } = await supabase
    .from("products").select("id,name,price,kind,active,category,duration_min,price_from,track_stock,stock")
    .eq("store_id", storeId).order("position").order("created_at").limit(500);
  return (data ?? []).map((p) => ({ ...p, price: p.price == null ? null : Number(p.price), kind: p.kind ?? "produto", price_from: !!p.price_from })) as Prod[];
}

export const MIGRATION_HINT = "As tabelas de gestão ainda não existem no banco: rode a migração 016_gestao.sql no SQL Editor do Supabase.";
export const isMissingTable = (msg?: string) => !!msg && /does not exist|schema cache|relation|Could not find/i.test(msg);
