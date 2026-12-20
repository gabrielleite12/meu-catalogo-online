// Somente servidor. O que a loja pode usar, conforme o plano: Catálogo, PDV (gestão) e Gauss são módulos separados.
// Quem decide é a tabela `planos` (inclui_gestao, bot_nivel, max_produtos): o dono do sistema muda sem republicar o site.
import type { SupabaseClient } from "@supabase/supabase-js";

export interface Recursos {
  gestao: boolean;       // Balcão, fichas de custo, insumos, resultados e modelos
  salao: boolean;        // Mesas com QR Code, cardápio na mesa, painel da cozinha e conta
  botNivel: number;      // 0 sem Gauss, 1 Essencial, 2 Profissional
  maxProdutos: number;
  plano: string;
  promo: boolean;        // assinatura de cortesia da promoção
  conferido: boolean;    // false = o banco ainda não tem a migração 018: nada é trancado
}

export const MSG_GESTAO = "O Balcão (PDV), as fichas de custo e o controle de estoque fazem parte dos planos Catálogo + PDV, Salão e Completo. Escolha um plano abaixo para liberar.";
export const MSG_SALAO = "Salão e mesas (QR Code na mesa, painel da cozinha e conta) faz parte dos planos Salão e Completo. Escolha um plano abaixo para liberar.";

/** Plano em vigor: assinatura ativa (e, se for cortesia com prazo, dentro do prazo) ou o plano grátis. */
export async function recursosDaLoja(supabase: SupabaseClient, storeId: string): Promise<Recursos> {
  const [s, p] = await Promise.all([
    supabase.from("assinaturas").select("plano,status,origem,ativo_ate").eq("store_id", storeId).maybeSingle(),
    supabase.from("planos").select("codigo,max_produtos,bot_nivel,inclui_gestao,inclui_salao"),
  ]);
  // sem a migração 018 não dá para saber o que cada plano inclui: não tranca ninguém
  if (p.error || s.error) return { gestao: true, salao: true, botNivel: 0, maxProdutos: 30, plano: "gratis", promo: false, conferido: false };
  const sub = s.data;
  const vigente = !!sub && sub.status === "ativo" && (sub.origem !== "promo" || !sub.ativo_ate || new Date(sub.ativo_ate) > new Date());
  const plano = (p.data ?? []).find((x) => x.codigo === (vigente ? sub!.plano : "gratis"));
  return {
    gestao: !!plano?.inclui_gestao, salao: !!plano?.inclui_salao, botNivel: plano?.bot_nivel ?? 0, maxProdutos: plano?.max_produtos ?? 30,
    plano: plano?.codigo ?? "gratis", promo: vigente && sub!.origem === "promo", conferido: true,
  };
}

export interface PromoVagas { ativa: boolean; vagas: number; usadas: number; restantes: number; meses_gratis: number | null; plano: string; titulo: string }

/** Contador público da promoção. null se a migração 018 não foi aplicada ou a promoção não existe (a página então não promete nada). */
export async function promoVagas(supabase: SupabaseClient, codigo = "primeiras5"): Promise<PromoVagas | null> {
  const { data, error } = await supabase.rpc("promo_vagas", { p_codigo: codigo });
  return error || !data ? null : (data as PromoVagas);
}
