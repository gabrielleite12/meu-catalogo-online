"use server";
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ownerCtx } from "@/lib/gestao/server";
import { definirModoConversa, enviarAoCliente } from "@/lib/gauss/conversas";

export type Res = { ok: true; aviso?: string } | { ok: false; erro: string };

/** Responde ao cliente pelo WhatsApp da loja e guarda a mensagem na conversa. Só o dono da loja. */
export async function responder(storeId: string, conversaId: string, texto: string): Promise<Res> {
  const { supabase, store } = await ownerCtx(storeId);
  const msg = String(texto ?? "").trim().slice(0, 1500);
  if (!msg) return { ok: false, erro: "Escreva a mensagem." };
  const { data: c } = await supabase.from("bot_conversas").select("id,contact,mode").eq("id", conversaId).eq("store_id", storeId).maybeSingle();
  if (!c) return { ok: false, erro: "Conversa não encontrada." };

  const idEvento = `dono-${conversaId.slice(0, 8)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const sent = await enviarAoCliente(store.id, c.contact, msg, idEvento);
  if (!sent.ok) return { ok: false, erro: sent.erro };

  // grava como mensagem do dono (o servidor do robô não devolve o que o site mesmo mandou) e zera o "não lido"
  const db = supabaseAdmin();
  const { error } = await db.rpc("bot_registrar_mensagem", {
    p_store: storeId, p_contact: c.contact, p_name: "", p_direction: "out", p_author: "dono", p_kind: "texto", p_body: msg,
    p_external: idEvento, p_attendant: "", p_at: new Date().toISOString(), p_needs_human: false,
  });
  await supabase.from("bot_conversas").update({ unread: 0, needs_human: false, mode: "humano" }).eq("id", conversaId);
  revalidatePath(`/painel/${storeId}`, "layout");
  return error ? { ok: true, aviso: "Enviada, mas não consegui guardar no histórico." } : { ok: true };
}

export async function marcarLida(storeId: string, conversaId: string): Promise<void> {
  const { supabase } = await ownerCtx(storeId);
  await supabase.from("bot_conversas").update({ unread: 0 }).eq("id", conversaId).eq("store_id", storeId);
  revalidatePath(`/painel/${storeId}`, "layout");
}

export async function resolverConversa(storeId: string, conversaId: string, resolvida: boolean): Promise<Res> {
  const { supabase } = await ownerCtx(storeId);
  const { error } = await supabase.from("bot_conversas").update({ resolved: resolvida, ...(resolvida ? { needs_human: false, unread: 0 } : {}) }).eq("id", conversaId).eq("store_id", storeId);
  revalidatePath(`/painel/${storeId}`, "layout");
  return error ? { ok: false, erro: error.message } : { ok: true };
}

/** Assume a conversa (o robô para) ou devolve para o robô. Se o servidor do robô ainda não sabe pausar por conversa, avisa com franqueza. */
export async function trocarModo(storeId: string, conversaId: string, modo: "robo" | "humano"): Promise<Res> {
  const { supabase, store } = await ownerCtx(storeId);
  const { data: c } = await supabase.from("bot_conversas").select("contact").eq("id", conversaId).eq("store_id", storeId).maybeSingle();
  if (!c) return { ok: false, erro: "Conversa não encontrada." };
  const { error } = await supabase.from("bot_conversas").update({ mode: modo, ...(modo === "humano" ? { needs_human: false } : {}) }).eq("id", conversaId);
  if (error) return { ok: false, erro: error.message };
  const r = await definirModoConversa(store.id, c.contact, modo);
  revalidatePath(`/painel/${storeId}`, "layout");
  return { ok: true, aviso: r.suportado ? undefined : modo === "humano"
    ? "Anotado como atendido por você. O servidor do Gauss ainda não pausa o robô por conversa: ele pode responder se o cliente escrever de novo."
    : "Devolvida ao robô aqui no painel." };
}
