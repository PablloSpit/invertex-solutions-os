"use client";
import { displayLabel } from "@/lib/domain/display-text";
import { plural } from "@/lib/domain/plural";
import { ROLE_LABELS } from "@/lib/domain/roles";
import type { AppRole } from "@/lib/domain/types";
import { useMemo, useState } from "react";
import {
  Button, DataTable, DateInputBR, EmptyState, Field, PageHeader,
  SearchInput, Select, StatusBadge, Tabs, TextInput, Textarea,
} from "@/components/ui";
import {
  Feedback, LoadState, apiPost, copyText, useApiData, useFeedback,
} from "./productsShared";
import { AddBox } from "./shared";
import { perguntar } from "@/components/ui/confirm";
import { createClient } from "@/lib/supabase/client";
import { formatDateBR, formatDateTimeBR } from "@/lib/domain/products";

/** Documentos e Cofre: biblioteca privada, versões e link temporário. */

type Row = Record<string, unknown>;
interface DocumentsData {
  folders: Row[]; documents: Row[]; versions: Row[]; permissions: Row[];
  shares: Row[]; accessLogs: Row[]; clients: Row[]; projects: Row[];
  contracts: Row[]; vaultItems: Row[]; vaultAllowed: boolean;
  vaultConfigured: boolean; bucket: string; maxBytes: number;
  antivirus: string;
}
const EMPTY: DocumentsData = {
  folders: [], documents: [], versions: [], permissions: [], shares: [],
  accessLogs: [], clients: [], projects: [], contracts: [], vaultItems: [],
  vaultAllowed: false, vaultConfigured: false, bucket: "client-documents",
  maxBytes: 26214400, antivirus: "",
};
const CATEGORIES = [
  ["geral", "Geral"], ["contrato", "Contrato"], ["proposta", "Proposta"],
  ["financeiro", "Financeiro"], ["entrega", "Entrega"],
  ["identidade", "Identidade visual"], ["juridico", "Jurídico"],
  ["outro", "Outro"],
] as const;
const ROLES = [
  "admin", "comercial", "criador_sites", "financeiro", "estoque",
  "atendimento", "somente_leitura",
];

export function DocumentsModule() {
  const state = useApiData<DocumentsData>("/api/documents", EMPTY);
  const fb = useFeedback();
  const [tab, setTab] = useState<"biblioteca" | "cofre" | "acessos">("biblioteca");
  const [search, setSearch] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<{ id: string; secret: string } | null>(null);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("geral");
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [contractId, setContractId] = useState("");
  const [folderId, setFolderId] = useState("");
  const [sensitivity, setSensitivity] = useState("normal");
  const [portalVisible, setPortalVisible] = useState(false);
  const [retentionUntil, setRetentionUntil] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [folderName, setFolderName] = useState("");

  const [shareDays, setShareDays] = useState("7");
  const [shareMax, setShareMax] = useState("");
  const [permRole, setPermRole] = useState("");
  const [permPortalClient, setPermPortalClient] = useState("");
  const [permEdit, setPermEdit] = useState(false);
  const [permShare, setPermShare] = useState(false);

  const [vaultTitle, setVaultTitle] = useState("");
  const [vaultCategory, setVaultCategory] = useState("acesso");
  const [vaultClient, setVaultClient] = useState("");
  const [vaultUsername, setVaultUsername] = useState("");
  const [vaultUrl, setVaultUrl] = useState("");
  const [vaultSecret, setVaultSecret] = useState("");
  const [vaultNotes, setVaultNotes] = useState("");

  const data = state.data;
  const clientName = useMemo(() => {
    const map = new Map(data.clients.map((c) => [String(c.id), String(c.company_name)]));
    return (id: unknown) => id ? map.get(String(id)) ?? "Cliente" : "Interno";
  }, [data.clients]);
  const documents = data.documents.filter((doc) => {
    const haystack = `${doc.title} ${doc.category} ${doc.description ?? ""}`
      .toLowerCase();
    return (!search || haystack.includes(search.toLowerCase()))
      && (!clientFilter || String(doc.client_id ?? "") === clientFilter)
      && (!categoryFilter || doc.category === categoryFilter);
  });
  const selected = data.documents.find((doc) => String(doc.id) === selectedId);
  const selectedVersions = data.versions
    .filter((v) => String(v.document_id) === selectedId);
  const selectedShares = data.shares
    .filter((s) => String(s.document_id) === selectedId);
  const selectedPermissions = data.permissions
    .filter((p) => String(p.document_id ?? "") === selectedId);

  async function upload(documentId?: string) {
    if (!file) { fb.setError("Selecione o arquivo."); return false; }
    return fb.run(async () => {
      const prepared = await apiPost("/api/documents", {
        action: "prepare_upload", documentId,
        title: documentId ? undefined : title || file.name,
        category, clientId: clientId || undefined,
        projectId: projectId || undefined,
        contractId: contractId || undefined,
        folderId: folderId || undefined, sensitivity, portalVisible,
        retentionUntil: retentionUntil || undefined,
        fileName: file.name, mimeType: file.type, sizeBytes: file.size,
      });
      const supabase = createClient();
      if (!supabase) throw new Error("Supabase não conectado neste ambiente.");
      const { error } = await supabase.storage
        .from(String(prepared.bucket))
        .upload(String(prepared.storagePath), file, {
          contentType: file.type, upsert: false,
        });
      if (error) throw new Error(error.message);
      const version = prepared.version as Row;
      await apiPost("/api/documents/finalize", { versionId: version.id });
      setFile(null); setTitle("");
      setSelectedId(String(prepared.documentId));
      await state.reload();
      return documentId
        ? "Nova versão enviada e conferida (tipo, tamanho e assinatura)."
        : "Documento enviado e conferido (tipo, tamanho e assinatura).";
    });
  }

  async function act(body: Record<string, unknown>, success: string) {
    return fb.run(async () => {
      await apiPost("/api/documents", body);
      await state.reload();
      return success;
    });
  }

  async function download(id: string) {
    await fb.run(async () => {
      const result = await apiPost("/api/documents/download", { id });
      window.open(String(result.url), "_blank", "noopener,noreferrer");
      return "Download seguro gerado (válido por 5 minutos) e registrado.";
    });
  }

  // Campos iguais nas caixas de documento e de pasta.
  const linkFields = (
    <>
                  <Field label="Categoria">
                    <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                      {CATEGORIES.map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Cliente">
                    <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                      <option value="">Interno / sem cliente</option>
                      {data.clients.map((c) => (
                        <option key={String(c.id)} value={String(c.id)}>
                          {String(c.company_name)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Projeto (opcional)">
                    <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                      <option value="">Sem projeto</option>
                      {data.projects
                        .filter((p) => !clientId || String(p.client_id ?? "") === clientId)
                        .map((p) => (
                          <option key={String(p.id)} value={String(p.id)}>
                            {String(p.name)}
                          </option>
                        ))}
                    </Select>
                  </Field>
                  <Field label="Contrato (opcional)">
                    <Select value={contractId} onChange={(e) => setContractId(e.target.value)}>
                      <option value="">Sem contrato</option>
                      {data.contracts
                        .filter((c) => !clientId || String(c.client_id ?? "") === clientId)
                        .map((c) => (
                          <option key={String(c.id)} value={String(c.id)}>
                            {displayLabel(c.status)} · {formatDateBR(String(c.created_at ?? ""))}
                          </option>
                        ))}
                    </Select>
                  </Field>
    </>
  );
  const sensitivityField = (
                  <Field label="Sensibilidade" hint="Restrito nunca aparece no portal">
                    <Select value={sensitivity}
                      onChange={(e) => setSensitivity(e.target.value)}>
                      <option value="normal">Normal</option>
                      <option value="restrito">Restrito</option>
                    </Select>
                  </Field>
  );
  const portalField = (
                <label className="check-inline">
                  <input type="checkbox" checked={portalVisible}
                    disabled={sensitivity === "restrito"}
                    onChange={(e) => setPortalVisible(e.target.checked)} />
                  Liberar no Portal do Cliente
                </label>
  );

  return (
    <div className="page">
      <PageHeader title="Documentos e Cofre" actions={!state.loading && !state.error && (<>
        {tab === "biblioteca" && (<>
              <AddBox label="Adicionar pasta" submitLabel="Salvar pasta"
                onSubmit={async () => {
                        const ok = await act({
                          action: "create_folder", name: folderName, category,
                          clientId: clientId || undefined,
                          projectId: projectId || undefined,
                          contractId: contractId || undefined, sensitivity,
                          portalVisible,
                        }, "Pasta criada.");
                        if (ok) setFolderName("");
                        return ok;
                      }
              } error={fb.error}
                onToggle={() => { fb.setError(null); fb.setMessage(null); }}
                variant="secondary" canSubmit={folderName.trim().length >= 2}>
                <div className="form-grid">
                  <Field label="Nome da pasta">
                    <TextInput value={folderName}
                      onChange={(e) => setFolderName(e.target.value)} />
                  </Field>
                  {linkFields}
                  {sensitivityField}
                </div>
                {portalField}
              </AddBox>
              <AddBox label="Adicionar documento" submitLabel="Enviar documento"
                onSubmit={() => upload()} error={fb.error}
                onToggle={() => { fb.setError(null); fb.setMessage(null); }}
                wide canSubmit={Boolean(file)}>
                <div className="form-grid">
                  <Field label="Título">
                    <TextInput value={title} onChange={(e) => setTitle(e.target.value)} />
                  </Field>
                  {linkFields}
                  <Field label="Pasta (opcional)" hint="Permissão da pasta vale para o documento">
                    <Select value={folderId} onChange={(e) => setFolderId(e.target.value)}>
                      <option value="">Sem pasta</option>
                      {data.folders.map((f) => (
                        <option key={String(f.id)} value={String(f.id)}>
                          {String(f.name)} · {clientName(f.client_id)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {sensitivityField}
                  <Field label="Retenção até (dd/mm/aaaa)" hint="Antes disso, excluir exige sócio">
                    <DateInputBR value={retentionUntil}
                      onValueChange={setRetentionUntil} />
                  </Field>
                  <Field label="Arquivo" hint="PDF, imagem, Office, texto ou ZIP">
                    <span className="btn btn-ghost fid-upload">
                      {file ? file.name : "Selecionar arquivo"}
                      <input type="file" className="fid-file-input"
                        aria-label="Selecionar arquivo"
                        onChange={(e) =>
                          setFile(e.target.files?.[0] ?? null)} />
                    </span>
                  </Field>
                </div>
                {portalField}
              </AddBox>
        </>)}
        {tab === "cofre" && data.vaultAllowed && (
                <AddBox label="Adicionar ao cofre" submitLabel="Guardar no cofre"
                  onSubmit={async () => {
                          const ok = await act({
                            action: "vault_create", title: vaultTitle,
                            category: vaultCategory,
                            clientId: vaultClient || undefined,
                            usernameHint: vaultUsername, url: vaultUrl,
                            secret: vaultSecret, notes: vaultNotes,
                          }, "Segredo cifrado e guardado. Ele não aparece em listagem.");
                          if (ok) { setVaultSecret(""); setVaultTitle(""); }
                          return ok;
                        }
                } error={fb.error}
                  onToggle={() => { fb.setError(null); fb.setMessage(null); }}
                  canSubmit={Boolean(data.vaultConfigured && vaultTitle.trim() && vaultSecret)}>
                  <div className="form-grid">
                    <Field label="Título" hint="Ex.: Acesso ao painel do cliente">
                      <TextInput value={vaultTitle}
                        onChange={(e) => setVaultTitle(e.target.value)} />
                    </Field>
                    <Field label="Categoria" hint="Acesso, chave, certificado…">
                      <TextInput value={vaultCategory}
                        onChange={(e) => setVaultCategory(e.target.value)} />
                    </Field>
                    <Field label="Cliente">
                      <Select value={vaultClient}
                        onChange={(e) => setVaultClient(e.target.value)}>
                        <option value="">Interno</option>
                        {data.clients.map((c) => (
                          <option key={String(c.id)} value={String(c.id)}>
                            {String(c.company_name)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Usuário (dica)" hint="Visível só para sócios">
                      <TextInput value={vaultUsername}
                        onChange={(e) => setVaultUsername(e.target.value)} />
                    </Field>
                    <Field label="URL https (opcional)">
                      <TextInput value={vaultUrl}
                        onChange={(e) => setVaultUrl(e.target.value)} />
                    </Field>
                    <Field label="Segredo" hint="Guardado com criptografia">
                      <TextInput type="password" value={vaultSecret}
                        autoComplete="new-password"
                        onChange={(e) => setVaultSecret(e.target.value)} />
                    </Field>
                  </div>
                  <Field label="Notas" hint="Nunca cole o segredo nas notas">
                    <Textarea value={vaultNotes}
                      onChange={(e) => setVaultNotes(e.target.value)} />
                  </Field>
                </AddBox>
        )}
      </>)} />
      <LoadState {...state} text="Carregando documentos…" />
      <Feedback fb={fb} />
      {!state.loading && !state.error && (
        <>
          <Tabs label="Documentos e cofre" value={tab} onChange={setTab} tabs={[
            { id: "biblioteca", label: "Biblioteca", count: data.documents.length },
            { id: "cofre", label: "Cofre", count: data.vaultItems.length },
            { id: "acessos", label: "Acessos" },
          ]} />
          <p className="note">
            Até {Math.round(data.maxBytes / 1024 / 1024)} MB por arquivo.
          </p>

          {tab === "biblioteca" && (
            <>
              <section className="card">
                <div className="form-grid">
                  <Field label="Buscar">
                    <SearchInput value={search} placeholder="Buscar documento…"
                      onChange={(e) => setSearch(e.target.value)} />
                  </Field>
                  <Field label="Cliente">
                    <Select value={clientFilter}
                      onChange={(e) => setClientFilter(e.target.value)}>
                      <option value="">Todos</option>
                      {data.clients.map((c) => (
                        <option key={String(c.id)} value={String(c.id)}>
                          {String(c.company_name)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Categoria">
                    <Select value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}>
                      <option value="">Todas</option>
                      {CATEGORIES.map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </Select>
                  </Field>
                </div>
                {documents.length === 0 ? (
                  <EmptyState title="Nenhum documento neste recorte"
                    text="Envie o primeiro arquivo ou ajuste a busca." />
                ) : (
                  <DataTable caption="Documentos"
                    columns={["Documento", "Cliente", "Versão", "Portal", "Atualizado", "Ações"]}>
                    {documents.map((doc) => (
                      <tr key={String(doc.id)}>
                        <td><strong>{String(doc.title)}</strong>
                          <br /><small>{String(doc.category)} · {String(doc.sensitivity)}</small></td>
                        <td>{clientName(doc.client_id)}</td>
                        <td>v{String(doc.current_version)}</td>
                        <td>{doc.portal_visible
                          ? <StatusBadge tone="ok">Liberado</StatusBadge>
                          : <StatusBadge>Oculto</StatusBadge>}</td>
                        <td>{formatDateTimeBR(String(doc.updated_at ?? ""))}</td>
                        <td><div className="actions">
                          <Button size="sm" variant="secondary"
                            onClick={() => setSelectedId(String(doc.id))}>
                            Detalhes
                          </Button>
                          <Button size="sm" loading={fb.busy}
                            disabled={Number(doc.current_version) < 1}
                            onClick={() => void download(String(doc.id))}>
                            Baixar
                          </Button>
                        </div></td>
                      </tr>
                    ))}
                  </DataTable>
                )}
              </section>

              {selected && (
                <section className="card">
                  <h2>{String(selected.title)}</h2>
                  <p className="note">
                    {clientName(selected.client_id)} · versão atual
                    v{String(selected.current_version)}
                    {selected.retention_until
                      ? ` · retenção até ${formatDateBR(String(selected.retention_until))}` : ""}
                    {selected.legal_hold ? " · retenção legal ativa" : ""}
                  </p>
                  <h3>Versões</h3>
                  {selectedVersions.length === 0
                    ? <p className="note">Nenhuma versão pronta.</p>
                    : (
                      <DataTable caption="Versões do documento"
                        columns={["Versão", "Arquivo", "Tamanho", "Status", "Código de conferência"]}>
                        {selectedVersions.map((v) => (
                          <tr key={String(v.id)}>
                            <td>v{String(v.version)}</td>
                            <td>{String(v.original_name)}</td>
                            <td>{Math.round(Number(v.size_bytes) / 1024)} KB</td>
                            <td>{displayLabel(v.status)}</td>
                            <td><small>{String(v.sha256 ?? "—").slice(0, 16)}…</small></td>
                          </tr>
                        ))}
                      </DataTable>
                    )}
                  <div className="actions">
                    <Button variant="secondary" loading={fb.busy} disabled={!file}
                      onClick={() => void upload(String(selected.id))}>
                      Enviar arquivo selecionado como nova versão
                    </Button>
                    <Button variant="danger" loading={fb.busy}
                      onClick={async () => {
                        const confirmTitle = await perguntar({
                          title: "Excluir documento", danger: true,
                          confirmLabel: "Excluir documento",
                          text: "O arquivo fica guardado, mas sai das listas e do portal. Digite o título abaixo para confirmar.",
                          label: "Título do documento",
                          exact: String(selected.title ?? ""),
                        });
                        if (confirmTitle) void act({
                          action: "delete_document", id: selected.id, confirmTitle,
                        }, "Documento excluído e retirado do portal.");
                      }}>
                      Excluir documento
                    </Button>
                  </div>

                  <h3>Compartilhar temporariamente</h3>
                  <div className="form-grid">
                    <Field label="Validade (dias)" hint="Máximo 30 dias">
                      <TextInput type="number" min={1} max={30} value={shareDays}
                        onChange={(e) => setShareDays(e.target.value)} />
                    </Field>
                    <Field label="Máximo de downloads" hint="Vazio = sem teto até expirar">
                      <TextInput type="number" min={1} value={shareMax}
                        onChange={(e) => setShareMax(e.target.value)} />
                    </Field>
                  </div>
                  <div className="actions">
                    <Button variant="secondary" loading={fb.busy}
                      onClick={() => void fb.run(async () => {
                        const result = await apiPost("/api/documents", {
                          action: "create_share", documentId: selected.id,
                          days: Number(shareDays),
                          maxDownloads: shareMax ? Number(shareMax) : undefined,
                        });
                        setShareUrl(String(result.shareUrl ?? ""));
                        await state.reload();
                        return "Link temporário criado. Ele aparece uma única vez.";
                      })}>
                      Criar link temporário
                    </Button>
                  </div>
                  {shareUrl && (
                    <div className="copy-row"><code>{shareUrl}</code>
                      <Button variant="secondary"
                        onClick={() => void copyText(shareUrl)
                          .then(() => fb.setMessage("Link copiado."))}>
                        Copiar
                      </Button>
                    </div>
                  )}
                  {selectedShares.length > 0 && (
                    <ul className="rows">
                      {selectedShares.map((share) => (
                        <li className="row" key={String(share.id)}>
                          <span>Expira {formatDateTimeBR(String(share.expires_at ?? ""))}
                            <br /><small>{plural(Number(share.download_count ?? 0), "download", "downloads")}
                              {share.revoked_at ? " · revogado" : ""}</small></span>
                          {!share.revoked_at && (
                            <Button size="sm" variant="danger" loading={fb.busy}
                              onClick={() => void act({
                                action: "revoke_share", id: share.id,
                              }, "Link revogado.")}>
                              Revogar
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  <h3>Permissão específica</h3>
                  <p className="note">
                    Sem permissão específica, vale o acesso do módulo. Com uma
                    linha aqui, só quem estiver nela acessa (sócio mantém acesso).
                  </p>
                  <div className="form-grid">
                    <Field label="Papel interno" hint="Escolha papel ou cliente do portal">
                      <Select value={permRole} onChange={(e) => setPermRole(e.target.value)}>
                        <option value="">Nenhum</option>
                        {ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
                      </Select>
                    </Field>
                    <Field label="Cliente do portal" hint="Somente este cliente, se liberado">
                      <Select value={permPortalClient}
                        onChange={(e) => setPermPortalClient(e.target.value)}>
                        <option value="">Nenhum</option>
                        {data.clients.map((c) => (
                          <option key={String(c.id)} value={String(c.id)}>
                            {String(c.company_name)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                  <label className="check-inline">
                    <input type="checkbox" checked={permEdit}
                      onChange={(e) => setPermEdit(e.target.checked)} />
                    Pode editar
                  </label>{" "}
                  <label className="check-inline">
                    <input type="checkbox" checked={permShare}
                      onChange={(e) => setPermShare(e.target.checked)} />
                    Pode compartilhar
                  </label>
                  <div className="actions">
                    <Button variant="secondary" loading={fb.busy}
                      disabled={!permRole && !permPortalClient}
                      onClick={() => void act({
                        action: "add_permission", documentId: selected.id,
                        role: permRole || undefined,
                        portalClientId: permPortalClient || undefined,
                        canView: true, canEdit: permEdit, canShare: permShare,
                      }, "Permissão específica gravada.")}>
                      Adicionar permissão
                    </Button>
                  </div>
                  {selectedPermissions.length > 0 && (
                    <ul className="rows">
                      {selectedPermissions.map((perm) => (
                        <li className="row" key={String(perm.id)}>
                          <span>{perm.role ? `Papel ${ROLE_LABELS[perm.role as AppRole] ?? displayLabel(perm.role)}`
                            : perm.portal_client_id
                              ? `Portal: ${clientName(perm.portal_client_id)}`
                              : "Pessoa específica"}
                            <br /><small>
                              ver {perm.can_view ? "sim" : "não"} · editar{" "}
                              {perm.can_edit ? "sim" : "não"} · compartilhar{" "}
                              {perm.can_share ? "sim" : "não"}
                            </small></span>
                          <Button size="sm" variant="danger" loading={fb.busy}
                            onClick={() => void act({
                              action: "remove_permission", id: perm.id,
                            }, "Permissão removida.")}>
                            Remover
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </>
          )}

          {tab === "cofre" && (
            !data.vaultAllowed ? (
              <EmptyState title="Cofre restrito aos sócios"
                text="Só os sócios veem o que está guardado aqui." />
            ) : (
              <>
                {!data.vaultConfigured && (
                  <p className="alert alert-warn" role="status">
                    <strong>Pendente de configuração.</strong>
                    <span>Falta a chave de proteção do cofre. Até o administrador
                    cadastrar, nenhum segredo é guardado nem revelado.</span>
                  </p>
                )}
                <section className="card">
                  <h2>Itens do cofre</h2>
                  {data.vaultItems.length === 0
                    ? <p className="note">Nenhum item guardado.</p>
                    : (
                      <ul className="rows">
                        {data.vaultItems.map((item) => (
                          <li className="row" key={String(item.id)}>
                            <span><strong>{String(item.title)}</strong>
                              <br /><small>{clientName(item.client_id)} · {String(item.category)}
                                {item.username_hint ? ` · ${String(item.username_hint)}` : ""}
                                {item.last_revealed_at
                                  ? ` · revelado em ${formatDateTimeBR(String(item.last_revealed_at))}` : ""}
                              </small>
                              {revealed?.id === String(item.id) && (
                                <><br /><code>{revealed.secret}</code></>
                              )}
                            </span>
                            <div className="actions">
                              <Button size="sm" variant="secondary" loading={fb.busy}
                                disabled={!data.vaultConfigured}
                                onClick={() => void fb.run(async () => {
                                  const result = await apiPost("/api/documents", {
                                    action: "vault_reveal", id: item.id,
                                  });
                                  setRevealed({
                                    id: String(item.id),
                                    secret: String(result.secret ?? ""),
                                  });
                                  await state.reload();
                                  return "Segredo revelado e registrado na auditoria.";
                                })}>
                                Revelar
                              </Button>
                              {revealed?.id === String(item.id) && (
                                <Button size="sm" variant="ghost"
                                  onClick={() => setRevealed(null)}>
                                  Ocultar
                                </Button>
                              )}
                              <Button size="sm" variant="danger" loading={fb.busy}
                                onClick={async () => {
                                  const confirmTitle = await perguntar({
                                    title: "Excluir do cofre", danger: true,
                                    confirmLabel: "Excluir do cofre",
                                    text: "Digite o título abaixo para confirmar.",
                                    label: "Título do item",
                                    exact: String(item.title ?? ""),
                                  });
                                  if (confirmTitle) void act({
                                    action: "vault_delete", id: item.id, confirmTitle,
                                  }, "Segredo excluído do cofre.");
                                }}>
                                Excluir
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                </section>
              </>
            )
          )}

          {tab === "acessos" && (
            <section className="card">
              <h2>Registro de acesso</h2>
              {data.accessLogs.length === 0
                ? <p className="note">Nenhum acesso registrado ainda.</p>
                : (
                  <DataTable caption="Acessos a documentos"
                    columns={["Quando", "Documento", "Ação"]}>
                    {data.accessLogs.map((log) => (
                      <tr key={String(log.id)}>
                        <td>{formatDateTimeBR(String(log.created_at ?? ""))}</td>
                        <td>{String(data.documents.find(
                          (d) => String(d.id) === String(log.document_id))?.title
                          ?? "Documento")}</td>
                        <td>{displayLabel(log.action)}</td>
                      </tr>
                    ))}
                  </DataTable>
                )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
