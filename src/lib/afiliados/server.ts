// Somente servidor: leitura do afiliado logado, atribuição da indicação (cookie -> banco) e endereço do site.
import { cookies, headers } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { COOKIE_REF, normalizarCodigo } from "./config";

export interface Afiliado {
  id: string;
  user_id: string;
  nome: string;
  codigo: string;
  chave_pix: string | null;
  comissao_pct: number;
  ativo: boolean;
  cliques: number;
}

/** Afiliado do usuário logado (a leitura passa pela RLS: só devolve o próprio cadastro). */
export async function afiliadoAtual(): Promise<{ userId: string | null; afiliado: Afiliado | null }> {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { userId: null, afiliado: null };
  const { data: af } = await supabase
    .from("afiliados")
    .select("id,user_id,nome,codigo,chave_pix,comissao_pct,ativo,cliques")
    .eq("user_id", data.user.id)
    .maybeSingle();
  return { userId: data.user.id, afiliado: af ? ({ ...af, comissao_pct: Number(af.comissao_pct), cliques: Number(af.cliques) } as Afiliado) : null };
}

/**
 * Liga o usuário ao afiliado do cookie do link (/r/CODIGO). As regras (primeiro afiliado vale, não vale para si
 * mesmo nem para quem já paga plano) ficam no banco, em registrar_indicacao. Nunca derruba o login nem o checkout.
 */
export async function atribuirIndicacao(userId: string): Promise<boolean> {
  try {
    const codigo = normalizarCodigo((await cookies()).get(COOKIE_REF)?.value);
    if (!codigo) return false;
    const { data } = await supabaseAdmin().rpc("registrar_indicacao", { p_user: userId, p_codigo: codigo });
    return data === true;
  } catch (e) {
    console.error("[afiliados] atribuirIndicacao", e instanceof Error ? e.message : e);
    return false;
  }
}

/** Endereço público do site, para montar os links de venda. */
export async function siteUrl(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "");
  if (env) return env;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
