import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import SiteHeader from "@/components/SiteHeader";
import StoreCart from "@/components/StoreCart";
import { loadStorefront } from "@/lib/storefront";
import { priceLabel } from "@/lib/catalog";
import { supabaseServer } from "@/lib/supabase/server";
import ProductView from "./ProductView";

type Params = { params: Promise<{ slug: string; id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, id } = await params;
  if (slug === "rua-dorico-varella-sao-joao-ponto-de-ref") {
    return { title: "Produto — TEXUGO CALÇADOS" };
  }
  const r = await loadStorefront(slug);
  const p = r?.products.find((x) => x.id === id);
  return p ? { title: `${p.name} — ${r!.store.name}`, description: `${p.name} · ${priceLabel(p)}${p.description ? " · " + p.description : ""}`.slice(0, 160) } : {};
}

export default async function ProdutoPage({ params }: Params) {
  const { slug, id } = await params;
  if (slug === "rua-dorico-varella-sao-joao-ponto-de-ref") {
    redirect(`/texugo-calcados/p/${id}`);
  }
  const r = await loadStorefront(slug);
  if (!r) notFound();
  const product = r.products.find((x) => x.id === id);
  if (!product) notFound();
  const { store } = r;
  // "O que leva": só quando o dono ligou (função do banco devolve nomes e quantidades, nunca custos). Sem a migração 016, fica vazio.
  let recipe: { name: string; qty: number; unit: string }[] = [];
  if (product.kind === "preparado" || product.kind === "combo" || product.kind === "servico") {
    const { data } = await (await supabaseServer()).rpc("public_recipe", { p_product: id });
    if (Array.isArray(data)) recipe = data as typeof recipe;
  }
  const related = r.products.filter((x) => x.id !== id && (!product.category || x.category === product.category)).slice(0, 8);
  return (
    <>
      <SiteHeader />
      <StoreCart store={{ slug: store.slug, name: store.name, whatsapp: store.whatsapp }} products={r.products} viewer={r.viewer} shipping={r.shipping} sellers={r.sellers} floatingBar={false}>
        <ProductView
          store={{ slug: store.slug, name: store.name, logo_url: store.logo_url, payment_methods: store.payment_methods, delivery_methods: store.delivery_methods, whatsapp: store.whatsapp, booking: store.booking_mode === "whatsapp" }}
          product={product} rating={r.productRatings[id] ?? null} reviews={r.productReviews[id] ?? []} related={related} recipe={recipe}
        />
      </StoreCart>
    </>
  );
}
