"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Button, DateInputBR, Field, FilterBar, Modal, PageHeader, SearchInput,
  Select, StatCard, StatusBadge, TextInput, Textarea,
} from "@/components/ui";
import {
  downloadBlob, ModuleState, useModuleLoad,
} from "@/components/modules/shared";
import { makePdf } from "@/components/modules/documentPdf";
import { parseDecimal, quoteServices } from "@/lib/domain/quote-draft";
import {
  addDaysKey, calculateQuoteFlow, filterQuotes, formatQuoteMoney,
  isOpenQuote, overdueFollowUps, publicQuoteView, quoteCurrency,
  quotePdfLines, quoteStateLabel, quoteWhatsappMessage, quoteWhatsappUrl,
  saoPauloToday, sellerReport, suggestFollowUp, summarizeQuotes,
  type QuoteCurrency, type QuoteRow,
} from "@/lib/domain/quoteflow";

type Row = Record<string, unknown>;
interface Quote extends QuoteRow { items: Row[] }
interface Payload {
  quotes: Quote[]; clients: Row[]; leads: Row[]; catalog: Row[];
  prices: Row[]; proposals: Row[];
  sellers: { id: string; name: string }[]; currentProfileId: string;
}
interface ItemDraft {
  serviceId: string; name: string; quantity: string; price: string;
  discount: string; increase: string; recurring: boolean;
}
const emptyItem = (): ItemDraft => ({
  serviceId: "", name: "", quantity: "1", price: "",
  discount: "", increase: "", recurring: false,
});
const dateBR = (key: string | null | undefined) => {
  if (!key) return "—";
  const [y, m, d] = key.slice(0, 10).split("-");
  return d && m && y ? `${d}/${m}/${y}` : key;
};
const tone = (state: string) => state === "aprovado" ? "ok" as const
  : state === "recusado" || state === "cancelado" ? "danger" as const
  : state === "enviado" ? "info" as const : "warn" as const;

/**
 * QuoteFlow: painel de orçamentos (BRL/USD separados, sem conversão),
 * criador com catálogo, link público de aprovação, WhatsApp manual
 * (wa.me), follow-up, IA por regras com dados reais, PDF e conversão
 * aprovado -> contrato + projeto. Cálculo final sempre no servidor.
 */
export function QuoteFlowModule() {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [period, setPeriod] = useState("90");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [currencyFilter, setCurrencyFilter] =
    useState<QuoteCurrency | "todas">("todas");
  const [stateFilter, setStateFilter] = useState("");
  const [sellerFilter, setSellerFilter] = useState("");
  const [search, setSearch] = useState("");

  const [creating, setCreating] = useState(false);
  const [partyKind, setPartyKind] = useState<"client" | "lead">("client");
  const [partyId, setPartyId] = useState("");
  const [proposalId, setProposalId] = useState("");
  const [currency, setCurrency] = useState<QuoteCurrency>("BRL");
  const [items, setItems] = useState<ItemDraft[]>([emptyItem()]);
  const [discount, setDiscount] = useState("");
  const [increase, setIncrease] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [deadline, setDeadline] = useState("");
  const [conditions, setConditions] = useState("");
  const [followUpOn, setFollowUpOn] = useState("");

  const [links, setLinks] = useState<Record<string, string>>({});
  const [followUpDraft, setFollowUpDraft] = useState<Record<string, string>>({});
  const [aiQuoteId, setAiQuoteId] = useState<string | null>(null);

  const {
    data, loading, error: loadError, reload: load,
  } = useModuleLoad<Payload | null>(async () => {
    const response = await fetch("/api/quoteflow");
    const payload = await response.json() as Payload & {
      ok: boolean; error?: string;
    };
    if (!payload.ok) {
      return {
        data: null, configured: true,
        error: payload.error ?? "Falha ao carregar.",
      };
    }
    return { data: payload, configured: true };
  }, null);

  const post = async (body: Row): Promise<Row> => {
    const response = await fetch("/api/quoteflow", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json() as Row & { ok: boolean };
    if (!payload.ok) {
      throw new Error(String(payload.error ?? "Falha na ação."));
    }
    return payload;
  };
  const act = async (key: string, run: () => Promise<string>) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      setNotice(await run());
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na ação.");
    } finally {
      setBusy(null);
    }
  };

  const services = useMemo(
    () => quoteServices(data?.catalog ?? [], data?.prices ?? []),
    [data]);
  const today = saoPauloToday();
  const periodFrom = period === "tudo" ? null
    : period === "custom" ? (from || null)
    : addDaysKey(today, -Number(period) + 1);
  const periodTo = period === "custom" ? (to || null) : today;
  const filtered = useMemo(() => filterQuotes(data?.quotes ?? [], {
    from: periodFrom, to: periodTo, currency: currencyFilter,
    state: stateFilter || null, search, sellerId: sellerFilter || null,
  }), [data, periodFrom, periodTo, currencyFilter, stateFilter, search,
    sellerFilter]);
  const currenciesShown: QuoteCurrency[] = currencyFilter === "todas"
    ? ["BRL", "USD"] : [currencyFilter];
  const overdue = useMemo(
    () => overdueFollowUps(data?.quotes ?? [], today), [data, today]);
  const report = useMemo(() => sellerReport(filtered), [filtered]);
  const aiQuote = data?.quotes.find((q) => q.id === aiQuoteId) ?? null;
  const ai = aiQuote ? suggestFollowUp(aiQuote, today) : null;
  const senderName = data?.sellers
    .find((s) => s.id === data.currentProfileId)?.name ?? null;

  const preview = useMemo(() => calculateQuoteFlow(
    items.map((item) => ({
      serviceId: item.serviceId || null,
      name: item.name
        || services.find((s) => s.id === item.serviceId)?.name || "Item",
      quantity: parseDecimal(item.quantity) ?? 0,
      unitPriceCents: parseDecimal(item.price) === null
        ? null : Math.round((parseDecimal(item.price) as number) * 100),
      discountPercent: parseDecimal(item.discount),
      increasePercent: parseDecimal(item.increase),
      recurring: item.recurring,
    })),
    {
      discountPercent: parseDecimal(discount),
      increasePercent: parseDecimal(increase),
    }), [items, services, discount, increase]);

  const patchItem = (index: number, values: Partial<ItemDraft>) =>
    setItems((current) => current.map((item, i) =>
      i === index ? { ...item, ...values } : item));

  const chooseService = (index: number, serviceId: string) => {
    const service = services.find((s) => s.id === serviceId);
    patchItem(index, {
      serviceId,
      name: service?.name ?? "",
      recurring: service?.recurring ?? false,
      // Catálogo é em real: só preenche preço em BRL. Em USD o preço é
      // digitado na moeda do orçamento (sem conversão).
      price: currency === "BRL" && service?.priceCents !== null
        && service?.priceCents !== undefined
        ? String(service.priceCents / 100).replace(".", ",") : "",
    });
  };

  const create = () => act("criar", async () => {
    if (!partyId) {
      throw new Error(partyKind === "client"
        ? "Escolha o cliente." : "Escolha o lead.");
    }
    if (!preview.ok) throw new Error(preview.errors.join(" "));
    const payload = await post({
      action: "criar",
      ...(partyKind === "client" ? { client_id: partyId } : { lead_id: partyId }),
      ...(proposalId ? { proposal_id: proposalId } : {}),
      currency,
      itens: items.map((item) => ({
        service_id: item.serviceId || null,
        name: item.name || null,
        quantity: parseDecimal(item.quantity),
        unit_price_cents: Math.round(
          (parseDecimal(item.price) as number) * 100),
        discount_percent: parseDecimal(item.discount),
        increase_percent: parseDecimal(item.increase),
        recurring: item.recurring,
      })),
      discount_percent: parseDecimal(discount),
      increase_percent: parseDecimal(increase),
      valid_until: validUntil || null,
      deadline: deadline || null,
      conditions: conditions || null,
      follow_up_on: followUpOn || null,
    });
    const created = payload.item as Row;
    setCreating(false);
    setItems([emptyItem()]);
    setPartyId("");
    setProposalId("");
    return `Orçamento nº ${String(created.number)} criado (${currency}). `
      + "Gere o link para enviar ao cliente.";
  });

  const generateLink = async (quote: Quote): Promise<string> => {
    const payload = await post({ action: "gerar_link", quote_id: quote.id });
    const url = String(payload.url);
    setLinks((current) => ({ ...current, [quote.id]: url }));
    return url;
  };

  const whatsapp = (quote: Quote) => act(`wa-${quote.id}`, async () => {
    const url = links[quote.id] ?? await generateLink(quote);
    const message = quoteWhatsappMessage({
      partyName: quote.party_name, number: quote.number,
      totalCents: quote.total_cents, recurringCents: quote.recurring_cents,
      currency: quoteCurrency(quote), validUntil: quote.valid_until,
      publicUrl: url, senderName,
    });
    const waUrl = quoteWhatsappUrl(quote.party_phone, message);
    if (!waUrl) {
      throw new Error("Sem telefone válido no cadastro. Link gerado: "
        + "copie e envie pelo canal que preferir.");
    }
    window.open(waUrl, "_blank", "noopener");
    return "WhatsApp aberto com a mensagem pronta. Confira e envie você mesmo — nada foi enviado automaticamente.";
  });

  const pdf = (quote: Quote) => act(`pdf-${quote.id}`, async () => {
    const view = publicQuoteView(quote, quote.items.map((item) => ({
      name: String(item.name ?? "Item"),
      description: (item.client_description as string | null) ?? null,
      unit: (item.unit as string | null) ?? null,
      quantity: Number(item.quantity ?? 1),
      unitPriceCents: item.unit_price_cents === null
        ? null : Number(item.unit_price_cents),
      discountPercent: Number(item.discount_percent ?? 0),
      increasePercent: Number(item.increase_percent ?? 0),
      recurring: Boolean(item.recurring),
      lineTotalCents: item.line_total_cents === null
        ? null : Number(item.line_total_cents),
    })));
    const blob = await makePdf({
      title: `Orçamento nº ${quote.number}`,
      subtitle: "QuoteFlow · InVertex Solutions",
      lines: quotePdfLines(view),
      footer: "InVertex Solutions",
    });
    downloadBlob(`orcamento-${quote.number}.pdf`, blob);
    return `PDF do orçamento nº ${quote.number} gerado.`;
  });

  const partyOptions = partyKind === "client" ? data?.clients ?? []
    : data?.leads ?? [];
  const proposalOptions = (data?.proposals ?? []).filter((p) =>
    partyId && (partyKind === "client"
      ? String(p.client_id) === partyId : String(p.lead_id) === partyId));

  return (
    <>
      <PageHeader title="QuoteFlow"
        meta="Orçamentos com link de aprovação, follow-up e conversão"
        actions={(
          <Button onClick={() => setCreating(true)}>Novo orçamento</Button>
        )} />
      {notice && <p className="alert alert-ok" role="status">{notice}</p>}
      {error && data && <p className="alert alert-error" role="alert">{error}</p>}
      <ModuleState loading={loading && !data} configured error={data ? null : loadError}
        reload={load}
        empty={Boolean(data) && (data?.quotes.length ?? 0) === 0 && !creating}
        emptyTitle="Nenhum orçamento ainda"
        emptyText="Crie o primeiro orçamento pelo botão Novo orçamento." />

      {data && (
        <>
          <FilterBar>
            <Field label="Período">
              <Select value={period} onChange={(e) => setPeriod(e.target.value)}>
                <option value="7">Últimos 7 dias</option>
                <option value="30">Últimos 30 dias</option>
                <option value="90">Últimos 90 dias</option>
                <option value="365">Último ano</option>
                <option value="tudo">Tudo</option>
                <option value="custom">Personalizado</option>
              </Select>
            </Field>
            {period === "custom" && (
              <>
                <Field label="De">
                  <DateInputBR value={from} onValueChange={setFrom} />
                </Field>
                <Field label="Até">
                  <DateInputBR value={to} onValueChange={setTo} />
                </Field>
              </>
            )}
            <Field label="Moeda">
              <Select value={currencyFilter}
                onChange={(e) => setCurrencyFilter(
                  e.target.value as QuoteCurrency | "todas")}>
                <option value="todas">BRL e USD (separadas)</option>
                <option value="BRL">Só real (BRL)</option>
                <option value="USD">Só dólar (USD)</option>
              </Select>
            </Field>
            <Field label="Estado">
              <Select value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value)}>
                <option value="">Todos</option>
                {["rascunho", "emitido", "enviado", "aprovado", "recusado",
                  "expirado", "cancelado"].map((state) => (
                  <option key={state} value={state}>
                    {quoteStateLabel(state)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Vendedor">
              <Select value={sellerFilter}
                onChange={(e) => setSellerFilter(e.target.value)}>
                <option value="">Todos</option>
                {data.sellers.map((seller) => (
                  <option key={seller.id} value={seller.id}>
                    {seller.name || "Vendedor"}
                  </option>
                ))}
              </Select>
            </Field>
            <SearchInput label="Buscar orçamento" value={search}
              placeholder="Número, cliente, lead…"
              onChange={(e) => setSearch(e.target.value)} />
          </FilterBar>
          <p className="note">
            BRL e USD nunca são somados nem convertidos: cada moeda tem
            seus próprios números.
          </p>

          {currenciesShown.map((code) => {
            const summary = summarizeQuotes(filtered, code, today);
            if (currencyFilter === "todas" && summary.total === 0) return null;
            return (
              <section key={code} aria-label={`Indicadores em ${code}`}>
                <h2 className="section-title">
                  {code === "BRL" ? "Real (BRL)" : "Dólar (USD)"}
                </h2>
                <div className="grid">
                  <StatCard label="Orçamentos" value={summary.total}
                    hint={`${summary.abertos} abertos · ${summary.enviados} enviados`} />
                  <StatCard label="Aprovados" value={summary.aprovados}
                    hint={`${summary.recusados} recusados · ${summary.expirados} expirados`} />
                  <StatCard label="Conversão"
                    value={summary.conversaoPercent === null
                      ? "Sem decisão" : `${summary.conversaoPercent}%`}
                    hint="Aprovados sobre aprovados + recusados" />
                  <StatCard label="Valor em aberto"
                    value={formatQuoteMoney(summary.valorAbertoCents, code)} />
                  <StatCard label="Valor aprovado"
                    value={formatQuoteMoney(summary.valorAprovadoCents, code)} />
                  <StatCard label="Ticket médio aprovado"
                    value={summary.ticketMedioAprovadoCents === null
                      ? "—"
                      : formatQuoteMoney(summary.ticketMedioAprovadoCents, code)} />
                  <StatCard label="Follow-ups vencidos"
                    value={summary.followUpsVencidos} />
                </div>
              </section>
            );
          })}

          {overdue.length > 0 && (
            <section className="card" aria-label="Follow-ups vencidos">
              <div className="card-head">
                <h2>Follow-ups vencidos ({overdue.length})</h2>
              </div>
              <ul>
                {overdue.map((quote) => (
                  <li key={quote.id}>
                    Nº {quote.number} · {quote.party_name ?? "Sem nome"} ·{" "}
                    {formatQuoteMoney(quote.total_cents, quoteCurrency(quote))}
                    {" "}· marcado para {dateBR(quote.follow_up_on)}
                    {quote.follow_up_note ? ` · ${quote.follow_up_note}` : ""}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Modal open={creating} wide title="Novo orçamento"
            onClose={() => setCreating(false)} busy={busy === "criar"}
            error={error}
            footer={(
              <>
                <Button variant="ghost" onClick={() => setCreating(false)}>
                  Cancelar
                </Button>
                <Button loading={busy === "criar"} onClick={() => void create()}>
                  Salvar orçamento
                </Button>
              </>
            )}>
              <div className="grid">
                <Field label="Para quem">
                  <Select value={partyKind} onChange={(e) => {
                    setPartyKind(e.target.value as "client" | "lead");
                    setPartyId("");
                    setProposalId("");
                  }}>
                    <option value="client">Cliente</option>
                    <option value="lead">Lead</option>
                  </Select>
                </Field>
                <Field label={partyKind === "client" ? "Cliente" : "Lead"}>
                  <Select value={partyId} onChange={(e) => {
                    setPartyId(e.target.value);
                    setProposalId("");
                  }}>
                    <option value="">Selecione</option>
                    {partyOptions.map((party) => (
                      <option key={String(party.id)} value={String(party.id)}>
                        {String(party.company_name ?? "Sem nome")}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Moeda">
                  <Select value={currency} onChange={(e) => {
                    setCurrency(e.target.value as QuoteCurrency);
                    setItems([emptyItem()]);
                  }}>
                    <option value="BRL">Real (BRL)</option>
                    <option value="USD">Dólar (USD) — preço digitado, sem conversão</option>
                  </Select>
                </Field>
                {proposalOptions.length > 0 && (
                  <Field label="Proposta vinculada (opcional)">
                    <Select value={proposalId}
                      onChange={(e) => setProposalId(e.target.value)}>
                      <option value="">Sem proposta</option>
                      {proposalOptions.map((proposal) => (
                        <option key={String(proposal.id)}
                          value={String(proposal.id)}>
                          {String(proposal.number)} · {String(proposal.title)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </div>
              {partyOptions.length === 0 && (
                <p className="note">
                  Nenhum {partyKind === "client" ? "cliente" : "lead"} cadastrado.{" "}
                  <Link href={partyKind === "client" ? "/clientes" : "/leads"}>
                    Cadastrar primeiro
                  </Link>.
                </p>
              )}
              {items.map((item, index) => (
                <div key={index} role="group" aria-label={`Item ${index + 1}`}
                  className="grid">
                  <Field label="Serviço do catálogo (ou item livre)">
                    <Select value={item.serviceId}
                      onChange={(e) => chooseService(index, e.target.value)}>
                      <option value="">Item livre</option>
                      {services.map((service) => (
                        <option key={service.id} value={service.id}>
                          {service.name}
                          {service.priceCents === null
                            ? " · sem preço no catálogo"
                            : ` · ${formatQuoteMoney(service.priceCents, "BRL")}${service.recurring ? "/mês" : ""}`}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Nome do item">
                    <TextInput value={item.name}
                      onChange={(e) => patchItem(index, { name: e.target.value })} />
                  </Field>
                  <Field label="Quantidade">
                    <TextInput inputMode="decimal" value={item.quantity}
                      onChange={(e) => patchItem(index, { quantity: e.target.value })} />
                  </Field>
                  <Field label={`Preço unitário (${currency})`}>
                    <TextInput inputMode="decimal" value={item.price}
                      placeholder={currency === "USD" ? "Ex.: 197,00" : "Ex.: 997,00"}
                      onChange={(e) => patchItem(index, { price: e.target.value })} />
                  </Field>
                  <Field label="Desconto do item %">
                    <TextInput inputMode="decimal" value={item.discount}
                      onChange={(e) => patchItem(index, { discount: e.target.value })} />
                  </Field>
                  <Field label="Aumento do item %">
                    <TextInput inputMode="decimal" value={item.increase}
                      onChange={(e) => patchItem(index, { increase: e.target.value })} />
                  </Field>
                  <Field label="Recorrente (mensal)">
                    <Select value={item.recurring ? "sim" : "nao"}
                      onChange={(e) => patchItem(index, {
                        recurring: e.target.value === "sim",
                      })}>
                      <option value="nao">Não — valor único</option>
                      <option value="sim">Sim — por mês</option>
                    </Select>
                  </Field>
                  {items.length > 1 && (
                    <Button variant="ghost" size="sm"
                      onClick={() => setItems(items.filter((_, i) => i !== index))}>
                      Remover item
                    </Button>
                  )}
                </div>
              ))}
              <Button variant="secondary" size="sm"
                onClick={() => setItems([...items, emptyItem()])}>
                Adicionar item
              </Button>
              <div className="grid">
                <Field label="Desconto geral %">
                  <TextInput inputMode="decimal" value={discount}
                    onChange={(e) => setDiscount(e.target.value)} />
                </Field>
                <Field label="Aumento geral %">
                  <TextInput inputMode="decimal" value={increase}
                    onChange={(e) => setIncrease(e.target.value)} />
                </Field>
                <Field label="Válido até">
                  <DateInputBR value={validUntil} onValueChange={setValidUntil} />
                </Field>
                <Field label="Follow-up em">
                  <DateInputBR value={followUpOn} onValueChange={setFollowUpOn} />
                </Field>
                <Field label="Prazo de entrega">
                  <TextInput value={deadline}
                    onChange={(e) => setDeadline(e.target.value)} />
                </Field>
              </div>
              <Field label="Condições">
                <Textarea value={conditions} rows={3}
                  onChange={(e) => setConditions(e.target.value)} />
              </Field>
              <p role="status">
                Prévia: subtotal {formatQuoteMoney(preview.subtotalCents, currency)}
                {preview.discountCents > 0
                  && ` · desconto −${formatQuoteMoney(preview.discountCents, currency)}`}
                {preview.increaseCents > 0
                  && ` · aumento +${formatQuoteMoney(preview.increaseCents, currency)}`}
                {" "}· <strong>Total {formatQuoteMoney(preview.totalCents, currency)}</strong>
                {preview.recurringCents > 0
                  && ` (inclui ${formatQuoteMoney(preview.recurringCents, currency)}/mês)`}
                . O servidor recalcula ao salvar.
              </p>
              {!preview.ok && items.some((i) => i.name || i.serviceId) && (
                <p className="note">{preview.errors.join(" ")}</p>
              )}
          </Modal>

          <section aria-label="Orçamentos">
            <h2 className="section-title">
              Orçamentos ({filtered.length})
            </h2>
            {filtered.length === 0 && (
              <p className="note">Nenhum orçamento neste filtro.</p>
            )}
            {filtered.map((quote) => {
              const code = quoteCurrency(quote);
              const open = isOpenQuote(quote);
              return (
                <article key={quote.id} className="card">
                  <div className="card-head">
                    <h3>
                      Nº {quote.number} · {quote.party_name ?? "Sem nome"}
                    </h3>
                    <StatusBadge tone={tone(quote.state)}>
                      {quoteStateLabel(quote.state)}
                    </StatusBadge>
                  </div>
                  <p>
                    <strong>{formatQuoteMoney(quote.total_cents, code)}</strong>
                    {quote.recurring_cents > 0
                      && ` (inclui ${formatQuoteMoney(quote.recurring_cents, code)}/mês)`}
                    {" "}· {code}
                    {quote.seller_name ? ` · vendedor: ${quote.seller_name}` : ""}
                    {quote.valid_until
                      ? ` · válido até ${dateBR(quote.valid_until)}` : ""}
                    {quote.follow_up_on
                      ? ` · follow-up ${dateBR(quote.follow_up_on)}` : ""}
                    {Number(quote.public_view_count ?? 0) > 0
                      ? ` · link aberto ${quote.public_view_count}×` : ""}
                    {quote.decision_name
                      ? ` · decisão de ${quote.decision_name}` : ""}
                  </p>
                  <p className="note">
                    {quote.items.map((item) =>
                      `${String(item.quantity)}× ${String(item.name)}`)
                      .join(" · ") || "Sem itens registrados"}
                    {quote.contract_id ? " · contrato gerado" : ""}
                    {quote.project_id ? " · projeto criado" : ""}
                  </p>
                  {links[quote.id] && (
                    <p className="note">
                      Link do cliente:{" "}
                      <a href={links[quote.id]} target="_blank" rel="noreferrer">
                        {links[quote.id]}
                      </a>{" "}
                      <Button variant="ghost" size="sm" onClick={() => {
                        void navigator.clipboard?.writeText(links[quote.id]);
                        setNotice("Link copiado.");
                      }}>Copiar</Button>
                    </p>
                  )}
                  <div className="actions">
                    {open && (
                      <Button size="sm" variant="secondary"
                        loading={busy === `link-${quote.id}`}
                        onClick={() => void act(`link-${quote.id}`, async () => {
                          await generateLink(quote);
                          return `Link do nº ${quote.number} gerado (o anterior, se havia, deixou de valer).`;
                        })}>
                        {quote.has_public_link ? "Gerar novo link" : "Gerar link"}
                      </Button>
                    )}
                    {open && (
                      <Button size="sm" variant="secondary"
                        loading={busy === `wa-${quote.id}`}
                        onClick={() => void whatsapp(quote)}>
                        WhatsApp (manual)
                      </Button>
                    )}
                    <Button size="sm" variant="secondary"
                      loading={busy === `pdf-${quote.id}`}
                      onClick={() => void pdf(quote)}>
                      PDF
                    </Button>
                    <Button size="sm" variant="ghost"
                      onClick={() => setAiQuoteId(aiQuoteId === quote.id ? null : quote.id)}>
                      IA: resumo e follow-up
                    </Button>
                    {quote.state === "aprovado" && !quote.contract_id && (
                      <Button size="sm"
                        loading={busy === `conv-${quote.id}`}
                        onClick={() => void act(`conv-${quote.id}`, async () => {
                          const result = await post({
                            action: "converter", quote_id: quote.id,
                          });
                          return result.alreadyConverted
                            ? "Contrato e projeto já existiam para este orçamento."
                            : "Contrato (rascunho) e projeto criados a partir do orçamento aprovado.";
                        })}>
                        Converter em contrato + projeto
                      </Button>
                    )}
                    {quote.contract_id && (
                      <Link href="/contratos">Ver contratos</Link>
                    )}
                    {open && (
                      <>
                        <Button size="sm" variant="ghost"
                          loading={busy === `ap-${quote.id}`}
                          onClick={() => void act(`ap-${quote.id}`, async () => {
                            await post({
                              action: "registrar_decisao",
                              quote_id: quote.id, decision: "aprovado",
                            });
                            return `Orçamento nº ${quote.number} marcado como aprovado.`;
                          })}>
                          Registrar aprovação
                        </Button>
                        <Button size="sm" variant="ghost"
                          loading={busy === `re-${quote.id}`}
                          onClick={() => void act(`re-${quote.id}`, async () => {
                            await post({
                              action: "registrar_decisao",
                              quote_id: quote.id, decision: "recusado",
                            });
                            return `Orçamento nº ${quote.number} marcado como recusado.`;
                          })}>
                          Registrar recusa
                        </Button>
                        {quote.has_public_link && (
                          <Button size="sm" variant="ghost"
                            loading={busy === `rev-${quote.id}`}
                            onClick={() => void act(`rev-${quote.id}`, async () => {
                              await post({
                                action: "revogar_link", quote_id: quote.id,
                              });
                              setLinks((current) => {
                                const copy = { ...current };
                                delete copy[quote.id];
                                return copy;
                              });
                              return `Link do nº ${quote.number} revogado.`;
                            })}>
                            Revogar link
                          </Button>
                        )}
                        <Button size="sm" variant="danger"
                          loading={busy === `ca-${quote.id}`}
                          onClick={() => void act(`ca-${quote.id}`, async () => {
                            await post({
                              action: "cancelar", quote_id: quote.id,
                            });
                            return `Orçamento nº ${quote.number} cancelado.`;
                          })}>
                          Cancelar
                        </Button>
                      </>
                    )}
                  </div>
                  {open && (
                    <div className="grid">
                      <Field label="Follow-up em">
                        <DateInputBR
                          value={followUpDraft[quote.id]
                            ?? quote.follow_up_on ?? ""}
                          onValueChange={(value) => setFollowUpDraft(
                            (current) => ({ ...current, [quote.id]: value }))} />
                      </Field>
                      <Button size="sm" variant="secondary"
                        loading={busy === `fu-${quote.id}`}
                        onClick={() => void act(`fu-${quote.id}`, async () => {
                          const value = followUpDraft[quote.id]
                            ?? quote.follow_up_on ?? "";
                          await post({
                            action: "followup", quote_id: quote.id,
                            follow_up_on: value || null,
                          });
                          return value
                            ? `Follow-up do nº ${quote.number} marcado para ${dateBR(value)}.`
                            : `Follow-up do nº ${quote.number} limpo.`;
                        })}>
                        Salvar follow-up
                      </Button>
                    </div>
                  )}
          {aiQuote && aiQuoteId === quote.id && ai && (
            <section className="note" aria-label="Sugestão por regras">
              <div className="card-head">
                <strong>IA por regras — resumo</strong>
                <Button variant="ghost" size="sm"
                  onClick={() => setAiQuoteId(null)}>Fechar</Button>
              </div>
              <p><strong>Resumo (só dados reais):</strong> {ai.summary}</p>
              <p>
                <strong>Follow-up sugerido:</strong>{" "}
                {ai.date ? dateBR(ai.date) : "não se aplica"} — {ai.reason}
              </p>
              {ai.messageDraft && (
                <p><strong>Rascunho de mensagem:</strong> {ai.messageDraft}</p>
              )}
              {ai.date && isOpenQuote(aiQuote) && (
                <Button size="sm" loading={busy === `ai-fu-${aiQuote.id}`}
                  onClick={() => void act(`ai-fu-${aiQuote.id}`, async () => {
                    await post({
                      action: "followup", quote_id: aiQuote.id,
                      follow_up_on: ai.date,
                      follow_up_note: ai.reason,
                    });
                    return `Follow-up do nº ${aiQuote.number} marcado para ${dateBR(ai.date)}.`;
                  })}>
                  Marcar follow-up sugerido
                </Button>
              )}
            </section>
          )}

                </article>
              );
            })}
          </section>

          <section className="card" aria-label="Relatório por vendedor">
            <div className="card-head">
              <h2>Relatório por vendedor (período filtrado)</h2>
            </div>
            {report.length === 0 ? (
              <p className="note">Sem orçamentos no período.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Vendedor</th><th>Moeda</th><th>Orçamentos</th>
                      <th>Aprovados</th><th>Recusados</th><th>Conversão</th>
                      <th>Valor aprovado</th><th>Ticket médio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.map((row) => (
                      <tr key={`${row.sellerId}-${row.currency}`}>
                        <td>{row.sellerName}</td>
                        <td>{row.currency}</td>
                        <td>{row.total}</td>
                        <td>{row.aprovados}</td>
                        <td>{row.recusados}</td>
                        <td>{row.conversaoPercent === null
                          ? "Sem decisão" : `${row.conversaoPercent}%`}</td>
                        <td>{formatQuoteMoney(
                          row.valorAprovadoCents, row.currency)}</td>
                        <td>{row.ticketMedioAprovadoCents === null
                          ? "—" : formatQuoteMoney(
                            row.ticketMedioAprovadoCents, row.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
