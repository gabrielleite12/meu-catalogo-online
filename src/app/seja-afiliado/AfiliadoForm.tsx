"use client";
import { useActionState } from "react";
import { virarAfiliado } from "./actions";

export default function AfiliadoForm({ nomeInicial }: { nomeInicial: string }) {
  const [state, action, pending] = useActionState(virarAfiliado, {});
  return (
    <form action={action} className="card form" style={{ padding: 20, maxWidth: 520 }}>
      <h3 style={{ margin: 0 }}>Criar meu cadastro de afiliado</h3>
      <label>Seu nome
        <input name="nome" defaultValue={nomeInicial} required minLength={2} maxLength={80} autoComplete="name" />
      </label>
      <label>Chave Pix para receber <small>(CPF, e-mail, celular ou chave aleatória; pode preencher depois)</small>
        <input name="chave_pix" maxLength={140} placeholder="Onde vamos depositar suas comissões" />
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", color: "var(--ink)" }}>
        <input type="checkbox" name="aceito" required style={{ marginTop: 4 }} />
        <span>Li e aceito as <a href="#regras" style={{ textDecoration: "underline" }}>regras do programa</a>.</span>
      </label>
      {state.error && <p className="err" style={{ margin: 0 }}>{state.error}</p>}
      <button className="btn primary" disabled={pending}>{pending ? "Criando…" : "Quero ser afiliado"}</button>
    </form>
  );
}
