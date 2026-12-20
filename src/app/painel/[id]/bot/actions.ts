"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { botConnect, botConfigurar, botPause, botStatus } from "@/lib/gaussbot";
import { linkDoCatalogo } from "./configurar/actions";
import { cancelSubscription, updateSubscription, createCustomer, createSubscription, openInvoiceUrl } from "@/lib/asaas";
import { atribuirIndicacao } from "@/lib/afiliados/server";

/** Confere que o usuário logado é o DONO da loja. O Gauss Bot confia na chave, então esta checagem é obrigatória. */
async function donoDaLoja(storeId: string) {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: store } = await supabase.from("stores").select("id,name,owner_id").eq("id", storeId).maybeSingle();
  if (!store || store.owner_id !== data.user.id) redirect("/painel");
  return { user: data.user, store };
}

const back = (id: string, k: "ok" | "erro", msg: string): never => redirect(`/painel/${id}/bot?${k}=${encodeURIComponent(msg)}`);

const cpfCnpjValido = (v: string) => v.length === 11 || v.length === 14;

/** Assina um plano pago (catálogo com mais produtos, Gauss Bot avulso ou os dois). O preço vem da tabela `planos`. */
export async function contratarPlano(fd: FormData) {
  const id = String(fd.get("store") ?? "");
  const { user, store } = await donoDaLoja(id);
  const codigo = String(fd.get("plano") ?? "");
  const cpfCnpj = String(fd.get("cpfCnpj") ?? "").replace(/\D/g, "");
  const nome = String(fd.get("nome") ?? "").trim() || store.name;
  if (!cpfCnpjValido(cpfCnpj)) back(id, "erro", "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.");

  const db = supabaseAdmin();
  const { data: plano } = await db.from("planos").select("codigo,nome,preco").eq("codigo", codigo).eq("ativo", true).gt("preco", 0).maybeSingle();
  if (!plano) back(id, "erro", "Escolha um plano válido.");

  const { data: atual } = await db.from("assinaturas").select("status,asaas_subscription_id").eq("store_id", id).maybeSingle();
  if (atual && (atual.status === "ativo" || atual.status === "pendente" || atual.status === "inadimplente")) {
    back(id, "erro", "Esta loja já tem uma assinatura. Cancele antes de trocar de plano.");
  }

  // Quem chegou por um link de afiliado e ainda não paga plano fica ligado a ele antes da 1ª cobrança.
  await atribuirIndicacao(user.id);

  try {
    const customer = await createCustomer({ name: nome, cpfCnpj, email: user.email ?? "" });
    const sub = await createSubscription({
      customer: customer.id,
      value: Number(plano!.preco),
      externalReference: id,
      description: `${plano!.nome} - ${store.name}`,
    });
    const fatura = await openInvoiceUrl(sub.id).catch(() => null);
    await db.from("assinaturas").upsert({
      store_id: id,
      plano: plano!.codigo,
      asaas_customer_id: customer.id,
      asaas_subscription_id: sub.id,
      status: "pendente",
      valor: plano!.preco,
      fatura_url: fatura,
      updated_at: new Date().toISOString(),
    });
  } catch (e) {
    back(id, "erro", e instanceof Error ? e.message : "Não foi possível criar a assinatura.");
  }
  revalidatePath(`/painel/${id}/bot`);
  back(id, "ok", "Assinatura criada. Pague a primeira cobrança para liberar o plano.");
}

export async function cancelarPlano(fd: FormData) {
  const id = String(fd.get("store") ?? "");
  await donoDaLoja(id);
  const db = supabaseAdmin();
  const { data: sub } = await db.from("assinaturas").select("asaas_subscription_id, planos(bot_nivel)").eq("store_id", id).maybeSingle();
  try {
    if (sub?.asaas_subscription_id) await cancelSubscription(sub.asaas_subscription_id);
    await db.from("assinaturas").update({ status: "cancelado", fatura_url: null, updated_at: new Date().toISOString() }).eq("store_id", id);
    if ((sub?.planos as unknown as { bot_nivel: number } | null)?.bot_nivel) {
      await botPause(id, "desconectar", "cancelado pelo lojista").catch(() => undefined); // o webhook também corta
    }
  } catch (e) {
    back(id, "erro", e instanceof Error ? e.message : "Não foi possível cancelar.");
  }
  revalidatePath(`/painel/${id}/bot`);
  back(id, "ok", "Assinatura cancelada.");
}

/** Troca de plano (upgrade/downgrade): muda o valor das próximas cobranças e ajusta o nível do bot na hora. */
export async function mudarPlano(fd: FormData) {
  const id = String(fd.get("store") ?? "");
  const { store } = await donoDaLoja(id);
  const codigo = String(fd.get("plano") ?? "");
  const db = supabaseAdmin();
  const [{ data: atual }, { data: novo }] = await Promise.all([
    db.from("assinaturas").select("status,plano,asaas_subscription_id").eq("store_id", id).maybeSingle(),
    db.from("planos").select("codigo,nome,preco,bot_nivel").eq("codigo", codigo).eq("ativo", true).gt("preco", 0).maybeSingle(),
  ]);
  if (!novo) back(id, "erro", "Escolha um plano válido.");
  if (!atual?.asaas_subscription_id || (atual.status !== "ativo" && atual.status !== "pendente")) {
    back(id, "erro", "Só dá para trocar de plano com a assinatura em dia.");
  }
  if (atual!.plano === novo!.codigo) back(id, "erro", "Você já está neste plano.");
  try {
    await updateSubscription(atual!.asaas_subscription_id!, Number(novo!.preco), `${novo!.nome} - ${store.name}`);
    await db.from("assinaturas").update({ plano: novo!.codigo, valor: novo!.preco, updated_at: new Date().toISOString() }).eq("store_id", id);
    if (atual!.status === "ativo" && novo!.bot_nivel) {
      await botConnect(id, { nome: store.name, nivel: novo!.bot_nivel }); // rebaixar tira do robô o que o nível não tem
    } else if (atual!.status === "ativo") {
      await botPause(id, "desconectar", "plano sem bot").catch(() => undefined);
    }
  } catch (e) {
    back(id, "erro", e instanceof Error ? e.message : "Não foi possível trocar de plano.");
  }
  revalidatePath(`/painel/${id}/bot`);
  back(id, "ok", `Plano alterado para ${novo!.nome}.`);
}

export interface QrState { erro?: string; qr?: string; status?: string; pairing?: string }

/** Gera o QR Code do WhatsApp. Só funciona com plano que inclui o bot e está pago. */
export async function conectarWhatsApp(_: QrState, fd: FormData): Promise<QrState> {
  const id = String(fd.get("store") ?? "");
  const { store } = await donoDaLoja(id);
  const { data: sub } = await supabaseAdmin().from("assinaturas").select("status, planos(bot_nivel)").eq("store_id", id).maybeSingle();
  const nivel = (sub?.planos as unknown as { bot_nivel: number } | null)?.bot_nivel ?? 0;
  if (sub?.status !== "ativo" || !nivel) return { erro: "O bot só liga com um plano que o inclua e com o pagamento confirmado." };
  try {
    const telefone = String(fd.get("telefone") ?? "").replace(/\D/g, "") || undefined;
    const r = await botConnect(id, { telefone, nome: store.name, nivel });
    const catalogo_url = await linkDoCatalogo(id);
    if (catalogo_url) await botConfigurar(id, { config: { catalogo_url } }).catch(() => undefined); // o robô envia este link
    return { status: r.status, qr: r.qrcode_base64, pairing: r.pairing_code };
  } catch {
    return { erro: "O servidor do bot não respondeu agora. Tente de novo em instantes." };
  }
}

export async function estadoDoBot(id: string): Promise<string | null> {
  await donoDaLoja(id);
  try {
    return (await botStatus(id)).status;
  } catch {
    return null;
  }
}
