"use client";
import { displayLabel } from "@/lib/domain/display-text";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type {
  RadarClassification, RadarLeadInput, RadarRule, RadarSourceSummary,
} from "@/lib/domain/radar";
import {
  Button, DataTable, EmptyState, ErrorState, Field, LoadingState,
  PageHeader, Select, StatusBadge, TextInput,
} from "@/components/ui";
import { Accordion } from "./shared";

interface ClassifiedLead {
  lead: RadarLeadInput;
  classification: RadarClassification;
}

interface Offer {
  id: string;
  name: string;
  niche: string | null;
  price: number | string | null;
  days_active: number | null;
  active_ads: number | null;
  score: number;
  source: string;
  collectedAt: string;
  criterion: string;
  confidence: string;
  confidenceLabel: string;
}

async function fetchRadar(params: URLSearchParams) {
  const response = await fetch(`/api/radar?${params.toString()}`);
  const payload = await response.json().catch(() => null);
  return { ok: response.ok && payload?.ok, payload };
}

const BAND_TONE = { alta: "ok", media: "warn", baixa: "neutral" } as const;
const formatDate = (value: string | null) => value
  ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
  : "sem data registrada";

/**
 * Radar: classifica leads já coletados com motivos explicáveis e regras
 * configuráveis. Sem coleta nova, sem mensagem, sem afirmar ausência de
 * site/perfil — só o que as fontes registraram.
 */
export function RadarModule() {
  const [rules, setRules] = useState<RadarRule[]>([]);
  const [leads, setLeads] = useState<ClassifiedLead[]>([]);
  const [sources, setSources] = useState<RadarSourceSummary[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [criterion, setCriterion] = useState("");
  const [status, setStatus] = useState("");
  const [cidade, setCidade] = useState("");
  const [nicho, setNicho] = useState("");
  const [faixa, setFaixa] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (cidade) params.set("cidade", cidade);
    if (nicho) params.set("nicho", nicho);
    if (faixa) params.set("faixa", faixa);
    return fetchRadar(params).then(({ ok, payload }) => {
      if (!ok) {
        setError(payload?.error ?? "Não foi possível carregar o Radar.");
        return;
      }
      setError(null);
      setRules(payload.rules);
      setLeads(payload.leads);
      setSources(payload.sources);
      setOffers(payload.offers);
      setCriterion(payload.criterion);
    }).catch(() => {
      setError("Falha de conexão ao carregar o Radar.");
    }).finally(() => setLoading(false));
  }, [status, cidade, nicho, faixa]);

  useEffect(() => { void load(); }, [load]);

  async function saveRules() {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const response = await fetch("/api/radar", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rules: rules.map((rule) => ({
            key: rule.key, points: rule.points, enabled: rule.enabled,
          })),
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        setError(payload?.error ?? "Não foi possível salvar as regras.");
        return;
      }
      setSaved(true);
      await load();
    } catch {
      setError("Falha de conexão ao salvar as regras.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Inteligência"
        title="Radar"
        help="Oportunidades explicáveis dos leads já coletados."
        actions={(
          <>
            <Link className="btn btn-secondary" href="/buscar">Buscar</Link>
            <Link className="btn btn-secondary" href="/espiao-ticket">Espião Ticket</Link>
            <Link className="btn btn-secondary" href="/leads">Leads</Link>
          </>
        )}
      />
      <p className="note">
        Limites: &quot;sem site registrado&quot; significa apenas que as fontes
        verificadas não registraram site — não prova ausência de site ou perfil.
        Nenhuma coleta em massa e nenhuma mensagem é feita por esta tela.
      </p>
      {criterion && <p className="note">Critério: {criterion}</p>}
      {error && <ErrorState text={error} onRetry={() => void load()} />}
      {saved && <p className="alert alert-ok" role="status">Regras salvas e classificação recalculada.</p>}

      <section className="card">
        <h2 className="section-title">Filtros</h2>
        <div className="form-grid">
          <Field label="Status">
            <TextInput value={status} onChange={(e) => setStatus(e.target.value)}
              placeholder="ex.: frio" />
          </Field>
          <Field label="Cidade">
            <TextInput value={cidade} onChange={(e) => setCidade(e.target.value)} />
          </Field>
          <Field label="Nicho">
            <TextInput value={nicho} onChange={(e) => setNicho(e.target.value)} />
          </Field>
          <Field label="Faixa">
            <Select value={faixa} onChange={(e) => setFaixa(e.target.value)}>
              <option value="">Todas</option>
              <option value="alta">Alta</option>
              <option value="media">Média</option>
              <option value="baixa">Baixa</option>
            </Select>
          </Field>
        </div>
      </section>

      <section className="card">
        <h2 className="section-title">Leads classificados ({leads.length})</h2>
        {loading
          ? <LoadingState text="Classificando leads reais…" />
          : leads.length === 0
            ? (
              <EmptyState title="Nenhum lead neste recorte"
                text="Ajuste os filtros ou colete leads no Buscar; o Radar só classifica o que já foi coletado." />
            )
            : (
              <DataTable caption="Leads classificados pelo Radar"
                columns={["Empresa", "Score e prioridade", "Motivos", "Fonte e coleta", "Confiança dos dados"]}>
                {leads.map(({ lead, classification }) => (
                  <tr key={lead.id}>
                    <td>
                      {lead.company_name}
                      <br /><small>
                        {[lead.niche, lead.city, lead.status].filter(Boolean).join(" · ")}
                      </small>
                    </td>
                    <td>
                      <strong>{classification.score}</strong>{" "}
                      <StatusBadge tone={BAND_TONE[classification.band]}>
                        {classification.bandLabel}
                      </StatusBadge>
                    </td>
                    <td>
                      {classification.reasons.length
                        ? (
                          <ul className="radar-reasons">
                            {classification.reasons.map((reason) => (
                              <li key={reason.key}>
                                <strong>
                                  {reason.points > 0 ? "+" : ""}{reason.points}
                                </strong>{" "}
                                <span>{reason.label}</span>{" — "}
                                <small>{reason.evidence}</small>
                              </li>
                            ))}
                          </ul>
                        )
                        : <small>Nenhuma regra aplicada aos dados registrados.</small>}
                    </td>
                    <td>
                      {classification.source ? displayLabel(classification.source) : "Sem fonte registrada"}
                      <br /><small>{formatDate(classification.collectedAt)}</small>
                    </td>
                    <td>{classification.confidenceLabel}</td>
                  </tr>
                ))}
              </DataTable>
            )}
      </section>

      <Accordion title="Regras de pontuação"
        hint="Pontos de cada sinal; abra só para ajustar">
        {loading && rules.length === 0
          ? <LoadingState text="Carregando regras do Radar…" />
          : (
            <>
              <DataTable caption="Regras do Radar"
                columns={["Regra", "Descrição", "Pontos", "Ativa"]}>
                {rules.map((rule, index) => (
                  <tr key={rule.key}>
                    <td>{rule.label}</td>
                    <td>{rule.description}</td>
                    <td>
                      <TextInput type="number" min={-100} max={100} step={1}
                        aria-label={`Pontos de ${rule.label}`} value={rule.points}
                        onChange={(e) => setRules((current) => current.map(
                          (item, i) => i === index
                            ? { ...item, points: Number(e.target.value) } : item))} />
                    </td>
                    <td>
                      <input type="checkbox" checked={rule.enabled}
                        aria-label={`Ativar ${rule.label}`}
                        onChange={(e) => setRules((current) => current.map(
                          (item, i) => i === index
                            ? { ...item, enabled: e.target.checked } : item))} />
                    </td>
                  </tr>
                ))}
              </DataTable>
              <div className="actions">
                <Button onClick={saveRules} loading={saving}>Salvar regras</Button>
              </div>
            </>
          )}
      </Accordion>

      <div className="grid">
        <section className="card">
          <h2 className="section-title">Fontes dos leads</h2>
          {sources.length === 0
            ? <p className="note">Nenhuma fonte registrada ainda.</p>
            : (
              <DataTable caption="Resumo de fontes"
                columns={["Fonte", "Leads", "Coleta mais recente"]}>
                {sources.map((item) => (
                  <tr key={item.source}>
                    <td>{displayLabel(item.source)}</td>
                    <td>{item.count}</td>
                    <td>{formatDate(item.latestCollectedAt)}</td>
                  </tr>
                ))}
              </DataTable>
            )}
        </section>

        <section className="card">
          <h2 className="section-title">Ofertas do Espião Ticket</h2>
          {offers.length === 0
            ? (
              <p className="note">
                Nenhuma oferta registrada. Veja o{" "}
                <Link href="/espiao-ticket">Espião Ticket</Link>.
              </p>
            )
            : (
              <ul className="rows">
                {offers.map((offer) => (
                  <li className="row" key={offer.id}>
                    <strong>{offer.name}</strong>
                    {offer.niche ? ` · ${offer.niche}` : ""}
                    {offer.price !== null
                      ? ` · ${Number(offer.price).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`
                      : " · preço não conferido"}
                    <br /><small>
                      Fonte: {displayLabel(offer.source)} · coleta {formatDate(offer.collectedAt)}
                      {" "}· confiança {offer.confidenceLabel}
                    </small>
                    <br /><small>Critério: {offer.criterion}</small>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>
    </div>
  );
}
