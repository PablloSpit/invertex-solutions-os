"use client";
import { displayLabel, friendlyError } from "@/lib/domain/display-text";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Modal } from "@/components/ui";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { starFilterValue } from "@/lib/domain/nfc-search";

export function LocalModeBanner() {
  if (isSupabaseConfigured) return null;
  return (
    <p className="alert alert-warn" role="status">
      <strong>Modo local.</strong>
      <span>
        O sistema não está conectado: o que você fizer aqui não é salvo nem
        enviado.
      </span>
    </p>
  );
}


/** Download sem navegar/recarregar; anchor no DOM e revogacao tardia
 * para Android/WebView nao cancelar nem abrir link aleatorio. */
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.rel = "noopener";
  a.style.display = "none"; document.body.appendChild(a); a.click();
  window.setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
}
export async function downloadUrl(url: string, filename = "documento") {
  const r = await fetch(url);
  if (!r.ok) throw new Error("Download recusado pelo servidor.");
  downloadBlob(filename, await r.blob());
}
/** Compartilha arquivo; sem suporte, baixa. Cancelar nao e erro. */
export async function shareFile(filename: string, blob: Blob, title: string): Promise<"shared"|"downloaded"|"cancelled"> {
  const file = new File([blob], filename, { type: blob.type || "application/octet-stream" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && (!nav.canShare || nav.canShare({ files: [file] }))) {
    try { await nav.share({ title, files: [file] }); return "shared"; }
    catch (e) { if (e instanceof DOMException && e.name === "AbortError") return "cancelled"; }
  }
  downloadBlob(filename, blob); return "downloaded";
}
/** Confirmacao em dois cliques (fallback onde modal nao cabe). */
export function useTwoStepConfirm() {
  const [pending, setPending] = useState("");
  return (key: string) => {
    if (pending === key) { setPending(""); return true; }
    setPending(key);
    window.setTimeout(() => setPending((c) => c === key ? "" : c), 8000);
    return false;
  };
}

export function downloadText(filename: string, content: string) {
  downloadBlob(filename, new Blob([content], { type: "text/markdown;charset=utf-8" }));
}

export const brl = (v: number) =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const STATUS_LABELS: Record<string, string> = {
  aguardando_aprovacao: "Aguardando aprovação",
  frio: "Frio", morno: "Morno", quente: "Quente", enviado: "Mensagem enviada",
  respondeu: "Respondeu", interessado: "Interessado", em_negociacao: "Em negociação", fechado: "Fechado",
  nunca_abordar: "Nunca abordar", bloqueado: "Bloqueado",
  queued: "Na fila", claimed: "Assumida", running: "Executando",
  done: "Concluída", partial: "Parcial/sem resultado", error: "Erro", cancelled: "Cancelada",
  pending: "Pendente", syncing: "Sincronizando", synced: "Sincronizado", conflict: "Conflito",
  aprovado: "Aprovado", em_execucao: "Em execução", descartado: "Descartado",
  na_fila: "Na fila", gerando: "Gerando",
  aprovado_publicado: "Aprovado e publicado", rejeitado: "Rejeitado",
  bloqueado_apagado: "Bloqueado — preview apagado", falhou: "Falhou",
  cancelado: "Cancelado",
  ativo: "Ativo", inativo: "Desativado", novo: "Novo",
  em_atendimento: "Em atendimento", concluido: "Concluído",
  arquivado: "Arquivado", pendente: "Pendente", confirmado: "Confirmado",
  recusado: "Recusado",
};

export const SOURCE_LABELS: Record<string, string> = {
  google_maps: "Google Maps", instagram: "Instagram", threads: "Threads",
  facebook: "Facebook", google: "Google", manual: "Manual", planilha: "Planilha",
  link_inteligente: "Link inteligente",
};


/** Carregamento real com estado honesto: carregando / não configurado / erro / vazio. */
export function useModuleLoad<T>(loader: () => Promise<{ data: T; configured: boolean; error?: string }>, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [loadedOnce, setLoadedOnce] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!loadedOnce) setLoading(true);
      try {
        const result = await loader();
        if (cancelled) return;
        setData(result.data);
        setConfigured(result.configured);
        setError(result.error ?? null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Falha ao carregar.");
      } finally {
        if (!cancelled) { setLoading(false); setLoadedOnce(true); }
      }
    })();
    return () => { cancelled = true; };
    // loader é recriado a cada render; recarrega só por nonce (reload manual).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, setData, loading, configured, error, reload };
}

export function ModuleState({ loading, configured, error, reload, empty, emptyTitle, emptyText }: {
  loading: boolean; configured: boolean; error: string | null; reload: () => void;
  empty?: boolean; emptyTitle?: string; emptyText?: string;
}) {
  if (loading) return <p className="loading-note" role="status">Carregando…</p>;
  if (!configured) {
    return (
      <section className="empty-state">
        <div className="empty-line" aria-hidden="true" />
        <h2>Sistema não conectado neste ambiente</h2>
        <p>Nada é exibido nem salvo sem conexão. Fale com o administrador e recarregue a página.</p>
      </section>
    );
  }
  if (error) {
    return (
      <section className="empty-state" role="alert">
        <div className="empty-line" aria-hidden="true" />
        <h2>Não foi possível carregar</h2>
        <p>{friendlyError(error)}</p>
        <button type="button" className="btn btn-secondary" onClick={reload}>Tentar de novo</button>
      </section>
    );
  }
  if (empty) {
    return (
      <section className="empty-state">
        <div className="empty-line" aria-hidden="true" />
        <h2>{emptyTitle ?? "Nada por aqui ainda"}</h2>
        <p>{emptyText ?? "O primeiro registro aparece aqui."}</p>
      </section>
    );
  }
  return null;
}

/** Chevron dos acordeões e das linhas expansíveis (gira via CSS quando aberto). */
export function Chevron() {
  return (
    <span className="acc-chevron" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
        strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
    </span>
  );
}

/**
 * Seção secundária recolhível. Regra do Pabllo (2026-12-17): só caixas de
 * preencher e botões são clicáveis — por isso o cabeçalho é um <button>
 * de verdade (não details/summary nem card clicável).
 */
export function Accordion({ title, hint, badge, defaultOpen = false, inline = false, children }: {
  title: string; hint?: string; badge?: ReactNode;
  defaultOpen?: boolean; inline?: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`${inline ? "acc-inline" : "acc-card"}${open ? " is-open" : ""}`}>
      <button type="button" className="acc-summary" aria-expanded={open}
        onClick={() => setOpen((v) => !v)}>
        <span className="acc-summary-main">
          <span className="acc-title">{title}</span>
          {hint && <span className="acc-hint">{hint}</span>}
        </span>
        {badge}
        <Chevron />
      </button>
      {open && <div className="acc-body">{children}</div>}
    </section>
  );
}

/** Caixa de criação ("Adicionar + nome"). O erro aparece dentro dela e o
    que foi digitado continua; quem abre fecha depois de gravar. */
export function CreateBox({
  open, title, submitLabel, onSubmit, onClose, busy = false, error,
  extraActions, wide, canSubmit = true, children,
}: {
  open: boolean; title: string; submitLabel?: string; canSubmit?: boolean; onSubmit?: () => void;
  onClose: () => void; busy?: boolean; error?: string | null;
  extraActions?: ReactNode; wide?: boolean; children: ReactNode;
}) {
  return (
    <Modal open={open} title={title} onClose={onClose} busy={busy} wide={wide}
      error={error ? friendlyError(error) : null}
      footer={(
        <>
          <button type="button" className="btn btn-ghost" disabled={busy}
            onClick={onClose}>Cancelar</button>
          {extraActions}
          {submitLabel && onSubmit && (
            <button type="button" className="btn btn-primary"
              disabled={busy || !canSubmit} onClick={onSubmit}>{busy ? "Salvando…" : submitLabel}</button>
          )}
        </>
      )}>
      {children}
    </Modal>
  );
}

/** Botão "Adicionar + nome" com a própria caixa. Só fecha quando a
    gravação devolve true; no erro, a caixa fica aberta com o que foi digitado. */
export function AddBox({
  label, title, submitLabel, onSubmit, onToggle, error, canSubmit = true,
  variant = "primary", small, wide, defaultOpen = false, children,
}: {
  label: string; title?: string; submitLabel: string;
  onSubmit: () => Promise<boolean>; onToggle?: () => void;
  error?: string | null; canSubmit?: boolean;
  variant?: "primary" | "secondary"; small?: boolean; wide?: boolean;
  defaultOpen?: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [saving, setSaving] = useState(false);
  const toggle = (next: boolean) => { onToggle?.(); setOpen(next); };
  const submit = async () => {
    setSaving(true);
    try {
      if (await onSubmit()) setOpen(false);
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <button type="button" className={`btn btn-${variant}${small ? " btn-sm" : ""}`}
        onClick={() => toggle(true)}>{label}</button>
      <CreateBox open={open} title={title ?? label} wide={wide}
        submitLabel={submitLabel} canSubmit={canSubmit}
        onSubmit={() => void submit()} onClose={() => toggle(false)}
        busy={saving} error={error}>
        {children}
      </CreateBox>
    </>
  );
}

const STATUS_TONES: Record<string, string> = {
  quente: "badge-warn", interessado: "badge-ok", respondeu: "badge-ok",
  fechado: "badge-ok", aprovado: "badge-ok", synced: "badge-ok", done: "badge-ok",
  morno: "badge-warn", aguardando_aprovacao: "badge-warn", pending: "badge-warn",
  conflict: "badge-warn", partial: "badge-warn",
  nunca_abordar: "badge-danger", bloqueado: "badge-danger", error: "badge-danger",
  descartado: "badge-danger", cancelled: "badge-neutral", frio: "badge-neutral",
  aprovado_publicado: "badge-ok", gerando: "badge-warn", na_fila: "badge-neutral",
  rejeitado: "badge-danger", bloqueado_apagado: "badge-danger",
  falhou: "badge-danger", cancelado: "badge-neutral",
  ativo: "badge-ok", inativo: "badge-neutral", novo: "badge-warn",
  em_atendimento: "badge-warn", concluido: "badge-ok",
  arquivado: "badge-neutral", pendente: "badge-warn",
  confirmado: "badge-ok", recusado: "badge-danger",
};

/** Badge de status com cor por significado (rótulo continua vindo do mapa). */
export function StatusBadge({ status }: { status: string }) {
  const tone = STATUS_TONES[status];
  return (
    <span className={tone ? `badge ${tone}` : "badge"}>
      {STATUS_LABELS[status] ?? displayLabel(status)}
    </span>
  );
}

import {
  buildLeadMessage, leadMessageVariants, whatsappMessageLink, type LeadMessageData,
} from "@/lib/domain/messages";

/**
 * Mensagem pré-pronta curta do lead: 3 variações da dor, copiar ou abrir o
 * WhatsApp já com o texto. Envio sempre manual — nada dispara sozinho.
 */
export function LeadMessagePreview({ lead, senderName }: {
  lead: LeadMessageData & { id?: string };
  senderName: string;
}) {
  const variants = leadMessageVariants(lead, senderName);
  const [variant, setVariant] = useState(() => buildLeadMessage(lead, senderName).variant);
  const [copied, setCopied] = useState(false);
  const text = variants[variant] ?? variants[0];
  const wa = whatsappMessageLink(lead.phone, text);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div>
      <pre className="markdown-preview" aria-label="Mensagem pré-pronta">{text}</pre>
      <span className="actions">
        {variants.map((_, index) => (
          <button
            key={index} type="button"
            className={`btn ${index === variant ? "btn-secondary" : "btn-ghost"}`}
            onClick={() => setVariant(index)}
          >
            Variação {index + 1}
          </button>
        ))}
        <button type="button" className="btn btn-ghost" onClick={() => void copy()}>
          {copied ? "Copiado" : "Copiar mensagem"}
        </button>
        {wa && (
          <a className="btn btn-secondary" href={wa} target="_blank" rel="noreferrer">
            Abrir WhatsApp com a mensagem
          </a>
        )}
      </span>
    </div>
  );
}

/**
 * Filtro de estrelas clicável (avaliação do Google): fileira de 5 estrelas
 * vazias; clicar na estrela N preenche até N em laranja/dourado e filtra
 * nota máxima = N; clicar de novo na mesma limpa o filtro.
 */
export function StarRatingFilter({ value, onChange, label = "Nota máxima (estrelas)" }: {
  value: number | null;
  onChange: (value: number | null) => void;
  label?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const filled = hover ?? (value != null ? Math.round(value) : 0);
  return (
    <div className="field star-filter-field">
      <span className="star-filter-label" id="star-filter-label">{label}</span>
      <div className="star-filter" role="group" aria-labelledby="star-filter-label"
        onMouseLeave={() => setHover(null)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n} type="button"
            className={`star-btn${n <= filled ? " star-filled" : ""}`}
            aria-pressed={value === n}
            aria-label={value === n ? `Limpar filtro de até ${n} estrela${n > 1 ? "s" : ""}` : `Filtrar até ${n} estrela${n > 1 ? "s" : ""}`}
            title={`Até ${n} estrela${n > 1 ? "s" : ""}`}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onBlur={() => setHover(null)}
            onClick={() => onChange(starFilterValue(value, n))}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M12 2.6l2.9 5.87 6.48.94-4.69 4.57 1.11 6.45L12 17.38l-5.8 3.05 1.11-6.45L2.62 9.41l6.48-.94L12 2.6z" />
            </svg>
          </button>
        ))}
        <span className="star-filter-text" aria-live="polite">
          {value != null ? `até ${value} estrela${value > 1 ? "s" : ""}` : "qualquer nota"}
        </span>
      </div>
    </div>
  );
}
