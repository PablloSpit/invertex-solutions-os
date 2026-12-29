"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { friendlyError } from "@/lib/domain/display-text";
import {
  approvalSummary, buildReferenceSearches, REFERENCE_QUESTION,
  type ClientReference, type ReferenceStatus,
} from "@/lib/domain/client-references";
import { createClient } from "@/lib/supabase/client";
import { CompactCard, CompactGrid, CompactTools, useCompactList } from "./CompactList";
import { AddBox, ModuleState, useModuleLoad } from "./shared";

const STATUS: Record<ReferenceStatus, string> = {
  pendente: "Pendente", aprovada: "Aprovada", reprovada: "Reprovada",
};

/** Situação do cliente inteiro, para o filtro e a etiqueta do cartão. */
function groupState(items: ClientReference[]): "liberado" | "pendente" {
  return approvalSummary(items).ready ? "liberado" : "pendente";
}

export function ClientReferencesModule() {
  const db = useMemo(() => createClient(), []);
  const state = useModuleLoad<ClientReference[]>(async () => {
    if (!db) return { data: [], configured: false };
    const { data, error } = await db.from("client_references").select("*")
      .order("created_at", { ascending: false }).limit(500);
    return {
      data: (data ?? []) as ClientReference[], configured: true,
      error: error?.message,
    };
  }, []);
  const [clientName, setClientName] = useState("");
  const [niche, setNiche] = useState("");
  const [wish, setWish] = useState("");
  const [boxError, setBoxError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(): Promise<boolean> {
    if (!db) return false;
    setBoxError(null);
    const items = buildReferenceSearches(niche.trim(), wish.trim())
      .map((item) => ({
        source: item.source, title: item.title, url: item.url,
        query: item.query, client_name: clientName.trim(), status: "pendente",
      }));
    const { data, error: failure } = await db.from("client_references")
      .insert(items).select("*");
    if (failure) {
      setBoxError(failure.message);
      return false;
    }
    state.setData((current) => [...(data as ClientReference[]), ...current]);
    setClientName(""); setNiche(""); setWish("");
    return true;
  }

  async function setStatus(ids: string[], status: ReferenceStatus) {
    if (!db) return;
    setBusy(true); setError(null);
    const { data, error: failure } = await db.from("client_references")
      .update({ status }).in("id", ids).select("id");
    setBusy(false);
    if (failure || !data?.length) {
      setError(failure?.message ?? "Você não tem permissão para esta ação.");
      return;
    }
    const changed = new Set((data as { id: string }[]).map((row) => row.id));
    state.setData((current) => current.map((item) =>
      changed.has(item.id) ? { ...item, status } : item));
  }

  // Cliente cadastrado agrupa pelo cadastro; homônimos não se misturam.
  const groups = useMemo(() => {
    const map = new Map<string, ClientReference[]>();
    for (const item of state.data) {
      const key = item.client_id ?? `nome:${item.client_name}`;
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return [...map.entries()];
  }, [state.data]);
  const list = useCompactList(groups, {
    search: ([, items]) => [items[0].client_name,
      ...items.map((item) => item.title)].join(" "),
    filter: ([, items]) => groupState(items), pageSize: 9,
  });

  return (
    <>
      <header className="page-head page-head-row">
        <h1>Referências de cliente</h1>
        <AddBox label="Adicionar referências" submitLabel="Salvar referências"
          onSubmit={add} error={boxError ? friendlyError(boxError) : null}
          canSubmit={Boolean(clientName.trim() && niche.trim())}
          onToggle={() => setBoxError(null)}>
          <p className="card-sub">{REFERENCE_QUESTION}</p>
          <div className="form-grid">
            <label className="field">Cliente
              <input value={clientName}
                onChange={(e) => setClientName(e.target.value)} /></label>
            <label className="field">Nicho
              <input value={niche} placeholder="Ex.: assistência técnica"
                onChange={(e) => setNiche(e.target.value)} /></label>
            <label className="field">O que ele quer
              <input value={wish} placeholder="Ex.: escuro, animação 3D"
                onChange={(e) => setWish(e.target.value)} /></label>
          </div>
        </AddBox>
      </header>
      <ModuleState {...state} empty={state.data.length === 0}
        emptyTitle="Nenhuma referência ainda"
        emptyText="As buscas aparecem aqui depois do pagamento do cliente." />
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {!state.loading && !state.error && groups.length > 0 && (
        <section className="card">
          <CompactTools list={list} label="Buscar cliente ou referência"
            filterLabel="Todas as situações"
            options={[["pendente", "Aguardando aprovação"], ["liberado", "Liberado"]]} />
          {list.total === 0 && <p className="note">Nada encontrado com esse filtro.</p>}
          <CompactGrid>
            {list.visible.map(([key, items]) => {
              const summary = approvalSummary(items);
              const ids = items.map((item) => item.id);
              return (
                <CompactCard key={key} title={items[0].client_name || "Cliente"}
                  badge={<span className={`badge ${summary.ready ? "badge-ok" : "badge-warn"}`}>
                    {summary.approved}/{summary.total} aprovadas</span>}
                  actions={(
                    <>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                        onClick={() => void setStatus(ids, "aprovada")}>Aprovar tudo</button>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                        onClick={() => void setStatus(ids, "reprovada")}>Reprovar tudo</button>
                      {summary.ready && (
                        <Link className="btn btn-primary btn-sm" href="/studio">Iniciar no Studio</Link>
                      )}
                    </>
                  )}>
                  <ul className="ref-list">
                    {items.map((item) => (
                      <li key={item.id}>
                        <a href={item.url} target="_blank" rel="noreferrer"
                          title={item.title}>{item.title}</a>
                        <select aria-label={`Situação de ${item.title}`}
                          value={item.status} disabled={busy}
                          onChange={(event) => void setStatus(
                            [item.id], event.target.value as ReferenceStatus)}>
                          {Object.entries(STATUS).map(([value, label]) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </select>
                      </li>
                    ))}
                  </ul>
                </CompactCard>
              );
            })}
          </CompactGrid>
        </section>
      )}
    </>
  );
}
