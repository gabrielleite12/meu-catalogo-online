/**
 * Endereços que o site usa para as próprias páginas. Uma loja com um destes nomes ficaria escondida atrás da página fixa
 * (ex.: /planos abriria a página de planos, não a loja). Mantenha em dia ao criar uma rota nova na raiz de `src/app`.
 */
export const RESERVED_SLUGS = new Set([
  "admin", "ajuda", "api", "auth", "conta", "gauss", "login", "lojistas", "painel", "planos", "privacidade", "push", "termos",
  "mesa", "mesas", "cozinha", "balcao", "app", "www", "static", "public", "dev-preview", "sw", "manifest", "offline", "icons",
]);
