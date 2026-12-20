import Link from "next/link";
import { notFound } from "next/navigation";
import { ownerCtx, loadCostData, isMissingTable, MIGRATION_HINT } from "@/lib/gestao/server";
import FichaEditor, { type Cand } from "./FichaEditor";

export default async function Ficha({ params, searchParams }: { params: Promise<{ id: string; productId: string }>; searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const { id, productId } = await params;
  const { ok, erro } = await searchParams;
  const { supabase, store } = await ownerCtx(id, "gestao");
  const data = await loadCostData(supabase, id);
  if (data.error && isMissingTable(data.error)) return <><h2>Ficha de custo</h2><p className="err">{MIGRATION_HINT}</p></>;

  const { data: prods } = await supabase.from("products").select("id,name,price,kind,duration_min,price_from,active").eq("store_id", id).order("name").limit(500);
  const prod = (prods ?? []).find((x) => x.id === productId);
  if (!prod) notFound();

  const allLines = [...data.lines.values()].flat();
  const hasItems = new Set(allLines.filter((l) => l.component_id).map((l) => l.product_id));
  // só itens simples entram em combo (um nível): nada de combo dentro de combo
  const candidates: Cand[] = (prods ?? []).filter((x) => x.id !== productId && x.kind !== "combo").map((x) => ({ id: x.id, name: x.name, hasItems: hasItems.has(x.id) }));

  return (
    <>
      <div className="between">
        <h2><Link className="muted" href={`/painel/${id}/fichas`}>Fichas</Link> / {prod.name}</h2>
      </div>
      {ok && <p className="ok">✓ {ok}</p>}
      {erro && <p className="err">{erro}</p>}
      <FichaEditor
        key={`${productId}-${ok ?? ""}`}
        store={id}
        product={{ id: prod.id, name: prod.name, price: prod.price == null ? null : Number(prod.price), kind: prod.kind ?? "produto", duration_min: prod.duration_min, price_from: !!prod.price_from }}
        cost={data.costs.get(productId) ?? null}
        lines={data.lines.get(productId) ?? []}
        supplies={[...data.supplies.values()]}
        candidates={candidates}
        allCosts={[...data.costs.values()]}
        allLines={allLines}
        finance={data.finance}
        fixed={data.fixed}
        publicUrl={prod.active ? `/${store.slug}/p/${prod.id}` : null}
      />
    </>
  );
}
