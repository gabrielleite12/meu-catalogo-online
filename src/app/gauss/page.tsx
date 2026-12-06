import type { Metadata } from "next";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import { carregarPlanos, PlanosGrade } from "@/lib/planosView";

export const metadata: Metadata = {
  title: "Gauss Bot: robô de atendimento no WhatsApp",
  description: "Atende seus clientes no WhatsApp por menu, mostra produtos, recebe pedidos e marca horários. Modelos prontos para barbearia, salão, clínica, pet shop, oficina e lanchonete.",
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
          Um robô que atende seus clientes no WhatsApp enquanto você trabalha: mostra produtos e preços, recebe pedidos, marca
          horários e chama você quando o cliente quer falar com uma pessoa.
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
            ["Atende por menu", "O cliente escolhe uma opção por número: produtos, pedido, horários, atendente."],
            ["Usa seu catálogo", "Copia os produtos do seu catálogo online para o robô com um clique."],
            ["Recebe pedidos", "Anota o pedido e avisa você no WhatsApp na hora."],
            ["Chama uma pessoa", "Quando o cliente pede atendente, o robô fica quieto e você responde."],
            ["Marca horários (Profissional)", "Agenda por serviço, sem encavalar, e deixa o cliente ver ou cancelar."],
            ["Lembra o cliente (Profissional)", "Avisa antes do horário para reduzir faltas."],
          ].map(([t, d]) => (
            <div key={t} className="card" style={{ padding: "14px 18px" }}><strong>{t}</strong><p className="muted" style={{ margin: "6px 0 0" }}>{d}</p></div>
          ))}
        </div>

        <h2 style={{ marginTop: 28 }}>Modelos prontos</h2>
        <p>Comece em minutos com um modelo e ajuste o que quiser: <b>{MODELOS.join(", ")}</b>.</p>

        <h2>Essencial ou Profissional?</h2>
        <ul style={{ lineHeight: 1.8 }}>
          <li><b>Essencial:</b> menu, produtos e preços, pedidos, horário e endereço, chamar atendente, aviso de pedido no seu WhatsApp. Até 30 itens.</li>
          <li><b>Profissional:</b> tudo do Essencial, mais marcação de horário por serviço, lembretes automáticos e feriados/datas fechadas. Até 100 itens.</li>
        </ul>

        <h2 id="planos">Planos com Gauss</h2>
        <PlanosGrade planos={planos} />

        <h2 style={{ marginTop: 28 }}>Antes de contratar</h2>
        <ul style={{ lineHeight: 1.8 }}>
          <li>O robô conecta ao WhatsApp por QR Code (conexão não oficial). Recomendamos usar um número só do negócio.</li>
          <li>Ele responde por menu e opções, sem inteligência artificial, e só texto. Não responde grupos.</li>
          <li>Se o pagamento atrasar, o robô é pausado. Ao regularizar, volta a funcionar sozinho.</li>
        </ul>
      </main>
    </>
  );
}
