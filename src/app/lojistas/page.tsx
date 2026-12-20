import type { Metadata } from "next";
import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { promoVagas } from "@/lib/planos/recursos";
import { TEMPLATES } from "@/lib/gestao/templates";
import { brl } from "@/lib/utils";
import { pedirChatbot } from "./actions";
import "./lojistas.css";

export const metadata: Metadata = {
  title: "0800 para lojistas: catálogo, PDV, mesas e atendente de WhatsApp",
  description: "Catálogo online, caixa (PDV), fichas de custo, estoque, mesas com QR Code e o robô Gauss no WhatsApp. Contrate separado ou junto. As 5 primeiras lojas ganham o plano Completo.",
};
export const dynamic = "force-dynamic"; // o contador de vagas e os preços vêm do banco a cada visita

type IconName = "bag" | "chat" | "chart" | "qr" | "scissors" | "flask" | "receipt" | "gift" | "check" | "spark" | "bell" | "store";
const ICONS: Record<IconName, string> = {
  bag: "M6 7h12l-1 13H7L6 7zm3 0a3 3 0 016 0",
  chat: "M4 5h16v11H9l-5 4V5z",
  chart: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM19 14v6h-3",
  scissors: "M6 8a3 3 0 100-6 3 3 0 000 6zm0 14a3 3 0 100-6 3 3 0 000 6zM8.5 6.5L20 18M8.5 17.5L20 6",
  flask: "M9 3h6M10 3v6L5 19a1.5 1.5 0 001.3 2h11.4A1.5 1.5 0 0019 19l-5-10V3",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2V3zm3 5h6m-6 4h6",
  gift: "M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7C10 3 6 4 7.5 7M12 7c2-4 6-3 4.5 0",
  check: "M5 12.5l4.5 4.5L19 7.5",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z",
  bell: "M6 17V11a6 6 0 1112 0v6l1.5 2h-15L6 17zm4 4h4",
  store: "M4 9l1-5h14l1 5M4 9h16M5 9v11h14V9M9 20v-6h6v6",
};
const Ico = ({ n, size = 22 }: { n: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[n]} /></svg>
);

/** QR decorativo (só enfeite: o das mesas é gerado de verdade dentro do painel). */
function FakeQr() {
  const cells: React.ReactNode[] = [];
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
    const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
    if (finder) continue;
    if (((x * 7 + y * 13 + x * y) % 5) < 2) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
  }
  const f = (x: number, y: number) => (<g key={`${x}${y}`}><rect x={x} y={y} width="7" height="7" /><rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" /><rect x={x + 2} y={y + 2} width="3" height="3" /></g>);
  return <svg viewBox="-1 -1 23 23" aria-hidden="true" shapeRendering="crispEdges" fill="#0b2e1c">{cells}{f(0, 0)}{f(14, 0)}{f(0, 14)}</svg>;
}

const SEGMENTOS = ["Barbearia ou salão", "Lanchonete, bar ou restaurante", "Loja de roupas ou calçados", "Clínica ou consultório", "Pet shop ou oficina", "Outro"];
const FAQ: [string, string][] = [
  ["Preciso instalar alguma coisa?", "Não. Funciona no navegador e no celular (dá para instalar como aplicativo). Você cria a loja em minutos, usa um modelo pronto do seu tipo de negócio e já compartilha o link."],
  ["Posso contratar só uma parte?", "Pode. O Catálogo é grátis. O PDV, o Salão e mesas e o Gauss são módulos: você contrata o que precisa e acrescenta outros quando quiser, sem perder nada do que já cadastrou."],
  ["O cliente vê meus custos?", "Nunca. Custos, lucro e estoque são só seus. Se quiser, o cliente vê apenas o que o item leva (os ingredientes e as quantidades), sem nenhum valor."],
  ["Como funciona o Gauss?", "É um robô que atende no WhatsApp da sua loja: mostra produtos e preços, recebe pedidos, marca horários e chama você quando o cliente quer falar com uma pessoa. Você acompanha tudo na tela de Atendimentos, como no WhatsApp Web."],
  ["E se eu precisar de um robô diferente?", "A gente monta um chatbot sob medida para o seu negócio: fluxo próprio, tom de voz da sua marca e integração com seus pedidos. É só descrever o que precisa no formulário e enviamos uma proposta."],
  ["Posso cancelar quando quiser?", "Sim. A cobrança é mensal (Pix, boleto ou cartão) e você cancela no painel, sem multa. Seus dados continuam com você."],
];

export default async function Lojistas({ searchParams }: { searchParams: Promise<{ pedido?: string }> }) {
  const { pedido } = await searchParams;
  const supabase = await supabaseServer();
  const [{ data: u }, promo, { data: planosRaw }] = await Promise.all([
    supabase.auth.getUser(),
    promoVagas(supabase),
    supabase.from("planos").select("codigo,preco,max_produtos").eq("ativo", true),
  ]);
  const preco = new Map((planosRaw ?? []).map((p) => [p.codigo as string, Number(p.preco)]));
  const limite = new Map((planosRaw ?? []).filter((p) => Number.isFinite(Number(p.max_produtos)) && Number(p.max_produtos) > 0).map((p) => [p.codigo as string, Number(p.max_produtos)]));
  const price = (c: string) => (preco.has(c) ? <>{brl(preco.get(c)!)}<small>/mês</small></> : <span className="lp-soon">em breve</span>);
  const start = u.user ? "/painel" : "/login?next=/painel/novo";
  const hasPromo = !!promo && promo.ativa;
  const dots = Math.min(promo?.vagas ?? 0, 12);
  const prazo = promo?.meses_gratis ? ` por ${promo.meses_gratis} ${promo.meses_gratis === 1 ? "mês" : "meses"}` : "";

  return (
    <div className="lp">
      <header className="lp-nav">
        <Link href="/lojistas" className="lp-logo" aria-label="0800"><img src="/icons/icon-192.png" alt="" width={32} height={32} />0800</Link>
        <nav aria-label="Seções">
          <a href="#recursos">Recursos</a><a href="#negocio">Seu negócio</a><a href="#salao">Salão</a><a href="#gauss">Gauss</a><a href="#planos">Planos</a><a href="#sob-medida">Sob medida</a>
        </nav>
        <div className="lp-nav-cta"><Link href="/login" className="lp-link">Entrar</Link><Link href={start} className="lp-btn sm">Começar grátis</Link></div>
      </header>

      {/* ───── Abertura ───── */}
      <section className="lp-hero">
        <div className="lp-hero-text">
          {hasPromo && promo!.restantes > 0 && (
            <a href="#planos" className="lp-pill"><Ico n="gift" size={16} /> {promo!.vagas} primeiras lojas: plano Completo grátis <b>· restam {promo!.restantes}</b></a>
          )}
          <h1>Seu catálogo, seu caixa e seu atendente de WhatsApp. <em>Tudo no mesmo lugar.</em></h1>
          <p className="lp-lead">Monte a vitrine, saiba quanto sobra em cada venda, controle o estoque, atenda as mesas e deixe o Gauss responder seus clientes enquanto você trabalha. Para quem vende produtos, comida e serviços.</p>
          <div className="lp-actions">
            <Link href={start} className="lp-btn">Criar minha loja grátis</Link>
            <a href="#gauss" className="lp-btn ghost">Ver o Gauss em ação</a>
          </div>
          <ul className="lp-ticks"><li><Ico n="check" size={16} />Catálogo grátis, sem cartão</li><li><Ico n="check" size={16} />Modelos prontos para {TEMPLATES.length} tipos de negócio</li><li><Ico n="check" size={16} />Cancele quando quiser</li></ul>
        </div>

        <div className="lp-stage" aria-hidden="true">
          <div className="lp-phone">
            <div className="lp-phone-bar"><span className="av">N</span><div><b>Barbearia Navalha</b><small>Duda · atendente virtual</small></div></div>
            <div className="lp-chat">
              <p className="in">Quero cortar o cabelo hoje</p>
              <p className="out"><small>🤖 Duda</small>Oi! Tenho 15h e 16h30. Qual prefere?</p>
              <p className="in">15h</p>
              <p className="out"><small>🤖 Duda</small>Pronto ✅ Degradê hoje às 15h. Te aviso 1 hora antes.</p>
            </div>
          </div>
          <div className="lp-float lp-f1"><small>Lucro de hoje</small><b>R$ 842,00</b><div className="lp-spark"><i style={{ height: "40%" }} /><i style={{ height: "62%" }} /><i style={{ height: "48%" }} /><i style={{ height: "80%" }} /><i style={{ height: "100%" }} /></div></div>
          <div className="lp-float lp-f2"><span className="lp-dot" /><div><b>Pedido novo #128</b><small>R$ 124,90 · Pix</small></div></div>
          <div className="lp-float lp-f3"><Ico n="bell" size={18} /><div><b>Mesa 7 chamou</b><small>há 1 min</small></div></div>
        </div>
      </section>

      <p className="lp-strip">Feito para barbearias · hamburguerias · confeitarias · bares · lojas de roupa · salões · pet shops · oficinas · clínicas</p>

      {/* ───── Três jeitos de vender ───── */}
      <section className="lp-sec" id="negocio">
        <div className="lp-head"><span className="lp-kicker">Para o seu negócio</span><h2>Três jeitos de vender, <em>um só sistema</em></h2><p>Você escolhe o tipo e o painel se ajusta: custos, estoque e atendimento do jeito que o seu negócio funciona.</p></div>
        <div className="lp-3">
          <article className="lp-card"><span className="lp-ic"><Ico n="bag" /></span><h3>Produtos físicos</h3>
            <p>Roupas, calçados, cosméticos, eletrônicos. Diga o que pagou no lote e o frete: o custo de cada peça sai pronto.</p>
            <ul><li>Tamanho, cor e estoque por variação</li><li>Custo de compra + frete + embalagem</li><li>Margem e preço sugerido</li></ul></article>
          <article className="lp-card"><span className="lp-ic"><Ico n="flask" /></span><h3>Alimentos e bebidas</h3>
            <p>Lanches, doces, drinks e combos. Receita com <b>fator de conversão</b>: compra a cabeça de alface e o sistema sabe quanto custa cada folha.</p>
            <ul><li>Receita que rende X porções</li><li>Combo: lanche + bebida + porção</li><li>Entrada de matéria-prima e estoque</li></ul></article>
          <article className="lp-card"><span className="lp-ic"><Ico n="scissors" /></span><h3>Serviços</h3>
            <p>Barbearia, salão, clínica, oficina. Cortes com foto e preços diferentes; a gilete vem em caixa e o custo de cada uso é calculado.</p>
            <ul><li>Mão de obra, aluguel e % para sócio</li><li>Só anunciar valores ou marcar horário</li><li>Duração e lembrete automático</li></ul></article>
        </div>
      </section>

      {/* ───── Recursos ───── */}
      <section className="lp-sec" id="recursos">
        <div className="lp-head"><span className="lp-kicker">Recursos</span><h2>O que você ganha <em>de verdade</em></h2></div>
        <div className="lp-bento">
          <article className="lp-card big">
            <span className="lp-ic"><Ico n="flask" /></span><h3>Fichas de custo com fator de conversão</h3>
            <p>Cadastre como compra e como usa. O sistema faz a conta e mostra quanto sobra em cada item.</p>
            <div className="lp-conv">
              <div><small>Você compra</small><b>1 cabeça de alface</b><span>R$ 3,00</span></div><i>=</i>
              <div><small>Você usa</small><b>30 folhas</b><span>R$ 0,10 cada</span></div><i>→</i>
              <div className="hl"><small>Hambúrguer usa 2 folhas</small><b>R$ 0,20</b><span>no custo do lanche</span></div>
            </div>
          </article>
          <article className="lp-card"><span className="lp-ic"><Ico n="receipt" /></span><h3>Balcão (PDV)</h3><p>Venda em poucos toques, com Pix, troco, fiado, retirada e entrega. O estoque baixa sozinho.</p></article>
          <article className="lp-card"><span className="lp-ic"><Ico n="chart" /></span><h3>Lucro de verdade</h3><p>Resultados por dia e por item, já descontando custos, taxas, aluguel e a parte do sócio.</p></article>
          <article className="lp-card"><span className="lp-ic"><Ico n="bag" /></span><h3>Estoque com entrada de matéria</h3><p>Registre a compra em caixa, pacote ou cabeça. O custo médio se atualiza e o estoque baixa a cada venda, sem planilha.</p></article>
          <article className="lp-card"><span className="lp-ic"><Ico n="store" /></span><h3>Catálogo com link próprio</h3><p>Fotos, variações e pedidos direto no seu WhatsApp. O cliente vê o que leva, nunca o custo.</p></article>
          <article className="lp-card"><span className="lp-ic"><Ico n="spark" /></span><h3>Modelos prontos</h3><p>{TEMPLATES.length} modelos de negócio com categorias, insumos, fichas e gastos de exemplo para ajustar.</p></article>
        </div>
      </section>

      {/* ───── Salão e mesas ───── */}
      <section className="lp-sec lp-salao" id="salao">
        <div className="lp-split">
          <div>
            <span className="lp-kicker">Salão e mesas</span>
            <h2>O cliente escaneia, pede e <em>a cozinha já vê</em></h2>
            <p className="lp-lead sm">Cada mesa tem seu QR Code. O cliente abre o cardápio no celular, escolhe, manda o pedido e chama o garçom sem levantar. Você acompanha tudo em tempo real e fecha a conta com um toque.</p>
            <ul className="lp-list">
              <li><Ico n="qr" size={18} /><span><b>QR Code por mesa</b> pronto para imprimir</span></li>
              <li><Ico n="receipt" size={18} /><span><b>Painel da cozinha</b>: recebido, em preparo, pronto, entregue</span></li>
              <li><Ico n="bell" size={18} /><span><b>Chamar garçom</b> e pedir a conta pelo celular</span></li>
              <li><Ico n="chart" size={18} /><span><b>Conta da mesa</b> com taxa de serviço, desconto e divisão</span></li>
            </ul>
          </div>
          <div className="lp-board" aria-hidden="true">
            <div className="lp-qrcard"><FakeQr /><b>Mesa 7</b><small>Escaneie e peça</small></div>
            <div className="lp-kds">
              <div><h4>Recebido</h4><p><b>Mesa 7</b>2× X-Burger<br />1× Suco de laranja</p></div>
              <div><h4>Em preparo</h4><p><b>Mesa 3</b>1× Pizza G<br />sem cebola</p></div>
              <div><h4>Pronto</h4><p><b>Mesa 12</b>3× Porção de fritas</p></div>
            </div>
          </div>
        </div>
      </section>

      {/* ───── Gauss ───── */}
      <section className="lp-sec lp-dark" id="gauss">
        <div className="lp-split rev">
          <div className="lp-inbox" aria-hidden="true">
            <ul>
              <li className="hot"><span className="av">M</span><div><b>Maria Souza</b><small>Quero falar com alguém…</small></div><i>2</i></li>
              <li><span className="av">J</span><div><b>João Pedro</b><small>Fechado, te espero às 15h!</small></div></li>
              <li><span className="av">A</span><div><b>Ana Clara</b><small>🎤 Áudio</small></div><i>1</i></li>
            </ul>
            <div className="lp-inbox-chat">
              <p className="in">Oi, vocês fazem corte hoje?</p>
              <p className="out"><small>🤖 Duda</small>Oi! Eu sou a Duda, atendente virtual. Tenho 15h e 16h30.</p>
              <p className="in">Quero falar com alguém sobre o pedido</p>
              <p className="out you"><small>Você</small>Oi Maria, já vi aqui e resolvo agora!</p>
            </div>
          </div>
          <div>
            <span className="lp-kicker light">Gauss Bot</span>
            <h2>Um atendente que não dorme, <em>com a sua cara</em></h2>
            <p className="lp-lead sm">Atende no WhatsApp da sua loja, mostra produtos, recebe pedidos e marca horários. Você vê cada conversa como no WhatsApp Web e assume quando quiser.</p>
            <ul className="lp-list light">
              <li><Ico n="chat" size={18} /><span><b>Atendimentos ao vivo</b>: leia, assuma e responda pelo painel</span></li>
              <li><Ico n="spark" size={18} /><span><b>Nome do atendente</b> fixo, sorteado a cada conversa ou sem nome</span></li>
              <li><Ico n="bell" size={18} /><span><b>Avisa você</b> quando o cliente pede uma pessoa ou fecha um pedido</span></li>
              <li><Ico n="scissors" size={18} /><span><b>Marca horário</b> e lembra o cliente antes (plano Profissional)</span></li>
            </ul>
            <p className="lp-note">Modelos prontos para barbearia, salão, clínica, pet shop, oficina e lanchonete. Quer algo único? Veja o chatbot <a href="#sob-medida">sob medida</a>.</p>
          </div>
        </div>
      </section>

      {/* ───── Planos ───── */}
      <section className="lp-sec" id="planos">
        <div className="lp-head"><span className="lp-kicker">Planos</span><h2>Contrate o que precisa, <em>junte quando quiser</em></h2><p>Cada módulo funciona sozinho. Mudar de plano não apaga nada do que você cadastrou.</p></div>

        {hasPromo && (
          <div className={`lp-promo${promo!.restantes === 0 ? " out" : ""}`}>
            <span className="lp-ic gold"><Ico n="gift" /></span>
            <div>
              <h3>{promo!.restantes > 0 ? `${promo!.vagas} primeiras lojas ganham o plano Completo grátis${prazo}` : "As vagas grátis já foram preenchidas"}</h3>
              <p>{promo!.restantes > 0 ? "Catálogo, PDV, Salão e mesas e o Gauss no WhatsApp, sem pagar nada. Crie sua loja e garanta a vaga dentro do painel." : "Obrigado a quem já entrou! Os planos abaixo continuam abertos para todo mundo."}</p>
            </div>
            <div className="lp-slots" aria-label={`${promo!.usadas} de ${promo!.vagas} vagas ocupadas`}>
              <div className="dots">{Array.from({ length: dots }).map((_, i) => <i key={i} className={i < promo!.usadas ? "used" : ""} />)}</div>
              <small>{promo!.restantes > 0 ? `Restam ${promo!.restantes} de ${promo!.vagas}` : `${promo!.vagas} de ${promo!.vagas} ocupadas`}</small>
            </div>
            {promo!.restantes > 0 && <Link href={start} className="lp-btn gold">Garantir minha vaga</Link>}
          </div>
        )}

        <div className="lp-plans">
          <article className="lp-plan"><h3>Catálogo</h3><div className="lp-price">Grátis</div><p>Para começar a vender hoje.</p>
            <ul><li>Link próprio e pedidos no WhatsApp</li><li>Até {limite.get("gratis") ?? 30} produtos</li><li>Fretes e vendedores</li></ul>{preco.has("catalogo_pro") && <small className="lp-pro">Mais produtos? <b>Catálogo Pro</b> {price("catalogo_pro")}</small>}<Link href={start} className="lp-btn ghost block">Começar grátis</Link></article>
          <article className="lp-plan"><h3>Catálogo + PDV</h3><div className="lp-price">{price("gestao")}</div><p>Controle de custos e caixa.</p>
            <ul><li>Tudo do Catálogo, até {limite.get("gestao") ?? 500} produtos</li><li>Balcão com Pix, troco e fiado</li><li>Fichas, insumos, estoque e lucro</li></ul>
            <small className="lp-add">Com Salão e mesas: {price("salao")}</small><Link href={start} className="lp-btn ghost block">Quero o PDV</Link></article>
          <article className="lp-plan"><h3>Gauss Bot</h3><div className="lp-price">{price("gauss_essencial")}</div><p>O atendente de WhatsApp, avulso.</p>
            <ul><li>Atende, mostra produtos e recebe pedidos</li><li>Central de atendimentos ao vivo</li><li>Profissional ({price("gauss_pro")}): horários e lembretes</li></ul><Link href={start} className="lp-btn ghost block">Quero o Gauss</Link></article>
          <article className="lp-plan feat"><span className="lp-tag">Mais completo</span><h3>Completo</h3><div className="lp-price">{price("completo")}</div><p>Tudo junto, para vender e atender.</p>
            <ul><li>Catálogo, PDV e Salão e mesas</li><li>Gauss Profissional incluído</li><li>Suporte para configurar o robô</li></ul><Link href={start} className="lp-btn block">Quero o Completo</Link></article>
        </div>

        <div className="lp-table-wrap"><table className="lp-table">
          <thead><tr><th>O que inclui</th><th>Catálogo</th><th>+ PDV</th><th>Gauss</th><th>Completo</th></tr></thead>
          <tbody>{([
            ["Catálogo online e pedidos no WhatsApp", "✓", "✓", "✓", "✓"], ["Produtos no catálogo", String(limite.get("gratis") ?? 30), String(limite.get("gestao") ?? 500), String(limite.get("gauss_essencial") ?? 30), String(limite.get("completo") ?? 500)],
            ["Balcão (PDV), fichas de custo e estoque", "—", "✓", "—", "✓"], ["Resultados: lucro por dia e por item", "—", "✓", "—", "✓"],
            ["Salão e mesas com QR Code", "—", "no plano Salão", "—", "✓"], ["Gauss Bot e atendimentos ao vivo", "—", "—", "✓", "✓"],
            ["Marcação de horário pelo robô", "—", "—", "Profissional", "✓"],
          ] as string[][]).map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className={i ? "c" : ""}>{c}</td>)}</tr>)}</tbody>
        </table></div>
      </section>

      {/* ───── Sob medida ───── */}
      <section className="lp-sec lp-custom" id="sob-medida">
        <div className="lp-split">
          <div>
            <span className="lp-kicker">Chatbot sob medida</span>
            <h2>Precisa de algo <em>que só o seu negócio tem?</em></h2>
            <p className="lp-lead sm">Além dos modelos prontos do Gauss, a gente monta um chatbot do zero: o fluxo da sua operação, o tom da sua marca e a ligação com os seus pedidos, agenda e catálogo.</p>
            <ol className="lp-steps"><li><span><b>Você conta</b> o que o robô precisa fazer.</span></li><li><span><b>Enviamos uma proposta</b> com prazo e valor.</span></li><li><span><b>Configuramos e entregamos</b>, com ajustes depois de no ar.</span></li></ol>
          </div>
          <form action={pedirChatbot} className="lp-form">
            {pedido === "ok" && <p className="lp-flash ok" role="status">✓ Recebemos seu pedido! Vamos chamar você em breve com uma proposta.</p>}
            {pedido === "invalido" && <p className="lp-flash err" role="alert">Confira o nome, o contato (WhatsApp com DDD ou e-mail) e descreva o que precisa em pelo menos uma frase.</p>}
            {pedido === "repetido" && <p className="lp-flash err" role="alert">Já recebemos seus pedidos de hoje. Em breve entramos em contato.</p>}
            {pedido === "erro" && <p className="lp-flash err" role="alert">Não foi possível enviar agora. Tente de novo em alguns minutos.</p>}
            <div className="lp-row"><label>Seu nome<input name="nome" required maxLength={80} autoComplete="name" /></label><label>WhatsApp ou e-mail<input name="contato" required maxLength={120} autoComplete="tel" placeholder="(11) 99999-0000" /></label></div>
            <div className="lp-row"><label>Tipo de negócio<select name="segmento" defaultValue="">{<option value="">Escolha…</option>}{SEGMENTOS.map((s) => <option key={s}>{s}</option>)}</select></label>
              <label>Quanto pensa em investir <small>(opcional)</small><select name="orcamento" defaultValue=""><option value="">Ainda não sei</option><option>Até R$ 500</option><option>R$ 500 a R$ 1.500</option><option>Acima de R$ 1.500</option></select></label></div>
            <label>O que o robô precisa fazer?<textarea name="descricao" required rows={5} maxLength={1500} placeholder="Ex.: atender clientes do delivery, mostrar o cardápio do dia, anotar pedidos com observações e avisar a cozinha." /></label>
            <input name="site" tabIndex={-1} autoComplete="off" aria-hidden="true" className="lp-hp" />
            <button className="lp-btn block" type="submit">Pedir uma proposta</button>
            <small>Usamos seus dados só para responder a este pedido.</small>
          </form>
        </div>
      </section>

      {/* ───── Perguntas ───── */}
      <section className="lp-sec" id="duvidas">
        <div className="lp-head"><span className="lp-kicker">Dúvidas</span><h2>Perguntas <em>frequentes</em></h2></div>
        <div className="lp-faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </section>

      <section className="lp-final">
        <h2>Comece hoje. <em>Seu catálogo no ar em minutos.</em></h2>
        <Link href={start} className="lp-btn gold">Criar minha loja grátis</Link>
      </section>

      <footer className="lp-foot">
        <span>© 0800</span><nav><Link href="/planos">Planos</Link><Link href="/gauss">Gauss Bot</Link><Link href="/ajuda">Ajuda</Link><Link href="/termos">Termos</Link><Link href="/privacidade">Privacidade</Link></nav>
      </footer>
    </div>
  );
}
