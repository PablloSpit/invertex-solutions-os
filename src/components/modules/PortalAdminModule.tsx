"use client";
import { useMemo, useState } from "react";
import {
  Button, DataTable, EmptyState, Field, PageHeader, Select, StatCard,
  StatusBadge, Tabs, TextInput,
} from "@/components/ui";
import {
  Feedback, LoadState, apiPost, copyText, useApiData, useFeedback,
} from "./productsShared";
import { formatBRL, formatDateTimeBR } from "@/lib/domain/products";

/** Administração interna do Portal do Cliente (convite e liberação). */

type Row = Record<string, unknown>;
interface PortalData {
  clients: Row[]; users: Row[]; invites: Row[]; logs: Row[];
  releasable: Record<string, Row[]>;
}
const EMPTY: PortalData = {
  clients: [], users: [], invites: [], logs: [], releasable: {},
};

const STATUS_LABEL: Record<string, string> = {
  active: "Ativo", suspended: "Suspenso", revoked: "Revogado",
  pending: "Pendente", accepted: "Aceito", expired: "Expirado",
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
  const [tab, setTab] = useState<"acessos" | "liberar" | "auditoria">("acessos");
  const [clientId, setClientId] = useState("");
  const url = clientId
    ? `/api/portal/admin?clientId=${encodeURIComponent(clientId)}`
    : "/api/portal/admin";
  const state = useApiData<PortalData>(url, EMPTY);
  const fb = useFeedback();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const data = state.data;
  const clientName = useMemo(() => {
    const map = new Map(data.clients.map((c) => [String(c.id), String(c.company_name)]));
    return (id: unknown) => map.get(String(id)) ?? "Cliente";
  }, [data.clients]);

  async function invite() {
    await fb.run(async () => {
      const result = await apiPost("/api/portal/admin", {
        action: "invite", clientId, email, displayName,
      });
      setInviteUrl(String(result.inviteUrl ?? ""));
      await state.reload();
      return result.emailSent
        ? "Convite enviado por e-mail. O link abaixo é o mesmo, de uso único, válido por 7 dias."
        : String(result.warning ?? "Convite criado. Envie o link abaixo ao cliente.");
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
      <PageHeader eyebrow="Produtos" title="Portal do Cliente"
        help="Convite por e-mail e acesso isolado por cliente." />
      <LoadState {...state} text="Carregando acessos do portal…" />
      <Feedback fb={fb} />
      {!state.loading && !state.error && (
        <>
          <div className="grid stats-grid">
            <StatCard label="Clientes com acesso"
              value={data.users.filter((u) => u.status === "active").length} />
            <StatCard label="Convites pendentes"
              value={data.invites.filter((i) => i.status === "pending").length} />
            <StatCard label="Suspensos/revogados"
              value={data.users.filter((u) => u.status !== "active").length} />
          </div>

          <Tabs label="Portal do Cliente" value={tab} onChange={setTab} tabs={[
            { id: "acessos", label: "Acessos e convites" },
            { id: "liberar", label: "Liberar itens" },
            { id: "auditoria", label: "Auditoria" },
          ]} />

          <section className="card">
            <div className="form-grid">
              <Field label="Cliente" hint="Um acesso externo enxerga somente este cliente">
                <Select value={clientId}
                  onChange={(e) => setClientId(e.target.value)}>
                  <option value="">Selecione…</option>
                  {data.clients.map((client) => (
                    <option key={String(client.id)} value={String(client.id)}>
                      {String(client.company_name)}
                    </option>
                  ))}
                </Select>
              </Field>
              {tab === "acessos" && (
                <>
                  <Field label="E-mail do convidado" hint="Mesmo e-mail que ele usará para entrar">
                    <TextInput type="email" value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="cliente@empresa.com.br" />
                  </Field>
                  <Field label="Nome (opcional)" hint="Como aparece no portal">
                    <TextInput value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)} />
                  </Field>
                </>
              )}
            </div>
            {tab === "acessos" && (
              <div className="actions">
                <Button loading={fb.busy} disabled={!clientId || !email.trim()}
                  onClick={() => void invite()}>
                  Criar convite de 7 dias
                </Button>
              </div>
            )}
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
            <p className="note">
              Sem cadastro público: o convite é de uso único, expira em 7 dias
              e vincula o e-mail a um único cliente. Portal nunca cria sócio
              nem acesso interno.
            </p>
          </section>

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
                        </StatusBadge></td>
                        <td>{formatDateTimeBR(String(user.last_seen_at ?? "")) || "—"}</td>
                        <td><div className="actions">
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
                                if (window.confirm("Revogar este acesso ao portal?")) {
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
                    columns={["Cliente", "E-mail", "Status", "Expira", "Ações"]}>
                    {data.invites.map((inviteRow) => (
                      <tr key={String(inviteRow.id)}>
                        <td>{clientName(inviteRow.client_id)}</td>
                        <td>{String(inviteRow.email)}</td>
                        <td>{STATUS_LABEL[String(inviteRow.status)] ?? String(inviteRow.status)}</td>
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
                      <td>{String(log.action)}</td>
                      <td>{String(log.entity ?? "—")}</td>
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
