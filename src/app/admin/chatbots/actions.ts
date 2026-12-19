"use server";
import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase/admin";

const STATUS = ["novo", "em_contato", "proposta", "fechado", "perdido"];

export async function atualizarPedido(fd: FormData) {
  await exigirAdmin();
  const id = String(fd.get("id") ?? "");
  const status = String(fd.get("status") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !STATUS.includes(status)) return;
  const anotacao = String(fd.get("anotacao") ?? "").trim().slice(0, 2000) || null;
  await supabaseAdmin().from("chatbot_pedidos").update({ status, anotacao }).eq("id", id);
  revalidatePath("/admin/chatbots");
}
