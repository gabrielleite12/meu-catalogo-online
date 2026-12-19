"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { money } from "@/lib/gestao/calc";
import { pixPayload } from "@/lib/pix";
import QrSvg from "@/components/QrSvg";
import { finalizarVenda, type SaleInput } from "./actions";

export type PdvVariant = { id: string; name: string; price: number | null; stock: number | null; code?: string | null };
export type PdvProduct = {
  id: string; name: string; price: number | null; kind: string; category: string | null; img: string | null;
  cost: number; variants: PdvVariant[]; stock: number | null; warn: string | null; codes?: string[]; // código de barras e SKU (produto e variações)
};
type Line = { key: string; product: PdvProduct; variant: PdvVariant | null; qty: number; price: number };
const PAY: { k: SaleInput["payment"]; t: string }[] = [{ k: "pix", t: "Pix" }, { k: "dinheiro", t: "Dinheiro" }, { k: "cartao", t: "Cartão" }, { k: "fiado", t: "Fiado" }];
const toNum = (v: string) => { let s = v.trim(); if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); const n = Number(s); return s !== "" && isFinite(n) ? n : 0; };

export type PdvPix = { chave: string; nome: string; cidade: string } | null;
const FUL: { k: NonNullable<SaleInput["fulfillment"]>; t: string }[] = [{ k: "balcao", t: "No balcão" }, { k: "retirada", t: "Retirada" }, { k: "entrega", t: "Entrega" }];

export default function Pdv({ store, products, sellers, pix }: { store: string; products: PdvProduct[]; sellers: { id: string; name: string }[]; pix: PdvPix }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(""), [cat, setCat] = useState<string>("");
  const [lines, setLines] = useState<Line[]>([]);
  const [pick, setPick] = useState<PdvProduct | null>(null);
  const [pay, setPay] = useState<SaleInput["payment"]>("pix");
  const [disc, setDisc] = useState(""), [customer, setCustomer] = useState(""), [seller, setSeller] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ful, setFul] = useState<NonNullable<SaleInput["fulfillment"]>>("balcao");
  const [phone, setPhone] = useState(""), [addr, setAddr] = useState(""), [received, setReceived] = useState("");
  const [showPix, setShowPix] = useState(false), [copied, setCopied] = useState(false);

  const cats = useMemo(() => [...new Set(products.map((p) => p.category).filter(Boolean) as string[])], [products]);
  const shown = useMemo(() => {
    const n = q.toLowerCase().trim();
    return products.filter((p) => (!cat || p.category === cat) && (!n || p.name.toLowerCase().includes(n) || (p.codes ?? []).some((c) => c.toLowerCase() === n)));
  }, [products, q, cat]);

  const subtotal = lines.reduce((a, l) => a + l.qty * l.price, 0);
  const discount = Math.min(Math.max(toNum(disc), 0), subtotal);
  const total = subtotal - discount;
  const cost = lines.reduce((a, l) => a + l.qty * l.product.cost, 0);
  const profit = total - cost;
  const got = toNum(received);
  const change = pay === "dinheiro" && got > 0 ? got - total : null;
  const pixCode = pix && total > 0 ? pixPayload({ chave: pix.chave, nome: pix.nome, cidade: pix.cidade, valor: total }) : null;
  const needsData = ful === "entrega" && (!customer.trim() || !addr.trim());

  function add(p: PdvProduct, v: PdvVariant | null) {
    const key = `${p.id}:${v?.id ?? ""}`;
    const price = v?.price ?? p.price ?? 0;
    setLines((ls) => (ls.some((l) => l.key === key) ? ls.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { key, product: p, variant: v, qty: 1, price }]));
    setPick(null); setMsg(null);
  }
  // leitor de código de barras (USB ou Bluetooth) digita o código e aperta Enter: se bater com um item, entra na venda
  function scan(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    const code = q.trim().toLowerCase();
    if (!code) return;
    e.preventDefault();
    const hit = products.find((p) => (p.codes ?? []).some((c) => c.toLowerCase() === code));
    if (hit) { const v = hit.variants.find((x) => x.code?.toLowerCase() === code); if (hit.variants.length && !v) onTap(hit); else add(hit, v ?? null); setQ(""); }
    else setMsg({ ok: false, text: `Nenhum item com o código ${q.trim()}.` });
  }
  const onTap = (p: PdvProduct) => (p.variants.length ? setPick(p) : add(p, null));
  const step = (key: string, d: number) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, qty: Math.max(0, l.qty + d) } : l)).filter((l) => l.qty > 0));

  function finish() {
    if (!lines.length) return;
    start(async () => {
      const r = await finalizarVenda(store, {
        items: lines.map((l) => ({ product_id: l.product.id, variant_id: l.variant?.id ?? null, qty: l.qty, unit_price: l.price })),
        payment: pay, discount, customer_name: customer, seller_id: seller || null,
        fulfillment: ful, customer_phone: phone, delivery_address: addr, received_amount: pay === "dinheiro" && got > 0 ? got : null,
      });
      if (r.ok) {
        setMsg({ ok: true, text: `Venda #${r.code} registrada: ${money(r.total)}${pay === "fiado" ? " (fiado)" : ""}.${r.pickup ? ` Código de retirada: ${r.pickup}.` : ""}${ful === "entrega" ? " Ela aparece em “Retiradas e entregas” até você marcar como entregue." : ""}${r.warn ? ` ${r.warn}` : ""}` });
        setLines([]); setDisc(""); setCustomer(""); setPhone(""); setAddr(""); setReceived(""); setFul("balcao"); setShowPix(false);
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });
  }

  return (
    <div className="g-pdv">
      <section className="g-pdv-items">
        <div className="g-pdv-bar">
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={scan} placeholder="Buscar item ou ler código de barras…" aria-label="Buscar item ou código de barras" />
          {cats.length > 0 && (
            <div className="g-chips">
              <button type="button" className={!cat ? "on" : ""} onClick={() => setCat("")}>Todos</button>
              {cats.map((c) => <button type="button" key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{c}</button>)}
            </div>
          )}
        </div>
        {products.length === 0 && <p className="muted">Nenhum item ativo no catálogo. Cadastre produtos ou aplique um modelo de negócio.</p>}
        <div className="g-pgrid">
          {shown.map((p) => (
            <button type="button" key={p.id} className="g-pcard" onClick={() => onTap(p)}>
              <span className="ph">{p.img ? <img src={`/api/img/${p.img}?s=240`} alt="" loading="lazy" /> : <i>{p.name[0]}</i>}</span>
              <b>{p.name}</b>
              <span className="pr">{p.price ? (p.variants.length ? "a partir de " : "") + money(p.price) : p.variants.length ? "ver opções" : "sem preço"}</span>
              {p.warn && <span className="g-tag warn">{p.warn}</span>}
              {p.stock != null && p.stock <= 0 && <span className="g-tag warn">sem estoque</span>}
            </button>
          ))}
        </div>
      </section>

      <aside className="g-cart card">
        <h3 className="g-h">Venda atual</h3>
        {msg && <p className={msg.ok ? "ok" : "err"} role="status">{msg.ok ? "✓ " : ""}{msg.text}</p>}
        {lines.length === 0 ? <p className="muted">Toque nos itens para adicionar.</p> : (
          <ul className="g-cartlist">
            {lines.map((l) => (
              <li key={l.key}>
                <div><b>{l.product.name}</b>{l.variant && <small> · {l.variant.name}</small>}<div className="g-sub">{money(l.price)} cada</div></div>
                <div className="g-step"><button type="button" onClick={() => step(l.key, -1)} aria-label="Menos">−</button><span>{l.qty}</span><button type="button" onClick={() => step(l.key, 1)} aria-label="Mais">+</button></div>
                <b className="g-lt">{money(l.qty * l.price)}</b>
              </li>
            ))}
          </ul>
        )}
        <div className="g-pay g-ful" role="radiogroup" aria-label="Como o cliente recebe">
          {FUL.map((o) => <button type="button" key={o.k} role="radio" aria-checked={ful === o.k} className={ful === o.k ? "on" : ""} onClick={() => setFul(o.k)}>{o.t}</button>)}
        </div>
        <div className="g-pay" role="radiogroup" aria-label="Forma de pagamento">
          {PAY.map((o) => <button type="button" key={o.k} role="radio" aria-checked={pay === o.k} className={pay === o.k ? "on" : ""} onClick={() => setPay(o.k)}>{o.t}</button>)}
        </div>
        <div className="form g-form">
          <div className="row2">
            <label>Desconto (R$)<input inputMode="decimal" value={disc} onChange={(e) => setDisc(e.target.value)} placeholder="0,00" /></label>
            <label>{pay === "fiado" ? "Quem vai pagar" : "Cliente (opcional)"}<input value={customer} onChange={(e) => setCustomer(e.target.value)} maxLength={80} /></label>
          </div>
          {ful !== "balcao" && (
            <div className="row2">
              <label>WhatsApp do cliente<input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={25} placeholder="(11) 99999-0000" /></label>
              {ful === "entrega" && <label>Endereço de entrega<input value={addr} onChange={(e) => setAddr(e.target.value)} maxLength={240} /></label>}
            </div>
          )}
          {pay === "dinheiro" && (
            <label>Valor recebido (R$)<input inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} placeholder="para calcular o troco" /></label>
          )}
          {sellers.length > 0 && (
            <label>Vendedor<select value={seller} onChange={(e) => setSeller(e.target.value)}><option value="">—</option>{sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          )}
        </div>
        <dl className="g-sum">
          <div><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
          {discount > 0 && <div><dt>Desconto</dt><dd>− {money(discount)}</dd></div>}
          <div className="hl"><dt>Total</dt><dd className="big">{money(total)}</dd></div>
          {change != null && <div className="hl"><dt>{change >= 0 ? "Troco" : "Falta receber"}</dt><dd className={change < 0 ? "neg" : "big"}>{money(Math.abs(change))}</dd></div>}
          {lines.length > 0 && <div><dt>Lucro estimado</dt><dd className={profit < 0 ? "neg" : ""}>{money(profit)}</dd></div>}
        </dl>
        <button type="button" className="btn primary block" disabled={!lines.length || pending || needsData || (pay === "fiado" && !customer.trim())} onClick={finish}>
          {pending && <span className="spin" />}{pending ? "Registrando…" : pay === "fiado" ? "Registrar fiado" : "Finalizar venda"}
        </button>
        {pay === "fiado" && !customer.trim() && lines.length > 0 && <p className="g-hint">Diga quem vai pagar para anotar o fiado.</p>}
        {needsData && lines.length > 0 && <p className="g-hint">Para entrega, preencha o nome do cliente e o endereço.</p>}
        {pay === "pix" && lines.length > 0 && (pixCode ? (
          <div className="g-pixbox">
            <button type="button" className="btn block" onClick={() => setShowPix((v) => !v)}>{showPix ? "Esconder o Pix" : "Mostrar QR do Pix"}</button>
            {showPix && (
              <div className="g-pixqr">
                <QrSvg text={pixCode} size={200} label={`Pix de ${money(total)}`} />
                <small>Valor: <b>{money(total)}</b>. Confira no app do seu banco antes de finalizar.</small>
                <button type="button" className="btn sm" onClick={() => { navigator.clipboard?.writeText(pixCode).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? "Copiado ✓" : "Copiar Pix copia e cola"}</button>
              </div>
            )}
          </div>
        ) : <p className="g-hint">Cadastre sua chave Pix em Mesas → Configurações do salão para mostrar o QR aqui.</p>)}
        {lines.length > 0 && <button type="button" className="btn ghost block" onClick={() => setLines([])}>Limpar venda</button>}
      </aside>

      {pick && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label={`Opções de ${pick.name}`} onClick={() => setPick(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3 className="g-h">{pick.name}</h3>
            <div className="g-vlist">
              {pick.variants.map((v) => (
                <button type="button" key={v.id} className="btn block" disabled={v.stock != null && v.stock <= 0} onClick={() => add(pick, v)}>
                  <span>{v.name}</span><b>{money(v.price ?? pick.price ?? 0)}</b>{v.stock != null && <small>{v.stock <= 0 ? "esgotado" : `${v.stock} em estoque`}</small>}
                </button>
              ))}
            </div>
            <button type="button" className="btn ghost block" onClick={() => setPick(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}
