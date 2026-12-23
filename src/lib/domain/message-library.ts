/**
 * Biblioteca de mensagens por nicho, reutilizável: modelos curtos com
 * variáveis {empresa}, {cidade}, {nicho} e {assinatura}. Personaliza só
 * com dado real do lead; variável sem dado some da frase sem inventar.
 * Assinatura só com o nome de quem chama. Envio sempre manual.
 */

export interface MessageTemplate {
  id: string;
  niche: string;
  title: string;
  text: string;
  custom?: boolean;
}

const T = (niche: string, title: string, text: string): MessageTemplate => ({
  id: `${niche}-${title}`.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-"),
  niche, title, text,
});

export const MESSAGE_LIBRARY: MessageTemplate[] = [
  T("assistência técnica", "Sem site, orçamento no WhatsApp",
    "Olá, {empresa}! Vi que vocês ainda não têm site{cidade}. Eu monto site de assistência técnica com serviços, prazo médio e botão de WhatsApp para pedir orçamento. Quer que eu te mostre um exemplo?\n\n{assinatura}"),
  T("assistência técnica", "Avaliações no Google",
    "Oi, {empresa}, tudo bem? Quem quebra o celular procura no Google e escolhe quem tem mais avaliação. Tenho uma plaquinha NFC para o cliente avaliar encostando o celular. Posso te mostrar como funciona?\n\n{assinatura}"),
  T("barbearia", "Agendamento pelo link",
    "Olá, {empresa}! Vi o Instagram de vocês e reparei que falta um link para agendar e chamar no WhatsApp. Eu monto essa página simples e profissional. Quer ver como ficaria?\n\n{assinatura}"),
  T("barbearia", "Aparecer no Google",
    "Oi, {empresa}! Quem procura barbearia{cidade} no Google precisa achar vocês fácil, com foto boa e avaliação recente. Eu otimizo o perfil de vocês. Posso te passar os detalhes?\n\n{assinatura}"),
  T("salão de beleza", "Link na bio",
    "Olá, {empresa}! O Instagram de vocês é bem movimentado, mas sem link na bio a cliente fica sem caminho para agendar. Eu resolvo com uma página com botão de WhatsApp. Quer que eu te mostre?\n\n{assinatura}"),
  T("restaurante", "Cardápio e pedido",
    "Olá, {empresa}! Vi que vocês ainda não têm site{cidade}. Eu monto página com cardápio e botão de pedido no WhatsApp. Quer que eu te mostre um exemplo?\n\n{assinatura}"),
  T("pizzaria", "Pedido direto no WhatsApp",
    "Oi, {empresa}, tudo bem? Posso montar uma página de pedidos para vocês receberem direto no WhatsApp, sem depender só de aplicativo. Te mando os detalhes?\n\n{assinatura}"),
  T("academia", "Aula experimental",
    "Olá, {empresa}! Eu monto página para academia captar aula experimental pelo WhatsApp, com planos e horários. Quer ver como ficaria a de vocês?\n\n{assinatura}"),
  T("clínica odontológica", "Confiança no Google",
    "Olá, {empresa}! Paciente novo escolhe clínica pela avaliação e pela foto no Google. Eu otimizo o perfil de vocês para aparecerem melhor. Posso te mostrar o que dá para melhorar?\n\n{assinatura}"),
  T("pet shop", "Banho e tosa no WhatsApp",
    "Oi, {empresa}! Eu monto página com serviços de banho e tosa e botão de agendamento no WhatsApp. Quer que eu te mostre?\n\n{assinatura}"),
  T("oficina mecânica", "Orçamento rápido",
    "Olá, {empresa}! Quem precisa de oficina procura no Google na hora do aperto. Eu deixo o perfil de vocês completo e com botão de WhatsApp para orçamento. Posso te passar os detalhes?\n\n{assinatura}"),
  T("loja de roupas", "Catálogo no link",
    "Olá, {empresa}! Vi o Instagram de vocês e falta um link com catálogo e botão de chamada. Eu monto essa página para transformar seguidor em cliente. Quer ver?\n\n{assinatura}"),
  T("imobiliária", "Captação de interessados",
    "Olá, {empresa}! Eu monto página para captar interessado em imóvel direto no WhatsApp da equipe. Quer que eu te mostre como funciona?\n\n{assinatura}"),
  T("geral", "Primeiro contato curto",
    "Olá, {empresa}! Vi o trabalho de vocês{cidade} e posso ajudar a captar mais clientes pelo Google e pelo Instagram. Quer que eu te mostre como?\n\n{assinatura}"),
  T("geral", "Follow-up leve",
    "Oi, {empresa}, só passando para saber se conseguiu ver minha mensagem. Posso te mostrar rapidinho como ficaria, sem compromisso?\n\n{assinatura}"),
  T("geral", "Reativação",
    "Olá, {empresa}! Faz um tempo que conversamos. Voltei porque consigo deixar vocês aparecendo melhor no Google essa semana. Quer que eu te mostre?\n\n{assinatura}"),
];

const normalizeNiche = (value: string) => value.normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Modelos do nicho + gerais; nicho sem modelo cai só nos gerais. */
export function messageLibraryForNiche(
  niche: string | null | undefined,
  custom: MessageTemplate[] = [],
): MessageTemplate[] {
  const key = normalizeNiche(niche ?? "");
  const all = [...custom, ...MESSAGE_LIBRARY];
  const specific = key
    ? all.filter((t) => {
      const tKey = normalizeNiche(t.niche);
      return tKey !== "geral" && (key.includes(tKey) || tKey.includes(key));
    })
    : [];
  const general = all.filter((t) => normalizeNiche(t.niche) === "geral");
  const seen = new Set<string>();
  return [...specific, ...general].filter((t) => {
    if (seen.has(t.id)) return false;
    seen.add(t.id);
    return true;
  });
}

export function renderMessageTemplate(
  template: MessageTemplate,
  data: { empresa: string; cidade?: string | null; nicho?: string | null },
  senderName: string,
): string {
  return template.text
    .replaceAll("{empresa}", data.empresa)
    .replaceAll("{cidade}", data.cidade?.trim() ? ` aqui em ${data.cidade.trim()}` : "")
    .replaceAll("{nicho}", data.nicho?.trim() || template.niche)
    .replaceAll("{assinatura}", senderName)
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}
