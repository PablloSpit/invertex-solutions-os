import type { PermissionModule } from "./permissions.ts";

/** Salas da cidade, na ordem da tela (mesmos nomes de public/cidade-3d/simul.js). */
export const CITY_ROOMS = [
  "Coordenação", "Prospecção", "Atendimento", "Comercial", "Criação",
  "Financeiro", "Suporte",
] as const;
export type CityRoom = (typeof CITY_ROOMS)[number];

export type CityCount = {
  key: string; room: CityRoom; module: PermissionModule;
  label: string; href: string;
  /** Texto na lista de pendências; ausente = não é decisão de ninguém. */
  pending?: string;
};

/** O que cada sala mostra. O primeiro número da sala é o destaque dela. */
export const CITY_COUNTS: CityCount[] = [
  { key: "tarefasAbertas", room: "Coordenação", module: "tarefas", label: "Tarefas abertas", href: "/tarefas" },
  { key: "tarefasAtrasadas", room: "Coordenação", module: "tarefas", label: "Tarefas atrasadas", href: "/tarefas", pending: "Tarefas atrasadas" },
  { key: "leadsContatar", room: "Prospecção", module: "leads", label: "Leads para contatar", href: "/leads" },
  { key: "leadsAprovar", room: "Prospecção", module: "leads", label: "Leads esperando aprovação", href: "/leads", pending: "Leads esperando aprovação" },
  { key: "retornos", room: "Prospecção", module: "leads", label: "Retornos vencidos", href: "/hoje", pending: "Retornos vencidos" },
  { key: "conversas", room: "Atendimento", module: "atendimento", label: "Conversas abertas no seu número", href: "/whatsapp-auto" },
  { key: "conversasEsperando", room: "Atendimento", module: "atendimento", label: "Esperando você responder", href: "/whatsapp-auto", pending: "Conversas esperando você" },
  { key: "respostasAprovar", room: "Atendimento", module: "atendimento", label: "Respostas para aprovar", href: "/whatsapp-auto", pending: "Respostas do WhatsApp para aprovar" },
  { key: "negociando", room: "Comercial", module: "leads", label: "Em negociação", href: "/leads" },
  { key: "propostas", room: "Comercial", module: "propostas", label: "Propostas enviadas", href: "/propostas" },
  { key: "contratos", room: "Comercial", module: "contratos", label: "Contratos para fechar", href: "/contratos" },
  { key: "projetosProducao", room: "Criação", module: "projetos", label: "Projetos em produção", href: "/projetos" },
  { key: "projetosFila", room: "Criação", module: "projetos", label: "Aguardando criação", href: "/projetos" },
  { key: "projetosRevisao", room: "Criação", module: "projetos", label: "Em revisão", href: "/projetos" },
  { key: "makersClientes", room: "Criação", module: "marketing", label: "Clientes Social Media / Makers ativos", href: "/social-media-hub" },
  { key: "makersAprovar", room: "Criação", module: "marketing", label: "Conteúdos aguardando aprovação", href: "/social-media-hub", pending: "Conteúdos aguardando aprovação" },
  { key: "makersAgendados", room: "Criação", module: "marketing", label: "Conteúdos agendados", href: "/social-media-hub" },
  { key: "makersCaptacao", room: "Prospecção", module: "marketing", label: "Interessados novos no Makers", href: "/social-media-hub", pending: "Interessados novos no Makers" },
  { key: "cobrancas", room: "Financeiro", module: "financeiro", label: "Mensalidades vencidas", href: "/cobrancas", pending: "Mensalidades vencidas" },
  { key: "pagamentosAtrasados", room: "Financeiro", module: "financeiro", label: "Pagamentos atrasados", href: "/financeiro", pending: "Pagamentos atrasados" },
  { key: "pagamentosPrevistos", room: "Financeiro", module: "financeiro", label: "Pagamentos previstos", href: "/financeiro" },
  { key: "chamados", room: "Suporte", module: "atendimento", label: "Chamados abertos", href: "/atendimento", pending: "Chamados abertos" },
  { key: "chamadosCliente", room: "Suporte", module: "atendimento", label: "Esperando o cliente", href: "/atendimento" },
];

export type CityItem = { titulo: string; detalhe: string; href: string };

/**
 * Monta a resposta da cidade. Sala sem permissão some; número que falhou
 * vai como null ("Indisponível" na tela), nunca como zero.
 */
export function buildCityView(
  counts: Record<string, number | null>,
  allowed: ReadonlySet<PermissionModule>,
  items: Partial<Record<CityRoom, CityItem[]>>,
) {
  const visible = CITY_COUNTS.filter((count) => allowed.has(count.module));
  const value = (key: string) => counts[key] ?? null;
  return {
    salas: CITY_ROOMS.map((room) => ({
      sala: room,
      numeros: visible.filter((count) => count.room === room)
        .map((count) => ({ rotulo: count.label, valor: value(count.key), href: count.href })),
      itens: items[room] ?? [],
    })).filter((room) => room.numeros.length > 0),
    decidir: visible.filter((count) => count.pending && (value(count.key) ?? 0) > 0)
      .map((count) => ({
        rotulo: count.pending as string, valor: value(count.key) as number, href: count.href,
      })),
  };
}

export type CityRevenueRow = {
  amount: number | string | null; net_amount: number | string | null;
  currency: string | null; seller: string | null;
};
/** Faturamento do dia da empresa: Pablo + Matheus, sem converter moeda. */
export function buildCityRevenue(rows: CityRevenueRow[]) {
  const moedas: Record<string, { empresa: number; pablo: number; matheus: number; semVendedor: number }> = {};
  for (const row of rows) {
    const moeda = (row.currency || "BRL").toUpperCase();
    const valor = Number(row.net_amount ?? row.amount ?? 0);
    if (!Number.isFinite(valor)) continue;
    const bucket = moedas[moeda] ??= { empresa: 0, pablo: 0, matheus: 0, semVendedor: 0 };
    bucket.empresa += valor;
    if (/math?eus/i.test(row.seller ?? "")) bucket.matheus += valor;
    else if (/pabl+o/i.test(row.seller ?? "")) bucket.pablo += valor;
    else bucket.semVendedor += valor;
  }
  if (!moedas.BRL) moedas.BRL = { empresa: 0, pablo: 0, matheus: 0, semVendedor: 0 };
  return { moedas };
}
export type CitySetup = { whatsapp: boolean; ia: boolean; agentes: boolean };
/** Primeira abertura guiada: o que falta para a City IA do sócio abrir pronta. */
export function buildCitySetup(setup: CitySetup) {
  const faltas = [
    ...(!setup.whatsapp ? [{ chave: "whatsapp", rotulo: "Conectar seu WhatsApp", href: "/whatsapp-auto" }] : []),
    ...(!setup.ia ? [{ chave: "ia", rotulo: "Configurar uma IA no AI Hub", href: "/invertex-ai-hub" }] : []),
    ...(!setup.agentes ? [{ chave: "agentes", rotulo: "Configurar seus agentes na City IA", href: "/ai-city" }] : []),
  ];
  return { completa: faltas.length === 0, faltas };
}

export type CitySummary = { faturamento: ReturnType<typeof buildCityRevenue>; clientes: number | null; performance: number | null };
/** Performance real: tarefas concluídas no período ÷ (concluídas + abertas vencidas no período). Sem base, null. */
export function buildCityPerformance(concluidas: number | null, abertasVencidas: number | null) {
  if (concluidas === null || abertasVencidas === null) return null;
  const base = concluidas + abertasVencidas;
  return base ? Math.round((concluidas / base) * 100) : null;
}
