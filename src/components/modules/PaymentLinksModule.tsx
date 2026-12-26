"use client";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createModulesData } from "@/lib/data/modules";
import { DEFAULT_PRICING } from "@/lib/domain/pricing";
import {
  PAYMENT_LINK_CATEGORIES, buildPaymentLinks, filterPaymentLinks,
  groupPaymentLinks,
  type PaymentLinkCategory, type PaymentLinkItem,
} from "@/lib/domain/payment-links";
import { ModuleState, useModuleLoad } from "./shared";

/**
 * Aba Links de pagamento: fechar com o cliente sem abrir a Cakto.
 * Filtro por categoria, valor de cada oferta e Copiar em um toque.
 * Oferta sem link colado em Configurações aparece pendente — o sistema
 * nunca inventa URL de checkout.
 */
export function PaymentLinksModule() {
  const db = useMemo(() => createModulesData(), []);
  const state = useModuleLoad(async () => {
    const [pricing, links] = await Promise.all([
      db.getPricingSettings(), db.getPaymentLinks(),
    ]);
    return {
      data: {
        pricing: pricing.data, links: links.data.links,
        ownerKey: links.data.ownerKey, ownerLabel: links.data.ownerLabel,
      },
      configured: pricing.configured,
      error: pricing.error ?? links.error,
    };
  }, {
    pricing: DEFAULT_PRICING, links: {} as Record<string, string>,
    ownerKey: null as string | null, ownerLabel: null as string | null,
  });

  const [category, setCategory] = useState<PaymentLinkCategory>("todos");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const items = useMemo(
    () => buildPaymentLinks(
      state.data.pricing, state.data.links, state.data.ownerKey),
    [state.data.pricing, state.data.links, state.data.ownerKey],
  );
  const visible = filterPaymentLinks(items, category);
  const ready = items.filter((item) => item.url).length;

  async function copy(item: PaymentLinkItem) {
    if (!item.url) return;
    try {
      await navigator.clipboard.writeText(item.url);
      setCopyError(null);
      setCopiedKey(item.key);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      setCopiedKey(null);
      setCopyError(
        "Não consegui copiar automaticamente. Abra o link e copie da barra do navegador.",
      );
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Fechar sem abrir a Cakto</p>
        <h1>Links de pagamento</h1>
        <p className="lead">
          Estes são os seus links, da sua Cakto
          {state.data.ownerLabel ? ` (${state.data.ownerLabel})` : ""} —
          cada sócio vê só os próprios. Escolha a categoria, confira o
          valor e copie o link para mandar ao cliente. {ready} de{" "}
          {items.length} ofertas já têm link.
        </p>
      </header>

      <ModuleState {...state} />
      {copyError && <p className="alert alert-error" role="alert">{copyError}</p>}
      <p className="sr-only" role="status" aria-live="polite">
        {copiedKey ? "Link copiado." : ""}
      </p>

      {!state.loading && state.configured && !state.error && (
        <>
          <div className="paylink-filters" role="group" aria-label="Filtrar por categoria">
            {PAYMENT_LINK_CATEGORIES.map((cat) => (
              <button
                key={cat.id} type="button"
                className={`btn ${category === cat.id ? "btn-secondary" : "btn-ghost"}`}
                aria-pressed={category === cat.id}
                onClick={() => { setCategory(cat.id); setExpandedKey(null); }}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {(category === "todos"
            ? groupPaymentLinks(visible)
            : [{ id: category, label: "", items: visible }]
          ).map((group) => (
            <section key={group.id} aria-label={group.label || undefined}>
              {group.label && (
                <h2 className="paylink-group-title">{group.label}</h2>
              )}
              <div className="paylink-grid">
                {group.items.map((item) => {
                  const expanded = expandedKey === item.key;
                  return (
                    <section className="card paylink-card" key={item.key}>
                      <button
                        type="button" className="paylink-toggle"
                        aria-expanded={expanded}
                        aria-controls={`paylink-${item.key}`}
                        onClick={() => setExpandedKey(expanded ? null : item.key)}
                      >
                        <span className="paylink-name">{item.label}</span>
                        <span className="badge">{item.priceLabel}</span>
                        <span
                          className={`paylink-chevron${expanded ? " is-open" : ""}`}
                          aria-hidden="true"
                        >
                          ▾
                        </span>
                      </button>
                      {expanded && (
                        <div id={`paylink-${item.key}`} className="paylink-body">
                          {item.url ? (
                            <span className="actions">
                              <button
                                type="button"
                                className={`btn ${copiedKey === item.key ? "btn-secondary" : "btn-primary"}`}
                                onClick={() => void copy(item)}
                              >
                                {copiedKey === item.key ? "Copiado ✓" : "Copiar link"}
                              </button>
                              <a className="btn btn-ghost" href={item.url}
                                target="_blank" rel="noreferrer">
                                Abrir
                              </a>
                            </span>
                          ) : (
                            <>
                              <p className="note">
                                Link ainda não cadastrado. Cole o checkout
                                desta oferta em Configurações para ele
                                aparecer aqui.
                              </p>
                              <span className="actions">
                                <Link className="btn btn-ghost" href="/configuracoes">
                                  Cadastrar em Configurações
                                </Link>
                              </span>
                            </>
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            </section>
          ))}
          {visible.length === 0 && (
            <p className="note">Nenhuma oferta nesta categoria.</p>
          )}
        </>
      )}
    </div>
  );
}
