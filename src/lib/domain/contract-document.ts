import { roundMoney } from "./types.ts";
import {
  MAKERS_PACKAGES, makersContractRules, makersPackageForName,
  type MakersPackageDef,
} from "./makers.ts";

/**
 * Contrato completo: junta cliente, proposta, contrato e financeiro em um
 * texto só, usado na tela, no PDF e no link de assinatura. Nada é
 * inventado: o que falta no cadastro sai como [preencher] e entra na lista
 * de pendências para quem vende completar.
 */

export const CONTRACT_BLANK = "[preencher]";

/** Endereço oficial da InVertex Solutions nos contratos. */
export const INVERTEX_CONTRACT_ADDRESS = "Rua Sérgio Silva dos Santos, 186";
export const INVERTEX_CONTRACT_CITY = "São José dos Campos";
export const INVERTEX_CONTRACT_STATE = "SP";

/**
 * Nome de quem representa a InVertex no contrato. Quando quem fechou a
 * venda foi o Pablo, sai o nome completo dele; Matheus mantém o nome
 * cadastrado (sem inventar sobrenome). Sem vendedor identificado, nada
 * de "Equipe": fica [preencher] e entra nas pendências.
 */
export function contractRepresentativeName(
  sellerName?: string | null,
): string | null {
  const name = sellerName?.trim() ?? "";
  if (!name || /^(equipe|invertex solutions|quem vendeu|—|-)$/i.test(name)) return null;
  const plain = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/^pab+l+o\b/.test(plain)) return "Pablo Victor da Silva Costa";
  return name;
}

/** Só CNPJ da empresa entra no contrato; CPF pessoal nunca é impresso. */
export function companyCnpj(document?: string | null): string | null {
  const value = document?.trim() ?? "";
  return value.replace(/\D/g, "").length === 14 ? value : null;
}

export interface ContractParty {
  name: string;
  legalName?: string | null;
  document?: string | null;
  contactName?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  email?: string | null;
  phone?: string | null;
}

export interface ContractFacts {
  number?: number | null;
  /** Número já formatado (ex.: CT-2026-0001), quando vem de fora. */
  numberLabel?: string | null;
  fictional?: boolean;
  domainMode?: "included" | "client_owned" | "none" | null;
  domainName?: string | null;
  serviceRules?: string[] | null;
  subtotal?: number | null;
  discountPercent?: number | null;
  discountAmount?: number | null;
  increasePercent?: number | null;
  increaseAmount?: number | null;
  issuedOn?: string | null;
  city?: string | null;
  /** Dados legais da InVertex Solutions (settings.company). */
  company?: Partial<ContractParty> | null;
  /** Pablo ou Matheus: quem vendeu. */
  sellerName?: string | null;
  client: ContractParty;
  services: { name: string; amount: number }[];
  items?: { name: string; sku?: string | null; quantity: number; unitAmount: number }[];
  scopeIncluded?: string | null;
  scopeExcluded?: string | null;
  domain?: {
    years: number; totalAmount: number;
    includedAmount: number; clientAdditionalAmount: number;
  } | null;
  servicesTotal?: number | null;
  itemsTotal?: number | null;
  total: number;
  entryAmount?: number | null;
  paymentMethodId?: string | null;
  paymentMethod: string;
  paymentLink?: string | null;
  installments?: number | null;
  installmentValue?: number | null;
  chargeAmount?: number | null;
  feeAmount?: number | null;
  feePercent?: number | null;
  entryDueDate?: string | null;
  dueDate?: string | null;
  /** null/undefined = não informado; 0 = combinado sem mensalidade. */
  monthlyAmount?: number | null;
  monthlyStartsOn?: string | null;
  deadline?: string | null;
  /** Condições escritas na proposta aprovada. */
  conditions?: string | null;
  proposalNumber?: string | null;
}

export type ServiceKind = "site" | "google" | "fideliza" | "nfc" | "app"
  | "makers_captacao" | "makers_conteudo" | "makers_completo" | "outro";

export function serviceKind(name: string): ServiceKind {
  const makers = makersPackageForName(name);
  if (makers) return makers.serviceId;
  const text = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/fideliza|fidelidade/.test(text)) return "fideliza";
  if (/google|maps|gmb|perfil da empresa/.test(text)) return "google";
  if (/nfc|placa|plaquinha/.test(text)) return "nfc";
  if (/mini ?app|aplicativo|solucao/.test(text)) return "app";
  if (/site|landing|pagina/.test(text)) return "site";
  return "outro";
}

const SCOPE: Record<ServiceKind, { included: string[]; excluded: string[] }> = {
  site: {
    included: [
      "Criação do site com os textos, fotos e a referência visual aprovados pelo CONTRATANTE.",
      "Versão adaptada para celular, tablet e computador.",
      "Publicação do site no domínio contratado.",
    ],
    excluded: [
      "Produção de fotos e vídeos, anúncios pagos e gestão de redes sociais.",
      "Páginas, funções e integrações que não estejam descritas neste contrato.",
    ],
  },
  google: {
    included: [
      "Arrumação do Perfil da Empresa no Google: fotos, horários, serviços e descrição.",
      "Quando houver mensalidade: manutenção do perfil, com avaliações, postagens e atualização.",
    ],
    excluded: [
      "Anúncios pagos no Google e verba de anúncio.",
      "Garantia de posição nas buscas, que depende só do Google.",
    ],
  },
  fideliza: {
    included: [
      "Instalação do cartão de fidelidade na carteira do Google, com 1 plaquinha NFC no balcão.",
      "Enquanto a mensalidade estiver em dia: cartão digital ativo, pontos e resgates dos clientes.",
    ],
    excluded: [
      "Prêmios, brindes e descontos oferecidos aos clientes, que são do CONTRATANTE.",
      "Plaquinhas além da que está inclusa.",
    ],
  },
  nfc: {
    included: ["Placa NFC configurada com o endereço informado pelo CONTRATANTE."],
    excluded: ["Troca por perda, quebra ou mau uso."],
  },
  app: {
    included: ["Desenvolvimento do mini app com as funções descritas e aprovadas neste contrato."],
    excluded: ["Funções novas pedidas depois da aprovação do escopo."],
  },
  ...Object.fromEntries(MAKERS_PACKAGES.map((pkg) => [pkg.serviceId, {
    included: pkg.included, excluded: pkg.excluded,
  }])) as Record<"makers_captacao" | "makers_conteudo" | "makers_completo",
    { included: string[]; excluded: string[] }>,
  outro: {
    included: ["Execução do serviço conforme descrito neste contrato."],
    excluded: ["Tudo o que não estiver descrito neste contrato."],
  },
};

const unique = (values: string[]) => [...new Set(values)];
const lines = (text?: string | null) => (text ?? "").split(/\r?\n/)
  .map((line) => line.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);

export function defaultScope(serviceNames: string[]): {
  included: string[]; excluded: string[];
} {
  const kinds = unique(serviceNames.map(serviceKind)) as ServiceKind[];
  return {
    included: unique(kinds.flatMap((kind) => SCOPE[kind].included)),
    excluded: unique(kinds.flatMap((kind) => SCOPE[kind].excluded)),
  };
}

const brl = (value: number) => value.toLocaleString("pt-BR", {
  style: "currency", currency: "BRL",
});
export const contractDateBr = (iso?: string | null) => {
  if (!iso) return null;
  // Carimbo com hora vira o dia de Brasília; data pura fica como está.
  const day = iso.length > 10
    ? new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })
    : iso;
  const [y, m, d] = day.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

export function contractNumberLabel(
  number?: number | null, issuedOn?: string | null,
): string | null {
  if (!number) return null;
  const year = (contractDateBr(issuedOn) ?? "").slice(-4) || String(new Date().getFullYear());
  return `CT-${year}-${String(number).padStart(4, "0")}`;
}

export interface ContractPendency { field: string; where: "cliente" | "contrato" | "empresa" }

/** O que falta preencher para o contrato sair sem nenhum [preencher]. */
export function contractPendencies(facts: ContractFacts): ContractPendency[] {
  const out: ContractPendency[] = [];
  const need = (value: unknown, field: string, where: ContractPendency["where"]) => {
    if (!String(value ?? "").trim()) out.push({ field, where });
  };
  need(facts.client.document, "CNPJ ou CPF do cliente", "cliente");
  need(facts.client.contactName, "Responsável pelo cliente", "cliente");
  need(facts.client.address, "Endereço do cliente", "cliente");
  need(facts.client.phone || facts.client.email, "Telefone ou e-mail do cliente", "cliente");
  need(facts.client.city, "Cidade do cliente", "cliente");
  // InVertex: sem CNPJ por enquanto (CPF pessoal não entra) e endereço/
  // cidade oficiais já são o padrão do documento — nada disso é pendência.
  need(contractRepresentativeName(facts.sellerName), "Quem vendeu", "contrato");
  const makersOnly = facts.services.length > 0 && facts.services.every(
    (service) => serviceKind(service.name).startsWith("makers_"));
  // Serviço mensal Makers segue calendário, não prazo único de entrega.
  if (!makersOnly) need(facts.deadline, "Prazo de entrega", "contrato");
  if (!(facts.total > 0)) out.push({ field: "Valor total", where: "contrato" });
  if (facts.monthlyAmount == null && facts.services.some((service) =>
    ["google", "fideliza"].includes(serviceKind(service.name))
    || serviceKind(service.name).startsWith("makers_"))) {
    out.push({ field: "Mensalidade (ou zero, se não houver)", where: "contrato" });
  }
  if ((facts.monthlyAmount ?? 0) > 0) {
    need(facts.monthlyStartsOn, "Quando a mensalidade começa", "contrato");
  }
  return out;
}

const place = (party: Partial<ContractParty>) =>
  [party.address, [party.city, party.state].filter(Boolean).join("/")]
    .filter(Boolean).join(", ");

/** Texto completo do contrato, em marcação simples (títulos, itens, parágrafos). */
export function buildContractMarkdown(facts: ContractFacts): string {
  const company = facts.company ?? {};
  const { client } = facts;
  const items = facts.items ?? [];
  const installments = facts.installments ?? 1;
  const kinds = unique(facts.services.map((service) => serviceKind(service.name)));
  const hasSite = kinds.includes("site");
  const hasGoogle = kinds.includes("google");
  const monthly = facts.monthlyAmount ?? null;
  const makersPkgs = unique(facts.services
    .map((service) => makersPackageForName(service.name))
    .filter((pkg): pkg is MakersPackageDef => Boolean(pkg))
    .map((pkg) => pkg.id))
    .map((id) => MAKERS_PACKAGES.find((pkg) => pkg.id === id)!);
  const needsMonthly = monthly == null && (hasGoogle
    || kinds.includes("fideliza") || makersPkgs.length > 0);
  const scope = defaultScope([
    ...facts.services.map((service) => service.name),
    ...items.map((item) => item.name),
  ]);
  const included = lines(facts.scopeIncluded).length
    ? lines(facts.scopeIncluded) : scope.included;
  const excluded = lines(facts.scopeExcluded).length
    ? lines(facts.scopeExcluded) : scope.excluded;
  const domain = facts.domain ?? null;
  const charged = facts.chargeAmount != null
    && Math.abs(facts.chargeAmount - facts.total) > 0.005;
  const conditions = lines(facts.conditions);
  const fill = (value?: string | null) => value?.trim() || CONTRACT_BLANK;

  const sections: [string, string[]][] = [];
  const section = (title: string, body: string[]) => sections.push([title, body]);

  const companyPlace = place({
    address: company.address?.trim() || INVERTEX_CONTRACT_ADDRESS,
    city: company.city?.trim() || INVERTEX_CONTRACT_CITY,
    state: company.state?.trim() || INVERTEX_CONTRACT_STATE,
  });
  const cnpj = companyCnpj(company.document);

  section("Partes", [
    "CONTRATADA",
    `- Empresa: ${company.legalName?.trim() || "InVertex Solutions"}`,
    ...(cnpj ? [`- CNPJ: ${cnpj}`] : []),
    `- Endereço: ${companyPlace}`,
    `- Representada por: ${fill(contractRepresentativeName(facts.sellerName))}`,
    ...(company.phone || company.email
      ? [`- Contato: ${[company.phone, company.email].filter(Boolean).join(" / ")}`] : []),
    "",
    "CONTRATANTE",
    `- Empresa: ${client.name}`,
    ...(client.legalName ? [`- Razão social: ${client.legalName}`] : []),
    `- CNPJ/CPF: ${fill(client.document)}`,
    `- Responsável: ${fill(client.contactName)}`,
    `- Endereço: ${client.address ? place(client) : CONTRACT_BLANK}`,
    `- Cidade: ${fill([client.city, client.state].filter(Boolean).join("/"))}`,
    `- Contato: ${fill([client.phone, client.email].filter(Boolean).join(" / "))}`,
  ]);

  section("Objeto do contrato", [
    "A CONTRATADA prestará ao CONTRATANTE os serviços abaixo"
      + (facts.proposalNumber ? `, conforme a proposta ${facts.proposalNumber} aprovada:` : ":"),
    ...facts.services.map((service) => service.amount > 0
      ? `- ${service.name}: ${brl(service.amount)}` : `- ${service.name}`),
    ...(items.length ? [
      "Produtos adicionais:",
      ...items.map((item) => `- ${item.quantity}x ${item.name}`
        + `${item.sku ? ` (${item.sku})` : ""}`
        + (item.unitAmount > 0
          ? `: ${brl(item.unitAmount)} cada = ${brl(roundMoney(item.quantity * item.unitAmount))}` : "")),
    ] : []),
    "O que está incluso:",
    ...included.map((line) => `- ${line}`),
    "O que não está incluso:",
    ...excluded.map((line) => `- ${line}`),
  ]);

  section("Valor e pagamento", [
    ...(facts.servicesTotal ? [`- Serviços: ${brl(facts.servicesTotal)}`] : []),
    ...(facts.itemsTotal ? [`- Produtos adicionais: ${brl(facts.itemsTotal)}`] : []),
    ...(facts.subtotal ? [`- Subtotal: ${brl(facts.subtotal)}`] : []),
    ...((facts.increaseAmount ?? 0) > 0
      ? [`- Aumento${facts.increasePercent ? ` de ${facts.increasePercent}%` : ""}: +${brl(facts.increaseAmount!)}`] : []),
    ...((facts.discountAmount ?? 0) > 0
      ? [`- Desconto${facts.discountPercent ? ` de ${facts.discountPercent}%` : ""}: -${brl(facts.discountAmount!)}`] : []),
    ...(domain && domain.clientAdditionalAmount > 0
      ? [`- Adicional de domínio: ${brl(domain.clientAdditionalAmount)}`] : []),
    `- Total: **${facts.total > 0 ? brl(facts.total) : CONTRACT_BLANK}**`,
    ...(facts.entryAmount ? [
      `- Entrada: ${brl(facts.entryAmount)} no Pix`,
      ...(facts.entryDueDate
        ? [`- Vencimento da entrada: ${contractDateBr(facts.entryDueDate)}`] : []),
      `- Restante: ${brl(roundMoney(Math.max(0, facts.total - facts.entryAmount)))}`,
    ] : []),
    `- Forma de pagamento: ${facts.paymentMethod}`,
    ...(charged ? [
      `- Valor cobrado com taxa da operadora repassada ao cliente: ${brl(facts.chargeAmount!)}`
      + (facts.feePercent
        ? ` (taxa de ${facts.feePercent}% = ${brl(facts.feeAmount ?? 0)})` : ""),
    ] : []),
    installments > 1
      ? `- Parcelas: ${installments}x`
        + (facts.installmentValue ? ` de ${brl(facts.installmentValue)}` : "")
      : "- Parcelas: à vista",
    ...(facts.dueDate
      ? [`- Vencimento${installments > 1 ? " da 1ª parcela" : ""}: ${contractDateBr(facts.dueDate)}`] : []),
    ...(facts.paymentLink ? [`- Link de pagamento: ${facts.paymentLink}`] : []),
    ...((monthly ?? 0) > 0 ? [
      `- Mensalidade: ${brl(monthly!)} por mês`,
      `- Início da mensalidade: ${facts.monthlyStartsOn
        ? contractDateBr(facts.monthlyStartsOn) : CONTRACT_BLANK}`,
    ] : needsMonthly ? [`- Mensalidade: ${CONTRACT_BLANK}`] : []),
    ...(makersPkgs.length ? [
      "- Social Media / Makers: mensalidade paga mensalmente pela Cakto, no ciclo da assinatura, com permanência mínima de 3 meses; anúncio/verba à parte.",
    ] : []),
    "Quando houver parcelamento no cartão, os juros e as taxas da operadora são por conta do CONTRATANTE.",
    ...conditions.map((line) => `Condição da proposta: ${line}`),
  ]);

  if (makersPkgs.length && !hasSite) {
    section("Calendário e início do serviço mensal", [
      "- O serviço Social Media / Makers é mensal e segue o calendário de conteúdo combinado a cada mês.",
      "A produção começa quando o CONTRATANTE entregar o material e os acessos necessários (sem senha pessoal) e aprovar o calendário do mês.",
      "Atraso do CONTRATANTE em material, acesso ou aprovação adia produção e publicação pelo mesmo tempo, sem acumular quantidades para o mês seguinte.",
      ...(facts.deadline ? [`- Prazo combinado: ${facts.deadline}`] : []),
    ]);
  } else {
    section("Prazo de entrega", [
      `- Prazo: ${fill(facts.deadline)}`,
      "O prazo começa a contar quando o CONTRATANTE entregar tudo o que o serviço depende:",
      "- material (textos, fotos, logo e informações da empresa);",
      "- acessos necessários para executar o serviço;",
      ...(hasSite ? ["- aprovação da referência visual do site."] : ["- aprovação do que for apresentado para conferência."]),
      "Atraso do CONTRATANTE em qualquer um desses pontos adia o prazo pelo mesmo tempo.",
    ]);
  }

  if (domain && (hasSite || domain.clientAdditionalAmount > 0)) {
    section("Domínio", [
      `- Período: ${domain.years} ano(s) — Registro.br ${brl(domain.totalAmount)} no total`,
      `- Incluso neste contrato: 1º ano (${brl(domain.includedAmount)})`,
      domain.clientAdditionalAmount > 0
        ? `- Adicional pago pelo cliente (além do 1º ano): ${brl(domain.clientAdditionalAmount)}`
        : "- Sem adicional de domínio para o cliente",
      "Depois desse período, a renovação do domínio é por conta do CONTRATANTE.",
    ]);
  } else if (hasSite) {
    section("Domínio", [
      "- 1 ano de domínio no Registro.br incluso.",
      "Depois desse período, a renovação do domínio é por conta do CONTRATANTE.",
    ]);
  }

  if (facts.domainMode === "client_owned") {
    section("Domínio", [
      `- Domínio já pertencente ao cliente${facts.domainName ? `: ${facts.domainName}` : ""}.`,
      "- Cliente é responsável por titularidade, renovação, pagamento do registro, DNS e acessos.",
      "- Contratada configura o site no domínio após receber acesso adequado; expiração ou perda do domínio por falta de renovação é responsabilidade do cliente.",
    ]);
  } else if (facts.domainMode === "none") {
    section("Domínio", ["- Nenhum domínio incluso neste serviço."]);
  }

  if (facts.serviceRules?.length) {
    section("Regras específicas do serviço contratado",
      facts.serviceRules.map((rule) => `- ${rule}`));
  }

  for (const pkg of makersPkgs) {
    section(`Social Media / Makers — regras do pacote ${pkg.name.replace("Makers ", "")}`,
      makersContractRules(pkg).map((rule) => `- ${rule}`));
  }

  section("Garantia e alterações", makersPkgs.length && !hasSite ? [
    "- Erro da CONTRATADA em conteúdo publicado é corrigido sem custo.",
    "- 2 revisões por peça inclusas antes da aprovação final; revisão além disso ou alteração depois de aprovado e publicado conta como extra, orçado à parte.",
    "- Pedidos fora do escopo ou além das quantidades mensais são orçados à parte, com aprovação prévia.",
  ] : [
    "- Garantia de 15 dias após a entrega, para corrigir defeito do que foi entregue.",
    "- 2 alterações gratuitas em até 1 semana após a entrega.",
    "- Alterações fora do escopo ou depois desse prazo são orçadas à parte, com aprovação prévia.",
  ]);

  section("Obrigações da CONTRATADA", [
    "- Executar o serviço descrito neste contrato e manter o CONTRATANTE informado do andamento.",
    "- Apresentar o trabalho para aprovação antes da entrega final.",
    "- Usar os dados e acessos recebidos somente para executar este contrato.",
    ...(hasGoogle ? [
      "- Acessar o Perfil da Empresa no Google somente como gerente convidado. A senha do CONTRATANTE nunca é pedida.",
    ] : ["- Nunca pedir a senha pessoal do CONTRATANTE."]),
  ]);

  section("Obrigações do CONTRATANTE", [
    "- Entregar material, informações e acessos corretos e no prazo combinado.",
    "- Ter o direito de uso dos textos, fotos e marcas que enviar.",
    "- Conferir e responder as aprovações.",
    "- Pagar os valores nas datas combinadas.",
    ...(hasGoogle ? ["- Convidar a CONTRATADA como gerente do perfil no Google, sem informar senha."] : []),
  ]);

  section("Atraso no pagamento", [
    "Parcela vencida e não paga será cobrada com os encargos permitidos em lei.",
    "Enquanto houver valor em atraso, a CONTRATADA pode pausar o serviço, avisando antes por escrito.",
    ...((monthly ?? 0) > 0 || needsMonthly ? [
      "O serviço mensal pode ser suspenso por falta de pagamento, depois do aviso, e volta quando o pagamento for regularizado.",
    ] : []),
  ]);

  section("Cancelamento", [
    "Qualquer uma das partes pode encerrar este contrato avisando a outra por escrito.",
    "No encerramento antes da entrega, é devido o valor do que já foi executado; o que tiver sido pago a mais é devolvido.",
    ...((monthly ?? 0) > 0 || needsMonthly ? [
      "O serviço mensal pode ser cancelado por escrito antes do próximo vencimento. Meses já prestados continuam devidos.",
    ] : []),
    ...(makersPkgs.length ? [
      "No Social Media / Makers vale a permanência mínima de 3 meses e a regra de cancelamento da cláusula do pacote contratado.",
    ] : []),
    "Ficam preservados os direitos do CONTRATANTE previstos em lei.",
  ]);

  section("Dados pessoais e assinatura", [
    "Os dados das partes são usados somente para cumprir este contrato e as obrigações legais, conforme a LGPD.",
    "A assinatura é feita por link único e temporário, com registro de nome, documento, data, hora e desenho da assinatura.",
    "Uma cópia assinada fica disponível para as duas partes.",
  ]);

  const number = facts.numberLabel
    ?? contractNumberLabel(facts.number, facts.issuedOn);
  return [
    `# Contrato de prestação de serviços — ${client.name}`,
    ...(facts.fictional
      ? ["", "> EXEMPLO FICTÍCIO DE DEMONSTRAÇÃO — dados ilustrativos, sem validade comercial."]
      : []),
    "",
    `- Número: ${number ?? CONTRACT_BLANK}`,
    `- Data: ${contractDateBr(facts.issuedOn) ?? CONTRACT_BLANK}`,
    `- Local: ${facts.city?.trim()
      || [company.city?.trim() || INVERTEX_CONTRACT_CITY,
        company.state?.trim() || INVERTEX_CONTRACT_STATE].join("/")}`,
    "",
    ...sections.flatMap(([title, body], index) => [
      `## ${index + 1}. ${title}`, ...body, "",
    ]),
  ].join("\n").trimEnd();
}

export type ContractBlock =
  | { kind: "title" | "heading" | "party" | "text" | "bullet"; text: string }
  | { kind: "field"; label: string; text: string };

/** Lê o texto do contrato (novo ou antigo) em blocos para tela e PDF. */
export function parseContractBlocks(markdown: string): ContractBlock[] {
  const plain = (text: string) => text.replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1").replace(/`([^`]+)`/g, "$1").trim();
  const blocks: ContractBlock[] = [];
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#\s/.test(line)) blocks.push({ kind: "title", text: plain(line.slice(2)) });
    else if (/^#{2,6}\s/.test(line)) {
      blocks.push({ kind: "heading", text: plain(line.replace(/^#+\s/, "")) });
    } else if (/^[-*•]\s/.test(line)) {
      const text = plain(line.slice(2));
      const field = /^([^:.;]{2,64}):\s+(.+)$/.exec(text);
      if (field) blocks.push({ kind: "field", label: field[1], text: field[2] });
      else blocks.push({ kind: "bullet", text });
    } else if (/^[A-ZÀ-Ú ]{4,40}$/.test(line)) blocks.push({ kind: "party", text: line });
    else blocks.push({ kind: "text", text: plain(line.replace(/^>\s?/, "")) });
  }
  return blocks;
}

/** Contrato antigo, de poucas linhas, ainda não tem as cláusulas novas. */
export function isFullContract(markdown?: string | null): boolean {
  return /^## \d+\. Partes$/m.test(markdown ?? "")
    && /^## \d+\. Cancelamento$/m.test(markdown ?? "");
}
