"use client";
import { CreateBox, useTwoStepConfirm } from "./shared";
import { displayLabel } from "@/lib/domain/display-text";
import { useMemo, useState } from "react";
import {
  Button, DataTable, EmptyState, Field, PageHeader, Select, StatCard,
  StatusBadge, Tabs, TextInput,
} from "@/components/ui";
import {
  Feedback, LoadState, apiPost, copyText, useApiData, useFeedback,
} from "./productsShared";
import { formatBRL, formatDateTimeBR } from "@/lib/domain/products";
import {
  PORTAL_ACCESS_ORIGIN_LABEL, PORTAL_PROVISIONAL_PASSWORD_EMAIL_NOTE,
  type PortalAccessOrigin,
} from "@/lib/domain/portal-access";

/** Administração interna do Portal do Cliente (convite e liberação). */

type Row = Record<string, unknown>;
interface PortalData {
  clients: Row[]; users: Row[]; invites: Row[]; logs: Row[];
  releasable: Record<string, Row[]>;
  /** Só o ADM Master vê o portal como cliente. */
  canPreview?: boolean;
}
const EMPTY: PortalData = {
  clients: [], users: [], invites: [], logs: [], releasable: {},
};

const STATUS_LABEL: Record<string, string> = {
  active: "Ativo", suspended: "Suspenso", revoked: "Revogado",
  pending: "Pendente", accepted: "Aceito", expired: "Expirado",
};
const PORTAL_ENTITY_LABEL: Record<string, string> = {
  client_portal_users: "Acesso", client_portal_invites: "Convite",
  projects: "Projeto", contracts: "Contrato", payments: "Fatura",
  deliverables: "Entrega", documents: "Documento", domains: "Domínio",
  monitored_sites: "Site", support_tickets: "Chamado",
  support_messages: "Mensagem", clients: "Dados de contato",
  portal: "Portal", session: "Sessão", route: "Endereço",
};
const RELEASE_SECTIONS: {
  key: string; entity: string; title: string; label: (row: Row) => string;
}[] = [
  { key: "projects", entity: "project", title: "Projetos",
    label: (r) => `${r.name} · ${r.status}` },
  { key: "deliverables", entity: "deliverable", title: "Entregas para aprovação",
    label: (r) => `${r.title} · v${r.version} · ${r.status}` },
  { key: "contracts", entity: "contract", title: "Contratos",
    label: (r) => `${r.status} · ${formatBRL(Number(r.total_amount ?? 0))}` },
  { key: "payments", entity: "payment", title: "Faturas e pagamentos",
    label: (r) => `Parcela ${r.installment_number ?? "—"}/${r.installments ?? "—"} · ${formatBRL(Number(r.amount ?? 0))} · ${r.status}` },
  { key: "documents", entity: "document", title: "Documentos",
    label: (r) => `${r.title} · ${r.category} · ${r.sensitivity}` },
  { key: "domains", entity: "domain", title: "Domínios",
    label: (r) => `${r.domain} · ${r.status}` },
  { key: "sites", entity: "site", title: "Sites",
    label: (r) => `${r.name} · ${{ rascunho: "Rascunho", preview: "Prévia", publicado: "Publicado", pausado: "Pausado" }[String(r.publication_status)] ?? r.publication_status}` },
];

export function PortalAdminModule() {
  const confirmTwice = useTwoStepConfirm();
  const [tab, setTab] = useState<
    "enviar" | "acessos" | "liberar" | "auditoria">("enviar");
  const [clientId, setClientId] = useState("");
  const url = clientId
    ? `/api/portal/admin?clientId=${encodeURIComponent(clientId)}`
    : "/api/portal/admin";
  const state = useApiData<PortalData>(url, EMPTY);
  const fb = useFeedback();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [provisionalPassword, setProvisionalPassword] = useState<string | null>(null);
  const [accessMessage, setAccessMessage] = useState<string | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const data = state.data;
  const clientName = useMemo(() => {
    const map = new Map(data.clients.map((c) => [String(c.id), String(c.company_name)]));
    return (id: unknown) => map.get(String(id)) ?? "Cliente";
  }, [data.clients]);

  async function sendAccess(resend: boolean) {
    await fb.run(async () => {
      const result = await apiPost("/api/portal/admin", {
        action: resend ? "resend_access" : "invite",
        clientId, email, displayName,
      });
      setInviteUrl(result.inviteUrl ? String(result.inviteUrl) : null);
      setProvisionalPassword(result.provisionalPassword
        ? String(result.provisionalPassword) : null);
      setAccessMessage(result.message ? String(result.message) : null);
      await state.reload();
      if (result.status === "ja_ativo") {
        return "Este cliente já tem acesso ativo. Use Reenviar acesso "
          + "para gerar novo link e nova senha provisória.";
      }
      if (result.status === "convite_pendente") {
        return "Já existe convite pendente válido para este e-mail. "
          + "Use Reenviar acesso para gerar um novo.";
      }
      return result.emailSent
        ? "Acesso gerado e e-mail com o link único enviado. "
          + "Envie também a mensagem pronta com a senha provisória."
        : String(result.warning
          ?? "Acesso gerado. Envie a mensagem pronta abaixo ao cliente.");
    });
  }

  async function act(body: Record<string, unknown>, success: string) {
    await fb.run(async () => {
      await apiPost("/api/portal/admin", body);
      await state.reload();
      return success;
    });
  }

  return (
    <div className="page">
      <PageHeader title="Portal do Cliente" />
      <LoadState {...state} text="Carregando acessos do portal…" />
      <Feedback fb={fb} />
      {!state.loading && !state.error && (
        <>
          <Tabs label="Portal do Cliente" value={tab} onChange={setTab} tabs={[
            { id: "enviar", label: "Enviar acesso" },
            { id: "acessos", label: "Acessos e convites" },
            { id: "liberar", label: "Liberar itens" },
            { id: "auditoria", label: "Auditoria" },
          ]} />

          <div className="grid stats-grid">
            <StatCard label="Clientes com acesso"
              value={data.users.filter((u) => u.status === "active").length} />
            <StatCard label="Convites pendentes"
              value={data.invites.filter((i) => i.status === "pending").length} />
            <StatCard label="Suspensos/revogados"
              value={data.users.filter((u) => u.status !== "active").length} />
          </div>

          <section className="card">
            <div className="actions">
              <Button onClick={() => setSendOpen(true)}>
                Enviar acesso ao cliente
              </Button>
              {state.data.canPreview && (
                <a className="btn btn-secondary"
                  href={`/portal?ver=${clientId || "exemplo"}`}>
                  Ver como cliente
                </a>
              )}
            </div>
            <div className="form-grid">
              <Field label="Cliente" hint="Para liberar itens e conferir o portal">
                <Select value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    const selected = data.clients.find(
                      (c) => String(c.id) === e.target.value);
                    if (selected?.email) setEmail(String(selected.email));
                    if (selected?.contact_name) {
                      setDisplayName(String(selected.contact_name));
                    }
                  }}>
                  <option value="">Selecione…</option>
                  {data.clients.map((client) => (
                    <option key={String(client.id)} value={String(client.id)}>
                      {String(client.company_name)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </section>

          <CreateBox open={sendOpen} title="Enviar acesso ao cliente"
            submitLabel="Gerar e enviar acesso"
            canSubmit={Boolean(clientId && email.trim())}
            busy={fb.busy} onClose={() => setSendOpen(false)}
            onSubmit={() => void sendAccess(false)}
            extraActions={(
              <button type="button" className="btn btn-secondary"
                disabled={fb.busy || !clientId || !email.trim()}
                onClick={() => void sendAccess(true)}>
                Reenviar acesso (novo link e senha)
              </button>
            )}>
            <div className="form-grid">
              <Field label="Cliente" hint="Um acesso externo enxerga somente este cliente">
                <Select value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    const selected = data.clients.find(
                      (c) => String(c.id) === e.target.value);
                    if (selected?.email) setEmail(String(selected.email));
                    if (selected?.contact_name) {
                      setDisplayName(String(selected.contact_name));
                    }
                  }}>
                  <option value="">Selecione…</option>
                  {data.clients.map((client) => (
                    <option key={String(client.id)} value={String(client.id)}>
                      {String(client.company_name)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="E-mail do cliente" hint="E-mail da compra; é o login do portal">
                <TextInput type="email" value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="cliente@empresa.com.br" />
              </Field>
              <Field label="Nome (opcional)" hint="Como aparece no portal">
                <TextInput value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)} />
              </Field>
            </div>
            <p className="note">
              Venda Cakto identificada e contrato gerado já criam este acesso
              automaticamente. Aqui é o envio/reenvio manual.
              {" "}{PORTAL_PROVISIONAL_PASSWORD_EMAIL_NOTE}
            </p>
            {inviteUrl && (
              <div className="copy-row">
                <code>{inviteUrl}</code>
                <Button variant="secondary"
                  onClick={() => void copyText(inviteUrl)
                    .then(() => fb.setMessage("Link copiado."))}>
                  Copiar link
                </Button>
              </div>
            )}
            {provisionalPassword && (
              <div className="copy-row">
                <code>Senha provisória: {provisionalPassword}</code>
                <Button variant="secondary"
                  onClick={() => void copyText(provisionalPassword)
                    .then(() => fb.setMessage("Senha provisória copiada."))}>
                  Copiar senha
                </Button>
              </div>
            )}
            {accessMessage && (
              <div className="copy-row">
                <code>{accessMessage}</code>
                <Button variant="secondary"
                  onClick={() => void copyText(accessMessage)
                    .then(() => fb.setMessage("Mensagem pronta copiada."))}>
                  Copiar mensagem pronta
                </Button>
              </div>
            )}
            <p className="note">
              Link de uso único, expira em 7 dias. No primeiro acesso o
              cliente cria a senha definitiva. A senha provisória aparece
              só aqui, uma vez.
            </p>
          </CreateBox>

          {tab === "acessos" && (
            <>
              <section className="card">
                <h2>Acessos</h2>
                {data.users.length === 0 ? (
                  <EmptyState title="Nenhum acesso ainda"
                    text="Crie um convite para o primeiro cliente entrar no portal." />
                ) : (
                  <DataTable caption="Acessos do portal"
                    columns={["Cliente", "E-mail", "Status", "Último acesso", "Ações"]}>
                    {data.users.map((user) => (
                      <tr key={String(user.id)}>
                        <td>{clientName(user.client_id)}</td>
                        <td>{String(user.email)}</td>
                        <td><StatusBadge tone={user.status === "active" ? "ok" : "warn"}>
                          {STATUS_LABEL[String(user.status)] ?? String(user.status)}
                        </StatusBadge>
                        {user.must_change_password === true && (
                          <><br /><small>Aguardando criar a senha definitiva</small></>
                        )}</td>
                        <td>{formatDateTimeBR(String(user.last_seen_at ?? "")) || "—"}</td>
                        <td><div className="actions">
                          <Button size="sm" variant="secondary" loading={fb.busy}
                            onClick={() => {
                              setClientId(String(user.client_id));
                              setEmail(String(user.email));
                              setTab("enviar");
                              setSendOpen(true);
                            }}>
                            Reenviar acesso
                          </Button>
                          {user.status === "active" && (
                            <Button size="sm" variant="secondary" loading={fb.busy}
                              onClick={() => void act({
                                action: "set_user_status", id: user.id,
                                status: "suspended",
                              }, "Acesso suspenso. O cliente não entra até reativar.")}>
                              Suspender
                            </Button>
                          )}
                          {user.status !== "active" && (
                            <Button size="sm" variant="secondary" loading={fb.busy}
                              onClick={() => void act({
                                action: "set_user_status", id: user.id,
                                status: "active",
                              }, "Acesso reativado.")}>
                              Reativar
                            </Button>
                          )}
                          {user.status !== "revoked" && (
                            <Button size="sm" variant="danger" loading={fb.busy}
                              onClick={() => {
                                if (confirmTwice("Revogar este acesso ao portal?")) {
                                  void act({
                                    action: "set_user_status", id: user.id,
                                    status: "revoked",
                                  }, "Acesso revogado.");
                                }
                              }}>
                              Revogar
                            </Button>
                          )}
                        </div></td>
                      </tr>
                    ))}
                  </DataTable>
                )}
              </section>
              <section className="card">
                <h2>Convites</h2>
                {data.invites.length === 0 ? (
                  <p className="note">Nenhum convite criado.</p>
                ) : (
                  <DataTable caption="Convites do portal"
                    columns={["Cliente", "E-mail", "Status", "Origem", "E-mail do link", "Expira", "Ações"]}>
                    {data.invites.map((inviteRow) => (
                      <tr key={String(inviteRow.id)}>
                        <td>{clientName(inviteRow.client_id)}</td>
                        <td>{String(inviteRow.email)}</td>
                        <td>{STATUS_LABEL[String(inviteRow.status)] ?? String(inviteRow.status)}</td>
                        <td>{PORTAL_ACCESS_ORIGIN_LABEL[
                          String(inviteRow.origin ?? "manual") as PortalAccessOrigin]
                          ?? "Envio manual"}</td>
                        <td>{inviteRow.email_status === "enviado" ? "Enviado"
                          : inviteRow.email_status === "falhou" ? "Não saiu"
                            : "—"}</td>
                        <td>{formatDateTimeBR(String(inviteRow.expires_at ?? ""))}</td>
                        <td>{inviteRow.status === "pending" && (
                          <Button size="sm" variant="danger" loading={fb.busy}
                            onClick={() => void act({
                              action: "revoke_invite", id: inviteRow.id,
                            }, "Convite revogado.")}>
                            Revogar
                          </Button>
                        )}</td>
                      </tr>
                    ))}
                  </DataTable>
                )}
              </section>
            </>
          )}

          {tab === "liberar" && (
            !clientId ? (
              <EmptyState title="Selecione um cliente"
                text="A liberação é item a item: nada aparece no portal sem você liberar." />
            ) : RELEASE_SECTIONS.map((section) => {
              const rows = data.releasable[section.key] ?? [];
              return (
                <section className="card" key={section.key}>
                  <h2>{section.title}</h2>
                  {rows.length === 0 ? (
                    <p className="note">Nenhum registro deste cliente.</p>
                  ) : (
                    <ul className="rows">
                      {rows.map((row) => (
                        <li className="row" key={String(row.id)}>
                          <span>{section.label(row)}
                            <br /><small>
                              {row.portal_visible
                                ? "Visível no portal" : "Oculto do portal"}
                            </small>
                          </span>
                          <Button size="sm"
                            variant={row.portal_visible ? "secondary" : "primary"}
                            loading={fb.busy}
                            onClick={() => void act({
                              action: "set_visibility", entity: section.entity,
                              id: row.id, visible: !row.portal_visible,
                            }, row.portal_visible
                              ? "Item ocultado do portal."
                              : "Item liberado no portal.")}>
                            {row.portal_visible ? "Ocultar" : "Liberar"}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })
          )}

          {tab === "auditoria" && (
            <section className="card">
              <h2>Ações recentes no portal</h2>
              {data.logs.length === 0 ? (
                <p className="note">Nenhuma ação registrada ainda.</p>
              ) : (
                <DataTable caption="Auditoria do portal"
                  columns={["Quando", "Cliente", "Ação", "Item"]}>
                  {data.logs.map((log) => (
                    <tr key={String(log.id)}>
                      <td>{formatDateTimeBR(String(log.created_at ?? ""))}</td>
                      <td>{clientName(log.client_id)}</td>
                      <td>{displayLabel(log.action)}</td>
                      <td>{PORTAL_ENTITY_LABEL[String(log.entity)] ?? displayLabel(log.entity)}</td>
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
