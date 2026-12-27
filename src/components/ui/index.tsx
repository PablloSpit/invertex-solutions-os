"use client";
/**
 * Componentes globais do InVertex Design System v1.0 (Fase 1).
 * Consolida os padrões que já existiam nas telas (classes .btn, .field,
 * .card, .tabs, .badge, .empty-state) numa API reutilizável, sem mudar
 * a identidade aprovada. Tokens e regras em docs/DESIGN-SYSTEM.md.
 * Tela nova usa estes componentes; tela antiga migra aos poucos.
 */
import {
  useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes,
  type InputHTMLAttributes, type PointerEvent as ReactPointerEvent,
  type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { canModule, type PermissionAction, type PermissionModule, type RolePermissionRow } from "@/lib/domain/permissions";
import { friendlyError } from "@/lib/domain/display-text";
import type { AppRole } from "@/lib/domain/types";
import {
  brDateToIso, isoToBRDate, maskBRDate,
} from "@/lib/domain/products";

export { UserAvatar } from "@/components/UserAvatar";

/* ------------------------------------------------------------------ botões */
type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export function Button({
  variant = "primary", size, loading, className = "", children, disabled, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant; size?: "sm"; loading?: boolean;
}) {
  const cls = [
    "btn",
    variant === "primary" ? "btn-primary" : variant === "secondary"
      ? "btn-secondary" : variant === "danger" ? "btn-danger" : "btn-ghost",
    size === "sm" ? "btn-sm" : "",
    className,
  ].filter(Boolean).join(" ");
  return (
    <button type="button" className={cls} disabled={disabled || loading} {...rest}>
      {loading ? "Processando…" : children}
    </button>
  );
}

export function IconButton({
  label, className = "", children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label}
      className={`icon-btn ${className}`} {...rest}>
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ campos */
export function Field({
  label, hint, children,
}: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      {label}
      {children}
      {hint && <small className="field-hint">{hint}</small>}
    </label>
  );
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} />;
}

/**
 * Data sempre dd/mm/aaaa, independente do idioma do navegador.
 * Valor externo continua ISO (aaaa-mm-dd) para o banco/API.
 */
export function DateInputBR({
  value, onValueChange, ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: string; onValueChange: (iso: string) => void;
}) {
  const [display, setDisplay] = useState(() => isoToBRDate(value));
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setDisplay(isoToBRDate(value));
  }
  return (
    <input {...rest} type="text" inputMode="numeric" autoComplete="off"
      placeholder="dd/mm/aaaa" maxLength={10} value={display}
      onChange={(event) => {
        const masked = maskBRDate(event.target.value);
        setDisplay(masked);
        const iso = brDateToIso(masked);
        if (iso) onValueChange(iso);
        else if (!masked) onValueChange("");
      }}
      onBlur={() => setDisplay(isoToBRDate(value))} />
  );
}

export function SearchInput({
  label = "Buscar", className = "", ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  return (
    <span className={`search-input ${className}`}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" aria-hidden="true" focusable="false">
        <circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" />
      </svg>
      <input type="search" aria-label={label} {...rest} />
    </span>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="filter-bar" role="search">{children}</div>;
}

/* ------------------------------------------------------------------ dados */
export function StatCard({
  label, value, hint,
}: { label: string; value: ReactNode; hint?: string }) {
  return (
    <section className="card metric-card">
      <p className="metric-label">{label}</p>
      <p className="metric-value">{value}</p>
      {hint && <p className="metric-hint">{hint}</p>}
    </section>
  );
}

export function StatusBadge({
  tone = "neutral", children,
}: { tone?: "ok" | "warn" | "danger" | "neutral" | "info"; children: ReactNode }) {
  const cls = tone === "info" ? "badge"
    : `badge badge-${tone}`;
  return <span className={cls}>{children}</span>;
}

export function DataTable({
  caption, columns, children,
}: { caption: string; columns: string[]; children: ReactNode }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ estados */
export function EmptyState({
  title, text, action,
}: { title: string; text?: string; action?: ReactNode }) {
  return (
    <section className="empty-state">
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {action}
    </section>
  );
}

export function LoadingState({ text = "Carregando…" }: { text?: string }) {
  return <p className="loading-note" role="status">{text}</p>;
}

export function ErrorState({
  title = "Não foi possível carregar", text, onRetry,
}: { title?: string; text?: string; onRetry?: () => void }) {
  return (
    <section className="empty-state" role="alert">
      <h2>{title}</h2>
      {text && <p>{friendlyError(text)}</p>}
      {onRetry && (
        <Button variant="ghost" onClick={onRetry}>Tentar de novo</Button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ abas */
/**
 * Fileira de abas rolável no desktop e no celular (26/12/2026):
 * botões ‹ › clicáveis quando há abas escondidas, arrastar com o
 * mouse para rolar e aba ativa trazida para a vista. No toque, a
 * rolagem continua a nativa do aparelho.
 */
export function ScrollableTabRow({
  label, activeKey, className = "", rowClassName = "", children,
}: {
  label: string;
  /** Muda quando a aba ativa muda: ela é trazida para a vista. */
  activeKey?: string;
  className?: string;
  rowClassName?: string;
  children: ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startScroll: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const firstActiveRef = useRef(true);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [dragging, setDragging] = useState(false);

  const updateArrows = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateArrows();
    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(updateArrows) : null;
    observer?.observe(el);
    if (el.firstElementChild) observer?.observe(el.firstElementChild);
    window.addEventListener("resize", updateArrows);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateArrows);
    };
  }, [updateArrows, children]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || activeKey === undefined) return;
    const active = el.querySelector<HTMLElement>('[aria-selected="true"], [aria-pressed="true"]');
    if (active) {
      const behavior = firstActiveRef.current
        || window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto" : "smooth";
      active.scrollIntoView({ behavior, block: "nearest", inline: "nearest" });
    }
    firstActiveRef.current = false;
    const timer = setTimeout(updateArrows, 350);
    return () => clearTimeout(timer);
  }, [activeKey, updateArrows]);

  const scrollByPage = (direction: 1 | -1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto" : "smooth";
    el.scrollBy({
      left: direction * Math.max(240, el.clientWidth * 0.7), behavior,
    });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    dragRef.current = {
      startX: event.clientX, startScroll: el.scrollLeft, moved: false,
    };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = scrollerRef.current;
    if (!drag || !el) return;
    const dx = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) > 6) {
      drag.moved = true;
      setDragging(true);
    }
    if (drag.moved) el.scrollLeft = drag.startScroll - dx;
  };
  const endDrag = () => {
    if (dragRef.current?.moved) suppressClickRef.current = true;
    dragRef.current = null;
    setDragging(false);
    updateArrows();
  };

  const hasOverflow = canPrev || canNext;
  return (
    <div className={`tabs-scroll ${className}`.trim()}>
      {hasOverflow && (
        <button type="button" className="tabs-scroll-btn"
          aria-label={`Rolar ${label} para a esquerda`}
          disabled={!canPrev} onClick={() => scrollByPage(-1)}>
          ‹
        </button>
      )}
      <div ref={scrollerRef} role="tablist" aria-label={label}
        className={`tabs ${rowClassName}${dragging ? " is-dragging" : ""}`.trim()}
        onScroll={updateArrows}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={endDrag}
        onClickCapture={(event) => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false;
            event.preventDefault();
            event.stopPropagation();
          }
        }}>
        {children}
      </div>
      {hasOverflow && (
        <button type="button" className="tabs-scroll-btn"
          aria-label={`Rolar ${label} para a direita`}
          disabled={!canNext} onClick={() => scrollByPage(1)}>
          ›
        </button>
      )}
    </div>
  );
}

export function Tabs<T extends string>({
  tabs, value, onChange, label,
}: {
  tabs: { id: T; label: string; count?: number }[];
  value: T; onChange: (id: T) => void; label: string;
}) {
  return (
    <ScrollableTabRow label={label} activeKey={value}>
      {tabs.map((tab) => (
        <button key={tab.id} type="button" role="tab"
          aria-selected={value === tab.id}
          className={value === tab.id ? "tab active" : "tab"}
          onClick={() => onChange(tab.id)}>
          {tab.label}
          {tab.count !== undefined && <span className="tab-count">{tab.count}</span>}
        </button>
      ))}
    </ScrollableTabRow>
  );
}

/* ------------------------------------------------------------------ modal/drawer */
export function Modal({
  open, title, onClose, children, footer,
}: {
  open: boolean; title: string; onClose: () => void;
  children: ReactNode; footer?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    ref.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-overlay" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}
        ref={ref} tabIndex={-1} onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <IconButton label="Fechar" onClick={onClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M5 5l14 14M19 5L5 19" />
            </svg>
          </IconButton>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open, title, text, confirmLabel = "Confirmar", danger, loading,
  onConfirm, onCancel,
}: {
  open: boolean; title: string; text: string; confirmLabel?: string;
  danger?: boolean; loading?: boolean;
  onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} footer={(
      <>
        <Button variant="ghost" onClick={onCancel} disabled={loading}>Cancelar</Button>
        <Button variant={danger ? "danger" : "primary"} loading={loading}
          onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </>
    )}>
      <p>{text}</p>
    </Modal>
  );
}

export function Drawer({
  open, title, onClose, children,
}: {
  open: boolean; title: string; onClose: () => void; children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-overlay" role="presentation" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}
        onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <IconButton label="Fechar" onClick={onClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M5 5l14 14M19 5L5 19" />
            </svg>
          </IconButton>
        </div>
        <div className="modal-body">{children}</div>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ toast */
export function Toast({
  message, tone = "ok",
}: { message: string | null; tone?: "ok" | "error" }) {
  if (!message) return null;
  return (
    <div className={`toast toast-${tone}`} role={tone === "error" ? "alert" : "status"}>
      {message}
    </div>
  );
}

export function useToast(timeoutMs = 4200) {
  const [toast, setToast] = useState<{ message: string; tone: "ok" | "error" } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = (message: string, tone: "ok" | "error" = "ok") => {
    setToast({ message: tone === "error" ? friendlyError(message) : message, tone });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), timeoutMs);
  };
  return { toast, showToast: show };
}

/* ------------------------------------------------------------------ página */
export function PageHeader({
  eyebrow, title, help, actions,
}: {
  eyebrow?: string; title: string;
  /** Ajuda bem curta: uma linha por tela (decisão do Pabllo). */
  help: string; actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="page-head-row">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1>{title}</h1>
          <p className="lead">{help}</p>
        </div>
        {actions && <div className="actions">{actions}</div>}
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ permissão */
export function PermissionGate({
  role, module, action, overrides, fallback = null, children,
}: {
  role: AppRole | null; module: PermissionModule; action: PermissionAction;
  overrides?: RolePermissionRow[]; fallback?: ReactNode; children: ReactNode;
}) {
  if (!role || !canModule(role, module, action, overrides)) return <>{fallback}</>;
  return <>{children}</>;
}
