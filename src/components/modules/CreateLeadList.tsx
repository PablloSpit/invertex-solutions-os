"use client";
import { displayLabel } from "@/lib/domain/display-text";
import { plural } from "@/lib/domain/plural";
import { useMemo, useState } from "react";
import {
  BRAZIL_MAP_VIEWBOX, BRAZIL_STATE_SHAPES, projectBrazil,
} from "@/lib/domain/brazil-map";
import {
  LEAD_LIST_MIN_SCORE, LEAD_LIST_QUALITY_FILTERS, filterRankedByMinScore,
  buildLeadListCsv, leadListCsvFilename, leadListMapPlace, searchBrazilCities,
  type LeadListHistoryEntry, type LeadListInput, type LeadListQualityKey,
} from "@/lib/domain/lead-list";
import { DEFAULT_NICHE_ROTATION, SEARCH_SOURCES } from "@/lib/domain/search";
import type { SearchSource } from "@/lib/domain/types";
import type { PendingLead } from "@/lib/data/search";
import { SOURCE_LABELS } from "./shared";
import { downloadCsv } from "@/lib/client/downloadCsv";
import {
  COUNTRIES, LANGUAGE_NAMES, countryByCode, isBrazil, messageLanguageFor, regionsFor,
} from "@/lib/domain/countries";
import {
  WORLD_MAP_FRAME, WORLD_OUTLINE_PATHS, WORLD_PLACES, projectWorld,
} from "@/lib/domain/world-map";

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
/** Estados pequenos: área de toque do mapa renderizada por último (por cima). */
const SMALL_STATE_UFS = ["DF", "SE", "AL", "RJ", "ES", "PB", "RN", "SC", "PE", "CE"];

interface Props {
  pendingLeads: PendingLead[];
  history?: LeadListHistoryEntry[];
  configured: boolean;
  busy: boolean;
  onCreate: (input: LeadListInput) => void;
}

/**
 * Criar lista estilo Atlas (layout limpo, cores InVertex): nicho + cidade
 * do Brasil inteiro com autocomplete e mapa, qualidade, nota mínima 20 e
 * prévia ordenada pela nota. Criar dispara a busca existente.
 */
export function CreateLeadList({ pendingLeads, history = [], configured, busy, onCreate }: Props) {
  const [name, setName] = useState("");
  const [niche, setNiche] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("SP");
  const [sources, setSources] = useState<SearchSource[]>(
    SEARCH_SOURCES.map((s) => s.id));
  const [quantity, setQuantity] = useState(30);
  const [quality, setQuality] = useState<LeadListQualityKey[]>([
    "sem_site", "contato_direto",
  ]);
  const [cityOpen, setCityOpen] = useState(false);
  const [countryCode, setCountryCode] = useState("BR");
  const [region, setRegion] = useState("");
  const [mapZoomUf, setMapZoomUf] = useState<string | null>(null);
  // Selecionar estado (mapa ou lista): fica azul e o zoom aproxima nele.
  const selectState = (uf: string) => { setState(uf); setMapZoomUf(uf); };
  const zoomShape = BRAZIL_STATE_SHAPES.find((x) => x.uf === mapZoomUf);
  const zoomTransform = (() => {
    if (!zoomShape) return undefined;
    const nums = zoomShape.path.match(/-?\d+\.?\d*/g)?.map(Number) ?? [];
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      minX = Math.min(minX, nums[i]); maxX = Math.max(maxX, nums[i]);
      minY = Math.min(minY, nums[i + 1]); maxY = Math.max(maxY, nums[i + 1]);
    }
    const scale = Math.min(420 / Math.max(maxX - minX, 12), 392 / Math.max(maxY - minY, 12)) * 0.78;
    const k = Math.max(1, Math.min(scale, 6));
    return `translate(${210 - ((minX + maxX) / 2) * k} ${196 - ((minY + maxY) / 2) * k}) scale(${k})`;
  })();
  const country = countryByCode(countryCode);
  const brazil = isBrazil(country);
  const regions = regionsFor(country);
  const countryPlace = brazil ? undefined
    : WORLD_PLACES.find((x) => x.country === country.name);
  const countryPin = countryPlace
    ? projectWorld(countryPlace.lat, countryPlace.lng) : null;

  const suggestions = useMemo(
    () => (cityOpen ? searchBrazilCities(city) : []), [city, cityOpen]);
  const place = useMemo(() => leadListMapPlace(city, state), [city, state]);
  const pin = place ? projectBrazil(place.lat, place.lng) : null;
  const { ranked, belowMin } = useMemo(
    () => filterRankedByMinScore(pendingLeads), [pendingLeads]);

  const toggleSource = (source: SearchSource, checked: boolean) =>
    setSources((current) => checked
      ? [...new Set([...current, source])]
      : current.filter((s) => s !== source));
  const toggleQuality = (key: LeadListQualityKey, checked: boolean) =>
    setQuality((current) => checked
      ? [...new Set([...current, key])]
      : current.filter((k) => k !== key));

  return (
    <div role="tabpanel" aria-label="Criar lista">
      <section className="card lead-list-card" aria-labelledby="criar-lista-titulo">
        <div className="lead-list-head">
          <span className="lead-list-head-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M8 6h13M8 12h13M8 18h13" />
              <path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" strokeWidth="3" />
            </svg>
          </span>
          <div>
            <h2 id="criar-lista-titulo">Criar nova lista</h2>
          </div>
        </div>

        <div className="lead-list-grid">
          <div className="lead-list-form">
            <div className="form-grid">
              <label className="field">País da prospecção
                <select value={countryCode} onChange={(e) => { setCountryCode(e.target.value); setRegion(""); }}>
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>{c.name} ({c.code}) · {c.currency}</option>
                  ))}
                </select>
              </label>
              <label className="field">Nicho
                <input
                  value={niche} onChange={(e) => setNiche(e.target.value)}
                  placeholder="Ex.: clínica odontológica" list="lead-list-nichos"
                />
                <datalist id="lead-list-nichos">
                  {DEFAULT_NICHE_ROTATION.map((n) => <option key={n} value={n} />)}
                </datalist>
              </label>
              <label className="field">Nome da lista (opcional)
                <input
                  value={name} onChange={(e) => setName(e.target.value)}
                  placeholder="Gerado pelo nicho e cidade"
                />
              </label>
            </div>

            <div className="lead-list-place">
              <label className="field lead-list-city-field">Onde procurar
                <span className="lead-list-city-wrap">
                  <input
                    value={city}
                    onChange={(e) => { setCity(e.target.value); setCityOpen(true); }}
                    onFocus={() => setCityOpen(true)}
                    onBlur={() => setTimeout(() => setCityOpen(false), 150)}
                    placeholder={brazil ? "Cidade de qualquer lugar do Brasil" : `Cidade em ${country.name}`}
                    role="combobox" aria-expanded={suggestions.length > 0}
                    aria-controls="lead-list-cidades" autoComplete="off"
                  />
                  {suggestions.length > 0 && (
                    <span className="lead-list-suggestions" id="lead-list-cidades" role="listbox">
                      {suggestions.map((option) => (
                        <button
                          key={`${option.city}-${option.uf}`} type="button" role="option"
                          aria-selected={city === option.city && state === option.uf}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setCity(option.city); selectState(option.uf); setCityOpen(false);
                          }}
                        >
                          <span aria-hidden="true">◎</span> {option.city}
                          <small>{option.uf}</small>
                        </button>
                      ))}
                    </span>
                  )}
                </span>
              </label>
              {brazil ? (
              <label className="field lead-list-uf-field">Estado
                <select value={state} onChange={(e) => selectState(e.target.value)}>
                  {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                </select>
              </label>
              ) : (
              <label className="field lead-list-uf-field">Região/estado
                <input value={region} onChange={(e) => setRegion(e.target.value)}
                  placeholder="Região do país" list="lead-list-regioes" />
                <datalist id="lead-list-regioes">
                  {regions.map((r) => <option key={r} value={r} />)}
                </datalist>
              </label>
              )}
              <label className="field lead-list-qty-field">Por fonte (1–30)
                <input
                  type="number" min={1} max={30} value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                />
              </label>
            </div>
            <p className="note">
              {brazil
                ? "Brasil inteiro: escolha na sugestão ou digite qualquer cidade com a UF."
                : `${country.name}: busca nas fontes públicas de lá; mensagem e site em ${LANGUAGE_NAMES[messageLanguageFor(country)] ?? messageLanguageFor(country)}, moeda ${country.currency}. Região da lista ou texto livre.`}
            </p>

            <fieldset className="field lead-list-fieldset">
              <legend>Fontes</legend>
              <div className="lead-list-checks">
                {SEARCH_SOURCES.map((source) => (
                  <label key={source.id} className="check-card">
                    <input
                      type="checkbox" checked={sources.includes(source.id)}
                      onChange={(e) => toggleSource(source.id, e.target.checked)}
                    />
                    <span>{source.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="field lead-list-fieldset">
              <legend>Qualidade da lista</legend>
              <div className="lead-list-checks">
                {LEAD_LIST_QUALITY_FILTERS.map((filter) => (
                  <label key={filter.key} className="check-card">
                    <input
                      type="checkbox" checked={quality.includes(filter.key)}
                      onChange={(e) => toggleQuality(filter.key, e.target.checked)}
                    />
                    <span>{filter.label}<small>{filter.detail}</small></span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="lead-list-chips" aria-label="Regras da lista">
              <span className="badge">Nota mínima {LEAD_LIST_MIN_SCORE}</span>
              <span className="badge">Ordena pela nota</span>
              <span className="badge badge-neutral">Aprovação manual</span>
            </div>

            <div className="search-actions">
              <button
                type="button" className="btn btn-primary search-submit"
                disabled={busy || !configured}
                onClick={() => onCreate({
                  name, niche, city, state, sources,
                  quantityPerSource: quantity, quality,
                  countryCode, region: brazil ? state : region,
                })}
              >
                {busy ? "Criando lista…" : "Criar lista"}
              </button>
            </div>
          </div>

          {!brazil ? (
          <figure className="lead-list-map" aria-label={`Mapa-múndi, ${country.name} selecionado`}>
            <svg viewBox={WORLD_MAP_FRAME} role="img"
              aria-label={`Mapa-múndi com ${country.name} marcado`}>
              {WORLD_OUTLINE_PATHS.map((d, i) => (
                <path key={i} d={d} className="lead-list-state" />
              ))}
              {countryPin && (
                <g className="lead-list-map-pin">
                  <circle cx={countryPin.x} cy={countryPin.y} r="13" />
                  <circle cx={countryPin.x} cy={countryPin.y} r="5" className="lead-list-map-pin-dot" />
                  <text x={countryPin.x} y={Math.max(14, countryPin.y - 18)} textAnchor="middle">
                    {country.name}
                  </text>
                </g>
              )}
            </svg>
            <figcaption>
              País selecionado: <strong>{country.name}</strong>
              {region ? ` · ${region}` : ""} · mensagem/site em {LANGUAGE_NAMES[messageLanguageFor(country)] ?? messageLanguageFor(country)}.
            </figcaption>
          </figure>
          ) : (
          <figure className="lead-list-map" aria-label="Mapa do Brasil por estados">
            <svg viewBox={BRAZIL_MAP_VIEWBOX} role="group"
              aria-label={`Mapa do Brasil por estados. ${state} selecionado.`}>
              <g className="lead-list-map-zoom" transform={zoomTransform}>
              {BRAZIL_STATE_SHAPES.map((shape) => (
                <g key={shape.uf}>
                  <path
                    d={shape.path}
                    className={`lead-list-state${state === shape.uf ? " is-selected" : ""}`}
                    role="button" tabIndex={0}
                    aria-label={`Selecionar ${shape.name} (${shape.uf})`}
                    aria-pressed={state === shape.uf}
                    onClick={() => selectState(shape.uf)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault(); selectState(shape.uf);
                      }
                    }}
                  >
                    <title>{shape.name} ({shape.uf})</title>
                  </path>
                  {shape.leaderX !== undefined && shape.leaderY !== undefined && (
                    <line x1={shape.leaderX} y1={shape.leaderY}
                      x2={shape.labelX - 10} y2={shape.labelY}
                      className="lead-list-state-leader" aria-hidden="true" />
                  )}
                  <text x={shape.labelX} y={shape.labelY} textAnchor="middle"
                    className={`lead-list-state-label${state === shape.uf ? " is-selected" : ""}`}
                    aria-hidden="true">
                    {shape.uf}
                  </text>
                </g>
              ))}
              {/* Área de toque ampliada (estados pequenos), menores por último */}
              {[...BRAZIL_STATE_SHAPES]
                .sort((a, b) =>
                  Number(SMALL_STATE_UFS.includes(a.uf)) -
                  Number(SMALL_STATE_UFS.includes(b.uf)))
                .map((shape) => (
                  <circle key={`hit-${shape.uf}`}
                    cx={shape.leaderX ?? shape.labelX}
                    cy={shape.leaderY ?? shape.labelY} r="16"
                    className="lead-list-state-hit" aria-hidden="true"
                    onClick={() => selectState(shape.uf)}>
                    <title>{shape.name} ({shape.uf})</title>
                  </circle>
                ))}
              {pin && place && (
                <g className="lead-list-map-pin">
                  <circle cx={pin.x} cy={pin.y} r="13" />
                  <circle cx={pin.x} cy={pin.y} r="5" className="lead-list-map-pin-dot" />
                  <text x={pin.x} y={Math.max(14, pin.y - 18)} textAnchor="middle">
                    {place.city}/{place.uf}
                  </text>
                </g>
              )}
              </g>
            </svg>
            {mapZoomUf && (
              <button type="button" className="btn btn-ghost btn-small"
                onClick={() => setMapZoomUf(null)}>
                Ver Brasil inteiro
              </button>
            )}
            <figcaption>
              Toque num estado para selecionar. Agora: <strong>{state}</strong>
              {place ? ` · ${place.city}/${place.uf} marcado.` : "."}
            </figcaption>
          </figure>
          )}
        </div>
      </section>

      {history.length > 0 && (
        <section className="card" aria-labelledby="lead-list-historico">
          <h2 id="lead-list-historico">Histórico de listas</h2>
          <ul className="rows">
            {history.map((entry) => (
              <li key={entry.batchId} className="row">
                <span>
                  <strong>{entry.name}</strong>
                  <small>
                    {" "}· {entry.niche} · {entry.city}{entry.state ? `/${entry.state}` : ""}
                    {entry.createdAt ? ` · ${new Date(entry.createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""}
                  </small>
                </span>
                <span className="lead-list-history-meta">
                  <span className="badge badge-neutral">{plural(entry.quantity, "lead", "leads")}</span>
                  <span className="badge">
                    Nota média {entry.averageScore ?? "—"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pendingLeads.length > 0 && (
        <section className="card" aria-labelledby="lead-list-previa">
          <div className="card-head">
            <h2 id="lead-list-previa">Aguardando aprovação, pela nota</h2>
            <button type="button" className="btn btn-ghost" disabled={ranked.length === 0}
              onClick={() => downloadCsv(
                leadListCsvFilename(name.trim() || `${niche || "lista"}-${city || "brasil"}`),
                buildLeadListCsv(ranked.map((x) => x.lead)),
              )}>
              Exportar CSV
            </button>
          </div>
          <p className="note">
            Só nota {LEAD_LIST_MIN_SCORE} ou mais, maior primeiro.
            {belowMin.length > 0
              ? ` ${belowMin.length} abaixo de ${LEAD_LIST_MIN_SCORE} fora da lista.`
              : ""}
          </p>
          {ranked.length === 0 ? (
            <p className="note">Nenhum lead aguardando com nota {LEAD_LIST_MIN_SCORE}+.</p>
          ) : (
            <ul className="rows">
              {ranked.slice(0, 30).map(({ lead, score }) => (
                <li key={lead.id} className="row">
                  <span>
                    <strong>{lead.companyName}</strong>
                    <small>
                      {" "}· {SOURCE_LABELS[lead.source] ?? displayLabel(lead.source)}
                      {lead.city ? ` · ${lead.city}${lead.state ? `/${lead.state}` : ""}` : ""}
                      {lead.niche ? ` · ${lead.niche}` : ""}
                    </small>
                  </span>
                  <span className="badge">Nota {score}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
