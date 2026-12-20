"use server";
import { supabaseServer } from "@/lib/supabase/server";

export type Linha = { product_id: string; variant_id: string | null; qtd: number; obs?: string };
export type Status = {
  numero: number; aberta: boolean; total: number; taxa_pct?: number; chamados: string[];
  pedidos: { id: string; status: string; em: string; itens: { nome: string; variante: string | null; qtd: number; preco: number; obs: string | null }[] }[];
} | null;

const TOKEN = /^[a-z0-9]{16,64}$/i;
const msg = (m: string) =>
  /LIMITE/.test(m) ? "Muitos pedidos em pouco tempo. Chame o garçom para continuar."
  : /INDISPONIVEL/.test(m) ? "O pedido pelo celular não está disponível agora. Chame o garçom."
  : /MESA/.test(m) ? "Esta mesa não está ativa. Avise o garçom."
  : /VARIANTE\|(.*)/.test(m) ? `Escolha a opção de “${m.split("VARIANTE|")[1]}”.`
  : /SEMPRECO\|(.*)/.test(m) ? `“${m.split("SEMPRECO|")[1]}” está sob consulta: peça ao garçom.`
  : /ITEM/.test(m) ? "Um item do carrinho não está mais no cardápio. Atualize a página."
  : /ITENS/.test(m) ? "Seu carrinho está vazio ou grande demais (máximo 30 itens por pedido)."
  : "Não foi possível enviar agora. Tente de novo ou chame o garçom.";

export async function enviarPedido(token: string, itens: Linha[], obs: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!TOKEN.test(token) || !Array.isArray(itens) || !itens.length) return { ok: false, error: msg("ITENS") };
  const clean = itens.slice(0, 30).map((i) => ({ product_id: i.product_id, variant_id: i.variant_id || null, qtd: Math.min(20, Math.max(1, Math.floor(Number(i.qtd) || 1))), obs: String(i.obs ?? "").slice(0, 120) }));
  const { error } = await (await supabaseServer()).rpc("mesa_enviar_pedido", { p_token: token, p_itens: clean, p_obs: String(obs ?? "").slice(0, 300) });
  return error ? { ok: false, error: msg(error.message) } : { ok: true };
}

export async function chamar(token: string, tipo: "garcom" | "conta"): Promise<{ ok: boolean; error?: string }> {
  if (!TOKEN.test(token) || (tipo !== "garcom" && tipo !== "conta")) return { ok: false, error: msg("MESA") };
  const { error } = await (await supabaseServer()).rpc("mesa_chamar", { p_token: token, p_tipo: tipo });
  return error ? { ok: false, error: msg(error.message) } : { ok: true };
}

export async function statusMesa(token: string): Promise<Status> {
  if (!TOKEN.test(token)) return null;
  const { data } = await (await supabaseServer()).rpc("mesa_status", { p_token: token });
  return (data as Status) ?? null;
}
