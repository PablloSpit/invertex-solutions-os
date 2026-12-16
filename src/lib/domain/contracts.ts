import { err, ok, roundMoney, type Result } from "./types.ts";

export interface ContractService { name: string; amount: number }
export interface ContractInput {
  companyName: string;
  legalName?: string;
  document?: string;
  contactName?: string;
  city?: string;
  services: ContractService[];
  domainYears: number; // 1 ano incluso; extras R$ 40/ano (regra vigente registrada)
  paymentMethod: string;
  installments?: number;
  deadline?: string;
  sellerName: string;
}

export const DOMAIN_EXTRA_YEAR_PRICE = 40;

export function contractTotal(input: ContractInput): number {
  const services = input.services.reduce((sum, s) => sum + s.amount, 0);
  const domainExtra = Math.max(0, input.domainYears - 1) * DOMAIN_EXTRA_YEAR_PRICE;
  return roundMoney(services + domainExtra);
}

export function validateContract(input: ContractInput): Result<ContractInput> {
  if (!input.companyName.trim()) return err("Selecione a empresa fechada antes de gerar o contrato.");
  if (input.services.length === 0) return err("Selecione pelo menos um serviço.");
  if (input.services.some((s) => !(s.amount >= 0))) return err("Valor de serviço inválido.");
  if (!Number.isInteger(input.domainYears) || input.domainYears < 1) return err("Domínio: mínimo 1 ano (incluso).");
  if (input.installments !== undefined && (input.installments < 1 || input.installments > 12)) {
    return err("Parcelas devem ser de 1 a 12.");
  }
  return ok(input);
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Markdown do contrato para revisão/PDF externo. Não inventa dado ausente: marca [preencher]. */
export function generateContractMarkdown(input: ContractInput): Result<string> {
  const valid = validateContract(input);
  if (!valid.ok) return valid;
  const total = contractTotal(input);
  const lines = [
    `# Contrato de prestação de serviços — ${input.companyName}`,
    "",
    "## Contratante",
    `- Empresa: ${input.companyName}`,
    `- Razão social: ${input.legalName || "[preencher]"}`,
    `- CNPJ/CPF: ${input.document || "[preencher]"}`,
    `- Responsável: ${input.contactName || "[preencher]"}`,
    `- Cidade: ${input.city || "[preencher]"}`,
    "",
    "## Serviços",
    ...input.services.map((s) => `- ${s.name}: ${brl(s.amount)}`),
    `- Domínio: ${input.domainYears} ano(s) — 1º ano incluso${input.domainYears > 1 ? `, anos extras a ${brl(DOMAIN_EXTRA_YEAR_PRICE)}/ano` : ""}`,
    "",
    "## Valores e pagamento",
    `- Total: **${brl(total)}**`,
    `- Forma de pagamento: ${input.paymentMethod}`,
    ...(input.installments ? [`- Parcelas: ${input.installments}x (juros da operadora repassados ao cliente, quando aplicável)`] : []),
    `- Prazo de entrega: ${input.deadline || "[preencher]"}`,
    "",
    "## Termos",
    "- Garantia de 15 dias após a entrega.",
    "- 2 alterações gratuitas em até 1 semana após a entrega.",
    "- Alterações fora do escopo são orçadas à parte, com aprovação prévia.",
    "",
    `Responsável comercial: ${input.sellerName}`,
    "",
    "> Documento gerado para revisão. Conferir dados jurídicos antes de assinar.",
  ];
  return ok(lines.join("\n"));
}
