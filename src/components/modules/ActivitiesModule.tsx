"use client";
import { displayLabel } from "@/lib/domain/display-text";
import { plural } from "@/lib/domain/plural";
import { useCallback, useEffect, useState } from "react";
import {
  activityActionLabel, activityEntityLabel, formatActivityDetail,
  type ActivityItem,
} from "@/lib/domain/activities";
import { MODULE_LABELS, type PermissionModule } from "@/lib/domain/permissions";
import {
  Button, DateInputBR, EmptyState, ErrorState, Field, FilterBar, LoadingState,
  PageHeader, SearchInput, StatusBadge,
} from "@/components/ui";

/** Módulos derivados dos logs que não são módulos de permissão. */
const EXTRA_MODULE_LABELS: Record<string, string> = {
  sistema: "Sistema",
};

function moduleLabel(module: string): string {
  return MODULE_LABELS[module as PermissionModule]
    ?? EXTRA_MODULE_LABELS[module] ?? displayLabel(module);
}

const SOURCE_LABELS: Record<string, string> = {
  audit_log: "Sistema",
  loyalty_audit_logs: "Fideliza",
  lead_events: "Leads",
  auth_attempts: "Acesso",
  push_notification_log: "Notificações",
};

/**
 * Auditoria: registro de atividades unificado sobre os logs reais
 * existentes, com filtro por módulo, ação e período. Somente leitura —
 * log não se altera nem apaga pela tela.
 */
export function ActivitiesModule() {
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [modules, setModules] = useState<string[]>([]);
  const [moduleFilter, setModuleFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (moduleFilter) params.set("modulo", moduleFilter);
    if (actionFilter.trim()) params.set("acao", actionFilter.trim());
    if (from) params.set("de", new Date(`${from}T00:00:00`).toISOString());
    if (to) params.set("ate", new Date(`${to}T23:59:59`).toISOString());
    try {
      const response = await fetch(`/api/activities?${params.toString()}`);
      const payload = await response.json() as {
        ok?: boolean; items?: ActivityItem[]; modules?: string[]; error?: string;
      };
      if (!payload.ok) throw new Error(payload.error ?? "Falha ao carregar.");
      setItems(payload.items ?? []);
      setModules(payload.modules ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar.");
    } finally {
      setLoading(false);
    }
  }, [moduleFilter, actionFilter, from, to]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <div className="page">
      <PageHeader title="Auditoria" />
      <FilterBar>
        <select aria-label="Filtrar por módulo" value={moduleFilter}
          onChange={(event) => setModuleFilter(event.target.value)}>
          <option value="">Todos os módulos</option>
          {modules.map((module) => (
            <option key={module} value={module}>
              {moduleLabel(module)}
            </option>
          ))}
        </select>
        <SearchInput label="Filtrar por ação" placeholder="Ação (ex.: excluir, aprovar)"
          value={actionFilter}
          onChange={(event) => setActionFilter(event.target.value)} />
        <Field label="De (dd/mm/aaaa)">
          <DateInputBR aria-label="De (dd/mm/aaaa)" value={from}
            onValueChange={setFrom} />
        </Field>
        <Field label="Até (dd/mm/aaaa)">
          <DateInputBR aria-label="Até (dd/mm/aaaa)" value={to}
            onValueChange={setTo} />
        </Field>
        {([["Hoje", 0], ["7 dias", 6], ["30 dias", 29]] as const).map(
          ([label, back]) => (
            <Button key={label} variant="ghost" size="sm" onClick={() => {
              const day = (offset: number) => {
                const date = new Date();
                date.setDate(date.getDate() - offset);
                return date.toISOString().slice(0, 10);
              };
              setFrom(day(back)); setTo(day(0));
            }}>
              {label}
            </Button>
          ))}
        {(moduleFilter || actionFilter || from || to) && (
          <Button variant="ghost" size="sm" onClick={() => {
            setModuleFilter(""); setActionFilter(""); setFrom(""); setTo("");
          }}>
            Limpar filtros
          </Button>
        )}
      </FilterBar>

      {from && to && from > to && (
        <p className="alert alert-error" role="alert">
          Data inicial depois da final: ajuste o período de/até.
        </p>
      )}
      {!loading && !error && items.length > 0 && (
        <p className="note">
          {plural(items.length, "registro", "registros")}
          {from || to
            ? ` · período ${from || "…"} até ${to || "hoje"}` : " · todo o período"}.
        </p>
      )}
      {loading && <LoadingState text="Carregando atividades reais…" />}
      {!loading && error && <ErrorState text={error} onRetry={() => void load()} />}
      {!loading && !error && items.length === 0 && (
        <EmptyState title="Nenhuma atividade neste filtro"
          text="Assim que houver ação registrada nos logs do sistema, ela aparece aqui." />
      )}
      {!loading && !error && items.length > 0 && (
        <section className="card compact-card">
          <ul className="rows">
            {items.map((item) => (
              <li key={item.id} className="notif-row">
                <div className="notif-main">
                  <strong>{activityActionLabel(item.action)}</strong>
                  <small>
                    {moduleLabel(item.module)}
                    {" · "}{SOURCE_LABELS[item.source] ?? displayLabel(item.source)}
                    {item.entity ? ` · ${activityEntityLabel(item.entity)}` : ""}
                    {item.actorLabel ? ` · ${item.actorLabel}` : ""}
                  </small>
                  {Object.keys(item.detail).length > 0 && (
                    <small className="activity-detail">
                      {formatActivityDetail(item.detail)}
                    </small>
                  )}
                </div>
                <span className="notif-meta">
                  <StatusBadge tone={item.result === "erro" ? "danger"
                    : item.result === "ok" ? "ok" : "neutral"}>
                    {item.result === "erro" ? "Erro" : item.result === "ok" ? "Concluído" : "Registro"}
                  </StatusBadge>
                  <br />
                  {new Date(item.createdAt).toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
