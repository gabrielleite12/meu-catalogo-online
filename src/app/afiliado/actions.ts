"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

const volta = (k: "ok" | "erro", msg: string): never => redirect(`/afiliado?${k}=${encodeURIComponent(msg)}#dados`);

/** O afiliado muda só o próprio nome e a chave Pix. Código, percentual e status são do dono do sistema. */
export async function salvarDadosAfiliado(fd: FormData) {
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) redirect("/login?next=/afiliado");
  const nome = String(fd.get("nome") ?? "").trim();
  const pix = String(fd.get("chave_pix") ?? "").trim();
  if (nome.length < 2 || nome.length > 80) volta("erro", "Informe seu nome (de 2 a 80 letras).");
  if (pix && (pix.length < 5 || pix.length > 140)) volta("erro", "A chave Pix parece incompleta. Confira e tente de novo.");

  const { data: af, error } = await supabaseAdmin()
    .from("afiliados")
    .update({ nome, chave_pix: pix || null })
    .eq("user_id", data.user.id)
    .select("id")
    .maybeSingle();
  if (error || !af) volta("erro", "Não foi possível salvar agora. Tente de novo.");
  revalidatePath("/afiliado");
  volta("ok", "Dados salvos.");
}
