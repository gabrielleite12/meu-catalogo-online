import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { loadStorefront } from "@/lib/storefront";
import { priceOf, soldOut, vars } from "@/lib/catalog";
import MesaMenu, { type MenuItem } from "./MesaMenu";

export const dynamic = "force-dynamic";
// o endereço é secreto (QR da mesa): não deve aparecer em buscadores
export const metadata: Metadata = { title: "Cardápio da mesa", robots: { index: false, follow: false } };

export default async function MesaPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  if (!/^[a-z0-9]{16,64}$/i.test(token)) notFound();
  const { data: info } = await (await supabaseServer()).rpc("mesa_resolver", { p_token: token });
  if (!info || info.slug !== slug) notFound();
  if (!info.liberado) {
    return (
      <main className="mz mz-off"><h1>{info.loja}</h1><p>O pedido pelo celular não está disponível agora. Chame o garçom, por favor.</p></main>
    );
  }
  const sf = await loadStorefront(slug);
  if (!sf) notFound();

  const menu: MenuItem[] = sf.products
    .map((p) => {
      const vs = vars(p).map((v) => ({ id: v.id, name: v.name, price: priceOf(p, v) })).filter((v) => v.price != null) as { id: string; name: string; price: number }[];
      const base = priceOf(p);
      const img = [...p.product_images].sort((a, b) => a.position - b.position)[0]?.drive_file_id ?? null;
      return {
        id: p.id, name: p.name, desc: p.description, category: p.category ?? "Cardápio", img, price: base,
        variants: vs, out: soldOut(p), order: p.position,
      };
    })
    .filter((p) => (p.variants.length ? true : p.price != null)) as MenuItem[]; // sob consulta não vai para o pedido da mesa

  return <MesaMenu token={token} loja={info.loja} logo={sf.store.logo_url} numero={info.numero} nome={info.nome} menu={menu} />;
}
