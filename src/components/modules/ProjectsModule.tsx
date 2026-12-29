"use client";
import { displayLabel } from "@/lib/domain/display-text";
import { useMemo, useState } from "react";
import {
  PROJECT_STATUSES, PROJECT_STATUS_LABELS,
} from "@/lib/domain/modules";
import {
  createModulesData, type ChecklistRow, type ClientRow,
  type PersonOption, type ProjectRow,
} from "@/lib/data/modules";
import { Accordion, ModuleState, useModuleLoad } from "./shared";
import { PeriodFilter, useListPeriod } from "./SalesOverview";

interface ProjectsData {
  projects: ProjectRow[]; clients: ClientRow[]; people: PersonOption[];
}

export function ProjectsModule() {
  const db = useMemo(() => createModulesData(), []);
  const state = useModuleLoad<ProjectsData>(async () => {
    const [projects, clients, people] = await Promise.all([
      db.listProjects(), db.listClients(), db.listPeople(),
    ]);
    return {
      data: { projects: projects.data, clients: clients.data, people: people.data },
      configured: projects.configured, error: projects.error,
    };
  }, { projects: [], clients: [], people: [] });

  const [selectedId, setSelectedId] = useState("");
  const [checklist, setChecklist] = useState<ChecklistRow[]>([]);
  const [previewUrl, setPreviewUrl] = useState("");
  const [productionUrl, setProductionUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const periodState = useListPeriod(
    new Date().toISOString(), state.data.projects.map((p) => p.created_at));
  const visibleProjects = state.data.projects.filter(
    (p) => periodState.inRange(p.created_at));
  const selected = state.data.projects.find((p) => p.id === selectedId);
  const clientName = (id: string | null) =>
    id ? state.data.clients.find((c) => c.id === id)?.company_name ?? "Cliente" : "sem cliente";
  const personName = (id: string | null) =>
    id ? state.data.people.find((p) => p.id === id)?.fullName ?? "—" : "—";
  const byStatus = PROJECT_STATUSES.map((status) => ({
    status,
    total: visibleProjects.filter((p) => p.status === status).length,
  }));

  async function openProject(project: ProjectRow) {
    setSelectedId(project.id);
    setPreviewUrl(project.preview_url ?? "");
    setProductionUrl(project.production_url ?? "");
    setError(null);
    const result = await db.ensureChecklist(project.id);
    if (result.error) setError(result.error);
    setChecklist(result.data);
  }

  async function changeStatus(project: ProjectRow, status: string) {
    setBusy(true);
    const result = await db.updateProject(project.id, { status });
    setBusy(false);
    if (result.error) setError(result.error);
    else {
      setMessage(`${project.name}: ${PROJECT_STATUS_LABELS[status] ?? displayLabel(status)}.`);
      state.reload();
    }
  }

  async function saveUrls() {
    if (!selected) return;
    setBusy(true);
    const result = await db.updateProject(selected.id, {
      preview_url: previewUrl || null, production_url: productionUrl || null,
    });
    setBusy(false);
    if (result.error) setError(result.error);
    else { setMessage("Links do projeto gravados."); state.reload(); }
  }

  async function toggleChecklist(item: ChecklistRow) {
    const next = item.status === "aprovado" ? "pendente" : "aprovado";
    const result = await db.setChecklistItem(item.id, next);
    if (result.error) { setError(result.error); return; }
    setChecklist((current) =>
      current.map((row) => row.id === item.id ? { ...row, status: next } : row));
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Entregas ligadas a contrato, Studio e financeiro</p>
        <h1>Projetos</h1>
        <p className="lead">Projetos com status e checklist.</p>
      </header>

      <ModuleState {...state} />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
          <section className="grid" aria-label="Projetos por etapa">
            {byStatus.map(({ status, total }) => (
              <article key={status} className="card">
                <p className="metric-label">{PROJECT_STATUS_LABELS[status]}</p>
                <p className="metric-value">{total}</p>
              </article>
            ))}
          </section>

          <section className="card">
            <PeriodFilter state={periodState} />
            <h2>Projetos ({visibleProjects.length})</h2>
            {visibleProjects.length === 0 ? (
              <p className="note">
                Nenhum projeto neste período. Ele nasce ao criar um contrato em{" "}
                <strong>Contratos</strong> ou no wizard do{" "}
                <strong>Studio</strong>.
              </p>
            ) : (
              <ul className="rows">
                {visibleProjects.map((project) => (
                  <li key={project.id} className="row">
                    <span>
                      <strong>{project.name}</strong>
                      <small>
                        {" · "}{clientName(project.client_id)}
                        {" · "}{project.product ?? "produto não informado"}
                        {" · vendeu: "}{personName(project.sold_by)}
                        {project.preview_url ? " · preview gravado" : ""}
                        {project.production_url ? " · publicado" : ""}
                      </small>
                    </span>
                    <span className="actions">
                      <select aria-label={`Status de ${project.name}`} value={project.status}
                        disabled={busy}
                        onChange={(e) => void changeStatus(project, e.target.value)}>
                        {PROJECT_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {PROJECT_STATUS_LABELS[status]}
                          </option>
                        ))}
                      </select>
                      <button type="button" className="btn btn-ghost"
                        onClick={() => void openProject(project)}>
                        Checklist
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {selected && (
            <Accordion title={`${selected.name} — checklist e links`} defaultOpen>
              <ul className="rows">
                {checklist.map((item) => (
                  <li key={item.id} className="row">
                    <label className="check-inline">
                      <input type="checkbox" checked={item.status === "aprovado"}
                        onChange={() => void toggleChecklist(item)} />
                      {item.label}
                    </label>
                    <span className="badge">
                      {item.status === "aprovado" ? "Aprovado" : "Pendente"}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="form-grid">
                <label className="field">URL do preview
                  <input value={previewUrl} onChange={(e) => setPreviewUrl(e.target.value)}
                    placeholder="https://…" /></label>
                <label className="field">URL de produção (só após aprovação)
                  <input value={productionUrl} onChange={(e) => setProductionUrl(e.target.value)}
                    placeholder="https://…" /></label>
              </div>
              <button type="button" className="btn btn-secondary" disabled={busy}
                onClick={() => void saveUrls()}>
                Gravar links
              </button>
            </Accordion>
          )}
        </>
      )}
    </div>
  );
}
