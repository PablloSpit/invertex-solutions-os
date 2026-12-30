"use client";
/**
 * Componentes globais do InVertex Design System v1.0 (Fase 1).
 * Consolida os padrões que já existiam nas telas (classes .btn, .field,
 * .card, .tabs, .badge, .empty-state) numa API reutilizável, sem mudar
 * a identidade aprovada. Tokens e regras em docs/DESIGN-SYSTEM.md.
 * Tela nova usa estes componentes; tela antiga migra aos poucos.
 */
import {
  useCallback, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes, type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { canModule, type PermissionAction, type PermissionModule, type RolePermissionRow } from "@/lib/domain/permissions";
import { fadeOutCopy, growFromTouch } from "@/lib/client/motion";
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

/** Páginas da lista; some quando tudo cabe em uma página só. */
export function Pager({ page, hasNext, onChange }: {
  page: number; hasNext: boolean; onChange: (page: number) => void;
}) {
  if (page <= 1 && !hasNext) return null;
  return (
    <span className="pager">
      <Button variant="ghost" size="sm" disabled={page <= 1}
        onClick={() => onChange(page - 1)}>Anterior</Button>
      <span>Página {page}</span>
      <Button variant="ghost" size="sm" disabled={!hasNext}
        onClick={() => onChange(page + 1)}>Próxima</Button>
    </span>
  );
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
  // No celular cada linha vira cartão e o CSS escreve o nome da coluna.
  const names = Object.fromEntries(columns.map((column, index) =>
    [`--c${index + 1}`, JSON.stringify(column)])) as CSSProperties;
  return (
    <div className="table-wrap">
      <table className="data-table" style={names}>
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
const FOCUSABLE = [
  "a[href]", "button:not([disabled])", "input:not([disabled])",
  "select:not([disabled])", "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/** Janelas abertas, da primeira à última; só a última responde ao teclado. */
const openDialogs: HTMLElement[] = [];

/** Devolve o foco a quem abriu; se ainda estiver salvando, espera liberar. */
function restoreFocus(opener: HTMLElement | null) {
  if (!opener?.isConnected) return;
  opener.focus();
  if (!opener.matches(":disabled")) return;
  const observer = new MutationObserver(() => {
    if (opener.matches(":disabled")) return;
    observer.disconnect();
    if (document.activeElement === document.body) opener.focus();
  });
  observer.observe(opener, { attributes: true, attributeFilter: ["disabled"] });
}

/**
 * Comportamento comum das janelas: foco entra ao abrir, fica preso dentro
 * e volta para quem abriu. Esc, X e clique fora não fecham durante o
 * salvamento, e arrastar de dentro para fora não conta como clique fora.
 */
function useDialog<T extends HTMLElement>(
  open: boolean, onClose: () => void, busy: boolean,
) {
  const ref = useRef<T>(null);
  const lastFocused = useRef<HTMLElement | null>(null);
  const pressedOutside = useRef(false);
  const requestClose = () => { if (!busy) onClose(); };
  // Sempre a versão atual: trocar onClose não pode refocar a caixa.
  const latestClose = useRef(requestClose);
  useEffect(() => { latestClose.current = requestClose; });

  useLayoutEffect(() => {
    const box = ref.current;
    const overlay = box?.parentElement;
    if (!open || !box || !overlay) return;
    growFromTouch(box);
    let scrollTop = 0;
    const onScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.classList.contains("modal-body")) {
        scrollTop = target.scrollTop;
      }
    };
    box.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      // Só sai de cena quando a janela realmente deixou a tela.
      queueMicrotask(() => {
        if (!box.isConnected) fadeOutCopy(overlay, scrollTop);
      });
    };
  }, [open]);

  useEffect(() => {
    const box = ref.current;
    if (!open || !box) return;
    const opener = document.activeElement instanceof HTMLElement
      ? document.activeElement : null;
    openDialogs.push(box);
    box.focus();
    const onKey = (event: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== box) return;
      if (event.key === "Escape") { latestClose.current(); return; }
      if (event.key !== "Tab") return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)]
        .filter((item) => item.getClientRects().length > 0);
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!first || !last) {
        event.preventDefault();
        box.focus();
      } else if (event.shiftKey && (active === first || active === box)) {
        event.preventDefault();
        last.focus();
      } else if (!box.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      openDialogs.splice(openDialogs.indexOf(box), 1);
      restoreFocus(opener);
    };
  }, [open]);

  // O botão em uso fica desligado ao salvar e perderia o foco: a caixa
  // segura enquanto salva e devolve ao mesmo ponto se der erro.
  useEffect(() => {
    const box = ref.current;
    if (!open || !box) return;
    const active = document.activeElement;
    if (busy) {
      lastFocused.current = active instanceof HTMLElement && active !== box
        && box.contains(active) ? active : null;
      box.focus();
    } else if (active === box) {
      lastFocused.current?.focus();
      lastFocused.current = null;
    }
  }, [open, busy]);

  const overlayProps = {
    onPointerDown: (event: ReactPointerEvent) => {
      pressedOutside.current = event.target === event.currentTarget;
    },
    onClick: (event: ReactMouseEvent) => {
      if (event.target === event.currentTarget && pressedOutside.current) {
        requestClose();
      }
    },
  };
  return { ref, requestClose, overlayProps };
}

export function Modal({
  open, title, onClose, children, footer, error, busy = false, wide = false,
  className = "",
}: {
  open: boolean; title: string; onClose: () => void;
  children: ReactNode; footer?: ReactNode;
  /** Aviso curto, fixo acima dos botões; a janela continua aberta. */
  error?: string | null;
  /** Salvando: a janela não fecha até terminar. */
  busy?: boolean;
  /** Formulário com itens ou muitas colunas. */
  wide?: boolean;
  /** Ajuste fino de uma janela específica (ex.: modal-audio). */
  className?: string;
}) {
  const { ref, requestClose, overlayProps } =
    useDialog<HTMLDivElement>(open, onClose, busy);
  if (!open) return null;
  // Portal no body: dentro de .content (will-change:transform) o
  // position:fixed fica preso à página e a telinha corta topo/botões
  // no celular. No body, fixed é a tela de verdade.
  return createPortal(
    <div className="modal-overlay" role="presentation" {...overlayProps}>
      <div className={`modal${wide ? " modal-wide" : ""}${className ? ` ${className}` : ""}`} role="dialog" aria-modal="true" aria-label={title}
        aria-busy={busy} ref={ref} tabIndex={-1}>
        <div className="modal-head">
          <h2>{title}</h2>
          <IconButton label="Fechar" onClick={requestClose} disabled={busy}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M5 5l14 14M19 5L5 19" />
            </svg>
          </IconButton>
        </div>
        <div className="modal-body">{children}</div>
        {error && <p className="alert alert-error modal-error" role="alert">{error}</p>}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open, title, text, confirmLabel = "Confirmar", danger, loading, error,
  onConfirm, onCancel,
}: {
  open: boolean; title: string; text: string; confirmLabel?: string;
  danger?: boolean; loading?: boolean; error?: string | null;
  onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} error={error}
      busy={loading} footer={(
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
  const { ref, requestClose, overlayProps } =
    useDialog<HTMLElement>(open, onClose, false);
  if (!open) return null;
  return createPortal(
    <div className="modal-overlay" role="presentation" {...overlayProps}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}
        ref={ref} tabIndex={-1}>
        <div className="modal-head">
          <h2>{title}</h2>
          <IconButton label="Fechar" onClick={requestClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M5 5l14 14M19 5L5 19" />
            </svg>
          </IconButton>
        </div>
        <div className="modal-body">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ toast */
export function Toast({
  message, tone = "ok",
}: { message: string | null; tone?: "ok" | "error" }) {
  if (!message) return null;
  return createPortal(
    <div className={`toast toast-${tone}`} role={tone === "error" ? "alert" : "status"}>
      {message}
    </div>,
    document.body,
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
  title, meta, actions,
}: {
  title: string;
  /** Só informação viva (data, contagem); texto explicativo não entra. */
  meta?: string; actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="page-head-row">
        <div>
          <h1>{title}</h1>
          {meta && <p className="page-meta">{meta}</p>}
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
