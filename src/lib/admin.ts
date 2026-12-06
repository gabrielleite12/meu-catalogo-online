import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

/** Dono do sistema: e-mails em ADMIN_EMAILS (só servidor). Quem não for recebe 404, sem revelar que a rota existe. */
export async function exigirAdmin() {
  const { data } = await (await supabaseServer()).auth.getUser();
  const lista = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const email = data.user?.email?.toLowerCase();
  if (!email || !lista.includes(email)) notFound();
  return data.user!;
}
