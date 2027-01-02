"use client";
import { displayLabel } from "@/lib/domain/display-text";
/**
 * Base compartilhada do Diagnóstico Digital (InVertex Intelligence):
 * tipos do contrato de API /api/diagnosticos, rótulos em pt-BR e
 * validações de tela. Nenhum envio automático: PDF, proposta e
 * follow-up só nascem de ação humana explícita nas telas.
 */
import { StatusBadge } from "@/components/ui";
import { sendDirectUpload } from "@/lib/client/directUpload";
import { DIAGNOSTIC_BUCKET } from "@/lib/domain/diagnostico";
import type { PreparedUpload } from "@/lib/domain/upload-direct";

export type DiagnosticoStatus =
  | "rascunho" | "aguardando_materiais" | "pronto_analise" | "em_analise"
  | "revisao_interna" | "aprovado" | "pdf_gerado" | "apresentado"
  | "convertido_proposta" | "convertido_cliente" | "arquivado" | "erro";

export type DiagnosticoChannel = "google" | "site" | "instagram" | "integrado";
export type FindingType =
  | "ponto_forte" | "ponto_atencao" | "oportunidade" | "nao_avaliado";

export interface DiagnosticoItem {
  id: string;
  lead_id?: string | null;
  client_id?: string | null;
  company_name: string;
  trade_name?: string | null;
  segment?: string | null;
  city?: string | null;
  state?: string | null;
  service_area?: string | null;
  website_url?: string | null;
  google_url?: string | null;
  instagram_url?: string | null;
  other_urls?: string[] | string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  lead_source?: string | null;
  known_services?: string | null;
  target_audience?: string | null;
  commercial_goal?: string | null;
  internal_notes?: string | null;
  internal_questions?: string | null;
  next_action?: string | null;
  scope: DiagnosticoChannel | string;
  status: DiagnosticoStatus | string;
  assigned_to?: string | null;
  assigned_name?: string | null;
  score?: number | string | null;
  show_score?: boolean | null;
  score_coverage?: number | string | null;
  partial?: boolean | null;
  presented_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface DiagnosticoAsset {
  id: string;
  file_name?: string | null;
  name?: string | null;
  channel?: string | null;
  description?: string | null;
  mime_type?: string | null;
  content_type?: string | null;
  signed_url?: string | null;
  uploaded_by_name?: string | null;
  created_at?: string | null;
}

export interface DiagnosticoFinding {
  id: string;
  channel: DiagnosticoChannel | string;
  finding_type: FindingType | string;
  title: string;
  description?: string | null;
  evidence_reference?: string | null;
  priority?: string | null;
  confidence?: string | number | null;
  service_key?: string | null;
  client_visible?: boolean | null;
  needs_validation?: boolean | null;
  created_at?: string | null;
}

export interface DiagnosticoRecommendation {
  id?: string;
  service_key?: string | null;
  title?: string | null;
  name?: string | null;
  description?: string | null;
  reason?: string | null;
  priority?: string | null;
}

export interface DiagnosticoReport {
  id: string;
  diagnostic_id?: string | null;
  diagnostico_id?: string | null;
  company_name?: string | null;
  version?: number | string | null;
  file_name?: string | null;
  created_at?: string | null;
}

export const STATUS_LABELS: Record<string, string> = {
  rascunho: "Rascunho",
  aguardando_materiais: "Aguardando materiais",
  pronto_analise: "Pronto para análise",
  em_analise: "Em análise",
  revisao_interna: "Revisão interna",
  aprovado: "Aprovado",
  pdf_gerado: "PDF gerado",
  apresentado: "Apresentado",
  convertido_proposta: "Convertido em proposta",
  convertido_cliente: "Convertido em cliente",
  arquivado: "Arquivado",
  erro: "Erro",
};

export const STATUS_ORDER = Object.keys(STATUS_LABELS);

const STATUS_TONES: Record<string, "ok" | "warn" | "danger" | "neutral" | "info"> = {
  rascunho: "neutral",
  aguardando_materiais: "warn",
  pronto_analise: "info",
  em_analise: "info",
  revisao_interna: "warn",
  aprovado: "ok",
  pdf_gerado: "ok",
  apresentado: "ok",
  convertido_proposta: "ok",
  convertido_cliente: "ok",
  arquivado: "neutral",
  erro: "danger",
};

export const CHANNEL_LABELS: Record<string, string> = {
  google: "Google / Perfil da Empresa",
  site: "Site",
  instagram: "Instagram",
  integrado: "Completo (integrado)",
  geral: "Geral",
};

export const FINDING_TYPE_LABELS: Record<string, string> = {
  ponto_forte: "Ponto forte",
  ponto_atencao: "Ponto de atenção",
  oportunidade: "Oportunidade",
  nao_avaliado: "Não avaliado",
};

const FINDING_TONES: Record<string, "ok" | "warn" | "danger" | "neutral" | "info"> = {
  ponto_forte: "ok",
  ponto_atencao: "warn",
  oportunidade: "info",
  nao_avaliado: "neutral",
};

export const PRIORITY_LABELS: Record<string, string> = {
  alta: "Alta",
  media: "Média",
  baixa: "Baixa",
};

export function StatusPill({ status }: { status: string }) {
  return (
    <StatusBadge tone={STATUS_TONES[status] ?? "neutral"}>
      {STATUS_LABELS[status] ?? displayLabel(status)}
    </StatusBadge>
  );
}

export function FindingTypePill({ type }: { type: string }) {
  return (
    <StatusBadge tone={FINDING_TONES[type] ?? "neutral"}>
      {FINDING_TYPE_LABELS[type] ?? displayLabel(type)}
    </StatusBadge>
  );
}

export const formatDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    : "—";

export const formatDateOnly = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("pt-BR") : "—";

/** URL válida para a tela: aceita com ou sem https://, exige domínio com ponto. */
export function isValidUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value) return true;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.hostname.includes(".") && !url.hostname.startsWith(".");
  } catch {
    return false;
  }
}

export const normalizeUrl = (raw: string) => {
  const value = raw.trim();
  if (!value) return "";
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
};

export const ACCEPTED_FILE_TYPES = [
  "image/png", "image/jpeg", "image/webp", "application/pdf",
];
export const ACCEPTED_FILE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".pdf"];
export const MAX_FILE_BYTES = 15 * 1024 * 1024;

/** Validação de arquivo na tela (PNG/JPG/WebP/PDF), antes de enviar. */
export function validateFile(file: File): string | null {
  const name = file.name.toLowerCase();
  const extensionOk = ACCEPTED_FILE_EXTENSIONS.some((ext) => name.endsWith(ext));
  const typeOk = !file.type || ACCEPTED_FILE_TYPES.includes(file.type);
  if (!extensionOk || !typeOk) {
    return `"${file.name}": envie apenas PNG, JPG, WebP ou PDF.`;
  }
  if (file.size > MAX_FILE_BYTES) {
    return `"${file.name}": arquivo acima de 15 MB.`;
  }
  if (file.size === 0) return `"${file.name}": arquivo vazio.`;
  return null;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * Chamada à API do diagnóstico. Aceita o contrato { item } / { items }
 * e também o padrão { ok, ... } das demais rotas; erro vira mensagem
 * curta em português, sem texto técnico na tela.
 */
/** Anexo do diagnóstico: prepara, envia direto e registra. */
export async function uploadDiagnosticAsset(
  diagnosticoId: string, file: File, channel: string, description: string,
): Promise<void> {
  const url = `/api/diagnosticos/${diagnosticoId}/anexos`;
  const info = {
    name: file.name, mime: file.type, size: file.size, channel,
    description: description.trim(),
  };
  const { upload } = await apiFetch<{ upload: PreparedUpload }>(
    url, jsonInit("POST", { ...info, action: "preparar" }));
  await sendDirectUpload(DIAGNOSTIC_BUCKET, upload, file);
  await apiFetch(url, jsonInit("POST",
    { ...info, action: "registrar", path: upload.path }));
}

export async function apiFetch<T = Record<string, unknown>>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError("Falha de conexão. Tente de novo.", 0);
  }
  const payload = await response.json().catch(() => null) as
    | (Record<string, unknown> & { ok?: boolean; error?: string })
    | null;
  if (!response.ok || payload?.ok === false) {
    const fallback = response.status === 403
      ? "Você não tem permissão para esta ação."
      : response.status === 404
        ? "Registro não encontrado."
        : "Não foi possível concluir. Tente de novo.";
    throw new ApiError(
      typeof payload?.error === "string" && payload.error ? payload.error : fallback,
      response.status,
    );
  }
  return (payload ?? {}) as T;
}

export const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/** Canais cobertos pelo escopo escolhido. */
export function scopeChannels(scope: string): DiagnosticoChannel[] {
  if (scope === "integrado") return ["google", "site", "instagram"];
  if (scope === "google" || scope === "site" || scope === "instagram") return [scope];
  return ["google", "site", "instagram"];
}
