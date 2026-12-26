/**
 * Fábrica de mini apps do Studio (25/12/2026).
 *
 * Catálogo de modelos por nicho: cada modelo define os campos do
 * formulário público (/app/<slug>) e como o registro salvo é resumido
 * no Studio. O mini app nasce de nicho + descrição, fica publicável no
 * próprio sistema e os registros enviados pelo público ficam salvos
 * para gestão interna (nunca listados publicamente: fiado, ganhos e
 * agenda são dados do comércio, não vitrine).
 *
 * Sem dado inventado: modelo é estrutura, registro só existe quando
 * alguém envia de verdade.
 */

export type MiniAppFieldType =
  | "texto" | "telefone" | "email" | "numero" | "dinheiro"
  | "data" | "hora" | "selecao" | "texto_longo" | "sim_nao";

export interface MiniAppField {
  key: string;
  label: string;
  type: MiniAppFieldType;
  required?: boolean;
  options?: string[];
  placeholder?: string;
  help?: string;
}

export interface MiniAppTemplate {
  key: string;
  name: string;
  /** Nichos onde o modelo faz sentido (sugestão, não trava). */
  niches: string[];
  description: string;
  /** O que o público faz na página do mini app. */
  publicAction: string;
  submitLabel: string;
  successMessage: string;
  fields: MiniAppField[];
  /** Campo usado como título do registro no Studio. */
  titleField: string;
  /** Campo monetário somado no resumo (opcional). */
  amountField?: string;
}

const contato: MiniAppField[] = [
  { key: "nome", label: "Seu nome", type: "texto", required: true, placeholder: "Nome completo" },
  { key: "telefone", label: "WhatsApp", type: "telefone", required: true, placeholder: "(12) 99999-0000" },
];

export const MINI_APP_TEMPLATES: MiniAppTemplate[] = [
  {
    key: "agenda",
    name: "Agenda de horários",
    niches: ["manicure", "barbearia", "salão de beleza", "clínica", "estética", "pet shop"],
    description: "Cliente pede horário pelo link; o comércio confirma pelo WhatsApp.",
    publicAction: "Pedir um horário",
    submitLabel: "Pedir horário",
    successMessage: "Pedido recebido. O comércio confirma pelo WhatsApp.",
    titleField: "nome",
    fields: [
      ...contato,
      { key: "servico", label: "Serviço", type: "texto", required: true, placeholder: "Ex.: corte + barba" },
      { key: "data", label: "Data preferida", type: "data", required: true },
      { key: "hora", label: "Hora preferida", type: "hora" },
      { key: "observacao", label: "Observação", type: "texto_longo" },
    ],
  },
  {
    key: "controle_fiado",
    name: "Controle de fiado",
    niches: ["mercadinho", "mercearia", "padaria", "bar", "loja de bairro"],
    description: "Registro de compra fiada e pagamento, com saldo por cliente no Studio.",
    publicAction: "Registrar lançamento",
    submitLabel: "Registrar",
    successMessage: "Lançamento registrado.",
    titleField: "cliente",
    amountField: "valor",
    fields: [
      { key: "cliente", label: "Cliente", type: "texto", required: true },
      { key: "tipo", label: "Tipo", type: "selecao", required: true, options: ["Compra fiada", "Pagamento"] },
      { key: "valor", label: "Valor (R$)", type: "dinheiro", required: true, placeholder: "0,00" },
      { key: "descricao", label: "O que foi", type: "texto", placeholder: "Ex.: arroz, feijão e leite" },
      { key: "data", label: "Data", type: "data" },
    ],
  },
  {
    key: "orcamento",
    name: "Pedido de orçamento",
    niches: ["pedreiro", "assistência técnica", "oficina", "marcenaria", "eletricista", "gráfica"],
    description: "Cliente descreve o serviço e recebe o orçamento pelo WhatsApp.",
    publicAction: "Pedir orçamento",
    submitLabel: "Pedir orçamento",
    successMessage: "Pedido recebido. O orçamento chega pelo WhatsApp.",
    titleField: "nome",
    fields: [
      ...contato,
      { key: "servico", label: "O que você precisa?", type: "texto_longo", required: true, placeholder: "Descreva o serviço com o máximo de detalhe" },
      { key: "cidade", label: "Cidade / bairro", type: "texto" },
      { key: "prazo", label: "Prazo desejado", type: "selecao", options: ["Urgente", "Esta semana", "Este mês", "Sem pressa"] },
      { key: "valor_estimado", label: "Valor estimado (R$, opcional)", type: "dinheiro" },
    ],
    amountField: "valor_estimado",
  },
  {
    key: "calculadora_preco",
    name: "Calculadora de preço",
    niches: ["confeitaria", "marmitas", "artesanato", "costura", "gráfica"],
    description: "Cliente monta o pedido, vê a estimativa e envia para fechar.",
    publicAction: "Calcular e pedir",
    submitLabel: "Enviar pedido",
    successMessage: "Pedido recebido com a estimativa. O valor final é confirmado pelo WhatsApp.",
    titleField: "nome",
    amountField: "estimativa",
    fields: [
      ...contato,
      { key: "item", label: "O que você quer?", type: "texto", required: true, placeholder: "Ex.: bolo de chocolate 2kg" },
      { key: "quantidade", label: "Quantidade", type: "numero", required: true, placeholder: "1" },
      { key: "estimativa", label: "Estimativa (R$)", type: "dinheiro", help: "Valor aproximado; o comércio confirma o final." },
      { key: "data_entrega", label: "Data de entrega", type: "data" },
      { key: "observacao", label: "Detalhes", type: "texto_longo" },
    ],
  },
  {
    key: "cardapio_lista",
    name: "Cardápio e lista de pedidos",
    niches: ["restaurante", "lanchonete", "marmitas", "pizzaria", "açaí"],
    description: "Cliente monta a lista do pedido e envia; o comércio confirma e entrega.",
    publicAction: "Montar pedido",
    submitLabel: "Enviar pedido",
    successMessage: "Pedido recebido. Confirmação pelo WhatsApp.",
    titleField: "nome",
    fields: [
      ...contato,
      { key: "pedido", label: "Seu pedido", type: "texto_longo", required: true, placeholder: "Um item por linha" },
      { key: "entrega", label: "Entrega ou retirada?", type: "selecao", required: true, options: ["Entrega", "Retirada no local"] },
      { key: "endereco", label: "Endereço (se entrega)", type: "texto" },
      { key: "pagamento", label: "Forma de pagamento", type: "selecao", options: ["Pix", "Cartão", "Dinheiro"] },
    ],
  },
  {
    key: "controle_ganhos",
    name: "Controle de ganhos",
    niches: ["motorista de aplicativo", "entregador", "autônomo", "vendedor"],
    description: "Lançamento diário de ganhos e gastos, com total no Studio.",
    publicAction: "Lançar o dia",
    submitLabel: "Lançar",
    successMessage: "Lançamento salvo.",
    titleField: "descricao",
    amountField: "valor",
    fields: [
      { key: "descricao", label: "Descrição", type: "texto", required: true, placeholder: "Ex.: corridas do dia" },
      { key: "tipo", label: "Tipo", type: "selecao", required: true, options: ["Ganho", "Gasto"] },
      { key: "valor", label: "Valor (R$)", type: "dinheiro", required: true, placeholder: "0,00" },
      { key: "data", label: "Data", type: "data" },
    ],
  },
  {
    key: "checklist",
    name: "Checklist / lista de tarefas",
    niches: ["eventos", "obras", "mudanças", "festas", "organização"],
    description: "Lista enviada pelo cliente para o comércio executar item a item.",
    publicAction: "Enviar checklist",
    submitLabel: "Enviar lista",
    successMessage: "Lista recebida.",
    titleField: "nome",
    fields: [
      ...contato,
      { key: "itens", label: "Itens da lista", type: "texto_longo", required: true, placeholder: "Um item por linha" },
      { key: "data", label: "Data limite", type: "data" },
      { key: "observacao", label: "Observação", type: "texto_longo" },
    ],
  },
  {
    key: "cadastro_clientes",
    name: "Cadastro de clientes",
    niches: ["loja", "academia", "escola", "clínica", "pet shop", "serviços"],
    description: "Ficha simples de cadastro que cai direto no Studio do comércio.",
    publicAction: "Fazer cadastro",
    submitLabel: "Cadastrar",
    successMessage: "Cadastro recebido.",
    titleField: "nome",
    fields: [
      ...contato,
      { key: "email", label: "E-mail", type: "email" },
      { key: "interesse", label: "O que você procura?", type: "texto", placeholder: "Ex.: plano mensal" },
      { key: "observacao", label: "Observação", type: "texto_longo" },
    ],
  },
];

export function miniAppTemplate(key: string): MiniAppTemplate | null {
  return MINI_APP_TEMPLATES.find((t) => t.key === key) ?? null;
}

/** Modelos sugeridos para um nicho (comparação sem acento/caixa). */
export function templatesForNiche(niche: string): MiniAppTemplate[] {
  const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const target = norm(niche.trim());
  if (!target) return MINI_APP_TEMPLATES;
  const match = MINI_APP_TEMPLATES.filter((t) =>
    t.niches.some((n) => norm(n).includes(target) || target.includes(norm(n))));
  return match.length ? match : MINI_APP_TEMPLATES;
}

export function miniAppSlug(businessName: string, templateKey: string): string {
  const base = businessName.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 48) || "comercio";
  const suffix = templateKey.replace(/_/g, "-");
  return base.endsWith(suffix) ? base : `${base}-${suffix}`;
}

export function miniAppPath(slug: string): string {
  return `/app/${slug}`;
}

export type MiniAppStatus = "ativo" | "inativo";
export const MINI_APP_STATUS_LABELS: Record<MiniAppStatus, string> = {
  ativo: "Ativo",
  inativo: "Desativado",
};

export interface MiniAppEntryInput {
  [key: string]: unknown;
}

export type EntryValidation =
  | { ok: true; data: Record<string, string | number | boolean>; title: string; amount: number | null }
  | { ok: false; error: string };

function parseMoney(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/[R$\s]/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Valida um registro público contra o esquema do modelo. Campo fora do
 * esquema é descartado (nunca salva lixo), obrigatório vazio recusa e
 * valor monetário/numérico é normalizado para número.
 */
export function validateMiniAppEntry(
  template: MiniAppTemplate, input: MiniAppEntryInput,
): EntryValidation {
  const data: Record<string, string | number | boolean> = {};
  for (const field of template.fields) {
    const raw = input[field.key];
    const empty = raw === undefined || raw === null
      || (typeof raw === "string" && !raw.trim());
    if (empty) {
      if (field.required) return { ok: false, error: `Preencha: ${field.label}.` };
      continue;
    }
    if (field.type === "dinheiro" || field.type === "numero") {
      const parsed = parseMoney(raw);
      if (parsed === null || parsed < 0) {
        return { ok: false, error: `Valor inválido em: ${field.label}.` };
      }
      data[field.key] = Math.round(parsed * 100) / 100;
      continue;
    }
    if (field.type === "sim_nao") {
      data[field.key] = raw === true || raw === "sim" || raw === "true";
      continue;
    }
    const text = String(raw).trim().slice(0, field.type === "texto_longo" ? 2000 : 300);
    if (field.type === "selecao" && field.options
      && !field.options.includes(text)) {
      return { ok: false, error: `Opção inválida em: ${field.label}.` };
    }
    if (field.type === "telefone" && text.replace(/\D/g, "").length < 10) {
      return { ok: false, error: "WhatsApp inválido: informe DDD + número." };
    }
    if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
      return { ok: false, error: "E-mail inválido." };
    }
    if (field.type === "data" && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      return { ok: false, error: `Data inválida em: ${field.label}.` };
    }
    if (field.type === "hora" && !/^\d{2}:\d{2}$/.test(text)) {
      return { ok: false, error: `Hora inválida em: ${field.label}.` };
    }
    data[field.key] = text;
  }
  const title = String(data[template.titleField] ?? "").trim()
    || template.name;
  const amountRaw = template.amountField ? data[template.amountField] : undefined;
  const amount = typeof amountRaw === "number" ? amountRaw : null;
  return { ok: true, data, title: title.slice(0, 160), amount };
}

/** Resumo honesto dos registros de um mini app (só do que foi salvo). */
export function summarizeEntries(
  entries: { amount: number | null; status: string }[],
): { total: number; pendentes: number; soma: number } {
  return {
    total: entries.length,
    pendentes: entries.filter((e) => e.status === "novo").length,
    soma: Math.round(entries.reduce((acc, e) => acc + (e.amount ?? 0), 0) * 100) / 100,
  };
}
