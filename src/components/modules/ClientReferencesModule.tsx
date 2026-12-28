"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { friendlyError } from "@/lib/domain/display-text";
import {
  approvalSummary, buildReferenceSearches, REFERENCE_QUESTION,
  type ClientReference, type ReferenceStatus,
} from "@/lib/domain/client-references";
import { createClient } from "@/lib/supabase/client";
import { AddBox, ModuleState, useModuleLoad } from "./shared";

const STATUS: Record<ReferenceStatus, { label: string; tone: string }> = {
  pendente: { label: "Pendente", tone: "badge-warn" },
  aprovada: { label: "Aprovada", tone: "badge-ok" },
  reprovada: { label: "Reprovada", tone: "badge-danger" },
};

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
      {!state.loading && !state.error && groups.map(([key, items]) => {
        const summary = approvalSummary(items);
        const ids = items.map((item) => item.id);
        return (
          <section key={key} className="card">
            <div className="card-head">
              <h2>{items[0].client_name || "Cliente"}</h2>
              <span className="badge">{summary.approved}/{summary.total} aprovadas</span>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                onClick={() => void setStatus(ids, "aprovada")}>Aprovar tudo</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                onClick={() => void setStatus(ids, "reprovada")}>Reprovar tudo</button>
              {summary.ready && (
                <Link className="btn btn-primary btn-sm" href="/studio">Iniciar no Studio</Link>
              )}
            </div>
            <ul className="rows">
              {items.map((item) => (
                <li key={item.id} className="row">
                  <span>
                    <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>{" "}
                    <span className={`badge ${STATUS[item.status].tone}`}>
                      {STATUS[item.status].label}</span>
                  </span>
                  <span className="actions">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                      onClick={() => void setStatus([item.id], "aprovada")}>Aprovar</button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                      onClick={() => void setStatus([item.id], "reprovada")}>Reprovar</button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
