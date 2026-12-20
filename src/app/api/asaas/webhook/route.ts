import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { botConnect, botPause } from "@/lib/gaussbot";
import { CARENCIA_DIAS } from "@/lib/afiliados/config";

export const maxDuration = 60;

// Webhook do Asaas. Configure no painel do Asaas: URL https://<dominio>/api/asaas/webhook,
// "Token de autenticação" = ASAAS_WEBHOOK_TOKEN. Não passa pelo login (o middleware só cobre /painel, /conta e /admin).

interface Payload {
  id?: string;
  event?: string;
  payment?: { id?: string; subscription?: string; status?: string; value?: number };
  subscription?: { id?: string };
}

const sameToken = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

type Alvo = { status: "ativo" | "inadimplente" | "cancelado"; acao?: "pausar" | "desconectar" };
const EVENTOS: Record<string, Alvo> = {
  PAYMENT_CONFIRMED: { status: "ativo" },
  PAYMENT_RECEIVED: { status: "ativo" },
  PAYMENT_OVERDUE: { status: "inadimplente", acao: "pausar" },
  PAYMENT_REFUNDED: { status: "inadimplente", acao: "pausar" },
  PAYMENT_CHARGEBACK_REQUESTED: { status: "inadimplente", acao: "pausar" },
  SUBSCRIPTION_DELETED: { status: "cancelado", acao: "desconectar" },
  SUBSCRIPTION_INACTIVATED: { status: "cancelado", acao: "desconectar" },
};

export async function POST(req: NextRequest) {
  const token = process.env.ASAAS_WEBHOOK_TOKEN;
  const recebido = req.headers.get("asaas-access-token") ?? "";
  if (!token || !sameToken(recebido, token)) return NextResponse.json({ error: "não autorizado" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Payload | null;
  const alvo = body?.event ? EVENTOS[body.event] : undefined;
  if (!body || !alvo) return NextResponse.json({ ok: true, ignorado: true }); // evento que não usamos

  const subId = body.payment?.subscription ?? body.subscription?.id;
  if (!subId) return NextResponse.json({ ok: true, ignorado: true });

  const db = supabaseAdmin();
  const eventId = body.id ?? `${body.event}:${body.payment?.id ?? subId}`;
  const { error: dup } = await db.from("asaas_events").insert({ id: eventId, event: body.event });
  if (dup) return NextResponse.json({ ok: true, duplicado: true }); // já processado

  const { data: sub } = await db
    .from("assinaturas")
    .select("store_id, planos(bot_nivel), stores(name)")
    .eq("asaas_subscription_id", subId)
    .maybeSingle();
  if (!sub) return NextResponse.json({ ok: true, ignorado: true }); // assinatura de outra coisa

  const ativoAte = alvo.status === "ativo" ? new Date(Date.now() + 33 * 24 * 3600 * 1000).toISOString() : undefined;
  await db
    .from("assinaturas")
    .update({ status: alvo.status, ...(ativoAte ? { ativo_ate: ativoAte, fatura_url: null } : {}), updated_at: new Date().toISOString() })
    .eq("store_id", sub.store_id);

  // Programa de afiliados: pagamento confirmado gera a comissão do afiliado do dono da loja; devolução cancela.
  // Um erro aqui não pode barrar a ativação do plano (já gravada acima): fica no log, com o id do pagamento, para refazer.
  const pagamento = body.payment?.id;
  if (pagamento) {
    const r =
      alvo.status === "ativo"
        ? await db.rpc("registrar_comissao", { p_store: sub.store_id, p_payment: pagamento, p_valor: Number(body.payment?.value ?? 0), p_carencia_dias: CARENCIA_DIAS })
        : body.event === "PAYMENT_REFUNDED" || body.event === "PAYMENT_CHARGEBACK_REQUESTED"
          ? await db.rpc("estornar_comissao", { p_payment: pagamento })
          : null;
    if (r?.error) console.error("afiliados: comissão não registrada", { pagamento, evento: body.event, erro: r.error.message });
  }

  // Plano sem bot (só catálogo): o limite de produtos já se ajusta sozinho pelo status, nada a chamar.
  const plano = sub.planos as unknown as { bot_nivel: number } | null;
  const loja = sub.stores as unknown as { name: string } | null;
  if (!plano?.bot_nivel) return NextResponse.json({ ok: true });

  try {
    if (alvo.status === "ativo") await botConnect(sub.store_id, { nome: loja?.name, nivel: plano.bot_nivel });
    else await botPause(sub.store_id, alvo.acao!, body.event);
  } catch (e) {
    // O banco já está certo (a loja só liga o bot se estiver "ativo"). Libera o evento para o Asaas tentar de novo.
    await db.from("asaas_events").delete().eq("id", eventId);
    console.error("gauss-bot indisponível", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "bot indisponível" }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
