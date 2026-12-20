"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ownerCtx } from "@/lib/gestao/server";

const MSG: Record<string, string> = {
  SEM_VAGAS: "As vagas grátis acabaram. Você ainda pode assinar um plano abaixo.",
  PROMO_ENCERRADA: "A promoção foi encerrada.",
  JA_RESGATOU: "Você já usou a sua vaga grátis em outra loja.",
  JA_ASSINANTE: "Esta loja já tem uma assinatura.",
  FORBIDDEN: "Esta loja não é sua.",
  AUTH: "Entre na sua conta para garantir a vaga.",
};

/** Garante uma das vagas grátis (plano Completo com Gauss). A conta das vagas é feita pelo banco, de forma atômica. */
export async function garantirVaga(fd: FormData) {
  const id = String(fd.get("store") ?? "");
  const { supabase } = await ownerCtx(id);
  const { error } = await supabase.rpc("promo_resgatar", { p_store: id });
  revalidatePath(`/painel/${id}`, "layout");
  if (error) {
    const key = Object.keys(MSG).find((k) => error.message.includes(k));
    redirect(`/painel/${id}/bot?erro=${encodeURIComponent(key ? MSG[key] : "Não foi possível garantir a vaga agora. Tente de novo.")}`);
  }
  redirect(`/painel/${id}/bot?ok=${encodeURIComponent("Vaga garantida! Sua loja já está no plano Completo com Gauss. Conecte o WhatsApp abaixo para ligar o robô.")}`);
}
