"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { friendlyError } from "@/lib/domain/display-text";
import { sendDirectUpload } from "@/lib/client/directUpload";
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
  const [links, setLinks] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [boxError, setBoxError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(): Promise<boolean> {
    if (!db) return false;
    setBoxError(null);
    try {
      const items: Record<string, string>[] = [];
      if (niche.trim()) {
        items.push(...buildReferenceSearches(niche.trim(), wish.trim())
          .map((item) => ({
            source: item.source, title: item.title, url: item.url,
            query: item.query, client_name: clientName.trim(), status: "pendente",
          })));
      }
      for (const raw of links.split(/[\n,]+/).map((v) => v.trim()).filter(Boolean)) {
        const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
        items.push({
          source: "link", title: `Link: ${url}`, url,
          query: wish.trim(), client_name: clientName.trim(), status: "pendente",
        });
      }
      for (const file of files) {
        const response = await fetch("/api/referencias-cliente", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "preparar-envio",
            name: file.name, mime: file.type, size: file.size }),
        });
        const json = await response.json();
        if (!json.ok) throw new Error(json.error || `Falha ao enviar ${file.name}.`);
        await sendDirectUpload("whatsapp-media", json.upload, file);
        const kind = json.asset.mime.startsWith("video/") ? "Vídeo"
          : json.asset.mime.startsWith("image/") ? "Imagem" : "Arquivo";
        items.push({
          source: `upload-${kind.toLowerCase()}`,
          title: `${kind}: ${json.asset.title}`,
          url: `storage:${json.asset.storagePath}`,
          query: wish.trim(), client_name: clientName.trim(), status: "pendente",
        });
      }
      if (!items.length) throw new Error("Informe nicho, link ou arquivo.");
      const { data, error: failure } = await db.from("client_references")
        .insert(items).select("*");
      if (failure) throw new Error(failure.message);
      state.setData((current) => [...(data as ClientReference[]), ...current]);
      setClientName(""); setNiche(""); setWish(""); setLinks(""); setFiles([]);
      return true;
    } catch (failure) {
      setBoxError(failure instanceof Error ? failure.message : "Erro ao salvar.");
      return false;
    }
  }

  async function openReference(item: ClientReference) {
    if (!item.url.startsWith("storage:")) {
      window.open(item.url, "_blank", "noopener");
      return;
    }
    try {
      const response = await fetch("/api/referencias-cliente", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "signed", storagePath: item.url.slice("storage:".length),
        }),
      });
      const json = await response.json();
      if (!json.ok) throw new Error(json.error || "Não foi possível abrir.");
      window.open(json.url, "_blank", "noopener");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Erro ao abrir.");
    }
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
          canSubmit={Boolean(clientName.trim()
            && (niche.trim() || links.trim() || files.length))}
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
            <label className="field">Links de referência
              <textarea value={links} rows={3}
                placeholder={"Um link por linha\nEx.: instagram.com/perfil"}
                onChange={(e) => setLinks(e.target.value)} /></label>
            <label className="field">Imagens, vídeos ou PDF
              <input type="file" multiple accept="image/*,video/*,application/pdf"
                onChange={(e) => setFiles(
                  [...files, ...Array.from(e.target.files ?? [])])} /></label>
            {files.length > 0 && (
              <ul className="ref-list">
                {files.map((file, index) => (
                  <li key={`${file.name}-${index}`}>
                    <span>{file.type.startsWith("video/") ? "Vídeo"
                      : file.type.startsWith("image/") ? "Imagem" : "Arquivo"}
                      {": "}{file.name}</span>
                    <button type="button" className="btn btn-ghost btn-sm"
                      onClick={() => setFiles(
                        files.filter((_, i) => i !== index))}>Remover</button>
                  </li>
                ))}
              </ul>
            )}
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
                        <button type="button" className="btn btn-ghost btn-sm"
                          title={item.title}
                          onClick={() => void openReference(item)}>
                          {item.title}</button>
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
