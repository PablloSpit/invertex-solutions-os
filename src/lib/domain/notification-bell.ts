/**
 * Sino de notificações do topo (Pabllo 22/12/2026): lote pronto para
 * aprovar, lead que respondeu e follow-up vencido. Só fato registrado no
 * sistema; sem dado, nenhum aviso inventado. Sem créditos.
 */

export type BellKind = "lote_pronto" | "lead_respondeu" | "followup_vencido" | "lead_quente_parado" | "estoque_nfc";

export interface BellNotification {
  id: string;
  kind: BellKind;
  title: string;
  detail: string;
  href: string;
  count: number;
}

export interface BellInput {
  /** Leads aguardando aprovação, agrupados por lote. */
  pendingByBatch: { batchId: string; count: number }[];
  repliedLeads: { id: string; companyName: string; status: string }[];
  overdueFollowUps: { id: string; companyName: string }[];
  hotStaleLeads?: { id: string; companyName: string; days: number }[];
  lowStockNfc?: { id: string; name: string; available: number; minStock: number }[];
}

export function buildBellNotifications(input: BellInput): BellNotification[] {
  const items: BellNotification[] = [];
  const pendingTotal = input.pendingByBatch.reduce((sum, b) => sum + b.count, 0);
  if (pendingTotal > 0) {
    items.push({
      id: `lote:${input.pendingByBatch.map((b) => `${b.batchId}:${b.count}`).join(",")}`,
      kind: "lote_pronto",
      title: "Lote pronto para aprovar",
      detail: `${pendingTotal} lead(s) aguardando sua aprovação no Buscar.`,
      href: "/buscar",
      count: pendingTotal,
    });
  }
  for (const lead of input.repliedLeads.slice(0, 10)) {
    items.push({
      id: `respondeu:${lead.id}:${lead.status}`,
      kind: "lead_respondeu",
      title: lead.status === "interessado"
        ? `${lead.companyName} demonstrou interesse`
        : `${lead.companyName} respondeu`,
      detail: "Abra a ficha e continue a conversa.",
      href: "/leads",
      count: 1,
    });
  }
  for (const lead of input.overdueFollowUps.slice(0, 10)) {
    items.push({
      id: `followup:${lead.id}`,
      kind: "followup_vencido",
      title: `Follow-up vencido: ${lead.companyName}`,
      detail: "Passaram 2 dias do envio sem retorno registrado.",
      href: `/leads?lead=${lead.id}&acao=resposta`,
      count: 1,
    });
  }
  for (const lead of input.hotStaleLeads ?? []) {
    items.push({
      id: `quente:${lead.id}`,
      kind: "lead_quente_parado",
      title: "Lead quente parado",
      detail: `${lead.companyName} interessado e sem contato há ${lead.days} dia(s).`,
      href: `/leads?lead=${lead.id}&acao=ficha`, count: 1,
    });
  }
  for (const product of input.lowStockNfc ?? []) {
    items.push({
      id: `estoque:${product.id}:${product.available}`,
      kind: "estoque_nfc",
      title: "Repor estoque NFC",
      detail: `${product.name}: ${product.available} disponível(is), mínimo ${product.minStock}.`,
      href: "/estoque", count: 1,
    });
  }
  return items;
}

/** Assinatura dos avisos atuais, para o badge só voltar com aviso novo. */
export function bellSignature(items: BellNotification[]): string {
  return items.map((item) => item.id).sort().join("|");
}
