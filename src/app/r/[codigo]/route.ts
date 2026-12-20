import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { COOKIE_PLANO, COOKIE_PLANO_DIAS, COOKIE_REF, COOKIE_REF_DIAS, normalizarCodigo, normalizarPlano } from "@/lib/afiliados/config";

// Link de venda do afiliado: /r/CODIGO  (ou /r/CODIGO?p=gauss | p=planos | p=<código do plano>).
// Guarda o código num cookie (60 dias) e manda o visitante para a página certa. Código inválido ou desativado
// não grava nada: o visitante só segue para os planos.

const DESTINOS: Record<string, string> = { home: "/", planos: "/planos", gauss: "/gauss", afiliado: "/seja-afiliado" };

export async function GET(req: NextRequest, { params }: { params: Promise<{ codigo: string }> }) {
  const codigo = normalizarCodigo((await params).codigo);
  const p = req.nextUrl.searchParams.get("p")?.trim().toLowerCase() ?? "";
  const db = supabaseAdmin();

  // Plano específico? Só vale se existir e estiver à venda.
  let plano: string | null = null;
  if (!DESTINOS[p]) {
    const cod = normalizarPlano(p);
    if (cod) {
      const { data } = await db.from("planos").select("codigo").eq("codigo", cod).eq("ativo", true).maybeSingle();
      plano = data?.codigo ?? null;
    }
  }
  const destino = plano ? `/planos?plano=${plano}` : (DESTINOS[p] ?? "/planos");
  const res = NextResponse.redirect(new URL(destino, req.nextUrl.origin));
  if (!codigo) return res;

  const { data: valido } = await db.rpc("registrar_clique", { p_codigo: codigo });
  if (valido !== true) return res;

  const opts = { httpOnly: true, sameSite: "lax" as const, secure: req.nextUrl.protocol === "https:", path: "/" };
  res.cookies.set(COOKIE_REF, codigo, { ...opts, maxAge: COOKIE_REF_DIAS * 86400 });
  if (plano) res.cookies.set(COOKIE_PLANO, plano, { ...opts, maxAge: COOKIE_PLANO_DIAS * 86400 });
  return res;
}
