import SubmitButton from "@/components/SubmitButton";
import type { PromoVagas } from "@/lib/planos/recursos";
import { garantirVaga } from "./actions";

/** Aparece no painel enquanto houver vaga e a loja não tiver assinatura. O contador vem do banco. */
export default function PromoBanner({ store, promo }: { store: string; promo: PromoVagas }) {
  const prazo = promo.meses_gratis ? ` por ${promo.meses_gratis} ${promo.meses_gratis === 1 ? "mês" : "meses"}` : "";
  return (
    <form action={garantirVaga} className="g-promo" aria-label="Promoção das primeiras lojas">
      <input type="hidden" name="store" value={store} />
      <div>
        <b>🎁 Plano Completo com Gauss grátis{prazo}</b>
        <span>Restam <b>{promo.restantes}</b> de {promo.vagas} vagas para as primeiras lojas. Catálogo, PDV e robô de WhatsApp sem pagar nada.</span>
      </div>
      <SubmitButton className="btn primary sm" pendingText="Garantindo…">Garantir minha vaga</SubmitButton>
    </form>
  );
}
