import Link from "next/link";
import { notFound } from "next/navigation";
import StoreNav from "@/components/StoreNav";
import PromoBanner from "./promo/PromoBanner";
import { promoVagas, recursosDaLoja } from "@/lib/planos/recursos";
import { supabaseServer } from "@/lib/supabase/server";

export default async function StoreLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data: store } = await supabase.from("stores").select("id,name,slug,logo_url").eq("id", id).maybeSingle();
  if (!store) notFound();
  const [{ count }, { data: unreadRows }, recursos, promo, { data: sub }, { count: cozinha }] = await Promise.all([
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("store_id", id).eq("status", "novo"),
    // conversas do Gauss que precisam de você (se a migração 017 ainda não rodou, volta vazio e não quebra a tela)
    supabase.from("bot_conversas").select("id").eq("store_id", id).eq("needs_human", true).eq("resolved", false).limit(99),
    recursosDaLoja(supabase, id),
    promoVagas(supabase),
    supabase.from("assinaturas").select("status").eq("store_id", id).maybeSingle(),
    // pedidos de mesa esperando a cozinha (sem a migração 019 volta vazio e não quebra a tela)
    supabase.from("mesa_pedidos").select("id", { count: "exact", head: true }).eq("store_id", id).eq("status", "recebido"),
  ]);
  // vaga grátis: só para quem ainda não tem assinatura em andamento
  const mostrarPromo = !!promo && promo.ativa && promo.restantes > 0 && (!sub || sub.status === "cancelado");
  return (
    <>
      <div className="between storebar">
        <div className="who">
          {store.logo_url ? <img src={store.logo_url} alt="" /> : <span className="ph">{store.name[0]}</span>}
          <strong>{store.name}</strong>
        </div>
        <Link className="btn" href={`/${store.slug}`} target="_blank">Ver catálogo ↗</Link>
      </div>
      <div className="pshell">
        <StoreNav id={id} pending={count ?? 0} unread={unreadRows?.length ?? 0} kitchen={cozinha ?? 0} locked={recursos.conferido && !recursos.gestao} salaoLocked={recursos.conferido && !recursos.salao} />
        <div className="pcontent">
          {mostrarPromo && <PromoBanner store={id} promo={promo!} />}
          {children}
        </div>
      </div>
    </>
  );
}
