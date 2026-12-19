// O Gauss Bot entrega aqui a avaliação que o cliente deu pelo WhatsApp depois de receber o pedido.
// Segurança: só aceita a mesma chave que o site usa para falar com o robô (GAUSS_BOT_API_KEY).
// A avaliação entra em store_reviews (uma por pedido, só de pedido finalizado) e aparece na página da loja.
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function chaveValida(req: Request) {
  const esperada = process.env.GAUSS_BOT_API_KEY ?? "";
  const recebida = req.headers.get("x-api-key") ?? "";
  const a = Buffer.from(recebida), b = Buffer.from(esperada);
  return esperada.length >= 24 && a.length === b.length && timingSafeEqual(a, b);
}

const resp = (status: number, corpo: object) => NextResponse.json(corpo, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  if (!chaveValida(req)) return resp(403, { erro: "chave inválida" });
  const d = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!d || typeof d !== "object") return resp(400, { erro: "JSON inválido" });
  const lojaId = String(d.loja_id ?? ""), pedidoId = String(d.pedido_id ?? "");
  const nota = Number(d.nota);
  if (!UUID.test(lojaId) || !UUID.test(pedidoId) || !Number.isInteger(nota) || nota < 1 || nota > 5) return resp(400, { erro: "dados inválidos" });
  const comentario = String(d.comentario ?? "").trim().slice(0, 1000);

  const db = supabaseAdmin();
  const { data: o } = await db.from("orders").select("id,store_id,customer_id,customer_name,status,stores(slug)").eq("id", pedidoId).maybeSingle();
  if (!o || o.store_id !== lojaId) return resp(404, { erro: "pedido não encontrado" });
  if (o.status !== "finalizado") return resp(422, { erro: "pedido ainda não finalizado" });

  // só o primeiro nome vai para a página pública
  const nome = (String(d.nome ?? "").trim() || o.customer_name || "Cliente").split(" ")[0].slice(0, 30);
  const { error } = await db.from("store_reviews").insert({
    store_id: lojaId, order_id: pedidoId, customer_id: o.customer_id, reviewer_name: nome, rating: nota, comment: comentario || null,
  });
  if (error) {
    if (error.code === "23505") return resp(200, { ok: true, duplicado: true }); // esse pedido já foi avaliado (no site ou antes)
    return resp(500, { erro: "não consegui salvar" });
  }
  const slug = (o.stores as unknown as { slug: string } | null)?.slug;
  if (slug) revalidatePath(`/${slug}`);
  return resp(200, { ok: true });
}
