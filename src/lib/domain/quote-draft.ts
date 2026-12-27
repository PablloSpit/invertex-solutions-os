/**
 * Rascunho do orçamento montado na tela. Puro e testável: valida o que a
 * pessoa preencheu e monta o corpo da ação `calcular_orcamento`. O preço
 * vem sempre do catálogo, no servidor; a tela só mostra uma prévia.
 */
export interface QuoteDraftItem {
  serviceId: string;
  quantity: string;
}

export interface QuoteDraft {
  clientId: string;
  contractId: string;
  items: QuoteDraftItem[];
  discountPercent: string;
  validUntil: string;
  deadline: string;
  conditions: string;
}

export interface QuoteService {
  id: string;
  name: string;
  recurring: boolean;
  /** Centavos; null = preço ainda não cadastrado. */
  priceCents: number | null;
}

export const emptyQuoteDraft = (): QuoteDraft => ({
  clientId: "", contractId: "", items: [{ serviceId: "", quantity: "1" }],
  discountPercent: "", validUntil: "", deadline: "", conditions: "",
});

/** Aceita vírgula ou ponto decimal; texto inválido vira null. */
export function parseDecimal(value: string): number | null {
  const clean = value.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  return Number(clean);
}

const RECURRING_MODELS = ["recorrente", "renovacao"];

/** Junta catálogo e preço vigente (o de `valid_from` mais recente). */
export function quoteServices(
  catalog: Record<string, unknown>[], prices: Record<string, unknown>[],
): QuoteService[] {
  const current = new Map<string, Record<string, unknown>>();
  for (const price of prices) {
    const key = String(price.service_id);
    const known = current.get(key);
    if (!known || String(price.valid_from ?? "") > String(known.valid_from ?? "")) {
      current.set(key, price);
    }
  }
  return catalog.filter((service) => service.active !== false).map((service) => {
    const price = current.get(String(service.id))?.price_cents;
    return {
      id: String(service.id),
      name: String(service.name ?? "Serviço"),
      recurring: RECURRING_MODELS.includes(String(service.billing_model)),
      priceCents: typeof price === "number" ? price : null,
    };
  });
}

/** Soma dos itens, antes do desconto e das regras aplicadas ao salvar. */
export function quoteDraftSubtotal(
  items: QuoteDraftItem[], services: QuoteService[],
): { oneTimeCents: number; recurringCents: number } {
  const total = { oneTimeCents: 0, recurringCents: 0 };
  for (const item of items) {
    const service = services.find((s) => s.id === item.serviceId);
    const quantity = parseDecimal(item.quantity);
    if (!service || service.priceCents === null || !quantity) continue;
    const value = Math.round(service.priceCents * quantity);
    if (service.recurring) total.recurringCents += value;
    else total.oneTimeCents += value;
  }
  return total;
}

export function quoteDraftToBody(
  draft: QuoteDraft, services: QuoteService[],
): { ok: true; body: Record<string, unknown> } | { ok: false; error: string } {
  if (!draft.clientId) return { ok: false, error: "Escolha o cliente." };
  const itens: Record<string, unknown>[] = [];
  for (const item of draft.items) {
    const service = services.find((s) => s.id === item.serviceId);
    if (!service) return { ok: false, error: "Escolha o serviço de cada item." };
    if (service.priceCents === null) {
      return { ok: false, error: `${service.name} está sem preço. Um sócio precisa cadastrar o preço primeiro.` };
    }
    const quantity = parseDecimal(item.quantity);
    if (!quantity) return { ok: false, error: `Informe a quantidade de ${service.name}.` };
    itens.push({ service_id: service.id, quantity, recurring: service.recurring });
  }
  if (!itens.length) return { ok: false, error: "Adicione pelo menos um serviço." };
  let discount: number | null = null;
  if (draft.discountPercent.trim()) {
    discount = parseDecimal(draft.discountPercent);
    if (discount === null || discount > 100) {
      return { ok: false, error: "O desconto deve ficar entre 0 e 100%." };
    }
  }
  return {
    ok: true,
    body: {
      action: "calcular_orcamento", client_id: draft.clientId, itens,
      ...(draft.contractId ? { contract_id: draft.contractId } : {}),
      ...(discount ? { discount_percent: discount } : {}),
      ...(draft.validUntil ? { valid_until: draft.validUntil } : {}),
      ...(draft.deadline.trim() ? { deadline: draft.deadline.trim() } : {}),
      ...(draft.conditions.trim() ? { conditions: draft.conditions.trim() } : {}),
    },
  };
}

const QUOTE_STATE_LABELS: Record<string, string> = {
  rascunho: "Rascunho", aguardando_revisao_interna: "Aguardando sócio",
  emitido: "Emitido", enviado: "Enviado", aprovado: "Aprovado",
  recusado: "Recusado", expirado: "Expirado", substituido: "Substituído",
  cancelado: "Cancelado",
};

export const quoteStateLabel = (state: unknown): string =>
  QUOTE_STATE_LABELS[String(state)] ?? "—";
