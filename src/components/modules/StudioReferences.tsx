"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { useMemo, useState } from "react";
import {
  nicheCoverage, PERMISSIVE_LICENSES, searchReferences, type StudioReference,
} from "@/lib/domain/studio";
import { STUDIO_NICHE_CATEGORIES, STUDIO_NICHES } from "@/lib/domain/studio-niches";
import type { StudioData } from "@/lib/data/studio";
import { Accordion } from "./shared";

/**
 * Referências de repositório por nicho: estrutura dos 266 nichos do Studio
 * antigo, busca nos registros reais e cadastro manual com licença
 * verificada. Nicho sem registro é lacuna honesta — nenhum repo é inventado
 * e o catálogo grande fica fora do sistema.
 */
export function StudioReferences({ db, references, initialNiche = "", onRegistered, selectable, selectedUrls, onToggleSelect }: {
  db: StudioData;
  references: StudioReference[];
  initialNiche?: string;
  onRegistered: (reference: StudioReference) => void;
  selectable?: boolean;
  selectedUrls?: string[];
  onToggleSelect?: (reference: StudioReference) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [niche, setNiche] = useState(initialNiche);
  const [showGaps, setShowGaps] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    niche: initialNiche, repoUrl: "", license: "MIT", licenseVerified: false,
    demoUrl: "", tech: "", notes: "",
  });

  const coverage = useMemo(() => nicheCoverage(references), [references]);
  const covered = coverage.filter((c) => !c.gap).length;
  const gaps = coverage.filter((c) => c.gap
    && (!category || c.category === category)
    && (!niche || c.niche === niche));
  const results = useMemo(
    () => searchReferences(references, { query, niche, category }),
    [references, query, niche, category]);
  const nicheOptions = category
    ? STUDIO_NICHE_CATEGORIES.find((c) => c.category === category)?.niches ?? []
    : STUDIO_NICHES;

  async function register() {
    setBusy(true); setError(null); setMessage(null);
    const result = await db.registerReference(form);
    setBusy(false);
    if (result.error || !result.data) {
      setError(result.error ?? "Falha ao registrar referência.");
      return;
    }
    onRegistered(result.data);
    setMessage(`Referência registrada para ${result.data.niche} com licença ${result.data.license} verificada.`);
    setForm({ ...form, repoUrl: "", licenseVerified: false, demoUrl: "", tech: "", notes: "" });
  }

  return (
    <section className="card" aria-labelledby="studio-referencias">
      <div className="card-head">
        <h2 id="studio-referencias">Referências por nicho</h2>
        <span className="badge">
          {covered} de {coverage.length} nichos com referência verificada
        </span>
      </div>
      <p className="card-sub">
        Estrutura dos 266 nichos do Studio antigo. Repositório só entra registrado
        manualmente, com licença permissiva verificada na fonte. Nicho sem registro
        fica como “sem referência verificada”.
      </p>
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      <div className="form-grid">
        <label className="field">Buscar referência
          <input value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Repo, nicho, tecnologia ou licença" /></label>
        <label className="field">Categoria
          <select value={category} onChange={(e) => { setCategory(e.target.value); setNiche(""); }}>
            <option value="">Todas as categorias</option>
            {STUDIO_NICHE_CATEGORIES.map((c) => (
              <option key={c.category} value={c.category}>{c.category} ({c.niches.length})</option>
            ))}
          </select></label>
        <label className="field">Nicho
          <select value={niche} onChange={(e) => setNiche(e.target.value)}>
            <option value="">Todos os nichos</option>
            {nicheOptions.map((n) => <option key={n} value={n}>{n}</option>)}
          </select></label>
      </div>

      {results.length === 0 ? (
        <p className="note" role="status">
          {niche
            ? `${niche}: sem referência verificada registrada.`
            : "Nenhuma referência verificada registrada para este filtro."}
        </p>
      ) : (
        <ul className="rows">
          {results.map((ref) => (
            <li key={ref.id} className="row">
              <span>
                <strong>{ref.niche}</strong>
                <small>
                  {" · "}
                  <a className="btn btn-ghost btn-sm" href={ref.repo_url} target="_blank" rel="noreferrer">
                    {ref.repo_url.replace("https://github.com/", "")}
                  </a>
                  {` · licença ${ref.license}${ref.license_verified ? " verificada" : " NÃO verificada"}`}
                  {ref.tech ? ` · ${ref.tech}` : ""}
                  {ref.demo_url ? <>{" · "}<a className="btn btn-ghost btn-sm" href={ref.demo_url} target="_blank" rel="noreferrer">demo</a></> : ""}
                  {ref.notes ? ` · ${ref.notes}` : ""}
                </small>
              </span>
              {selectable && (
                <button type="button" className="btn btn-ghost btn-sm"
                  aria-pressed={selectedUrls?.includes(ref.repo_url) ?? false}
                  onClick={() => onToggleSelect?.(ref)}>
                  {selectedUrls?.includes(ref.repo_url) ? "Selecionada" : "Usar no projeto"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="actions">
        <button type="button" className="btn btn-ghost btn-sm"
          aria-expanded={showGaps} onClick={() => setShowGaps((v) => !v)}>
          {showGaps ? "Ocultar lacunas" : `Ver lacunas (${gaps.length} sem referência verificada)`}
        </button>
      </div>
      {showGaps && (
        <p className="note">
          {gaps.length === 0
            ? "Nenhuma lacuna neste filtro."
            : gaps.map((g) => `${g.niche} (${g.category})`).join(" · ")}
        </p>
      )}

      <Accordion inline title="Registrar referência manualmente"
        hint="Só repositório público de terceiros, com licença permissiva conferida na fonte.">
        <div className="form-grid">
          <label className="field">Nicho
            <select value={form.niche} onChange={(e) => setForm({ ...form, niche: e.target.value })}>
              <option value="">Selecione o nicho…</option>
              {STUDIO_NICHE_CATEGORIES.map((c) => (
                <optgroup key={c.category} label={c.category}>
                  {c.niches.map((n) => <option key={`${c.category}-${n}`} value={n}>{n}</option>)}
                </optgroup>
              ))}
            </select></label>
          <label className="field">Repositório (dono/repositorio ou URL)
            <input value={form.repoUrl} onChange={(e) => setForm({ ...form, repoUrl: e.target.value })}
              placeholder="dono/repositorio" /></label>
          <label className="field">Licença permissiva
            <select value={form.license} onChange={(e) => setForm({ ...form, license: e.target.value })}>
              {PERMISSIVE_LICENSES.map((l) => <option key={l} value={l}>{l}</option>)}
            </select></label>
          <label className="field">Tecnologia (opcional)
            <input value={form.tech} onChange={(e) => setForm({ ...form, tech: e.target.value })} /></label>
          <label className="field">Demo (opcional)
            <input value={form.demoUrl} onChange={(e) => setForm({ ...form, demoUrl: e.target.value })}
              placeholder="https://" /></label>
          <label className="field">Observação (opcional)
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        <label className="check-inline">
          <input type="checkbox" checked={form.licenseVerified}
            onChange={(e) => setForm({ ...form, licenseVerified: e.target.checked })} />
          <span>Confirmei a licença no repositório (arquivo LICENSE ou página do repo).</span>
        </label>
        <div className="actions">
          <button type="button" className="btn btn-secondary" disabled={busy}
            onClick={() => void register()}>
            {busy ? "Registrando…" : "Registrar referência"}
          </button>
        </div>
      </Accordion>
    </section>
  );
}
