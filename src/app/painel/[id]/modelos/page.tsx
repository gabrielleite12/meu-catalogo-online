import Link from "next/link";
import { ownerCtx } from "@/lib/gestao/server";
import { TEMPLATES, TYPE_INFO, type BizType } from "@/lib/gestao/templates";
import { money } from "@/lib/gestao/calc";
import SubmitButton from "@/components/SubmitButton";
import { aplicarModelo } from "./actions";

const ORDER: BizType[] = ["produtos", "alimentos", "servicos"];
const ICON: Record<BizType, string> = { produtos: "🛍️", alimentos: "🍔", servicos: "✂️" };

export default async function Modelos({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string; feito?: string; i?: string; s?: string; g?: string }> }) {
  const { id } = await params;
  const { ok, erro, feito, i, s, g } = await searchParams;
  const { store } = await ownerCtx(id, "gestao");
  const done = TEMPLATES.find((t) => t.id === feito);

  return (
    <>
      <h2>Modelos de negócio</h2>
      <p className="muted">Escolha o que mais se parece com a sua loja e já comece com categorias, insumos com fator de conversão, fichas de custo e gastos fixos de exemplo. <b>Os itens nascem desativados</b> (escondidos do catálogo): ajuste preços e custos para a sua realidade e depois ative. Nada que você já cadastrou é alterado.</p>
      {erro && <p className="err">{erro}</p>}
      {ok && done && (
        <div className="card g-card g-done" role="status">
          <b>✓ {ok}</b>
          <span>Criados: {i ?? 0} item(ns), {s ?? 0} insumo(s) e {g ?? 0} gasto(s) fixo(s).</span>
          <div className="actions wrapx">
            <Link className="btn primary sm" href={`/painel/${id}/fichas`}>Revisar fichas de custo</Link>
            <Link className="btn sm" href={`/painel/${id}/insumos`}>Ver insumos</Link>
            <Link className="btn sm" href={`/painel/${id}/produtos`}>Ativar itens no catálogo</Link>
          </div>
        </div>
      )}

      {ORDER.map((type) => (
        <section key={type} className="g-tgroup">
          <h3 className="g-h">{ICON[type]} {TYPE_INFO[type].name}{store.business_type === type && <span className="g-pill ok" style={{ marginLeft: 8 }}>sua loja</span>}</h3>
          <p className="muted g-note">{TYPE_INFO[type].blurb}</p>
          <div className="g-tgrid">
            {TEMPLATES.filter((t) => t.type === type).map((t) => (
              <article key={t.id} className="card g-card g-tcard">
                <h4>{t.name}</h4>
                <p className="muted">{t.blurb}</p>
                <div className="g-tags">{t.tags.map((x) => <span key={x}>{x}</span>)}</div>
                <p className="g-sub">{t.items.length} itens · {t.supplies.length} insumos · {t.fixed.length} gastos fixos{t.booking === "whatsapp" ? " · marca horário" : ""}</p>
                <details className="g-det flat">
                  <summary>O que vem</summary>
                  <ul className="g-prev">
                    {t.items.map((it) => <li key={it.name}><span>{it.name}</span><b>{it.price > 0 ? `${it.priceFrom ? "a partir de " : ""}${money(it.price)}` : "—"}</b></li>)}
                  </ul>
                  {t.supplies.length > 0 && <p className="g-sub">Insumos: {t.supplies.map((x) => `${x.name} (1 ${x.buyUnit} = ${x.factor} ${x.unit})`).join("; ")}.</p>}
                </details>
                <form action={aplicarModelo} className="form g-form">
                  <input type="hidden" name="store" value={id} /><input type="hidden" name="template" value={t.id} />
                  <label className="check"><input type="checkbox" name="fixed" defaultChecked /> <span>Trazer gastos fixos e metas de exemplo</span></label>
                  {t.booking && <label className="check"><input type="checkbox" name="booking" defaultChecked /> <span>{t.booking === "whatsapp" ? "Cliente marca horário pelo WhatsApp" : "Só anunciar os valores"}</span></label>}
                  <SubmitButton className="btn primary sm" confirm={`Aplicar “${t.name}”? Cria ${t.items.length} itens desativados, ${t.supplies.length} insumos e fichas de exemplo. Nada do que você já tem é alterado.`} pendingText="Aplicando…">Usar este modelo</SubmitButton>
                </form>
              </article>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
