// Modelos de negócio: categorias, itens de exemplo, insumos com fator de conversão, gastos fixos e jeito de atender.
// Os preços e custos são EXEMPLOS (variam por cidade e fornecedor): os itens nascem desativados para o lojista ajustar e ligar.
export type BizType = "produtos" | "alimentos" | "servicos";
export type ItemKind = "produto" | "preparado" | "combo" | "servico";

export interface TSupply { key: string; name: string; unit: string; buyUnit: string; factor: number; cost: number } // cost = preço de 1 unidade de COMPRA
export interface TItem {
  name: string; price: number; kind: ItemKind; category: string; description?: string; duration?: number; priceFrom?: boolean;
  buy?: number; freight?: number; labor?: number; other?: number; yield?: number; pct?: number;
  lines?: [string, number][]; // [chave do insumo, quantidade da receita inteira]
  components?: [string, number][]; // combo: [nome de outro item do modelo, quantidade]
  showRecipe?: boolean;
}
export interface Template {
  id: string; name: string; type: BizType; blurb: string; tags: string[];
  categories: string[]; supplies: TSupply[]; items: TItem[]; fixed: { name: string; kind: "valor" | "percentual"; amount: number }[];
  finance: { expected_monthly_units: number; hour_value: number; card_fee_pct: number; tax_pct: number; target_margin_pct: number };
  booking?: "anunciar" | "whatsapp"; gauss?: string; // segmento do Gauss Bot
}

const FIX_COM = [{ name: "Aluguel do ponto", kind: "valor" as const, amount: 1200 }, { name: "Energia e água", kind: "valor" as const, amount: 300 }, { name: "Internet e sistema", kind: "valor" as const, amount: 120 }];
const FIX_CASA = [{ name: "Energia e água (parte da casa)", kind: "valor" as const, amount: 150 }, { name: "Internet", kind: "valor" as const, amount: 100 }, { name: "Divulgação", kind: "valor" as const, amount: 80 }];
const fin = (units: number, hour: number, card = 3.5, tax = 4, margin = 35) => ({ expected_monthly_units: units, hour_value: hour, card_fee_pct: card, tax_pct: tax, target_margin_pct: margin });

export const TEMPLATES: Template[] = [
  // ───────────── Produtos físicos ─────────────
  {
    id: "roupas", name: "Loja de roupas e moda", type: "produtos", tags: ["Tamanho e cor", "Lote + frete"],
    blurb: "Peças com tamanho e cor. Você informa o que pagou no lote e o frete: o custo de cada peça sai pronto.",
    categories: ["Camisetas", "Calças", "Vestidos", "Acessórios"],
    supplies: [{ key: "sacola", name: "Sacola com etiqueta", unit: "un", buyUnit: "pacote c/ 100", factor: 100, cost: 70 }],
    items: [
      { name: "Camiseta básica algodão", price: 59.9, kind: "produto", category: "Camisetas", buy: 24, freight: 2.5, lines: [["sacola", 1]], description: "Algodão penteado, vários tamanhos e cores." },
      { name: "Calça jeans", price: 149.9, kind: "produto", category: "Calças", buy: 62, freight: 3.5, lines: [["sacola", 1]] },
      { name: "Vestido midi", price: 129.9, kind: "produto", category: "Vestidos", buy: 54, freight: 3, lines: [["sacola", 1]] },
      { name: "Boné", price: 49.9, kind: "produto", category: "Acessórios", buy: 17, freight: 1.5, lines: [["sacola", 1]] },
    ],
    fixed: FIX_COM, finance: fin(150, 0, 3.5, 4, 40), gauss: "lanchonete",
  },
  {
    id: "calcados", name: "Calçados", type: "produtos", tags: ["Numeração", "Estoque por par"],
    blurb: "Numeração de 34 a 44, margem por marca e custo do par já com frete.",
    categories: ["Tênis", "Sandálias", "Chinelos", "Botas"],
    supplies: [{ key: "caixa", name: "Caixa e sacola", unit: "un", buyUnit: "pacote c/ 50", factor: 50, cost: 85 }],
    items: [
      { name: "Tênis casual", price: 189.9, kind: "produto", category: "Tênis", buy: 92, freight: 4, lines: [["caixa", 1]] },
      { name: "Sandália rasteira", price: 69.9, kind: "produto", category: "Sandálias", buy: 26, freight: 2, lines: [["caixa", 1]] },
      { name: "Chinelo", price: 39.9, kind: "produto", category: "Chinelos", buy: 14, freight: 1, lines: [["caixa", 1]] },
    ],
    fixed: FIX_COM, finance: fin(120, 0, 3.5, 4, 40), gauss: "lanchonete",
  },
  {
    id: "cosmeticos", name: "Cosméticos e perfumaria", type: "produtos", tags: ["Revenda", "Comissão %"],
    blurb: "Revenda de marcas com comissão para quem indicou e kits de presente.",
    categories: ["Perfumes", "Maquiagem", "Cabelos", "Kits"],
    supplies: [{ key: "emb", name: "Embalagem de presente", unit: "un", buyUnit: "pacote c/ 20", factor: 20, cost: 36 }],
    items: [
      { name: "Perfume feminino 50 ml", price: 129.9, kind: "produto", category: "Perfumes", buy: 68, freight: 2, pct: 10 },
      { name: "Batom matte", price: 39.9, kind: "produto", category: "Maquiagem", buy: 16, freight: 1, pct: 10 },
      { name: "Kit presente", price: 99.9, kind: "produto", category: "Kits", buy: 44, freight: 1.5, lines: [["emb", 1]], pct: 10 },
    ],
    fixed: FIX_CASA, finance: fin(80, 0, 3.5, 4, 35),
  },
  {
    id: "eletronicos", name: "Celulares e acessórios", type: "produtos", tags: ["Garantia", "Código de barras"],
    blurb: "Capas, cabos, carregadores e películas com custo de importação e frete.",
    categories: ["Capas e películas", "Cabos e carregadores", "Fones", "Smartwatch"],
    supplies: [],
    items: [
      { name: "Capa para celular", price: 39.9, kind: "produto", category: "Capas e películas", buy: 9, freight: 1.2, other: 0.5 },
      { name: "Cabo USB-C 1 m", price: 29.9, kind: "produto", category: "Cabos e carregadores", buy: 8, freight: 0.8 },
      { name: "Fone Bluetooth", price: 89.9, kind: "produto", category: "Fones", buy: 34, freight: 2 },
    ],
    fixed: FIX_CASA, finance: fin(120, 0, 3.5, 4, 40),
  },
  {
    id: "papelaria", name: "Papelaria e presentes", type: "produtos", tags: ["Kits", "Sob encomenda"],
    blurb: "Itens de papelaria, personalizados e kits de festa com custo de material.",
    categories: ["Papelaria", "Personalizados", "Festa"],
    supplies: [{ key: "papel", name: "Papel fotográfico", unit: "folha", buyUnit: "pacote c/ 50", factor: 50, cost: 28 }],
    items: [
      { name: "Caderno personalizado", price: 34.9, kind: "produto", category: "Personalizados", buy: 12, labor: 4, lines: [["papel", 2]] },
      { name: "Caneca personalizada", price: 39.9, kind: "produto", category: "Personalizados", buy: 14, labor: 3 },
      { name: "Kit festa 20 convidados", price: 119.9, kind: "produto", category: "Festa", buy: 52, labor: 8 },
    ],
    fixed: FIX_CASA, finance: fin(100, 20, 3.5, 4, 40),
  },

  // ───────────── Alimentos e bebidas ─────────────
  {
    id: "hamburgueria", name: "Lanchonete e hamburgueria", type: "alimentos", tags: ["Receita", "Combos"],
    blurb: "Lanches com receita (a alface vem em cabeça e você usa folhas), combos com bebida e porção e adicionais.",
    categories: ["Lanches", "Porções", "Bebidas", "Combos"],
    supplies: [
      { key: "pao", name: "Pão brioche", unit: "un", buyUnit: "pacote c/ 8", factor: 8, cost: 12.8 },
      { key: "carne", name: "Carne bovina moída", unit: "g", buyUnit: "kg", factor: 1000, cost: 32 },
      { key: "queijo", name: "Queijo prato fatiado", unit: "fatia", buyUnit: "pacote c/ 40", factor: 40, cost: 22 },
      { key: "alface", name: "Alface", unit: "folha", buyUnit: "cabeça", factor: 20, cost: 3.6 },
      { key: "molho", name: "Molho da casa", unit: "ml", buyUnit: "litro", factor: 1000, cost: 12 },
      { key: "batata", name: "Batata congelada", unit: "g", buyUnit: "pacote 2 kg", factor: 2000, cost: 24 },
      { key: "refri", name: "Refrigerante lata", unit: "un", buyUnit: "fardo c/ 12", factor: 12, cost: 36 },
      { key: "emb", name: "Embalagem de lanche", unit: "un", buyUnit: "pacote c/ 100", factor: 100, cost: 60 },
    ],
    items: [
      { name: "Hambúrguer artesanal", price: 29.9, kind: "preparado", category: "Lanches", labor: 1.5, lines: [["pao", 1], ["carne", 160], ["queijo", 2], ["alface", 2], ["molho", 30], ["emb", 1]], showRecipe: true },
      { name: "Batata frita", price: 18.9, kind: "preparado", category: "Porções", labor: 1, lines: [["batata", 200], ["emb", 1]] },
      { name: "Refrigerante lata", price: 6, kind: "produto", category: "Bebidas", lines: [["refri", 1]] },
      { name: "Combo clássico", price: 44.9, kind: "combo", category: "Combos", components: [["Hambúrguer artesanal", 1], ["Batata frita", 1], ["Refrigerante lata", 1]] },
    ],
    fixed: [...FIX_COM, { name: "Gás", kind: "valor", amount: 200 }, { name: "Taxa do app de entrega", kind: "percentual", amount: 8 }],
    finance: fin(900, 18, 3.5, 4, 35), gauss: "lanchonete",
  },
  {
    id: "confeitaria", name: "Confeitaria e doces", type: "alimentos", tags: ["Rende X fatias", "Encomenda"],
    blurb: "Bolo que rende 12 fatias, brigadeiro por unidade e caixas de presente, com custo por fatia.",
    categories: ["Bolos", "Doces", "Kits e festas"],
    supplies: [
      { key: "farinha", name: "Farinha de trigo", unit: "g", buyUnit: "pacote 5 kg", factor: 5000, cost: 24 },
      { key: "acucar", name: "Açúcar", unit: "g", buyUnit: "pacote 5 kg", factor: 5000, cost: 22 },
      { key: "ovos", name: "Ovos", unit: "un", buyUnit: "cartela c/ 30", factor: 30, cost: 21 },
      { key: "leite", name: "Leite condensado", unit: "g", buyUnit: "lata 395 g", factor: 395, cost: 7.5 },
      { key: "choc", name: "Chocolate em pó", unit: "g", buyUnit: "pacote 1 kg", factor: 1000, cost: 28 },
      { key: "caixa", name: "Caixa para doces", unit: "un", buyUnit: "pacote c/ 25", factor: 25, cost: 45 },
    ],
    items: [
      { name: "Fatia de bolo de chocolate", price: 9.9, kind: "preparado", category: "Bolos", yield: 12, labor: 1, lines: [["farinha", 400], ["acucar", 300], ["ovos", 4], ["choc", 150], ["leite", 395]], showRecipe: true, description: "A receita rende 12 fatias; o custo de cada fatia sai dividido." },
      { name: "Bolo inteiro (12 fatias)", price: 89.9, kind: "combo", category: "Bolos", lines: [["caixa", 1]], components: [["Fatia de bolo de chocolate", 12]] },
      { name: "Brigadeiro gourmet", price: 3.5, kind: "preparado", category: "Doces", yield: 40, labor: 10, lines: [["leite", 1185], ["choc", 120]] },
      { name: "Caixa com 12 brigadeiros", price: 39.9, kind: "preparado", category: "Kits e festas", lines: [["caixa", 1]], components: [["Brigadeiro gourmet", 12]] },
    ],
    fixed: FIX_CASA, finance: fin(200, 25, 3.5, 4, 45),
  },
  {
    id: "bar", name: "Bar e drinks", type: "alimentos", tags: ["Dose em ml", "Bebida fixa"],
    blurb: "Vende garrafa, dose e drink montado: o fator converte litro em doses de 50 ml.",
    categories: ["Cervejas", "Doses", "Drinks", "Porções"],
    supplies: [
      { key: "vodka", name: "Vodka", unit: "ml", buyUnit: "garrafa 1 litro", factor: 1000, cost: 42 },
      { key: "gelo", name: "Gelo", unit: "g", buyUnit: "saco 5 kg", factor: 5000, cost: 12 },
      { key: "limao", name: "Limão", unit: "un", buyUnit: "kg (≈ 12 un)", factor: 12, cost: 8 },
      { key: "cerveja", name: "Cerveja long neck", unit: "un", buyUnit: "caixa c/ 24", factor: 24, cost: 120 },
      { key: "xarope", name: "Xarope de frutas", unit: "ml", buyUnit: "garrafa 1 litro", factor: 1000, cost: 18 },
    ],
    items: [
      { name: "Cerveja long neck", price: 12, kind: "produto", category: "Cervejas", lines: [["cerveja", 1]] },
      { name: "Dose de vodka", price: 14, kind: "preparado", category: "Doses", lines: [["vodka", 50], ["gelo", 60]] },
      { name: "Caipirinha de vodka", price: 22, kind: "preparado", category: "Drinks", labor: 1.5, lines: [["vodka", 80], ["limao", 1], ["gelo", 150], ["xarope", 15]], showRecipe: true },
    ],
    fixed: FIX_COM, finance: fin(1200, 18, 3.5, 4, 55),
  },
  {
    id: "marmitaria", name: "Marmitaria e açaí", type: "alimentos", tags: ["Por tamanho", "Adicionais"],
    blurb: "Marmitas por tamanho e açaí por copo, com adicionais cobrados à parte.",
    categories: ["Marmitas", "Açaí", "Adicionais", "Bebidas"],
    supplies: [
      { key: "arroz", name: "Arroz cozido", unit: "g", buyUnit: "pacote 5 kg (cru)", factor: 12000, cost: 28 },
      { key: "feijao", name: "Feijão cozido", unit: "g", buyUnit: "pacote 1 kg (cru)", factor: 2500, cost: 9 },
      { key: "frango", name: "Frango", unit: "g", buyUnit: "kg", factor: 1000, cost: 14 },
      { key: "acai", name: "Polpa de açaí", unit: "ml", buyUnit: "balde 10 litros", factor: 10000, cost: 95 },
      { key: "copo", name: "Copo ou marmitex", unit: "un", buyUnit: "pacote c/ 50", factor: 50, cost: 40 },
    ],
    items: [
      { name: "Marmita média", price: 24.9, kind: "preparado", category: "Marmitas", labor: 2.5, lines: [["arroz", 200], ["feijao", 120], ["frango", 150], ["copo", 1]] },
      { name: "Açaí 300 ml", price: 16.9, kind: "preparado", category: "Açaí", labor: 0.8, lines: [["acai", 300], ["copo", 1]] },
      { name: "Adicional de frango", price: 6, kind: "preparado", category: "Adicionais", lines: [["frango", 80]] },
    ],
    fixed: FIX_COM, finance: fin(700, 15, 3.5, 4, 40), gauss: "lanchonete",
  },
  {
    id: "pizzaria", name: "Pizzaria", type: "alimentos", tags: ["Por tamanho", "Meio a meio"],
    blurb: "Pizzas por tamanho com custo da massa e dos recheios.",
    categories: ["Pizzas", "Bebidas", "Combos"],
    supplies: [
      { key: "farinha", name: "Farinha de trigo", unit: "g", buyUnit: "pacote 5 kg", factor: 5000, cost: 24 },
      { key: "queijo", name: "Queijo muçarela", unit: "g", buyUnit: "kg", factor: 1000, cost: 36 },
      { key: "molho", name: "Molho de tomate", unit: "ml", buyUnit: "balde 4 litros", factor: 4000, cost: 26 },
      { key: "caixa", name: "Caixa de pizza", unit: "un", buyUnit: "pacote c/ 50", factor: 50, cost: 65 },
      { key: "refri", name: "Refrigerante 2 litros", unit: "un", buyUnit: "fardo c/ 6", factor: 6, cost: 39 },
    ],
    items: [
      { name: "Pizza muçarela grande", price: 49.9, kind: "preparado", category: "Pizzas", labor: 3.5, lines: [["farinha", 350], ["queijo", 300], ["molho", 90], ["caixa", 1]], showRecipe: true },
      { name: "Refrigerante 2 litros", price: 12, kind: "produto", category: "Bebidas", lines: [["refri", 1]] },
      { name: "Combo família", price: 59.9, kind: "combo", category: "Combos", components: [["Pizza muçarela grande", 1], ["Refrigerante 2 litros", 1]] },
    ],
    fixed: [...FIX_COM, { name: "Gás", kind: "valor", amount: 250 }], finance: fin(500, 18, 3.5, 4, 40), gauss: "lanchonete",
  },

  // ───────────── Serviços ─────────────
  {
    id: "barbearia", name: "Barbearia", type: "servicos", tags: ["Horário marcado", "Gilete por caixa"],
    blurb: "Cortes com foto e preço, gilete comprada em caixa com pacotes e porcentagem da cadeira.",
    categories: ["Cortes", "Barba", "Combos", "Produtos"],
    supplies: [
      { key: "gilete", name: "Gilete", unit: "un", buyUnit: "caixa (12 pacotes × 50)", factor: 600, cost: 252 },
      { key: "espuma", name: "Espuma de barbear", unit: "ml", buyUnit: "lata 400 ml", factor: 400, cost: 7 },
      { key: "toalha", name: "Toalha descartável", unit: "un", buyUnit: "pacote c/ 100", factor: 100, cost: 25 },
      { key: "talco", name: "Talco", unit: "g", buyUnit: "pote 500 g", factor: 500, cost: 12 },
    ],
    items: [
      { name: "Corte masculino", price: 40, kind: "servico", category: "Cortes", duration: 30, labor: 14, lines: [["gilete", 1], ["toalha", 1], ["talco", 5]] },
      { name: "Barba", price: 30, kind: "servico", category: "Barba", duration: 20, labor: 10, lines: [["gilete", 1], ["espuma", 15], ["toalha", 1]] },
      { name: "Corte + barba", price: 65, kind: "servico", category: "Combos", duration: 50, labor: 20, lines: [["gilete", 2], ["espuma", 20], ["toalha", 2], ["talco", 5]] },
    ],
    fixed: [...FIX_COM, { name: "Comissão da cadeira", kind: "percentual", amount: 10 }], finance: fin(300, 24, 3.5, 4, 45),
    booking: "whatsapp", gauss: "barbearia",
  },
  {
    id: "salao", name: "Salão de beleza e manicure", type: "servicos", tags: ["Horário marcado", "Comissão %"],
    blurb: "Tabela por serviço, produtos usados em cada cliente e comissão de quem atende.",
    categories: ["Cabelo", "Unhas", "Estética"],
    supplies: [
      { key: "tinta", name: "Tinta de cabelo", unit: "g", buyUnit: "tubo 60 g", factor: 60, cost: 22 },
      { key: "esmalte", name: "Esmalte", unit: "ml", buyUnit: "frasco 9 ml", factor: 9, cost: 6.5 },
      { key: "luva", name: "Luvas descartáveis", unit: "un", buyUnit: "caixa c/ 100", factor: 100, cost: 32 },
      { key: "algodao", name: "Algodão", unit: "g", buyUnit: "pacote 500 g", factor: 500, cost: 18 },
    ],
    items: [
      { name: "Corte feminino", price: 70, kind: "servico", category: "Cabelo", duration: 60, labor: 25, lines: [["luva", 2]], priceFrom: true },
      { name: "Coloração", price: 130, kind: "servico", category: "Cabelo", duration: 120, labor: 45, lines: [["tinta", 60], ["luva", 2]], priceFrom: true },
      { name: "Manicure", price: 35, kind: "servico", category: "Unhas", duration: 45, labor: 14, lines: [["esmalte", 1], ["algodao", 5]] },
    ],
    fixed: [...FIX_COM, { name: "Comissão das profissionais", kind: "percentual", amount: 30 }], finance: fin(250, 28, 3.5, 4, 40),
    booking: "whatsapp", gauss: "salao",
  },
  {
    id: "oficina", name: "Oficina e assistência técnica", type: "servicos", tags: ["Só anúncio", "Peças"],
    blurb: "Serviços com valor “a partir de”, peças usadas e mão de obra por hora.",
    categories: ["Revisão", "Freios e suspensão", "Elétrica"],
    supplies: [
      { key: "oleo", name: "Óleo de motor", unit: "ml", buyUnit: "galão 4 litros", factor: 4000, cost: 120 },
      { key: "filtro", name: "Filtro de óleo", unit: "un", buyUnit: "unidade", factor: 1, cost: 28 },
      { key: "pastilha", name: "Pastilha de freio", unit: "jogo", buyUnit: "jogo", factor: 1, cost: 85 },
    ],
    items: [
      { name: "Troca de óleo e filtro", price: 220, kind: "servico", category: "Revisão", duration: 40, labor: 40, lines: [["oleo", 3500], ["filtro", 1]], priceFrom: true },
      { name: "Troca de pastilhas de freio", price: 260, kind: "servico", category: "Freios e suspensão", duration: 60, labor: 60, lines: [["pastilha", 1]], priceFrom: true },
      { name: "Diagnóstico e orçamento", price: 80, kind: "servico", category: "Elétrica", duration: 30, labor: 30, priceFrom: true },
    ],
    fixed: [...FIX_COM, { name: "Ferramentas e manutenção", kind: "valor", amount: 250 }], finance: fin(120, 45, 3.5, 4, 40),
    booking: "anunciar", gauss: "oficina",
  },
  {
    id: "petshop", name: "Banho e tosa, pet shop", type: "servicos", tags: ["Lembrete", "Por porte"],
    blurb: "Banho e tosa por porte, produtos usados e lembrete automático do retorno.",
    categories: ["Banho", "Tosa", "Produtos"],
    supplies: [
      { key: "shampoo", name: "Shampoo pet", unit: "ml", buyUnit: "galão 5 litros", factor: 5000, cost: 95 },
      { key: "toalha", name: "Toalha descartável", unit: "un", buyUnit: "pacote c/ 100", factor: 100, cost: 25 },
    ],
    items: [
      { name: "Banho pequeno porte", price: 50, kind: "servico", category: "Banho", duration: 45, labor: 18, lines: [["shampoo", 80], ["toalha", 1]] },
      { name: "Banho e tosa médio porte", price: 90, kind: "servico", category: "Tosa", duration: 90, labor: 35, lines: [["shampoo", 150], ["toalha", 2]] },
    ],
    fixed: FIX_COM, finance: fin(160, 24, 3.5, 4, 40), booking: "whatsapp", gauss: "petshop",
  },
  {
    id: "clinica", name: "Clínica e consultório", type: "servicos", tags: ["Horário marcado", "Retorno"],
    blurb: "Consultas e procedimentos com duração, material descartável e lembrete para reduzir faltas.",
    categories: ["Consultas", "Procedimentos"],
    supplies: [
      { key: "luva", name: "Luvas descartáveis", unit: "un", buyUnit: "caixa c/ 100", factor: 100, cost: 32 },
      { key: "papel", name: "Lençol descartável", unit: "un", buyUnit: "rolo c/ 50", factor: 50, cost: 38 },
    ],
    items: [
      { name: "Consulta", price: 180, kind: "servico", category: "Consultas", duration: 40, labor: 60, lines: [["luva", 2], ["papel", 1]] },
      { name: "Retorno", price: 0, kind: "servico", category: "Consultas", duration: 20, labor: 30, lines: [["luva", 2]], description: "Retorno em até 30 dias." },
    ],
    fixed: [...FIX_COM, { name: "Secretária", kind: "valor", amount: 1800 }], finance: fin(120, 90, 3.5, 6, 40), booking: "whatsapp", gauss: "clinica",
  },
  {
    id: "lavajato", name: "Lava-jato e estética automotiva", type: "servicos", tags: ["Por tamanho", "Produtos"],
    blurb: "Lavagem por tamanho do carro, produtos em litros e mão de obra por hora.",
    categories: ["Lavagem", "Polimento", "Higienização"],
    supplies: [
      { key: "shampoo", name: "Shampoo automotivo", unit: "ml", buyUnit: "galão 5 litros", factor: 5000, cost: 60 },
      { key: "cera", name: "Cera", unit: "g", buyUnit: "pote 500 g", factor: 500, cost: 48 },
      { key: "agua", name: "Água", unit: "litro", buyUnit: "m³ (1.000 litros)", factor: 1000, cost: 12 },
    ],
    items: [
      { name: "Lavagem simples", price: 50, kind: "servico", category: "Lavagem", duration: 40, labor: 15, lines: [["shampoo", 60], ["agua", 80]] },
      { name: "Lavagem completa com cera", price: 90, kind: "servico", category: "Polimento", duration: 90, labor: 30, lines: [["shampoo", 80], ["cera", 40], ["agua", 100]] },
    ],
    fixed: FIX_COM, finance: fin(160, 20, 3.5, 4, 40), booking: "whatsapp",
  },
];

export const TYPE_INFO: Record<BizType, { name: string; blurb: string }> = {
  produtos: { name: "Produtos físicos", blurb: "Você compra para revender e soma frete e embalagem ao custo." },
  alimentos: { name: "Alimentos e bebidas", blurb: "Receita com fator de conversão, combos e bebidas avulsas ou em dose." },
  servicos: { name: "Serviços", blurb: "Mão de obra, materiais por atendimento e horário marcado ou só tabela de preços." },
};

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);
