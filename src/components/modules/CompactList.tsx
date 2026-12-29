"use client";
import { useState, type ReactNode } from "react";
import { FilterBar, Pager, SearchInput } from "@/components/ui";
import { enterList } from "@/lib/client/motion";
import { Chevron } from "./shared";

/** Compara sem acento e sem diferença de maiúscula. */
const plain = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Busca, filtro e páginas de uma lista já carregada. */
export function useCompactList<T>(items: T[], { search, filter, pageSize = 12 }: {
  search: (item: T) => string; filter?: (item: T) => string; pageSize?: number;
}) {
  const [query, setQueryState] = useState("");
  const [option, setOptionState] = useState("");
  const [page, setPage] = useState(1);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const found = items.filter((item) => {
    if (option && filter?.(item) !== option) return false;
    const text = plain(search(item));
    return words.every((word) => text.includes(word));
  });
  const last = Math.max(1, Math.ceil(found.length / pageSize));
  // Lista que encolheu volta para a última página que existe.
  const current = Math.min(page, last);
  return {
    query, option, page: current, setPage,
    setQuery: (value: string) => { setQueryState(value); setPage(1); },
    setOption: (value: string) => { setOptionState(value); setPage(1); },
    visible: found.slice((current - 1) * pageSize, current * pageSize),
    total: found.length, hasNext: current < last,
  };
}

export function CompactTools({ list, label, filterLabel, options, children }: {
  list: {
    query: string; option: string; page: number; hasNext: boolean;
    setQuery: (value: string) => void; setOption: (value: string) => void;
    setPage: (page: number) => void;
  };
  label: string; filterLabel?: string; options?: [string, string][];
  children?: ReactNode;
}) {
  return (
    <FilterBar>
      <SearchInput label={label} placeholder={label} value={list.query}
        onChange={(event) => list.setQuery(event.target.value)} />
      {options && (
        <select aria-label={filterLabel} value={list.option}
          onChange={(event) => list.setOption(event.target.value)}>
          <option value="">{filterLabel}</option>
          {options.map(([value, name]) => (
            <option key={value} value={value}>{name}</option>
          ))}
        </select>
      )}
      {children}
      <Pager page={list.page} hasNext={list.hasNext} onChange={list.setPage} />
    </FilterBar>
  );
}

export function CompactGrid({ children }: { children: ReactNode }) {
  return <ul className="compact-grid" ref={enterList}>{children}</ul>;
}

/** Cartão curto: nome, situação, uma linha de detalhes e as ações. */
/** Cartão que abre no lugar. `onToggle` recebe o botão tocado (ver useExpand). */
export function ExpandCard({ title, badge, meta, open, onToggle, actions, children }: {
  title: ReactNode; badge?: ReactNode; meta?: (string | null | undefined | false)[];
  open: boolean; onToggle: (touched: Element) => void;
  /** Ação principal e atalhos, sempre no alto do detalhe. */
  actions?: ReactNode; children?: ReactNode;
}) {
  return (
    <li className={`compact-item${open ? " is-open" : ""}`}>
      <button type="button" className="compact-open" aria-expanded={open}
        onClick={(event) => onToggle(event.currentTarget)}>
        <span className="compact-item-head">
          <strong>{title}</strong>
          <span className="compact-item-side">{badge}<Chevron /></span>
        </span>
        <span className="compact-item-meta">{(meta ?? []).filter(Boolean).join(" · ")}</span>
      </button>
      {open && (
        <div className="compact-detail" data-detail>
          {actions && <div className="actions">{actions}</div>}
          {children}
        </div>
      )}
    </li>
  );
}

export function CompactFacts({ facts }: { facts: [string, ReactNode][] }) {
  return (
    <dl className="compact-facts">
      {facts.filter(([, value]) => value).map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

export function CompactCard({ title, badge, meta, text, actions, children }: {
  title: ReactNode; badge?: ReactNode; meta?: (string | null | undefined | false)[];
  text?: string | null; actions?: ReactNode; children?: ReactNode;
}) {
  const details = (meta ?? []).filter(Boolean);
  return (
    <li className="compact-item">
      <div className="compact-item-head">
        <strong>{title}</strong>
        {badge}
      </div>
      {details.length > 0 && <p className="compact-item-meta">{details.join(" · ")}</p>}
      {text && <p className="compact-item-text">{text}</p>}
      {children}
      {actions && <div className="compact-item-actions">{actions}</div>}
    </li>
  );
}
