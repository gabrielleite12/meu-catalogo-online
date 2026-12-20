"use client";
import { useActionState } from "react";
import SubmitButton from "@/components/SubmitButton";
import { conectarWhatsApp, type QrState } from "./actions";

/** Botão "Conectar WhatsApp": mostra o QR Code (ou o código de pareamento) devolvido pelo servidor do bot. */
export default function BotConnect({ store }: { store: string }) {
  const [state, action] = useActionState<QrState, FormData>(conectarWhatsApp, {});
  return (
    <form action={action}>
      <input type="hidden" name="store" value={store} />
      <label>
        Número do WhatsApp (opcional, para gerar um código em vez do QR)
        <input name="telefone" inputMode="numeric" placeholder="5511999998888" />
      </label>
      <SubmitButton pendingText="Gerando…">Conectar WhatsApp</SubmitButton>
      {state.erro && <p className="err">{state.erro}</p>}
      {state.status === "conectado" && <p className="ok">✓ WhatsApp conectado.</p>}
      {state.qr && (
        <div style={{ marginTop: 12 }}>
          <img src={state.qr} alt="QR Code do WhatsApp" width={240} height={240} />
          <p className="muted">No celular: WhatsApp → Aparelhos conectados → Conectar um aparelho. O QR vence em ~30 s; clique de novo se expirar.</p>
        </div>
      )}
      {state.pairing && <p>Código de pareamento: <strong>{state.pairing}</strong></p>}
    </form>
  );
}
