"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  Button, DataTable, EmptyState, ErrorState, Field, LoadingState,
  PageHeader, SearchInput, Select, StatCard, TextInput,
} from "@/components/ui";
import {
  ApiError, CHANNEL_LABELS, STATUS_LABELS, STATUS_ORDER, StatusPill,
  apiFetch, formatDate, type DiagnosticoItem,
} from "./DiagnosticoShared";

interface ProfileOption { id: string; full_name: string | null; email: string | null }

/**
 * Diagnósticos salvos: contadores por status, busca e filtros por
 * canal, responsável, período e status. Só leitura e navegação —
 * nada é enviado daqui.
 */
export function DiagnosticoModule() {
  const [items, setItems] = useState<DiagnosticoItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [scope, setScope] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForbidden(false);
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (scope) params.set("scope", scope);
    if (assignedTo) params.set("assigned_to", assignedTo);
    if (q.trim()) params.set("q", q.trim());
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    try {
      const payload = await apiFetch<{
        items?: DiagnosticoItem[]; counts?: Record<string, number>;
      }>(`/api/diagnosticos?${params.toString()}`);
      setItems(payload.items ?? []);
      setCounts(payload.counts ?? {});
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setForbidden(true);
      else setError(err instanceof Error ? err.message : "Não foi possível carregar.");
    } finally {
      setLoading(false);
    }
  }, [status, scope, assignedTo, q, from, to]);

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, q ? 350 : 0);
    return () => clearTimeout(timer);
  }, [load, q]);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.from("profiles").select("id,full_name,email")
      .eq("status", "active").order("full_name")
      .then(({ data }) => setProfiles((data ?? []) as ProfileOption[]));
  }, []);

  const total = Object.values(counts).reduce((sum, value) => sum + (value ?? 0), 0);
  const hasFilters = Boolean(q || status || scope || assignedTo || from || to);
  const profileName = (id?: string | null) => {
    const profile = profiles.find((item) => item.id === id);
    return profile?.full_name || profile?.email || null;
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Inteligência"
        title="Diagnósticos salvos"
        help="Histórico dos diagnósticos de presença digital."
        actions={(
          <Link className="btn btn-primary" href="/diagnosticos/novo">
            Novo diagnóstico
          </Link>
        )}
      />

      {forbidden && (
        <EmptyState title="Sem permissão"
          text="Seu papel não tem acesso ao Diagnóstico Digital. Peça a liberação a um administrador." />
      )}
      {error && <ErrorState text={error} onRetry={() => void load()} />}

      {!forbidden && (
        <>
          <div className="stats-grid">
            <StatCard label="Total" value={total} hint="Todos os diagnósticos" />
            {STATUS_ORDER.filter((key) => (counts[key] ?? 0) > 0).map((key) => (
              <StatCard key={key} label={STATUS_LABELS[key]}
                value={counts[key] ?? 0}
                hint={status === key ? "Filtro ativo" : "Toque para filtrar"} />
            ))}
          </div>
          <div className="actions" role="group" aria-label="Filtrar por status">
            <Button size="sm" variant={status === "" ? "primary" : "ghost"}
              onClick={() => setStatus("")}>
              Todos
            </Button>
            {STATUS_ORDER.map((key) => (
              <Button key={key} size="sm"
                variant={status === key ? "primary" : "ghost"}
                onClick={() => setStatus(status === key ? "" : key)}>
                {STATUS_LABELS[key]} ({counts[key] ?? 0})
              </Button>
            ))}
          </div>

          <section className="card">
            <div className="form-grid">
              <Field label="Buscar empresa">
                <SearchInput value={q} placeholder="Nome da empresa…"
                  onChange={(event) => setQ(event.target.value)} />
              </Field>
              <Field label="Canal">
                <Select value={scope} onChange={(event) => setScope(event.target.value)}>
                  <option value="">Todos os canais</option>
                  <option value="google">{CHANNEL_LABELS.google}</option>
                  <option value="site">{CHANNEL_LABELS.site}</option>
                  <option value="instagram">{CHANNEL_LABELS.instagram}</option>
                  <option value="integrado">{CHANNEL_LABELS.integrado}</option>
                </Select>
              </Field>
              <Field label="Responsável">
                <Select value={assignedTo}
                  onChange={(event) => setAssignedTo(event.target.value)}>
                  <option value="">Todos</option>
                  {profiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.full_name || profile.email || "Sem nome"}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="De">
                <TextInput type="date" value={from}
                  onChange={(event) => setFrom(event.target.value)} />
              </Field>
              <Field label="Até">
                <TextInput type="date" value={to}
                  onChange={(event) => setTo(event.target.value)} />
              </Field>
            </div>
            {hasFilters && (
              <div className="actions">
                <Button size="sm" variant="ghost" onClick={() => {
                  setQ(""); setStatus(""); setScope("");
                  setAssignedTo(""); setFrom(""); setTo("");
                }}>
                  Limpar filtros
                </Button>
              </div>
            )}
          </section>

          {loading && <LoadingState text="Carregando diagnósticos…" />}
          {!loading && !error && items.length === 0 && (
            <EmptyState
              title={hasFilters ? "Nenhum diagnóstico neste filtro" : "Nenhum diagnóstico ainda"}
              text={hasFilters
                ? "Ajuste a busca ou limpe os filtros para ver o histórico completo."
                : "Crie o primeiro diagnóstico para analisar Google, site e Instagram de uma empresa."}
              action={!hasFilters && (
                <Link className="btn btn-primary" href="/diagnosticos/novo">
                  Novo diagnóstico
                </Link>
              )}
            />
          )}
          {!loading && items.length > 0 && (
            <section className="card">
              <h2 className="section-title">Últimos diagnósticos</h2>
              <DataTable caption="Diagnósticos salvos"
                columns={["Empresa", "Canal", "Status", "Responsável", "Atualizado", ""]}>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.trade_name || item.company_name}</strong>
                      <br />
                      <small>
                        {[item.segment, item.city && item.state
                          ? `${item.city}/${item.state}` : item.city]
                          .filter(Boolean).join(" · ") || "Sem segmento/cidade"}
                      </small>
                    </td>
                    <td>{CHANNEL_LABELS[item.scope] ?? item.scope}</td>
                    <td><StatusPill status={item.status} /></td>
                    <td>{item.assigned_name || profileName(item.assigned_to) || "—"}</td>
                    <td>{formatDate(item.updated_at || item.created_at)}</td>
                    <td>
                      <Link href={`/diagnosticos/${item.id}`}>Abrir</Link>
                    </td>
                  </tr>
                ))}
              </DataTable>
            </section>
          )}
        </>
      )}
    </div>
  );
}
