import type { Metadata } from "next";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import { carregarPlanos, PlanosGrade } from "@/lib/planosView";

export const metadata: Metadata = {
  title: "Gauss Bot: robô de atendimento no WhatsApp",
  description: "Conversa com seus clientes no WhatsApp como uma pessoa: entende erros de digitação, mostra a foto do produto, manda o Pix, avisa o pedido e marca horários. Modelos prontos para barbearia, salão, clínica, pet shop, oficina e lanchonete.",
};

const MODELOS = ["Barbearia", "Salão de beleza", "Clínica / consultório", "Pet shop", "Oficina / assistência", "Lanchonete / delivery"];

export default async function GaussPage() {
  const planos = (await carregarPlanos()).filter((p) => p.bot_nivel > 0);
  return (
    <>
      <SiteHeader />
      <main className="wrap">
        <h1>Gauss Bot</h1>
        <p style={{ fontSize: 18 }}>
          Um robô que conversa com seus clientes no WhatsApp enquanto você trabalha: mostra a foto e o preço dos produtos,
          recebe pedidos, manda o Pix, avisa cada etapa da entrega, marca horários e chama você quando o cliente quer falar com uma pessoa.
        </p>
        <p><Link className="btn" href="#planos">Ver planos do Gauss</Link></p>

        <h2>Como funciona</h2>
        <ol style={{ lineHeight: 1.9 }}>
          <li><b>Escolha o plano</b> e pague por Pix, boleto ou cartão.</li>
          <li><b>Escolha um modelo pronto</b> do seu tipo de negócio e ajuste textos, preços e horários no painel.</li>
          <li><b>Leia o QR Code</b> com o celular do negócio (Aparelhos conectados). Pronto: o robô já responde.</li>
        </ol>

        <h2>O que o robô faz</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
          {[
            ["Conversa de verdade", "O cliente escreve do jeito dele, com erro de digitação e gíria, sem digitar números. O robô entende e responde."],
            ["Mostra a foto do produto", "Se o cliente descreve (“tem Mizuno branco?”), o robô acha no seu catálogo e manda a foto com o preço."],
            ["Usa seu catálogo", "Copia produtos, preços, opções e fotos do seu catálogo online para o robô com um clique."],
            ["Recebe pedidos e manda o Pix", "Anota o pedido, avisa você na hora e envia o valor com o Pix Copia e Cola. Você confere o pagamento."],
            ["Avisa o cliente a cada etapa", "Aprovado, saiu para entrega, finalizado. O cliente também pergunta “cadê meu pedido?” e o robô responde."],
            ["Pede avaliação", "Depois da entrega o robô pede a nota de 1 a 5 e um comentário, e as estrelas aparecem na página da sua loja."],
            ["Chama uma pessoa", "Quando o cliente pede atendente, o robô fica quieto e você responde. Você também cadastra números que o robô nunca atende."],
            ["Marca horários (Profissional)", "Agenda por serviço, sem encavalar; o cliente remarca ou cancela e recebe o convite de calendário. Você vê tudo na agenda do painel."],
            ["Lembra o cliente (Profissional)", "Avisa antes do horário para reduzir faltas."],
            ["Teste antes de ligar", "Converse com o robô no próprio painel e veja como ele responde antes de falar com um cliente de verdade."],
          ].map(([t, d]) => (
            <div key={t} className="card" style={{ padding: "14px 18px" }}><strong>{t}</strong><p className="muted" style={{ margin: "6px 0 0" }}>{d}</p></div>
          ))}
        </div>

        <h2 style={{ marginTop: 28 }}>Modelos prontos</h2>
        <p>Comece em minutos com um modelo e ajuste o que quiser: <b>{MODELOS.join(", ")}</b>.</p>

        <h2>Essencial ou Profissional?</h2>
        <ul style={{ lineHeight: 1.8 }}>
          <li><b>Essencial:</b> conversa natural, produtos com foto e preço, pedidos, Pix, avisos e avaliação do cliente, horário e endereço, chamar atendente, aviso de pedido no seu WhatsApp. Até 30 itens.</li>
          <li><b>Profissional:</b> tudo do Essencial, mais marcação de horário por serviço, convite de calendário, lembretes automáticos, feriados/datas fechadas e agenda no painel. Até 100 itens.</li>
        </ul>

        <h2 id="planos">Planos com Gauss</h2>
        <PlanosGrade planos={planos} />

        <h2 style={{ marginTop: 28 }}>Antes de contratar</h2>
        <ul style={{ lineHeight: 1.8 }}>
          <li>O robô conecta ao WhatsApp por QR Code (conexão não oficial). Recomendamos usar um número só do negócio.</li>
          <li>Ele entende mensagens de texto e responde só por texto (áudio e voz ainda não estão disponíveis). Não responde grupos. O Pix é pela sua chave: o dinheiro vai direto para a sua conta e você confere o pagamento.</li>
          <li>Se o pagamento atrasar, o robô é pausado. Ao regularizar, volta a funcionar sozinho.</li>
        </ul>
      </main>
    </>
  );
}
