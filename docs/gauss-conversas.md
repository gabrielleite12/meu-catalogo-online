# Atendimentos do Gauss no site (como o WhatsApp Web)

A tela **Atendimentos** (`/painel/<loja>/atendimentos`) mostra as conversas do WhatsApp da loja e deixa o dono responder pelo site.
O site **guarda** as mensagens (migração `017_gauss_conversas.sql`); quem **entrega** cada mensagem é o servidor do robô.

## O que já funciona só com o site

- Lista de conversas, abas (todas, precisam de gente, robô respondendo), busca, balões de mensagem, atualização automática.
- Responder pelo site: o site chama `POST {GAUSS_BOT_URL}/mensagem` (`tipo: "aviso"`, `id_evento` único, `texto` até 1500 caracteres, `para` = telefone).
- Tela **Atendente** (`/painel/<loja>/bot/atendente`): nome do atendente fixo ou uma lista de nomes para sortear.

## O que depende do servidor do robô (ainda não existe lá)

O servidor Python do Gauss **não foi alterado** por este trabalho. Sem as mudanças abaixo, a caixa de entrada fica vazia
e o sorteio de nomes não acontece (o site avisa isso na tela em vez de fingir que funciona).

### 1. Enviar cada mensagem para o site (obrigatório para a caixa de entrada)

`POST https://<seu-site>/api/gauss/conversas`

Cabeçalhos: `Content-Type: application/json` e `x-api-key: <GAUSS_BOT_API_KEY>` (a mesma chave do resto da integração, com 24+ caracteres).

Um evento ou um lote (`{"eventos":[...]}`, até 50):

```json
{
  "loja_id": "uuid-da-loja",
  "telefone": "5511999990000",
  "nome": "Ana",
  "direcao": "in",
  "autor": "cliente",
  "tipo": "texto",
  "texto": "Oi, vocês abrem hoje?",
  "id_externo": "3EB0C767D0F2...",
  "atendente": "Bia",
  "ts": 1766170000,
  "precisa_humano": false
}
```

| Campo | Regra |
|---|---|
| `loja_id` | UUID da loja (obrigatório). Loja desconhecida: o evento é ignorado (não é erro). |
| `telefone` | 8 a 15 dígitos. Outros caracteres são removidos. |
| `direcao` | `in` (cliente → loja) ou `out` (loja → cliente). |
| `autor` | `cliente`, `robo` ou `dono`. `in` exige `cliente`; `out` aceita `robo` ou `dono`. |
| `tipo` | `texto`, `audio`, `imagem`, `documento`, `sistema`. Só `texto` exige `texto`. |
| `id_externo` | Id da mensagem no WhatsApp. **Repetir o envio é seguro**: o mesmo id não duplica. |
| `ts` | Segundos, milissegundos ou ISO. Data absurda (futuro, ou mais de 2 anos atrás) vira "agora". |
| `precisa_humano` | `true` faz a conversa aparecer em "precisam de gente". |

Resposta: `{"ok":true,"gravadas":N,"repetidas":N,"ignoradas":[{"i":0,"motivo":"..."}]}`.
`401` = chave errada; `500` = falha nossa (ex.: migração 017 não aplicada), **tente de novo depois**; `400` = JSON inválido.

Boa prática no servidor: fila local com repetição (backoff) para não perder mensagem se o site estiver fora do ar.

### 2. Sortear o nome do atendente (opcional)

`POST /instancia/configurar` já aceita `atendente_nome`. Falta aceitar `atendente_nomes` (lista) e, ao iniciar uma conversa nova,
sortear um nome e **mantê-lo naquela conversa**. O site envia os dois campos e confere o que o servidor devolveu:
só mostra "sorteio ativo" se a lista voltar na resposta.

### 3. Pausar o robô numa conversa (opcional)

`POST /conversa/modo` com `{"loja_id","contato","modo":"robo"|"humano"}`. Em `humano` o robô não responde àquele contato.
Se a rota não existir (404), o site mostra que o robô **não** foi pausado; não finge.

## Segurança

- A rota `/api/gauss/conversas` não passa pelo login (o middleware só cobre `/painel`, `/conta` e `/admin`); quem protege é a chave.
- A comparação da chave é em tempo constante e a rota recusa se `GAUSS_BOT_API_KEY` tiver menos de 24 caracteres.
- Mensagens são gravadas por função no banco (`bot_registrar_mensagem`), sem acesso direto de visitantes às tabelas.
