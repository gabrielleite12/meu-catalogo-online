"use server";
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ownerCtx } from "@/lib/gestao/server";
import { friendlyVendaErro, registrarVenda, UUID } from "@/lib/gestao/venda";
import { round2 } from "@/lib/gestao/calc";
import { MIGRATION_SALAO, num } from "./util";

const STATUS = ["recebido", "em_preparo", "pronto", "entregue", "cancelado"];
const PAGAMENTOS = ["pix", "dinheiro", "cartao", "outro"];
const back = (store: string, path: string, kind: "ok" | "erro", text: string): never =>
  redirect(`/painel/${store}/${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(text)}`);
const missing = (m?: string) => !!m && /does not exist|schema cache|Could not find|relation/i.test(m);

export async function criarMesas(fd: FormData) {
  const store = String(fd.get("store") ?? "");
  const { supabase } = await ownerCtx(store, "salao");
  const qtd = Math.min(60, Math.max(1, Math.floor(num(fd.get("qtd")) || 1)));
  const lugares = Math.min(50, Math.max(1, Math.floor(num(fd.get("lugares")) || 4)));
  const { data: last, error: e0 } = await supabase.from("mesas").select("numero").eq("store_id", store).order("numero", { ascending: false }).limit(1);
  if (e0) back(store, "mesas", "erro", missing(e0.message) ? MIGRATION_SALAO : e0.message);
  const start = (last?.[0]?.numero ?? 0) + 1;
  if (start + qtd - 1 > 500) back(store, "mesas", "erro", "O limite é de 500 mesas.");
  const rows = Array.from({ length: qtd }, (_, i) => ({ store_id: store, numero: start + i, lugares }));
  const { error } = await supabase.from("mesas").insert(rows);
  if (error) back(store, "mesas", "erro", error.message);
  revalidatePath(`/painel/${store}/mesas`);
  back(store, "mesas", "ok", qtd === 1 ? `Mesa ${start} criada.` : `Mesas ${start} a ${start + qtd - 1} criadas. Imprima os QR Codes e cole nas mesas.`);
}

export async function salvarSalao(fd: FormData) {
  const store = String(fd.get("store") ?? "");
  const { supabase } = await ownerCtx(store, "salao");
  const pct = Math.min(30, Math.max(0, round2(num(fd.get("taxa")))));
  const clean = (k: string, n: number) => String(fd.get(k) ?? "").trim().slice(0, n) || null;
  const { error } = await supabase.from("store_finance").upsert({
    store_id: store, service_fee_pct: pct, pix_key: clean("pix_key", 80), pix_name: clean("pix_name", 25), pix_city: clean("pix_city", 15),
  }, { onConflict: "store_id" });
  if (error) back(store, "mesas", "erro", missing(error.message) ? MIGRATION_SALAO : error.message);
  revalidatePath(`/painel/${store}`, "layout");
  back(store, "mesas", "ok", "Configurações do salão salvas.");
}

export async function salvarMesa(fd: FormData) {
  const store = String(fd.get("store") ?? ""), mesa = String(fd.get("mesa") ?? "");
  const { supabase } = await ownerCtx(store, "salao");
  if (!UUID.test(mesa)) return;
  const ativa = fd.get("ativa") === "on";
  const nome = String(fd.get("nome") ?? "").trim().slice(0, 40) || null;
  const lugares = Math.min(50, Math.max(1, Math.floor(num(fd.get("lugares")) || 4)));
  const { error } = await supabase.from("mesas").update({ nome, lugares, ativa }).eq("id", mesa).eq("store_id", store);
  back(store, `mesas/${mesa}`, error ? "erro" : "ok", error ? error.message : "Mesa atualizada.");
}

/** Troca o código do QR da mesa (o QR impresso antigo deixa de funcionar na hora). Use se alguém fotografou ou vazou o QR. */
export async function trocarQr(fd: FormData) {
  const store = String(fd.get("store") ?? ""), mesa = String(fd.get("mesa") ?? "");
  const { supabase } = await ownerCtx(store, "salao");
  if (!UUID.test(mesa)) return;
  const { error } = await supabase.from("mesas").update({ token: randomBytes(12).toString("hex") }).eq("id", mesa).eq("store_id", store);
  back(store, `mesas/${mesa}`, error ? "erro" : "ok", error ? error.message : "QR trocado. Imprima o novo em “Imprimir QR Codes”; o antigo não funciona mais.");
}

/** Garçom lança item na conta da mesa (abre a conta se preciso). O preço vem do cadastro, nunca da tela. */
export async function lancarItem(fd: FormData) {
  const store = String(fd.get("store") ?? ""), mesa = String(fd.get("mesa") ?? "");
  const { supabase } = await ownerCtx(store, "salao");
  const [pid, vid] = String(fd.get("item") ?? "").split("|");
  if (!UUID.test(mesa) || !UUID.test(pid ?? "")) back(store, `mesas/${mesa}`, "erro", "Escolha um item.");
  const qtd = Math.min(99, Math.max(1, Math.floor(num(fd.get("qtd")) || 1)));
  const { data: prod } = await supabase.from("products").select("id,name,price,product_variants(id,name,price,active)").eq("id", pid).eq("store_id", store).maybeSingle();
  if (!prod) back(store, `mesas/${mesa}`, "erro", "Esse item não existe mais no catálogo.");
  const variants = (prod!.product_variants ?? []).filter((v: { active: boolean }) => v.active);
  const v = variants.find((x: { id: string }) => x.id === vid) as { id: string; name: string; price: number | null } | undefined;
  if (variants.length && !v) back(store, `mesas/${mesa}`, "erro", `Escolha a opção de “${prod!.name}”.`);
  const preco = Number(v?.price ?? prod!.price ?? 0);
  if (!(preco > 0)) back(store, `mesas/${mesa}`, "erro", `“${prod!.name}” está sem preço: defina o preço no catálogo.`);
  let { data: conta } = await supabase.from("mesa_contas").select("id").eq("mesa_id", mesa).eq("status", "aberta").maybeSingle();
  if (!conta) {
    const r = await supabase.from("mesa_contas").insert({ store_id: store, mesa_id: mesa, taxa_pct: await taxaPadrao(supabase, store) }).select("id").single();
    if (r.error) back(store, `mesas/${mesa}`, "erro", missing(r.error.message) ? MIGRATION_SALAO : r.error.message);
    conta = r.data;
  }
  const ped = await supabase.from("mesa_pedidos").insert({ store_id: store, conta_id: conta!.id, mesa_id: mesa, origem: "garcom", status: "entregue" }).select("id").single();
  if (ped.error) back(store, `mesas/${mesa}`, "erro", ped.error.message);
  const it = await supabase.from("mesa_itens").insert({
    store_id: store, pedido_id: ped.data!.id, conta_id: conta!.id, product_id: prod!.id, variant_id: v?.id ?? null, nome: prod!.name, variante: v?.name ?? null,
    qtd, preco, obs: String(fd.get("obs") ?? "").trim().slice(0, 120) || null,
  });
  if (it.error) back(store, `mesas/${mesa}`, "erro", it.error.message);
  revalidatePath(`/painel/${store}`, "layout");
  back(store, `mesas/${mesa}`, "ok", `${qtd}× ${prod!.name} lançado na conta.`);
}

async function taxaPadrao(supabase: Awaited<ReturnType<typeof ownerCtx>>["supabase"], store: string) {
  const { data } = await supabase.from("store_finance").select("service_fee_pct").eq("store_id", store).maybeSingle();
  return data?.service_fee_pct == null ? 10 : Number(data.service_fee_pct);
}

export async function cancelarItem(fd: FormData) {
  const store = String(fd.get("store") ?? ""), mesa = String(fd.get("mesa") ?? ""), item = String(fd.get("item") ?? "");
  const { supabase } = await ownerCtx(store, "salao");
  if (UUID.test(item)) await supabase.from("mesa_itens").update({ cancelado: true }).eq("id", item).eq("store_id", store);
  revalidatePath(`/painel/${store}`, "layout");
  back(store, `mesas/${mesa}`, "ok", "Item retirado da conta.");
}

export async function mudarPedido(fd: FormData) {
  const store = String(fd.get("store") ?? ""), pedido = String(fd.get("pedido") ?? ""), status = String(fd.get("status") ?? "");
  const { supabase } = await ownerCtx(store, "salao");
  if (UUID.test(pedido) && STATUS.includes(status)) await supabase.from("mesa_pedidos").update({ status, updated_at: new Date().toISOString() }).eq("id", pedido).eq("store_id", store);
  revalidatePath(`/painel/${store}`, "layout");
}

export async function atenderChamado(fd: FormData) {
  const store = String(fd.get("store") ?? ""), id = String(fd.get("chamado") ?? "");
  const { supabase } = await ownerCtx(store, "salao");
  if (UUID.test(id)) await supabase.from("mesa_chamados").update({ atendido: true }).eq("id", id).eq("store_id", store);
  revalidatePath(`/painel/${store}`, "layout");
}

/** Desconto e taxa de serviço da conta (sem fechar), para o dono conferir o total antes de cobrar. */
export async function salvarConta(fd: FormData) {
  const store = String(fd.get("store") ?? ""), mesa = String(fd.get("mesa") ?? ""), conta = String(fd.get("conta") ?? "");
  const { supabase } = await ownerCtx(store, "salao");
  if (UUID.test(conta)) {
    await supabase.from("mesa_contas").update({
      desconto: Math.max(0, round2(num(fd.get("desconto")))), taxa_pct: Math.min(30, Math.max(0, round2(num(fd.get("taxa"))))),
    }).eq("id", conta).eq("store_id", store).eq("status", "aberta");
  }
  back(store, `mesas/${mesa}`, "ok", "Valores atualizados.");
}

/** Recebe e fecha a conta: vira uma venda (entra nos Resultados e baixa estoque/insumos). A taxa de serviço é da equipe e não conta como receita. */
export async function fecharConta(fd: FormData) {
  const store = String(fd.get("store") ?? ""), mesa = String(fd.get("mesa") ?? ""), conta = String(fd.get("conta") ?? "");
  const { supabase } = await ownerCtx(store, "salao");
  const pagamento = String(fd.get("pagamento") ?? "");
  if (!UUID.test(conta) || !PAGAMENTOS.includes(pagamento)) back(store, `mesas/${mesa}`, "erro", "Escolha a forma de pagamento.");
  const desconto = Math.max(0, round2(num(fd.get("desconto")))), taxa = Math.min(30, Math.max(0, round2(num(fd.get("taxa")))));

  // trava: só uma pessoa fecha a conta (duplo clique ou dois garçons)
  const lock = await supabase.from("mesa_contas").update({ status: "paga" }).eq("id", conta).eq("store_id", store).eq("status", "aberta").select("id,mesa_id").maybeSingle();
  if (lock.error || !lock.data) back(store, `mesas/${mesa}`, "erro", lock.error?.message ?? "Essa conta já foi fechada.");
  const reabrir = () => supabase.from("mesa_contas").update({ status: "aberta" }).eq("id", conta).eq("store_id", store);

  const { data: itens, error: ei } = await supabase.from("mesa_itens")
    .select("product_id,variant_id,nome,qtd,preco,mesa_pedidos!inner(status)").eq("conta_id", conta).eq("cancelado", false).neq("mesa_pedidos.status", "cancelado");
  if (ei) { await reabrir(); back(store, `mesas/${mesa}`, "erro", ei.message); }
  const lista = itens ?? [];
  if (!lista.length) {
    await supabase.from("mesa_contas").update({ status: "cancelada", fechada_em: new Date().toISOString() }).eq("id", conta).eq("store_id", store);
    back(store, "mesas", "ok", "Conta vazia: mesa liberada.");
  }
  if (lista.some((i) => !i.product_id)) { await reabrir(); back(store, `mesas/${mesa}`, "erro", "Um dos itens foi apagado do catálogo. Retire-o da conta ou recadastre o produto."); }

  const subtotal = round2(lista.reduce((a, i) => a + Number(i.qtd) * Number(i.preco), 0));
  const desc = Math.min(desconto, subtotal);
  const taxaValor = round2(((subtotal - desc) * taxa) / 100);
  const cobrado = round2(subtotal - desc + taxaValor);
  const { data: m } = await supabase.from("mesas").select("numero").eq("id", mesa).maybeSingle();
  const label = `Mesa ${m?.numero ?? ""}`.trim();
  const recebido = num(fd.get("recebido"));

  const grupos = new Map<string, { product_id: string; variant_id: string | null; qty: number; unit_price: number }>();
  for (const i of lista) {
    const k = `${i.product_id}|${i.variant_id ?? ""}|${i.preco}`;
    const g = grupos.get(k) ?? { product_id: i.product_id as string, variant_id: (i.variant_id as string | null) ?? null, qty: 0, unit_price: Number(i.preco) };
    g.qty += Number(i.qtd); grupos.set(k, g);
  }
  let venda;
  try {
    venda = await registrarVenda(supabase, store, {
      items: [...grupos.values()], payment: pagamento as "pix", discount: desc, customer_name: label, notes: label,
      fulfillment: "mesa", mesa_label: label, received_amount: pagamento === "dinheiro" && recebido > 0 ? recebido : null,
    });
  } catch (e) {
    venda = { ok: false as const, error: friendlyVendaErro(e instanceof Error ? e.message : "Não foi possível registrar a venda.") };
  }
  if (!venda.ok) { await reabrir(); back(store, `mesas/${mesa}`, "erro", venda.error); }

  const agora = new Date().toISOString();
  await supabase.from("mesa_contas").update({
    pagamento, desconto: desc, taxa_pct: taxa, subtotal, total: cobrado, sale_code: venda.ok ? venda.code : null, fechada_em: agora,
  }).eq("id", conta).eq("store_id", store);
  await supabase.from("mesa_pedidos").update({ status: "entregue", updated_at: agora }).eq("conta_id", conta).eq("store_id", store).in("status", ["recebido", "em_preparo", "pronto"]);
  await supabase.from("mesa_chamados").update({ atendido: true }).eq("mesa_id", mesa).eq("store_id", store).eq("atendido", false);
  revalidatePath(`/painel/${store}`, "layout");
  const troco = pagamento === "dinheiro" && recebido > cobrado ? ` Troco: R$ ${round2(recebido - cobrado).toFixed(2).replace(".", ",")}.` : "";
  back(store, "mesas", "ok", `${label} paga: R$ ${cobrado.toFixed(2).replace(".", ",")} (venda #${venda.ok ? venda.code : ""}).${troco}`);
}

export async function cancelarConta(fd: FormData) {
  const store = String(fd.get("store") ?? ""), mesa = String(fd.get("mesa") ?? ""), conta = String(fd.get("conta") ?? "");
  const { supabase } = await ownerCtx(store, "salao");
  if (UUID.test(conta)) {
    await supabase.from("mesa_contas").update({ status: "cancelada", fechada_em: new Date().toISOString() }).eq("id", conta).eq("store_id", store).eq("status", "aberta");
    await supabase.from("mesa_pedidos").update({ status: "cancelado" }).eq("conta_id", conta).eq("store_id", store).in("status", ["recebido", "em_preparo", "pronto"]);
    await supabase.from("mesa_chamados").update({ atendido: true }).eq("mesa_id", mesa).eq("store_id", store).eq("atendido", false);
  }
  revalidatePath(`/painel/${store}`, "layout");
  back(store, "mesas", "ok", "Conta cancelada: nada foi cobrado nem baixado do estoque.");
}
