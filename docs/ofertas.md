# Ofertas, planos, promoção e módulos do 0800

Este documento descreve **o que o código faz hoje**, o que é decisão sua (preços, prazos) e o que ficou de fora de propósito.

## 1. Como as ofertas se combinam

Três coisas se vendem **separadas ou juntas**. A página pública é `/lojistas`; os preços e limites dela vêm da tabela `planos` (não estão escritos na página).

| Oferta | Plano (`planos.codigo`) | Libera |
|---|---|---|
| Catálogo online | `gratis` (até 30 produtos), `catalogo_pro` | vitrine, pedidos por WhatsApp |
| Catálogo + PDV | `gestao` | + Balcão, fichas de custo, insumos e estoque, gastos fixos, relatórios |
| + Salão e mesas | `salao` | + QR por mesa, cozinha, conta com taxa de serviço, Pix |
| Gauss (robô de WhatsApp) | `gauss_essencial`, `gauss_pro` | robô e Atendimentos; pode ser contratado sem o catálogo |
| Catálogo + Gauss | `catalogo_gauss_essencial`, `catalogo_gauss_pro` | catálogo pago + robô |
| Tudo | `completo` (PDV + Salão + Gauss Profissional) | tudo acima |
| Chatbot sob medida | **não é plano** | formulário em `/lojistas` → tabela `chatbot_pedidos` → você atende em `/admin/chatbots` |

Os módulos são liberados por duas colunas em `planos`: `inclui_gestao` e `inclui_salao`. **Para mudar quem tem o quê, edite essas colunas**
(por exemplo, ligar `inclui_gestao` no plano grátis dá PDV a todo mundo). Os preços de `gestao` (49,90), `salao` (79,90) e `completo` (129,90)
são valores **iniciais**, inseridos com `on conflict do nothing`: se você já tiver planos com esses códigos, a migração não os altera.

## 2. Promoção: Completo grátis para os 5 primeiros

- Tabelas `promocoes` e `promocao_resgates`; funções `promo_vagas` (contador público) e `promo_resgatar` (atômica, trava a linha da promoção).
- O contador mostrado em `/lojistas` e o resgate usam a mesma função: não dá para passar de 5 nem resgatar duas vezes.
- Quem já é assinante pago não pode resgatar (`JA_ASSINANTE`). Quem já resgatou não resgata de novo (`JA_RESGATOU`).
- `meses_gratis` em `promocoes`: **`null` = sem prazo** (é o valor inicial). Se você quiser "6 meses grátis", preencha a coluna **e ajuste o texto das telas**, que hoje diz apenas "grátis".
- Acompanhe em `/admin/promocao` (vagas e quem resgatou). Acesso só para e-mails em `ADMIN_EMAILS`.

Limitações conhecidas (decisões de produto para você):

1. O prazo `meses_gratis`, quando existir, só é conferido quando o site lê a assinatura. O robô (servidor do Gauss) precisa de uma rotina própria para cortar o acesso.
2. Assinatura de cortesia não tem id no Asaas, então `mudarPlano` não funciona para ela. A pessoa pode cancelar e contratar um plano pago.
3. A vaga **continua ocupada** depois de cancelar (o resgate fica registrado).

## 3. Salão e mesas

Operação do dia a dia, em `/painel/<loja>/mesas` e `/painel/<loja>/cozinha`:

1. Crie as mesas e imprima os QR Codes (`/painel/<loja>/mesas/qr`).
2. O cliente escaneia, vê o cardápio (`/<slug>/mesa/<token>`), pede e chama o garçom ou pede a conta. **Sem login e sem ver custo.**
3. O pedido cai na Cozinha (recebido → em preparo → pronto → entregue); o garçom também pode lançar itens pelo painel.
4. Na conta: desconto, taxa de serviço (padrão 10 %, ajustável por conta), divisão por N pessoas, QR Pix e **Receber e fechar**.
5. Fechar a conta registra uma venda no PDV (mesma função do Balcão, `registrarVenda`), baixa o estoque e entra nos resultados.

Decisões de projeto:

- **Taxa de serviço não é receita da loja** (é da equipe): a venda registra subtotal − desconto.
- **Pix é estático, com confirmação manual.** O QR leva chave, nome, cidade e valor; quem confirma o pagamento é o dono olhando o app do banco. Não há baixa automática por loja.
- **Estoque só baixa ao fechar a conta** (não ao pedir), porque itens podem ser cancelados antes.
- **Segurança do QR:** o token da mesa tem 24 hex (96 bits). As tabelas só são lidas pelo dono (RLS); o cliente fala apenas com 4 funções (`mesa_resolver`, `mesa_enviar_pedido`, `mesa_chamar`, `mesa_status`) que validam token, plano da loja, produto da loja e **recalculam o preço no banco**.
  Limites: 30 itens e quantidade 1–20 por pedido; 6 pedidos de cliente a cada 10 minutos por mesa; chamado repetido não duplica.
- Se o plano da loja não inclui Salão, o QR mostra "cardápio indisponível". Se a migração 018 ainda não existir, o Salão fica liberado (falha aberta, de propósito, para não travar quem já usa).
- Para trocar o QR de uma mesa (vazou ou foi fotografado), use **Trocar o QR desta mesa** na página da mesa: o código novo vale na hora e o QR impresso antigo deixa de funcionar.

## 4. Extras do Balcão

- Retirada (código de 6 caracteres sem letras ambíguas) e entrega (telefone e endereço), com lista de pendentes e botão **Entregue/Retirado**.
- Valor recebido e troco; QR Pix do valor da venda.
- Código de barras / SKU: funciona com **leitor USB** (ele digita o código e dá Enter). **Não há leitura por câmera.**

## 5. Custos e estoque (resumo)

- Insumo com **fator de conversão** (1 cabeça de alface = 40 folhas), entrada de estoque com **custo médio ponderado**, ficha de custo com rendimento, combos de um nível, preço sugerido e relatório de lucro.
- Serviços: mão de obra e insumos por serviço (ex.: caixa de lâminas = pacotes × lâminas), **gastos fixos** em valor ou em %.
- O cliente pode ver a receita; **nunca vê o custo**. Custos ficam em tabelas só do dono.

## 6. Marca e Caramelo

- Nome público: **0800**; paleta laranja com barra lateral escura (variáveis em `globals.css`, bloco "Marca 0800").
- O assistente de busca agora é o **Caramelo** (cachorro caramelo animado, `src/components/Caramelo.tsx`; instruções em `src/app/api/chat/route.ts`).
- O nome antigo ainda pode existir **fora do código**: Google Cloud (tela de consentimento), Asaas, Supabase (e-mails de login), domínio, redes sociais, mensagens já enviadas.

## 7. O que **não** foi copiado do sistema de referência

Dropshipping e marketplace de afiliados, entregadores com propostas de entrega, frete fixo dos Correios e confirmação automática de Pix por loja.
Cada um muda o modelo de negócio, o jurídico ou a cobrança, e merece decisão sua antes.

## 8. Variáveis de ambiente usadas por estas funções

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (inclusive para gravar pedidos de chatbot sob medida),
`ADMIN_EMAILS`, `NEXT_PUBLIC_SITE_URL` (links e QR das mesas), `GAUSS_BOT_URL` e `GAUSS_BOT_API_KEY` (robô e Atendimentos), `ASAAS_*` (cobrança).

## 9. Ordem das migrações

`014` (já existente) → `015` (outra frente, premium do Gauss) → **`016_gestao`** → **`017_gauss_conversas`** → **`018_ofertas_promocao`** → **`019_salao_mesas`**.
Todas são idempotentes. Rode no SQL Editor do projeto do 0800 **antes** de publicar o código.
