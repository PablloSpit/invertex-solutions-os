import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildContractMarkdown, contractNumberLabel, contractPendencies,
  type ContractFacts, type ContractParty, type ContractPendency,
} from "@/lib/domain/contract-document";
import { domainPricing } from "@/lib/domain/contracts";
import { paymentMethodLabel } from "@/lib/domain/finance";
import { roundMoney } from "@/lib/domain/types";

/**
 * Contrato completo a partir do que já está gravado: contrato, cliente,
 * proposta, financeiro e quem vendeu. Contrato assinado nunca é refeito:
 * vale o texto que o cliente aceitou.
 */

export interface ContractSignatureEvidence {
  signerName: string; signerDocument: string | null; signedAt: string;
  signerIp: string | null; signaturePng: string | null;
}
export interface ContractBundle {
  id: string;
  number: string | null;
  companyName: string;
  sellerName: string | null;
  sellerId: string | null;
  status: string;
  clientId: string | null;
  markdown: string;
  pendencies: ContractPendency[];
  signature: ContractSignatureEvidence | null;
  facts: ContractFacts;
}

type Loaded = { data: ContractBundle; error?: undefined }
  | { data?: undefined; error: string };

type Named = { name?: unknown; amount?: unknown; sku?: unknown;
  quantity?: unknown; unitAmount?: unknown } | string;
const asList = (value: unknown): Named[] => Array.isArray(value) ? value : [];
const nameOf = (entry: Named) =>
  String(typeof entry === "string" ? entry : entry?.name ?? "").trim();
const numberOf = (entry: Named, key: "amount" | "quantity" | "unitAmount") =>
  typeof entry === "string" ? 0 : Number(entry?.[key]) || 0;

export async function loadContractBundle(
  db: SupabaseClient, contractId: string,
): Promise<Loaded> {
  const { data: contract, error } = await db.from("contracts")
    .select("*").eq("id", contractId).maybeSingle();
  if (error) return { error: error.message };
  if (!contract) return { error: "Contrato não encontrado." };

  const none = Promise.resolve({ data: null });
  const [client, person, proposal, payments, signature, company] = await Promise.all([
    contract.client_id ? db.from("clients")
      .select("company_name,legal_name,document,contact_name,address,city,state,email,phone")
      .eq("id", contract.client_id).maybeSingle() : none,
    contract.sold_by ? db.from("people").select("full_name")
      .eq("id", contract.sold_by).maybeSingle() : none,
    contract.proposal_id ? db.from("proposals").select("number,conditions")
      .eq("id", contract.proposal_id).maybeSingle() : none,
    db.from("payments")
      .select("amount,fee_amount,installment_number,due_date,status")
      .eq("contract_id", contractId).neq("status", "cancelado")
      .order("installment_number", { ascending: true }),
    db.from("contract_signatures").select("*")
      .eq("contract_id", contractId).not("signed_at", "is", null)
      .order("signed_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("settings").select("value").eq("key", "company").maybeSingle(),
  ]);

  const services = asList(contract.services)
    .map((entry) => ({ name: nameOf(entry), amount: numberOf(entry, "amount") }))
    .filter((entry) => entry.name);
  const items = asList(contract.items).map((entry) => ({
    name: nameOf(entry),
    sku: typeof entry === "string" || !entry?.sku ? null : String(entry.sku),
    quantity: numberOf(entry, "quantity") || 1,
    unitAmount: numberOf(entry, "unitAmount"),
  })).filter((entry) => entry.name);

  const total = Number(contract.total_amount) || 0;
  const entry = Number(contract.entry_amount) || 0;
  const rows = (payments.data ?? []) as {
    amount: number; fee_amount: number | null;
    installment_number: number | null; due_date: string | null;
  }[];
  // A primeira cobrança é a entrada quando há entrada combinada.
  const parcels = entry > 0 && rows.length > 1 ? rows.slice(1) : rows;
  const charge = roundMoney(rows.reduce((sum, row) => sum + Number(row.amount), 0));
  const fee = roundMoney(rows.reduce((sum, row) => sum + (Number(row.fee_amount) || 0), 0));
  const domain = contract.domain_years ? domainPricing(Number(contract.domain_years)) : null;
  const details = client.data as Omit<ContractParty, "name"> & {
    company_name?: string; legal_name?: string | null; contact_name?: string | null;
  } | null;
  const companyName = details?.company_name ?? "Cliente";
  const sellerName = (person.data as { full_name?: string } | null)?.full_name ?? null;
  const proposalRow = proposal.data as { number?: string; conditions?: string } | null;

  const facts: ContractFacts = {
    number: contract.contract_number ?? null,
    issuedOn: contract.created_at,
    city: null,
    company: (company.data?.value ?? null) as ContractFacts["company"],
    sellerName,
    client: {
      name: companyName,
      legalName: details?.legal_name, document: details?.document,
      contactName: details?.contact_name, address: details?.address,
      city: details?.city ?? contract.city, state: details?.state,
      email: details?.email, phone: details?.phone,
    },
    services, items,
    scopeIncluded: contract.scope_included, scopeExcluded: contract.scope_excluded,
    domain,
    total, entryAmount: entry || null,
    entryDueDate: entry > 0 ? rows[0]?.due_date ?? null : null,
    paymentMethodId: contract.payment_method,
    paymentMethod: contract.payment_method
      ? paymentMethodLabel(contract.payment_method) : "a combinar com o CONTRATANTE",
    paymentLink: contract.payment_link,
    installments: parcels.length || Number(contract.installments) || 1,
    installmentValue: parcels.length > 1 ? Number(parcels[0].amount) : null,
    chargeAmount: fee > 0 && charge > 0 ? charge : null,
    feeAmount: fee,
    feePercent: null,
    dueDate: parcels[0]?.due_date ?? null,
    monthlyAmount: contract.monthly_amount == null ? null : Number(contract.monthly_amount),
    monthlyStartsOn: contract.monthly_starts_on,
    deadline: contract.deadline,
    conditions: proposalRow?.conditions ?? contract.terms,
    proposalNumber: proposalRow?.number ?? null,
  };

  const signed = signature.data as Record<string, string | null> | null;
  return {
    data: {
      id: contract.id,
      number: contractNumberLabel(contract.contract_number, contract.created_at),
      companyName, sellerName, sellerId: contract.sold_by, status: contract.status, clientId: contract.client_id,
      markdown: signed
        ? signed.document_markdown || contract.markdown || buildContractMarkdown(facts)
        : buildContractMarkdown(facts),
      pendencies: signed ? [] : contractPendencies(facts),
      signature: signed ? {
        signerName: signed.signer_name ?? "Cliente",
        signerDocument: signed.signer_document ?? null,
        signedAt: signed.signed_at!, signerIp: signed.signer_ip ?? null,
        signaturePng: signed.signature_png ?? null,
      } : null,
      facts,
    },
  };
}

/** Grava no contrato o texto completo atual. Assinado não muda. */
export async function refreshContractDocument(
  db: SupabaseClient, contractId: string,
): Promise<Loaded> {
  const loaded = await loadContractBundle(db, contractId);
  if (loaded.error !== undefined || loaded.data.signature) return loaded;
  const { error } = await db.from("contracts")
    .update({ markdown: loaded.data.markdown }).eq("id", contractId);
  if (error) return { error: error.message };
  return loaded;
}

export interface ContractDetailsInput {
  client?: Record<string, string | null>;
  contract?: Record<string, string | number | null>;
  company?: Record<string, string>;
}

/** Completa os dados que faltam (cliente, contrato, empresa) e refaz o texto. */
export async function saveContractDetails(
  db: SupabaseClient, bundle: ContractBundle, input: ContractDetailsInput,
): Promise<Loaded> {
  if (bundle.signature) return { error: "Contrato assinado não pode ser alterado." };
  if (input.client && bundle.clientId) {
    const { error } = await db.from("clients").update(input.client).eq("id", bundle.clientId);
    if (error) return { error: error.message };
  }
  if (input.contract) {
    const { error } = await db.from("contracts").update(input.contract).eq("id", bundle.id);
    if (error) return { error: error.message };
  }
  if (input.company) {
    const { error } = await db.from("settings").upsert(
      { key: "company", value: input.company, is_secret: false }, { onConflict: "key" });
    if (error) return { error: error.message };
  }
  return refreshContractDocument(db, bundle.id);
}
