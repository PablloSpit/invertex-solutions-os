"use client";
import { confirmar, perguntar } from "@/components/ui/confirm";
import { displayLabel, friendlyError, reaisToCents } from "@/lib/domain/display-text";
import { plural } from "@/lib/domain/plural";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  EXPANSION_MODULE_LABELS, formatCentsBRL, maskDocument, nextRequestStates,
  QUOTE_DECIDABLE, QUOTE_ISSUABLE,
} from "@/lib/domain/expansion";
import {
  caktoSellerLabel, formatCaktoAmount, summarizeCaktoBySeller,
} from "@/lib/domain/cakto";
import { quoteServices, quoteStateLabel } from "@/lib/domain/quote-draft";
import { QuoteCreateModal } from "@/components/modules/QuoteCreateModal";
import { AddBox } from "./shared";
import {
  OFFICIAL_PRODUCTS, officialProductLabel, type OfficialProductId,
} from "@/lib/domain/pricing";
import {
  Button, DataTable, EmptyState, ErrorState, Field, FilterBar,
  LoadingState, PageHeader, Pager, SearchInput, Select, StatCard, StatusBadge,
  TextInput, Textarea,
} from "@/components/ui";

type Row = Record<string, unknown>;
type TabId = "pendencias" | "solicitacoes" | "escopo" | "aprovacoes"
  | "orcamentos" | "financeiro" | "monitor" | "google" | "regras";

/**
 * Cada aba é uma área própria, com título e ajuda específicos
 * (pedido do Pabllo em 26/12/2026): entrar por Orçamentos mostra
 * Orçamentos, entrar por Solicitações mostra Solicitações — sem
 * misturar uma coisa com a outra no cabeçalho.
 */
const SECTIONS: Record<TabId, { title: string }> = {
  pendencias: { title: "Pendências" },
  solicitacoes: { title: "Solicitações" },
  escopo: { title: "Escopo contratado" },
  aprovacoes: { title: "Aprovações formais" },
  orcamentos: { title: "Orçamentos" },
  financeiro: { title: "Cakto e Infinity" },
  monitor: { title: "InVertex Monitor" },
  google: { title: "Google Connect" },
  regras: { title: "Regras de automação" },
};

async function api(path: string, init?: RequestInit) {
  const response = await fetch(path, init);
  const payload = await response.json().catch(() => null) as
    (Row & { ok?: boolean; error?: string }) | null;
  if (!response.ok || payload?.ok === false) {
    throw new Error(payload?.error ?? "Falha na operação.");
  }
  return payload as Row;
}

const list = (resource: string, params = "") =>
  api(`/api/expansao?recurso=${resource}${params}`);
const act = (body: Row) => api("/api/expansao", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
const text = (row: Row, key: string) => String(row[key] ?? "—");

/** Nomes legíveis das conexões (nunca o código técnico na tela). */
const PROVIDER_LABELS: Record<string, string> = {
  google_calendar: "Google Agenda",
  google_ga4: "Google Analytics (GA4)",
  google_search_console: "Google Search Console",
  google_business: "Perfil da Empresa no Google",
  google_ads: "Google Ads",
  assinatura: "Assinatura eletrônica",
  cakto: "Cakto",
};
const CONNECTION_STATE_LABELS: Record<string, string> = {
  nao_conectado: "Não conectado", conectado: "Conectado",
  sincronizando: "Sincronizando", parcial: "Parcial", erro: "Erro",
  reconexao_necessaria: "Precisa reconectar",
};
const providerLabel = (value: unknown) =>
  PROVIDER_LABELS[String(value)] ?? String(value ?? "—").replace(/_/g, " ");
const connectionStateLabel = (value: unknown) =>
  CONNECTION_STATE_LABELS[String(value)] ?? String(value ?? "—").replace(/_/g, " ");

/** Guia de conexão dos módulos que dependem de credencial/decisão. */
const CONNECT_GUIDES: Record<string, { steps: string[]; href: string; label: string }> = {
  assinatura_eletronica: {
    steps: ["A assinatura interna por link de 15 minutos já está ativa em Assinatura de contratos.",
      "Para usar outro provedor, os sócios escolhem e contratam o fornecedor.",
      "Com a conta contratada, a conexão é ligada e testada com um contrato."],
    href: "/assinatura-contratos", label: "Abrir assinatura de contratos",
  },
  google_calendar: {
    steps: ["Separe a conta Google dona da agenda.", "Autorize a leitura da agenda.",
      "Volte aqui para conferir a conexão."],
    href: "/google-connect", label: "Conectar Google Agenda",
  },
  google_connect: {
    steps: ["Separe a conta Google dona dos acessos.", "Autorize a leitura de Analytics, Search Console, Ads e Perfil da Empresa.",
      "Volte aqui para conferir cada conexão."],
    href: "/google-connect", label: "Conectar Google",
  },
};
const dateBr = (value: unknown) => value
  ? new Date(String(value)).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
  }) : "—";
/** Data sem hora (AAAA-MM-DD) em dia, mês e ano. */
const dayBr = (value: unknown) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "—";
};
const period = (from: unknown, until: unknown) => {
  if (!from && !until) return "—";
  if (!until) return `Desde ${dayBr(from)}`;
  if (!from) return `Até ${dayBr(until)}`;
  return `${dayBr(from)} a ${dayBr(until)}`;
};
/** Resumo da simulação em palavras, no lugar do dado bruto. */
const simulationText = (plans: unknown) => {
  const list = Array.isArray(plans) ? plans as { decision?: string }[] : [];
  const total = list.filter((plan) => plan.decision === "executar").length;
  return total > 0
    ? `Simulação: ${plural(total, "regra seria executada", "regras seriam executadas")}. Nada foi gravado nem enviado.`
    : "Simulação: nenhuma regra seria executada. Nada foi gravado nem enviado.";
};
const cents = (value: unknown) => formatCentsBRL(
  typeof value === "number" ? value : null);
/** Valor na moeda original do pagamento (BRL/USD), nunca disfarçado. */
const centsCurrency = (value: unknown, currency: unknown) => (
  typeof value === "number"
    ? formatCaktoAmount(value, typeof currency === "string" ? currency : "BRL")
    : "—");

/**
 * Expansão (Especificação Mestra 24/12/2026): os 11 módulos em abas,
 * com listas reais (busca/filtro/paginação/exportação por permissão),
 * formulários validados e estados completos. Módulo dependente de
 * decisão/credencial mostra "Aguardando configuração".
 */
export function ExpansionModule({ section = "pendencias" }: {
  section?: TabId;
}) {
  // Cada item do menu abre só a sua tela (26/12/2026): sem fileira de
  // abas misturando Solicitações, Orçamentos, Monitor e o resto.
  const tab = section;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [clients, setClients] = useState<Row[]>([]);
  const [contracts, setContracts] = useState<Row[]>([]);
  const [flags, setFlags] = useState<Row[]>([]);
  const [panel, setPanel] = useState<Row>({});
  const [rows, setRows] = useState<Row[]>([]);
  const [extra, setExtra] = useState<Row[]>([]);
  const [servicePrices, setServicePrices] = useState<Row[]>([]);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const closeQuote = useCallback(() => setQuoteOpen(false), []);
  const [caktoPayments, setCaktoPayments] = useState<Row[]>([]);
  const [form, setForm] = useState<Row>({});
  const [busySite, setBusySite] = useState<string | null>(null);

  const resourceByTab: Record<TabId, string> = {
    pendencias: "solicitacoes", solicitacoes: "solicitacoes",
    escopo: "escopo_versoes", aprovacoes: "aprovacoes",
    orcamentos: "orcamentos", financeiro: "infinity",
    monitor: "monitor_incidentes", google: "google_recursos",
    regras: "regras",
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pend, clientList, contractList] = await Promise.all([
        api("/api/expansao?recurso=pendencias"),
        list("clientes", "&por_pagina=100"),
        list("contratos", "&por_pagina=100"),
      ]);
      setPanel((pend.pendencias as Row) ?? {});
      setFlags((pend.flags as Row[]) ?? []);
      setClients((clientList.items as Row[]) ?? []);
      setContracts((contractList.items as Row[]) ?? []);
      const params = `&pagina=${page}&por_pagina=25`
        + (search ? `&busca=${encodeURIComponent(search)}` : "");
      const main = await list(resourceByTab[tab], params);
      setRows((main.items as Row[]) ?? []);
      const extraResource = tab === "financeiro" ? "cakto_nao_identificados"
        : tab === "monitor" ? "monitor_ativos"
          : tab === "orcamentos" ? "servicos"
            : tab === "google" ? "conexoes"
              : tab === "regras" ? "regra_execucoes" : null;
      if (extraResource) {
        const extraList = await list(extraResource,
          tab === "orcamentos" ? "&por_pagina=100" : "&por_pagina=25")
          .catch(() => ({ items: [] }));
        setExtra((extraList.items as Row[]) ?? []);
      } else setExtra([]);
      if (tab === "orcamentos") {
        const prices = await list("servico_precos", "&por_pagina=100");
        setServicePrices((prices.items as Row[]) ?? []);
      }
      if (tab === "financeiro") {
        const payments = await list("pagamentos", "&por_pagina=100")
          .catch(() => ({ items: [] }));
        setCaktoPayments((payments.items as Row[]) ?? []);
      } else setCaktoPayments([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar.");
    } finally {
      setLoading(false);
    }
    // resourceByTab é constante por aba
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, page, search]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 200);
    return () => clearTimeout(timer);
  }, [load]);

  const run = async (body: Row, success: string) => {
    setError(null);
    setNotice(null);
    try {
      const result = await act(body);
      setNotice(String(result.aviso ?? result.duplicateWarning ?? success));
      await load();
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na operação.");
      return null;
    }
  };

  // Erro sobe para a caixa, que mostra o aviso sem perder o preenchido.
  const saveQuote = async (body: Row) => {
    const result = await act(body);
    setError(null);
    setNotice(result.needsPartnerApproval
      ? "Orçamento salvo. Aguarda aprovação de sócio."
      : "Orçamento salvo como rascunho.");
    if (page === 1 && !search) await load();
    else { setSearch(""); setPage(1); }
  };

  // Ações do ativo monitorado (antes ficavam em Automações).
  const checkSiteNow = async (row: Row) => {
    setBusySite(String(row.id)); setError(null); setNotice(null);
    try {
      const response = await fetch("/api/automations/run", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ checkSiteId: row.id }),
      });
      const payload = await response.json().catch(() => null) as
        { ok?: boolean; error?: string;
          checks?: { results: { ok: boolean; httpStatus: number | null;
            error: string | null }[] } } | null;
      if (!response.ok || payload?.ok === false) {
        throw new Error(payload?.error ?? "Falha na verificação.");
      }
      const first = payload?.checks?.results[0];
      setNotice(first?.ok
        ? `${text(row, "name")} está no ar.`
        : `${text(row, "name")} falhou: ${first?.error ?? "sem resposta."}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na verificação.");
    } finally { setBusySite(null); }
  };
  const updateSite = async (row: Row, patch: Row, success: string) => {
    const supabase = createClient();
    if (!supabase) { setError("Sistema não conectado neste ambiente."); return; }
    setBusySite(String(row.id)); setError(null); setNotice(null);
    try {
      const { error: updateError } = await supabase
        .from("monitored_sites").update(patch).eq("id", row.id);
      if (updateError) throw new Error(updateError.message);
      setNotice(success);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao atualizar o ativo.");
    } finally { setBusySite(null); }
  };

  const set = (key: string) => (
    event: { target: { value: string } },
  ) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const clientOptions = (
    <>
      <option value="">Selecione o cliente</option>
      {clients.map((client) => (
        <option key={String(client.id)} value={String(client.id)}>
          {text(client, "company_name")}
          {client.document ? ` · ${maskDocument(String(client.document))}` : ""}
        </option>
      ))}
    </>
  );
  const contractOption = (contract: Row) => {
    const client = clients.find((c) => c.id === contract.client_id);
    return [
      client ? text(client, "company_name") : "Contrato",
      displayLabel(contract.status),
      typeof contract.total_amount === "number"
        ? centsCurrency(Math.round(contract.total_amount * 100), contract.currency) : null,
      contract.created_at ? dateBr(contract.created_at).split(",")[0] : null,
    ].filter(Boolean).join(" · ");
  };
  const flagFor = (module: string) => flags.find((f) => f.module === module);
  const pendingBanner = (module: string) => {
    const flag = flagFor(module);
    if (!flag || flag.enabled) return null;
    return (
      <p className="note" role="status">
        <strong>Aguardando configuração.</strong>{" "}
        {String(flag.pending_reason ?? "")}
      </p>
    );
  };

  return (
    <div className="page">
      <PageHeader title={SECTIONS[tab].title} />
      {notice && <p className="note" role="status">{notice}</p>}
      {error && <ErrorState title="Não foi possível concluir" text={error}
        onRetry={() => void load()} />}
      {tab !== "pendencias" && (
      <FilterBar>
        <SearchInput label="Buscar nesta lista" placeholder="Buscar…"
          value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <Button variant="ghost" size="sm"
          onClick={() => window.open(
            `/api/expansao?recurso=${resourceByTab[tab]}&formato=csv`, "_blank")}>
          Exportar CSV
        </Button>
        <Pager page={page} hasNext={rows.length >= 25} onChange={setPage} />
      </FilterBar>
      )}
      {loading && <LoadingState text="Carregando…" />}

      {!loading && tab === "pendencias" && (
        <>
          <div className="grid stats-grid">
            {([
              ["Solicitações em análise", panel.solicitacoesEmAnalise, "/solicitacoes"],
              ["Aprovações vencendo", panel.aprovacoesVencendo, "/aprovacoes-formais"],
              ["Pagamentos não identificados", panel.pagamentosNaoIdentificados, "/cakto-infinity"],
              ["Incidentes abertos", panel.incidentesAbertos, "/monitor"],
              ["Falhas de integração", panel.falhasIntegracao, "/google-connect"],
              ["Itens excedentes de escopo", panel.limitesEscopo, "/escopo"],
            ] as const).map(([label, value, href]) => (
              <Link key={label} href={href} aria-label={`Abrir ${label}`}>
                <StatCard label={label} value={String(value ?? 0)} />
              </Link>
            ))}
          </div>
          <section className="card">
            <h2 className="section-title">Módulos e configuração</h2>
            <ul className="rows">
              {flags.map((flag) => {
                // Cakto conectada em 26/12/2026 (webhook ativo): status
                // antigo do banco não pode mostrar aguardando.
                const enabled = Boolean(flag.enabled) || flag.module === "cakto";
                const guide = CONNECT_GUIDES[String(flag.module)];
                return (
                <li className="row" key={String(flag.module)}>
                  <strong>
                    {EXPANSION_MODULE_LABELS[
                      String(flag.module) as keyof typeof EXPANSION_MODULE_LABELS]
                      ?? String(flag.module)}
                  </strong>{" "}
                  <StatusBadge tone={enabled ? "ok" : "warn"}>
                    {enabled ? "Ativo" : "Aguardando configuração"}
                  </StatusBadge>
                  {enabled && flag.module === "cakto"
                    ? <><br /><small>Recebendo vendas automaticamente.</small></>
                    : null}
                  {!enabled && !guide && flag.pending_reason
                    ? <><br /><small>{String(flag.pending_reason)}</small></>
                    : null}
                  {!enabled && guide ? (
                    <>
                      <ol>
                        {guide.steps.map((step) => <li key={step}><small>{step}</small></li>)}
                      </ol>
                      <Link href={guide.href}><Button size="sm">{guide.label}</Button></Link>
                    </>
                  ) : null}
                </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      {!loading && tab === "solicitacoes" && (
        <>
          <section className="card">
            <div className="card-head">
              <h2 className="section-title">Solicitações</h2>
          <AddBox label="Adicionar solicitação" submitLabel="Salvar solicitação"
            onSubmit={async () => Boolean(await run({
                        action: "criar_solicitacao", ...form,
                      }, "Solicitação criada."))} error={error}
            onToggle={() => { setError(null); setNotice(null); setForm({}); }}>
            <div className="form-grid">
              <Field label="Cliente">
                <Select value={String(form.client_id ?? "")} onChange={set("client_id")}>
                  {clientOptions}
                </Select>
              </Field>
              <Field label="Tipo">
                <Select value={String(form.type ?? "alteracao")} onChange={set("type")}>
                  <option value="correcao_entrega">Correção de falha da entrega</option>
                  <option value="alteracao">Alteração</option>
                  <option value="novo_servico">Novo serviço</option>
                  <option value="conteudo">Conteúdo</option>
                  <option value="suporte">Suporte</option>
                  <option value="manutencao">Manutenção</option>
                  <option value="urgencia">Urgência</option>
                  <option value="duvida">Dúvida</option>
                </Select>
              </Field>
              <Field label="Título">
                <TextInput value={String(form.title ?? "")} onChange={set("title")} />
              </Field>
              <Field label="Prioridade">
                <Select value={String(form.priority ?? "normal")} onChange={set("priority")}>
                  <option value="baixa">Baixa</option>
                  <option value="normal">Normal</option>
                  <option value="alta">Alta</option>
                  <option value="critica">Crítica</option>
                </Select>
              </Field>
            </div>
            <Field label="Descrição">
              <Textarea value={String(form.description ?? "")}
                onChange={set("description")} />
            </Field>
          </AddBox>
            </div>
            {rows.length === 0
              ? <EmptyState title="Nenhuma solicitação"
                  text="O cliente também pode abrir pelo Portal." />
              : (
                <DataTable caption="Solicitações"
                  columns={["Nº", "Título", "Tipo", "Estado", "Criada", "Ação"]}>
                  {rows.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{text(row, "number")}</td>
                      <td>{text(row, "title")}<br />
                        <small>{text(row, "description")}</small></td>
                      <td>{displayLabel(row.type)}</td>
                      <td><StatusBadge tone="neutral">{displayLabel(row.state)}</StatusBadge></td>
                      <td>{dateBr(row.created_at)}</td>
                      <td>
                        {nextRequestStates(row.state).length > 0 && (
                          <Select aria-label={`Mudar estado de ${text(row, "title")}`}
                            value="" onChange={async (event) => {
                              const to = event.target.value;
                              if (!to) return;
                              let reason = "";
                              if (["recusada", "cancelada", "liberada"].includes(to)) {
                                const typed = await perguntar({
                                  title: `${displayLabel(to)}: ${text(row, "title")}`,
                                  label: "Motivo",
                                });
                                if (!typed) return;
                                reason = typed;
                              }
                              void run({
                                action: "transicionar_solicitacao",
                                request_id: row.id, to_state: to, reason,
                                manual_release: to === "liberada",
                              }, "Estado atualizado.");
                            }}>
                            <option value="">Mudar estado…</option>
                            {nextRequestStates(row.state).map((state) => (
                              <option key={state} value={state}>{displayLabel(state)}</option>
                            ))}
                          </Select>
                        )}
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </section>
        </>
      )}

      {!loading && tab === "escopo" && (
        <>
          <section className="card">
            <div className="card-head">
              <h2 className="section-title">Versões de escopo</h2>
          <AddBox label="Adicionar escopo" submitLabel="Salvar escopo"
            onSubmit={async () => Boolean(await run({
                        action: "criar_escopo", contract_id: form.contract_id,
                        vigente: true,
                        itens: [{
                          description: form.scope_item,
                          quantity: Number(form.scope_qty ?? 1),
                          unit: form.scope_unit ?? "unidade",
                        }],
                      }, "Versão de escopo criada."))} error={error}
            onToggle={() => { setError(null); setNotice(null); setForm({}); }}>
            <div className="form-grid">
              <Field label="Contrato">
                <Select value={String(form.contract_id ?? "")}
                  onChange={set("contract_id")}>
                  <option value="">Selecione o contrato</option>
                  {contracts.map((contract) => (
                    <option key={String(contract.id)} value={String(contract.id)}>
                      {contractOption(contract)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Item do escopo (descrição)">
                <TextInput value={String(form.scope_item ?? "")}
                  onChange={set("scope_item")} />
              </Field>
              <Field label="Quantidade/limite">
                <TextInput inputMode="decimal" value={String(form.scope_qty ?? "1")}
                  onChange={set("scope_qty")} />
              </Field>
              <Field label="Unidade">
                <TextInput value={String(form.scope_unit ?? "unidade")}
                  onChange={set("scope_unit")} />
              </Field>
            </div>
          </AddBox>
            </div>
            {rows.length === 0
              ? <EmptyState title="Nenhum escopo cadastrado"
                  text="Vale também para contratos antigos." />
              : (
                <DataTable caption="Versões de escopo"
                  columns={["Versão", "Origem", "Estado", "Vigência", "Criada"]}>
                  {rows.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{text(row, "version")}</td>
                      <td>{displayLabel(row.origin)}</td>
                      <td><StatusBadge tone={row.state === "vigente" ? "ok" : "neutral"}>
                        {displayLabel(row.state)}</StatusBadge></td>
                      <td>{period(row.valid_from, row.valid_until)}</td>
                      <td>{dateBr(row.created_at)}</td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </section>
        </>
      )}

      {!loading && tab === "aprovacoes" && (
        <>
          {pendingBanner("client_approval")}
          <section className="card">
            <div className="card-head">
              <h2 className="section-title">Aprovações</h2>
          <AddBox label="Adicionar aprovação" submitLabel="Salvar rascunho"
            onSubmit={async () => Boolean(await run({
                        action: "criar_aprovacao", client_id: form.client_id,
                        title: form.title,
                        aprovadores: [{
                          name: form.approver_name, email: form.approver_email,
                        }],
                      }, "Aprovação criada em rascunho."))} error={error}
            onToggle={() => { setError(null); setNotice(null); setForm({}); }}>
            <div className="form-grid">
              <Field label="Cliente">
                <Select value={String(form.client_id ?? "")} onChange={set("client_id")}>
                  {clientOptions}
                </Select>
              </Field>
              <Field label="Título">
                <TextInput value={String(form.title ?? "")} onChange={set("title")} />
              </Field>
              <Field label="Aprovador (nome)">
                <TextInput value={String(form.approver_name ?? "")}
                  onChange={set("approver_name")} />
              </Field>
              <Field label="Aprovador (e-mail)">
                <TextInput inputMode="email" value={String(form.approver_email ?? "")}
                  onChange={set("approver_email")} />
              </Field>
            </div>
          </AddBox>
            </div>
            {rows.length === 0
              ? <EmptyState title="Nenhuma aprovação"
                  text="Crie o rascunho e envie: validade padrão de 7 dias e textos padrão de aceite/privacidade." />
              : (
                <DataTable caption="Aprovações formais"
                  columns={["Título", "Versão", "Valor", "Estado", "Criada", "Ação"]}>
                  {rows.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{text(row, "title")}</td>
                      <td>{text(row, "version")}</td>
                      <td>{cents(row.value_cents)}</td>
                      <td><StatusBadge tone="neutral">{displayLabel(row.state)}</StatusBadge></td>
                      <td>{dateBr(row.created_at)}</td>
                      <td>
                        {row.state === "rascunho" && (
                          <Button size="sm" variant="ghost" onClick={async () => {
                            if (await confirmar("Enviar o link de aprovação?")) {
                              void run({
                                action: "enviar_aprovacao", approval_id: row.id,
                                validity_days: 7,
                              }, "Links gerados.");
                            }
                          }}>Enviar link</Button>
                        )}
                        {["rascunho", "enviada", "visualizada"].includes(String(row.state)) && (
                        <Button size="sm" variant="ghost" onClick={async () => {
                          if (await confirmar("Revogar esta aprovação?")) {
                            void run({
                              action: "revogar_aprovacao", approval_id: row.id,
                            }, "Aprovação revogada.");
                          }
                        }}>Revogar</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </section>
        </>
      )}

      {tab === "orcamentos" && (
        <QuoteCreateModal open={quoteOpen} onClose={closeQuote}
          clients={clients} contracts={contracts}
          services={quoteServices(extra, servicePrices)} onSubmit={saveQuote} />
      )}
      {!loading && tab === "orcamentos" && (
        <>
          <section className="card">
            <div className="card-head">
              <h2 className="section-title">Catálogo (sócios cadastram preço)</h2>
          <AddBox label="Adicionar serviço" submitLabel="Salvar serviço"
            onSubmit={async () => {
                        const typed = String(form.price_reais ?? "").trim();
                        const priceCents = reaisToCents(typed);
                        if (typed && priceCents === null) {
                          setNotice(null);
                          setError("Confira o preço. Exemplo: 1.500,00.");
                          return false;
                        }
                        return Boolean(await run({
                          action: "cadastrar_servico", code: form.code,
                          name: form.service_name, category: form.category,
                          ...(priceCents !== null ? { price_cents: priceCents } : {}),
                        }, "Serviço cadastrado."));
                      }} error={error}
            onToggle={() => { setError(null); setNotice(null); setForm({}); }}
            variant="secondary">
            <div className="form-grid">
              <Field label="Código">
                <TextInput value={String(form.code ?? "")} onChange={set("code")} />
              </Field>
              <Field label="Nome do serviço">
                <TextInput value={String(form.service_name ?? "")}
                  onChange={set("service_name")} />
              </Field>
              <Field label="Categoria">
                <Select value={String(form.category ?? "servicos_avulsos")}
                  onChange={set("category")}>
                  <option value="projetos_completos">Projetos completos</option>
                  <option value="servicos_avulsos">Serviços avulsos</option>
                  <option value="adicionais">Adicionais</option>
                  <option value="pacotes">Pacotes</option>
                  <option value="mensalidades">Mensalidades</option>
                  <option value="manutencao">Manutenção</option>
                  <option value="urgencias">Urgências</option>
                  <option value="renovacoes">Renovações</option>
                </Select>
              </Field>
              <Field label="Preço (R$)" hint="Só sócio altera. Vazio = sem preço">
                <TextInput inputMode="decimal" placeholder="0,00"
                  value={String(form.price_reais ?? "")}
                  onChange={set("price_reais")} />
              </Field>
            </div>
          </AddBox>
            </div>
            {extra.length === 0
              ? <EmptyState title="Catálogo vazio"
                  text="Use Adicionar serviço para começar. Sem preço, ele aparece como “Preço não configurado”." />
              : (
                <DataTable caption="Catálogo de serviços"
                  columns={["Código", "Serviço", "Categoria", "Cobrança", "Ativo"]}>
                  {extra.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{text(row, "code")}</td>
                      <td>{text(row, "name")}</td>
                      <td>{displayLabel(row.category)}</td>
                      <td>{displayLabel(row.billing_model)}</td>
                      <td>{row.active ? "Sim" : "Não"}</td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </section>
          <section className="card">
            <div className="card-head">
              <h2 className="section-title">Orçamentos</h2>
              <Button onClick={() => { setNotice(null); setQuoteOpen(true); }}>
                Adicionar orçamento
              </Button>
            </div>
            {rows.length === 0
              ? <EmptyState title="Nenhum orçamento"
                  text="Use Adicionar orçamento para montar o primeiro a partir do catálogo." />
              : (
                <DataTable caption="Orçamentos"
                  columns={["Nº", "Estado", "Único", "Recorrente", "Total", "Ação"]}>
                  {rows.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{text(row, "number")}</td>
                      <td><StatusBadge tone="neutral">{quoteStateLabel(row.state)}</StatusBadge></td>
                      <td>{cents(row.one_time_cents)}</td>
                      <td>{cents(row.recurring_cents)}</td>
                      <td>{cents(row.total_cents)}</td>
                      <td>
                        {QUOTE_ISSUABLE.includes(String(row.state)) && (
                          <Button size="sm" variant="secondary" onClick={async () => {
                            if (await confirmar("Emitir este orçamento?")) {
                              void run({
                                action: "emitir_orcamento", quote_id: row.id,
                              }, "Orçamento emitido.");
                            }
                          }}>Emitir</Button>
                        )}
                        {QUOTE_DECIDABLE.includes(String(row.state))
                          && (["aprovado", "recusado"] as const).map((decision) => (
                            <Button key={decision} size="sm"
                              variant={decision === "aprovado" ? "secondary" : "ghost"}
                              onClick={async () => {
                                if (await confirmar(`Marcar o orçamento ${text(row, "number")} como ${decision}?`)) {
                                  void run({
                                    action: "decidir_orcamento", quote_id: row.id, decision,
                                  }, `Orçamento ${decision}.`);
                                }
                              }}>{decision === "aprovado" ? "Aprovar" : "Recusar"}</Button>
                          ))}
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </section>
        </>
      )}

      {!loading && tab === "financeiro" && (
        <>
          {pendingBanner("cakto")}
          <section className="card">
            <div className="card-head">
              <h2 className="section-title">Lançamentos Infinity</h2>
          <AddBox label="Adicionar recebimento" submitLabel="Salvar recebimento"
            onSubmit={async () => {
                        const grossCents = reaisToCents(String(form.gross_reais ?? ""));
                        if (!grossCents) {
                          setNotice(null);
                          setError("Informe o valor recebido. Exemplo: 1.500,00.");
                          return false;
                        }
                        return Boolean(await run({
                          action: "registrar_infinity", client_id: form.client_id,
                          service_description: form.service_description,
                          gross_cents: grossCents,
                          received_on: form.received_on,
                          payment_method: form.payment_method ?? "cartao",
                          transaction_id: form.transaction_id || null,
                        }, "Lançamento registrado para conferência."));
                      }} error={error}
            onToggle={() => { setError(null); setNotice(null); setForm({}); }}>
            <div className="form-grid">
              <Field label="Cliente">
                <Select value={String(form.client_id ?? "")} onChange={set("client_id")}>
                  {clientOptions}
                </Select>
              </Field>
              <Field label="Serviço">
                <TextInput value={String(form.service_description ?? "")}
                  onChange={set("service_description")} />
              </Field>
              <Field label="Valor recebido (R$)" hint="Valor cheio, sem descontar a taxa">
                <TextInput inputMode="decimal" placeholder="0,00"
                  value={String(form.gross_reais ?? "")}
                  onChange={set("gross_reais")} />
              </Field>
              <Field label="Data do recebimento">
                <TextInput type="date" value={String(form.received_on ?? "")}
                  onChange={set("received_on")} />
              </Field>
              <Field label="Forma de pagamento">
                <Select value={String(form.payment_method ?? "cartao")}
                  onChange={set("payment_method")}>
                  <option value="cartao">Cartão</option>
                  <option value="pix">Pix</option>
                  <option value="boleto">Boleto</option>
                </Select>
              </Field>
              <Field label="ID da transação">
                <TextInput value={String(form.transaction_id ?? "")}
                  onChange={set("transaction_id")} />
              </Field>
            </div>

            <p className="note">
              O registro é manual. Para liberar a execução, é preciso
              comprovante e conferência por uma segunda pessoa.
            </p>
          </AddBox>
            </div>
            {rows.length === 0
              ? <EmptyState title="Nenhum lançamento manual"
                  text="Use Adicionar recebimento para registrar o primeiro." />
              : (
                <DataTable caption="Infinity Pay manual"
                  columns={["Serviço", "Origem", "Valor", "Data", "Estado", "Ação"]}>
                  {rows.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{text(row, "service_description")}
                        {row.duplicate_warning
                          ? <><br /><small>{String(row.duplicate_warning)}</small></>
                          : null}</td>
                      <td>{text(row, "origin")}</td>
                      <td>{cents(row.gross_cents)}</td>
                      <td>{dayBr(row.received_on)}</td>
                      <td><StatusBadge tone="neutral">{displayLabel(row.state)}</StatusBadge></td>
                      <td>
                        {!["confirmado", "rejeitado"].includes(String(row.state)) && (
                          <Button size="sm" variant="ghost" onClick={() => void run({
                            action: "conferir_infinity", entry_id: row.id,
                            approve: true,
                          }, "Lançamento conferido.")}>Conferir</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </section>

          <section className="card">
            <h2 className="section-title">Cakto — total e por sócio</h2>
            {(() => {
              const totals = summarizeCaktoBySeller(caktoPayments);
              return (
                <div className="grid">
                  <StatCard label="Total confirmado (os dois)"
                    value={formatCaktoAmount(totals.totalBrlCents, "BRL")}
                    hint={`${plural(totals.count, "pagamento", "pagamentos")}`} />
                  <StatCard label="Pabllo"
                    value={formatCaktoAmount(totals.bySeller.pabllo.brlCents, "BRL")}
                    hint={`${plural(totals.bySeller.pabllo.count, "pagamento", "pagamentos")}`} />
                  <StatCard label="Matheus"
                    value={formatCaktoAmount(totals.bySeller.matheus.brlCents, "BRL")}
                    hint={`${plural(totals.bySeller.matheus.count, "pagamento", "pagamentos")}`} />
                  {totals.bySeller.sem_dono.count > 0 && (
                    <StatCard label="Sócio não identificado"
                      value={formatCaktoAmount(totals.bySeller.sem_dono.brlCents, "BRL")}
                      hint={`${plural(totals.bySeller.sem_dono.count, "pagamento", "pagamentos")} para conferir`} />
                  )}
                </div>
              );
            })()}
          </section>
          <section className="card">
            <h2 className="section-title">Pagamentos Cakto por produto</h2>
            {caktoPayments.length === 0
              ? <EmptyState title="Nenhum pagamento Cakto ainda"
                  text="Site, Otimização, Fideliza e placa NFC caem aqui sozinhos, separados por produto." />
              : (
                <DataTable caption="Pagamentos Cakto"
                  columns={["Produto", "Sócio", "Valor", "Estado", "Quando"]}>
                  {caktoPayments.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{officialProductLabel(
                        OFFICIAL_PRODUCTS.find(
                          (p) => p.id === row.official_product as OfficialProductId,
                        ) ?? null,
                        typeof row.product_name === "string" ? row.product_name : null)}
                      </td>
                      <td>{caktoSellerLabel(
                        typeof row.seller === "string" ? row.seller : null)}</td>
                      <td>{centsCurrency(row.gross_cents, row.currency)}</td>
                      <td>{displayLabel(row.state)}</td>
                      <td>{dateBr(row.paid_at ?? row.created_at)}</td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </section>
          <section className="card">
            <h2 className="section-title">Cakto — não identificados</h2>
            {extra.length === 0
              ? <EmptyState title="Nenhum pagamento sem dono"
                  text="Pagamento sem CPF ou CNPJ correspondente aparece aqui para você vincular." />
              : (
                <DataTable caption="Não identificados Cakto"
                  columns={["Cliente informado", "Documento", "Valor", "Estado"]}>
                  {extra.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{text(row, "customer_name")}<br />
                        <small>{text(row, "customer_email")}</small></td>
                      <td>{maskDocument(String(row.document_normalized ?? ""))}</td>
                      <td>{centsCurrency(row.amount_cents, row.currency)}</td>
                      <td>{displayLabel(row.state)}</td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </section>
        </>
      )}

      {!loading && tab === "monitor" && (
        <>
          <section className="card">
            <h2 className="section-title">Incidentes</h2>
            {rows.length === 0
              ? <EmptyState title="Nenhum incidente"
                  text="Falha isolada não abre incidente." />
              : (
                <DataTable caption="Incidentes do monitor"
                  columns={["Tipo", "Severidade", "Estado", "Início", "Ação"]}>
                  {rows.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{displayLabel(row.failure_type)}</td>
                      <td>{displayLabel(row.severity)}</td>
                      <td><StatusBadge tone={row.state === "aberto" ? "danger" : "neutral"}>
                        {displayLabel(row.state)}</StatusBadge></td>
                      <td>{dateBr(row.started_at)}</td>
                      <td>
                        {row.state === "aberto" && (
                          <Button size="sm" variant="ghost" onClick={() => void run({
                            action: "transicionar_incidente",
                            incident_id: row.id, to_state: "reconhecido",
                          }, "Incidente reconhecido.")}>Reconhecer</Button>
                        )}
                        {!["encerrado", "falso_positivo"].includes(String(row.state)) && (
                          <Button size="sm" variant="ghost" onClick={() => void run({
                            action: "transicionar_incidente",
                            incident_id: row.id, to_state: "encerrado",
                          }, "Incidente encerrado.")}>Encerrar</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </section>
          <section className="card">
            <div className="card-head">
              <h2 className="section-title">Ativos monitorados ({extra.filter((r) => !r.deleted_at).length})</h2>
          <AddBox label="Adicionar ativo" submitLabel="Salvar ativo"
            onSubmit={async () => Boolean(await run({
                        action: "criar_ativo_monitor", name: form.asset_name,
                        url: form.asset_url, client_id: form.client_id || null,
                        monitoring_authorized: true,
                      }, "Ativo cadastrado."))} error={error}
            onToggle={() => { setError(null); setNotice(null); setForm({}); }}>
            <div className="form-grid">
              <Field label="Nome">
                <TextInput value={String(form.asset_name ?? "")}
                  onChange={set("asset_name")} />
              </Field>
              <Field label="Endereço do site">
                <TextInput inputMode="url" placeholder="https://empresa.com.br"
                  value={String(form.asset_url ?? "")} onChange={set("asset_url")} />
              </Field>
              <Field label="Cliente">
                <Select value={String(form.client_id ?? "")} onChange={set("client_id")}>
                  {clientOptions}
                </Select>
              </Field>
            </div>
          </AddBox>
            </div>
            {extra.filter((r) => !r.deleted_at).length === 0
              ? <EmptyState title="Nenhum ativo monitorado"
                  text="Use Adicionar ativo para acompanhar o primeiro site." />
              : (
                <ul className="rows">
                  {extra.filter((r) => !r.deleted_at).map((row) => (
                    <li className="row" key={String(row.id)}>
                      <span>
                        <strong>{text(row, "name")}</strong>{" "}
                        <StatusBadge tone={row.active === false ? "neutral"
                          : row.last_status === "ok" ? "ok"
                            : row.last_status === "falha" ? "danger" : "warn"}>
                          {row.active === false ? "Pausado"
                            : row.last_status === "ok" ? "No ar"
                              : row.last_status === "falha" ? "Falha"
                                : "Nunca verificado"}
                        </StatusBadge>
                        <br /><small>
                          {text(row, "url")}
                          {row.check_interval_minutes
                            ? ` · a cada ${String(row.check_interval_minutes)} min` : ""}
                          {row.last_status === "falha" && row.last_http_status
                            ? ` · código ${String(row.last_http_status)}` : ""}
                          {row.last_checked_at
                            ? ` · última verificação: ${dateBr(row.last_checked_at)}` : ""}
                          {row.ssl_expires_at
                            ? ` · certificado até ${dateBr(row.ssl_expires_at)}` : ""}
                        </small>
                      </span>
                      <span className="actions">
                        <Button size="sm" variant="secondary"
                          loading={busySite === String(row.id)}
                          onClick={() => void checkSiteNow(row)}>
                          Verificar agora
                        </Button>
                        <Button size="sm" variant="ghost"
                          loading={busySite === String(row.id)}
                          onClick={() => void updateSite(row,
                            { active: row.active === false },
                            row.active === false
                              ? "Monitoramento retomado."
                              : "Monitoramento pausado.")}>
                          {row.active === false ? "Retomar" : "Pausar"}
                        </Button>
                        <Button size="sm" variant="danger"
                          loading={busySite === String(row.id)}
                          onClick={async () => {
                            if (await confirmar(
                              `Excluir "${text(row, "name")}" do monitoramento?`)) {
                              void updateSite(row, {
                                deleted_at: new Date().toISOString(),
                                active: false,
                              }, "Ativo excluído do monitoramento.");
                            }
                          }}>
                          Excluir
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
          </section>
        </>
      )}

      {!loading && tab === "google" && (
        <>
          {pendingBanner("google_connect")}
          {pendingBanner("google_calendar")}
          <section className="card">
            <h2 className="section-title">Conexões</h2>
            <div className="grid">
              {["google_calendar", "google_ga4", "google_search_console",
                "google_ads", "google_business"].map((provider) => (
                <Button key={provider} variant="ghost" onClick={() => void run({
                  action: "conectar_integracao", provider,
                }, "Conexão registrada.")}>
                  Conectar {providerLabel(provider)}
                </Button>
              ))}
            </div>
            <ul className="rows">
              {extra.map((row) => (
                <li className="row" key={String(row.id)}>
                  <strong>{providerLabel(row.provider)}</strong>{" "}
                  <StatusBadge tone="warn">{connectionStateLabel(row.state)}</StatusBadge>
                  {row.last_error
                    ? <><br /><small>{friendlyError(String(row.last_error))}</small></> : null}
                </li>
              ))}
            </ul>
          </section>
          <section className="card">
            <h2 className="section-title">Recursos Google vinculados</h2>
            {rows.length === 0
              ? <EmptyState title="Nenhum recurso vinculado"
                  text="Aguardando os sócios conectarem as contas Google." />
              : (
                <DataTable caption="Recursos Google"
                  columns={["Produto", "Recurso", "Estado", "Última coleta"]}>
                  {rows.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{displayLabel(row.product)}</td>
                      <td>{text(row, "label")}</td>
                      <td>{displayLabel(row.state)}</td>
                      <td>{dateBr(row.last_collected_at)}</td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </section>
        </>
      )}

      {!loading && tab === "regras" && (
        <>
          <section className="card">
            <h2 className="section-title">Regras de automação</h2>
            <p className="note">
              Simular não grava nem envia nada.
            </p>
            <Button variant="ghost" onClick={async () => {
              const result = await run({
                action: "simular_regra", trigger_event: "solicitacao.criada",
                context: { titulo: "Simulação" },
              }, "Simulação concluída sem efeitos.");
              if (result) {
                setNotice(simulationText(result.planos));
              }
            }}>Simular nova solicitação</Button>
            <Button variant="danger" onClick={async () => {
              if (await confirmar("Ativar a parada geral das automações?")) {
                void run({
                  action: "parada_geral_automacoes", parada_geral: true,
                }, "Parada geral ativa.");
              }
            }}>Parada geral</Button>
            {rows.length === 0
              ? <EmptyState title="Nenhuma regra"
                  text="As regras sugeridas ainda não foram cadastradas. Avise o administrador." />
              : (
                <DataTable caption="Regras"
                  columns={["Regra", "Gatilho", "Estado", "Versão", "Ação"]}>
                  {rows.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{text(row, "name")}</td>
                      <td>{displayLabel(row.trigger_event)}</td>
                      <td><StatusBadge tone={row.state === "ativa" ? "ok" : "neutral"}>
                        {displayLabel(row.state)}</StatusBadge></td>
                      <td>{text(row, "version")}</td>
                      <td>
                        <Button size="sm" variant="ghost" onClick={() => void run({
                          action: "estado_regra", rule_id: row.id,
                          state: row.state === "ativa" ? "pausada" : "ativa",
                        }, "Regra atualizada.")}>
                          {row.state === "ativa" ? "Pausar" : "Ativar"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </section>
          <section className="card">
            <h2 className="section-title">Execuções recentes</h2>
            <ul className="rows">
              {extra.map((row) => (
                <li className="row" key={String(row.id)}>
                  {displayLabel(row.state)} · {displayLabel(row.result)} ·{" "}
                  {dateBr(row.created_at)}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
