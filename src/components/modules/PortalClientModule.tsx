"use client";
import { displayLabel } from "@/lib/domain/display-text";
import { downloadUrl } from "./shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button, EmptyState, Field, Modal, Select, StatusBadge, Tabs,
  TextInput, Textarea,
} from "@/components/ui";
import { Logo } from "@/components/Logo";
import {
  Feedback, LoadState, apiPost, useFeedback,
} from "./productsShared";
import { ConfirmHost, perguntar } from "@/components/ui/confirm";
import { contractNumberLabel } from "@/lib/domain/contract-document";
import type { ContractSignatureEvidence } from "@/lib/data/contractDocument";
import { CompactCard, CompactGrid } from "./CompactList";
import { ContractDocument, ContractFileActions } from "./ContractView";
import { AddBox } from "./shared";
import { createClient } from "@/lib/supabase/client";
import { appOrigin } from "@/lib/supabase/config";
import {
  formatBRL, formatDateBR, formatDateTimeBR,
} from "@/lib/domain/products";

/** Portal externo isolado: só dados liberados do próprio cliente. */

type Row = Record<string, unknown>;
interface Dashboard {
  portalUser: Row; client: Row | null; projects: Row[];
  deliverables: Row[]; contracts: Row[]; payments: Row[]; tickets: Row[];
  documents: Row[]; domains: Row[]; sites: Row[];
}

export function PortalInvite({ token }: { token: string }) {
  const router = useRouter();
  const fb = useFeedback();
  const [email, setEmail] = useState("");
  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const claimed = useRef(false);
  const invitePath = `/portal/convite/${token}`;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      if (!supabase) {
        if (!cancelled) setChecking(false);
        return;
      }
      const { data } = await supabase.auth.getUser();
      if (!cancelled) {
        setHasSession(Boolean(data.user));
        setChecking(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function claim() {
    if (claimed.current) return;
    claimed.current = true;
    const ok = await fb.run(async () => {
      await apiPost("/api/portal/claim", { token });
      router.push("/portal");
      return "Convite aceito. Abrindo seu portal…";
    });
    if (!ok) claimed.current = false;
  }

  useEffect(() => {
    if (hasSession) void claim();
    // claim é guardado por claimed.current: roda uma vez por convite.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSession]);

  async function withGoogle() {
    const supabase = createClient();
    if (!supabase) return;
    await fb.run(async () => {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${appOrigin()}/auth/callback?next=${encodeURIComponent(invitePath)}`,
        },
      });
      if (error) throw new Error("Não foi possível abrir o login com Google.");
    });
  }

  async function withEmail() {
    const supabase = createClient();
    if (!supabase || !email.trim()) return;
    await fb.run(async () => {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${appOrigin()}/auth/callback?next=${encodeURIComponent(invitePath)}`,
        },
      });
      if (error) throw new Error("Não foi possível enviar o link de acesso.");
      return "Link enviado. Abra o e-mail neste aparelho para concluir o convite.";
    });
  }

  return (
    <main className="public-center">
      <Logo />
      <section className="card">
        <p className="eyebrow">Portal do Cliente</p>
        <h1>Convite InVertex Solutions</h1>
        <p className="lead">
          Entre com o mesmo e-mail que recebeu o convite. O acesso mostra
          somente os dados da sua empresa liberados pela InVertex Solutions.
        </p>
        <Feedback fb={fb} />
        {checking
          ? <p className="loading-note" role="status">Conferindo sua sessão…</p>
          : hasSession
            ? (
              <div className="actions">
                <Button loading={fb.busy} onClick={() => void claim()}>
                  Aceitar convite e entrar
                </Button>
              </div>
            ) : (
              <>
                <div className="actions">
                  <Button loading={fb.busy} onClick={() => void withGoogle()}>
                    Continuar com Google
                  </Button>
                </div>
                <Field label="E-mail convidado" hint="Receba um link de acesso">
                  <TextInput type="email" value={email}
                    placeholder="voce@empresa.com.br"
                    onChange={(e) => setEmail(e.target.value)} />
                </Field>
                <div className="actions">
                  <Button variant="secondary" loading={fb.busy}
                    disabled={!email.trim()} onClick={() => void withEmail()}>
                    Receber link por e-mail
                  </Button>
                </div>
              </>
            )}
        <p className="note">
          Convite de uso único, com expiração. Se expirou ou foi revogado,
          peça um novo à InVertex Solutions.
        </p>
      </section>
    </main>
  );
}

const EXAMPLE: Dashboard = {
  portalUser: {}, client: { companyName: "Exemplo vazio" }, projects: [],
  deliverables: [], contracts: [], payments: [], tickets: [],
  documents: [], domains: [], sites: [],
};
const SITE_STATUS: Record<string, string> = {
  rascunho: "Em preparação", preview: "Prévia", publicado: "Publicado", pausado: "Pausado",
};
const CONTRACT_STATUS: Record<string, string> = {
  rascunho: "Em preparação", gerado: "Aguardando assinatura", enviado: "Aguardando assinatura",
  fechado: "Fechado", cancelado: "Cancelado",
};
const str = (value: unknown) => String(value ?? "");
const day = (value: unknown) => value ? formatDateBR(str(value)) : "";
/** Serviços vêm como lista de nomes ou de { name, amount }. */
const serviceNames = (value: unknown) => (Array.isArray(value) ? value : [])
  .map((entry) => typeof entry === "string" ? entry : str((entry as Row | null)?.name))
  .filter(Boolean).join(", ");

type OpenContract = {
  id: string; number: number | null; companyName: string; createdAt: string;
  markdown: string | null; signature: ContractSignatureEvidence | null;
};
type TabId = "visao" | "projetos" | "entregas" | "contratos" | "faturas"
  | "documentos" | "chamados" | "dados";

/**
 * Painel do cliente. `previewClientId` é a visualização do ADM Master:
 * a mesma tela, só leitura. "exemplo" abre o painel sem nenhum dado.
 */
export function PortalClientModule({ previewClientId = null }: {
  previewClientId?: string | null;
}) {
  const router = useRouter();
  const fb = useFeedback();
  const preview = Boolean(previewClientId);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("visao");
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketDescription, setTicketDescription] = useState("");
  const [ticketCategory, setTicketCategory] = useState("suporte");
  const [ticketPriority, setTicketPriority] = useState("normal");
  const [ticketProject, setTicketProject] = useState("");
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [contract, setContract] = useState<OpenContract | null>(null);
  const [contractNote, setContractNote] = useState<string | null>(null);
  const [profile, setProfile] = useState({
    contactName: "", phone: "", address: "", city: "", state: "",
  });

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      if (previewClientId === "exemplo") { setDashboard(EXAMPLE); return; }
      const response = await fetch(previewClientId
        ? `/api/portal/preview?clientId=${encodeURIComponent(previewClientId)}`
        : "/api/portal/dashboard");
      const payload = await response.json().catch(() => ({})) as {
        ok?: boolean; error?: string; code?: string; dashboard?: Dashboard;
      };
      if (payload.code === "must_change_password") {
        setMustChangePassword(true);
        return;
      }
      if (!response.ok || !payload.dashboard) {
        throw new Error(payload.error ?? "Acesso ao portal não autorizado.");
      }
      setMustChangePassword(false);
      setDashboard(payload.dashboard);
      const client = payload.dashboard.client ?? {};
      setProfile({
        contactName: str(client.contactName), phone: str(client.phone),
        address: str(client.address), city: str(client.city), state: str(client.state),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar o portal.");
    } finally {
      setLoading(false);
    }
  }, [previewClientId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await load();
    })();
    return () => { cancelled = true; };
  }, [load]);

  async function act(body: Record<string, unknown>, success: string) {
    if (preview) return false;
    return fb.run(async () => {
      await apiPost("/api/portal/action", body);
      await load();
      return success;
    });
  }

  async function logout() {
    await fetch("/api/auth/logout-audit", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ portal: true }),
    }).catch(() => undefined);
    const supabase = createClient();
    await supabase?.auth.signOut();
    router.push("/portal/login");
  }

  async function decide(deliverable: Row, decision: "alteracao_solicitada" | "rejeitado") {
    const reject = decision === "rejeitado";
    const comment = await perguntar({
      title: reject ? "Rejeitar entrega" : "Pedir alteração",
      label: reject ? "Por que não foi aprovada?" : "O que precisa mudar?",
      text: str(deliverable.title), confirmLabel: reject ? "Rejeitar" : "Enviar pedido",
      danger: reject,
    });
    if (!comment) return;
    await act({ action: "decide_deliverable", id: deliverable.id, decision, comment },
      reject ? "Entrega rejeitada com seu comentário."
        : "Alteração solicitada com seu comentário.");
  }

  async function openContract(id: string) {
    setContractNote(null);
    await fb.run(async () => {
      const response = await fetch(`/api/portal/contract?id=${encodeURIComponent(id)}`
        + (previewClientId ? `&ver=${encodeURIComponent(previewClientId)}` : ""));
      const payload = await response.json().catch(() => ({})) as {
        error?: string; contract?: OpenContract;
      };
      if (!payload.contract) {
        throw new Error(payload.error ?? "Não foi possível abrir o contrato.");
      }
      setContract(payload.contract);
    });
  }

  async function signContract(id: string) {
    await fb.run(async () => {
      const result = await apiPost("/api/portal/action", { action: "sign_contract", id });
      window.location.assign(str(result.url));
    });
  }

  const deliverables = dashboard?.deliverables ?? [];
  const pendingDeliverables = deliverables.filter((d) => d.status === "em_revisao");
  const toSign = (dashboard?.contracts ?? []).filter((c) =>
    c.hasDocument === true && !c.signedAt && c.status !== "cancelado");
  const openTickets = (dashboard?.tickets ?? [])
    .filter((t) => !["fechado", "cancelado", "resolvido"].includes(str(t.status)));
  const openPayments = (dashboard?.payments ?? [])
    .filter((p) => ["previsto", "atrasado"].includes(str(p.status)));
  const steps = [
    ...pendingDeliverables.map((d) => ({
      id: `d${str(d.id)}`, text: `Aprovar: ${str(d.title)}`, detail: day(d.dueOn) && `até ${day(d.dueOn)}`,
      label: "Revisar", tab: "entregas" as TabId,
    })),
    ...toSign.map((c) => ({
      id: `c${str(c.id)}`, text: "Assinar contrato",
      detail: contractNumberLabel(Number(c.number), str(c.createdAt)) ?? "",
      label: "Ver contrato", tab: "contratos" as TabId,
    })),
    ...openPayments.slice(0, 3).map((p) => ({
      id: `p${str(p.id)}`, text: `Pagar ${formatBRL(Number(p.amount ?? 0))}`,
      detail: day(p.dueDate) && `${p.status === "atrasado" ? "venceu" : "vence"} ${day(p.dueDate)}`,
      label: "Ver fatura", tab: "faturas" as TabId,
    })),
  ];
  const companyName = str(dashboard?.client?.companyName) || "Sua empresa";
  const paymentLabel = (p: Row) => Number(p.installments) > 1
    ? `Parcela ${str(p.installmentNumber) || "única"} de ${str(p.installments)}` : "Pagamento único";

  return (
    <main className="portal-shell">
      {preview && (
        <div className="portal-preview" role="status">
          <span>{previewClientId === "exemplo"
            ? "Exemplo vazio: nenhum cliente escolhido"
            : <>Você está vendo como <strong>{companyName}</strong></>}
            <small>Só leitura</small></span>
          <a className="btn btn-secondary btn-sm" href="/portal-clientes">Sair</a>
        </div>
      )}
      <div className="portal-top">
        <Logo />
        {!preview && <Button variant="ghost" onClick={() => void logout()}>Sair</Button>}
      </div>
      <LoadState loading={loading && !dashboard} error={error} reload={load}
        text="Carregando seu portal…" />
      <Feedback fb={fb} />
      {!loading && !error && mustChangePassword && (
        <section className="card">
          <p className="eyebrow">Primeiro acesso</p>
          <h1>Crie sua senha definitiva</h1>
          <p className="lead">
            Você entrou com a senha provisória. Crie agora a sua senha, com
            pelo menos 8 caracteres, letras e números.
          </p>
          <Field label="Nova senha" hint="Não use a senha provisória">
            <TextInput type="password" autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)} />
          </Field>
          <Field label="Confirmar nova senha" hint="Repita a senha">
            <TextInput type="password" autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)} />
          </Field>
          <div className="actions">
            <Button loading={fb.busy}
              disabled={newPassword.length < 8 || !confirmPassword}
              onClick={() => void fb.run(async () => {
                await apiPost("/api/portal/password", {
                  password: newPassword, confirmation: confirmPassword,
                });
                setNewPassword(""); setConfirmPassword("");
                await load();
                return "Senha criada. Bem-vindo ao seu portal.";
              })}>
              Criar senha e entrar
            </Button>
          </div>
        </section>
      )}
      {!error && !mustChangePassword && dashboard && (
        <>
          <header className="page-head">
            <h1>{companyName}</h1>
          </header>
          <Tabs label="Portal do Cliente" value={tab} onChange={setTab} tabs={[
            { id: "visao", label: "Início" },
            { id: "projetos", label: "Projetos", count: dashboard.projects.length },
            { id: "entregas", label: "Entregas", count: pendingDeliverables.length },
            { id: "contratos", label: "Contratos", count: dashboard.contracts.length },
            { id: "faturas", label: "Faturas", count: openPayments.length },
            { id: "documentos", label: "Documentos", count: dashboard.documents.length },
            { id: "chamados", label: "Chamados", count: openTickets.length },
            { id: "dados", label: "Meus dados" },
          ]} />

          {tab === "visao" && (
            <>
              <section className="card">
                <h2>Próximos passos</h2>
                {steps.length === 0
                  ? <p className="note">Nada aguardando sua ação agora.</p>
                  : (
                    <ul className="rows">
                      {steps.map((step) => (
                        <li className="row" key={step.id}>
                          <span><strong>{step.text}</strong>
                            {step.detail && <><br /><small>{step.detail}</small></>}</span>
                          <Button size="sm" variant="secondary"
                            onClick={() => setTab(step.tab)}>{step.label}</Button>
                        </li>
                      ))}
                    </ul>
                  )}
              </section>
              {dashboard.projects.length > 0 && (
                <section className="card">
                  <h2>Seus projetos</h2>
                  <ul className="rows">
                    {dashboard.projects.slice(0, 3).map((project) => (
                      <li className="row" key={str(project.id)}>
                        <span><strong>{str(project.name)}</strong>
                          {Boolean(project.dueOn) && <><br /><small>prazo {day(project.dueOn)}</small></>}</span>
                        <StatusBadge>{displayLabel(project.status)}</StatusBadge>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {(dashboard.sites.length > 0 || dashboard.domains.length > 0) && (
                <section className="card">
                  <h2>Seus sites e domínios</h2>
                  <ul className="rows">
                    {dashboard.sites.map((site) => (
                      <li className="row" key={str(site.id)}>
                        <span>{str(site.name)}<br />
                          <small>{str(site.url)}</small></span>
                        <StatusBadge tone={site.lastStatus === "ok" ? "ok" : "neutral"}>
                          {site.lastStatus === "ok" ? "No ar"
                            : site.lastStatus === "falha" ? "Verificando falha"
                              : SITE_STATUS[str(site.publicationStatus)]
                                ?? displayLabel(site.publicationStatus)}
                        </StatusBadge>
                      </li>
                    ))}
                    {dashboard.domains.map((domain) => (
                      <li className="row" key={str(domain.id)}>
                        <span>{str(domain.domain)}</span>
                        <small>{domain.expiresAt
                          ? `Vence ${day(domain.expiresAt)}`
                          : "Sem data de vencimento"}</small>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          {tab === "projetos" && (
            dashboard.projects.length === 0
              ? <EmptyState title="Nenhum projeto liberado"
                  text="Quando a InVertex Solutions liberar um projeto, ele aparece aqui." />
              : (
                <CompactGrid>
                  {dashboard.projects.map((project) => (
                    <CompactCard key={str(project.id)} title={str(project.name)}
                      badge={<StatusBadge>{displayLabel(project.status)}</StatusBadge>}
                      meta={[
                        project.product ? displayLabel(project.product) : "",
                        project.startsOn && `início ${day(project.startsOn)}`,
                        project.dueOn && `prazo ${day(project.dueOn)}`,
                        project.deliveredAt && `entregue ${formatDateTimeBR(str(project.deliveredAt))}`,
                      ].map((entry) => entry ? str(entry) : null)}
                      actions={project.productionUrl || project.previewUrl ? (
                        <>
                          {Boolean(project.productionUrl) && (
                            <a className="btn btn-secondary btn-sm" href={str(project.productionUrl)}
                              target="_blank" rel="noreferrer">Abrir site</a>
                          )}
                          {Boolean(project.previewUrl) && (
                            <a className="btn btn-ghost btn-sm" href={str(project.previewUrl)}
                              target="_blank" rel="noreferrer">Abrir prévia</a>
                          )}
                        </>
                      ) : null} />
                  ))}
                </CompactGrid>
              )
          )}

          {tab === "entregas" && (
            deliverables.length === 0
              ? <EmptyState title="Nenhuma entrega liberada"
                  text="Entregas para aprovação aparecem aqui quando forem liberadas." />
              : (
                <CompactGrid>
                  {[...pendingDeliverables,
                    ...deliverables.filter((d) => d.status !== "em_revisao"),
                  ].map((deliverable) => (
                    <CompactCard key={str(deliverable.id)} title={str(deliverable.title)}
                      badge={(
                        <StatusBadge tone={deliverable.status === "aprovado" ? "ok"
                          : deliverable.status === "em_revisao" ? "warn" : "neutral"}>
                          {deliverable.status === "em_revisao" ? "Para aprovar"
                            : displayLabel(deliverable.status)}
                        </StatusBadge>
                      )}
                      meta={[`versão ${str(deliverable.version)}`,
                        deliverable.dueOn ? `prazo ${day(deliverable.dueOn)}` : null]}
                      text={str(deliverable.decisionComment
                        ? `Sua decisão: ${str(deliverable.decisionComment)}`
                        : deliverable.description)}
                      actions={(
                        <>
                          {Boolean(deliverable.url) && (
                            <a className="btn btn-secondary btn-sm" href={str(deliverable.url)}
                              target="_blank" rel="noreferrer">Abrir entrega</a>
                          )}
                          {deliverable.status === "em_revisao" && (
                            <>
                              <Button size="sm" loading={fb.busy} disabled={preview}
                                onClick={() => void act({
                                  action: "decide_deliverable", id: deliverable.id,
                                  decision: "aprovado", comment: "",
                                }, "Entrega aprovada e registrada.")}>Aprovar</Button>
                              <Button size="sm" variant="ghost" loading={fb.busy} disabled={preview}
                                onClick={() => void decide(deliverable, "alteracao_solicitada")}>
                                Pedir alteração</Button>
                              <Button size="sm" variant="ghost" loading={fb.busy} disabled={preview}
                                onClick={() => void decide(deliverable, "rejeitado")}>
                                Rejeitar</Button>
                            </>
                          )}
                        </>
                      )} />
                  ))}
                </CompactGrid>
              )
          )}

          {tab === "contratos" && (
            dashboard.contracts.length === 0
              ? <EmptyState title="Nenhum contrato liberado"
                  text="O contrato aparece aqui quando a InVertex Solutions liberar." />
              : (
                <CompactGrid>
                  {dashboard.contracts.map((row) => (
                    <CompactCard key={str(row.id)}
                      title={contractNumberLabel(Number(row.number), str(row.createdAt)) ?? "Contrato"}
                      badge={(
                        <StatusBadge tone={row.signedAt ? "ok" : "neutral"}>
                          {row.signedAt ? "Assinado"
                            : CONTRACT_STATUS[str(row.status)] ?? displayLabel(row.status)}
                        </StatusBadge>
                      )}
                      meta={[formatBRL(Number(row.totalAmount ?? 0)),
                        row.signedAt ? `assinado em ${formatDateTimeBR(str(row.signedAt))}`
                          : day(str(row.createdAt).slice(0, 10))]}
                      text={serviceNames(row.services)}
                      actions={row.hasDocument === true ? (
                        <>
                          <Button size="sm" variant="secondary" loading={fb.busy}
                            onClick={() => void openContract(str(row.id))}>Ver contrato</Button>
                          {!row.signedAt && row.status !== "cancelado" && (
                            <Button size="sm" loading={fb.busy} disabled={preview}
                              onClick={() => void signContract(str(row.id))}>Assinar</Button>
                          )}
                        </>
                      ) : null} />
                  ))}
                </CompactGrid>
              )
          )}

          {tab === "faturas" && (
            dashboard.payments.length === 0
              ? <EmptyState title="Nenhuma fatura liberada"
                  text="Faturas e pagamentos aparecem aqui quando forem liberados." />
              : (
                <CompactGrid>
                  {dashboard.payments.map((payment) => (
                    <CompactCard key={str(payment.id)}
                      title={formatBRL(Number(payment.amount ?? 0))}
                      badge={(
                        <StatusBadge tone={payment.status === "pago" ? "ok"
                          : payment.status === "atrasado" ? "warn" : "neutral"}>
                          {payment.status === "previsto" ? "Em aberto" : displayLabel(payment.status)}
                        </StatusBadge>
                      )}
                      meta={[paymentLabel(payment),
                        payment.paidAt ? `pago em ${formatDateTimeBR(str(payment.paidAt))}`
                          : payment.dueDate ? `vence ${day(payment.dueDate)}` : null]}
                      actions={payment.paymentLink
                        && ["previsto", "atrasado"].includes(str(payment.status)) ? (
                        <a className="btn btn-primary btn-sm" href={str(payment.paymentLink)}
                          target="_blank" rel="noreferrer">Pagar</a>
                      ) : null} />
                  ))}
                </CompactGrid>
              )
          )}

          {tab === "documentos" && (
            dashboard.documents.length === 0
              ? <EmptyState title="Nenhum documento liberado"
                  text="Documentos liberados pela InVertex Solutions aparecem aqui." />
              : (
                <CompactGrid>
                  {dashboard.documents.map((doc) => (
                    <CompactCard key={str(doc.id)} title={str(doc.title)}
                      meta={[displayLabel(doc.category), `versão ${str(doc.currentVersion)}`]}
                      actions={(
                        <Button size="sm" variant="secondary" loading={fb.busy} disabled={preview}
                          onClick={() => void fb.run(async () => {
                            const result = await apiPost("/api/portal/action", {
                              action: "download_document", id: doc.id,
                            });
                            await downloadUrl(str(result.url), str(doc.title ?? "documento"));
                            return "Download seguro gerado e registrado.";
                          })}>Baixar</Button>
                      )} />
                  ))}
                </CompactGrid>
              )
          )}

          {tab === "chamados" && (
            <>
              {!preview && (
                <div className="actions">
                  <AddBox label="Abrir chamado" submitLabel="Enviar chamado"
                    onSubmit={async () => {
                      const ok = await act({
                        action: "create_ticket", subject: ticketSubject,
                        description: ticketDescription,
                        category: ticketCategory, priority: ticketPriority,
                        projectId: ticketProject || undefined,
                      }, "Chamado aberto. Acompanhe a resposta por aqui.");
                      if (ok) { setTicketSubject(""); setTicketDescription(""); }
                      return ok;
                    }} error={fb.error}
                    onToggle={() => { fb.setError(null); fb.setMessage(null); }}
                    canSubmit={Boolean(ticketSubject.trim())}>
                    <Field label="Assunto">
                      <TextInput value={ticketSubject}
                        onChange={(e) => setTicketSubject(e.target.value)} />
                    </Field>
                    <Field label="Descrição">
                      <Textarea value={ticketDescription}
                        onChange={(e) => setTicketDescription(e.target.value)} />
                    </Field>
                    <div className="form-grid">
                      <Field label="Categoria">
                        <Select value={ticketCategory}
                          onChange={(e) => setTicketCategory(e.target.value)}>
                          <option value="suporte">Suporte</option>
                          <option value="alteracao">Alteração</option>
                          <option value="duvida">Dúvida</option>
                          <option value="financeiro">Financeiro</option>
                          <option value="comercial">Comercial</option>
                          <option value="outro">Outro</option>
                        </Select>
                      </Field>
                      <Field label="Prioridade">
                        <Select value={ticketPriority}
                          onChange={(e) => setTicketPriority(e.target.value)}>
                          <option value="baixa">Baixa</option>
                          <option value="normal">Normal</option>
                          <option value="alta">Alta</option>
                          <option value="critica">Crítica</option>
                        </Select>
                      </Field>
                      <Field label="Projeto (opcional)">
                        <Select value={ticketProject}
                          onChange={(e) => setTicketProject(e.target.value)}>
                          <option value="">Sem projeto</option>
                          {dashboard.projects.map((p) => (
                            <option key={str(p.id)} value={str(p.id)}>{str(p.name)}</option>
                          ))}
                        </Select>
                      </Field>
                    </div>
                  </AddBox>
                </div>
              )}
              {dashboard.tickets.length === 0
                ? <EmptyState title="Nenhum chamado"
                    text="Precisou de algo? Abra um chamado e acompanhe por aqui." />
                : (
                  <CompactGrid>
                    {dashboard.tickets.map((ticket) => {
                      const id = str(ticket.id);
                      const messages = (ticket.messages as Row[] | undefined) ?? [];
                      const open = openTicketId === id;
                      return (
                        <CompactCard key={id} title={`#${str(ticket.number)} ${str(ticket.subject)}`}
                          badge={<StatusBadge>{displayLabel(ticket.status)}</StatusBadge>}
                          meta={[displayLabel(ticket.category),
                            `prioridade ${displayLabel(ticket.priority).toLowerCase()}`]}
                          text={open ? null : str(ticket.description)}
                          actions={(
                            <Button size="sm" variant="ghost" aria-expanded={open}
                              onClick={() => { setOpenTicketId(open ? null : id); setReply(""); }}>
                              {open ? "Fechar conversa"
                                : `Ver conversa${messages.length ? ` (${messages.length})` : ""}`}
                            </Button>
                          )}>
                          {open && (
                            <>
                              {Boolean(ticket.description) && <p>{str(ticket.description)}</p>}
                              {messages.map((message) => (
                                <p className="note" key={str(message.id)}>
                                  <strong>{message.fromClient ? "Você" : "InVertex Solutions"}:</strong>{" "}
                                  {str(message.body)}
                                  <br /><small>{formatDateTimeBR(str(message.createdAt))}</small>
                                </p>
                              ))}
                              {!["fechado", "cancelado"].includes(str(ticket.status)) && !preview && (
                                <>
                                  <Field label="Nova mensagem">
                                    <Textarea value={reply}
                                      onChange={(e) => setReply(e.target.value)} />
                                  </Field>
                                  <Button size="sm" loading={fb.busy} disabled={!reply.trim()}
                                    onClick={() => void act({
                                      action: "ticket_message", ticketId: id, body: reply,
                                    }, "Mensagem enviada no chamado.")
                                      .then((ok) => { if (ok) setReply(""); })}>
                                    Enviar mensagem
                                  </Button>
                                </>
                              )}
                            </>
                          )}
                        </CompactCard>
                      );
                    })}
                  </CompactGrid>
                )}
            </>
          )}

          {tab === "dados" && (
            <section className="card">
              <h2>Dados de contato</h2>
              <p className="note">
                Para trocar empresa, documento ou e-mail de acesso, abra um chamado.
              </p>
              <div className="form-grid">
                {([["contactName", "Nome do contato"], ["phone", "Telefone ou WhatsApp"],
                  ["address", "Endereço"], ["city", "Cidade"], ["state", "UF"]] as const)
                  .map(([key, label]) => (
                    <Field label={label} key={key}>
                      <TextInput value={profile[key]} disabled={preview}
                        type={key === "phone" ? "tel" : "text"}
                        maxLength={key === "state" ? 2 : undefined}
                        onChange={(e) => setProfile({
                          ...profile, [key]: key === "state"
                            ? e.target.value.toUpperCase() : e.target.value,
                        })} />
                    </Field>
                  ))}
              </div>
              <div className="actions">
                <Button loading={fb.busy} disabled={preview}
                  onClick={() => void act({
                    action: "update_profile", ...profile,
                  }, "Dados de contato atualizados.")}>
                  Salvar dados
                </Button>
              </div>
            </section>
          )}
        </>
      )}
      <Modal open={Boolean(contract)} wide onClose={() => setContract(null)}
        title={`Contrato ${contractNumberLabel(contract?.number, contract?.createdAt) ?? ""}`.trim()}
        footer={contract?.markdown && (
          <>
            <ContractFileActions onMessage={setContractNote} source={{
              markdown: contract.markdown, companyName: contract.companyName,
              signature: contract.signature,
            }} />
          </>
        )}>
        {contractNote && <p className="alert alert-ok" role="status">{contractNote}</p>}
        {contract?.markdown && (
          <ContractDocument markdown={contract.markdown} signature={contract.signature} />
        )}
      </Modal>
      <ConfirmHost />
    </main>
  );
}

export function SharedDocument({ token }: { token: string }) {
  const fb = useFeedback();
  return (
    <main className="public-center">
      <Logo />
      <section className="card">
        <p className="eyebrow">Documento compartilhado</p>
        <h1>Download temporário</h1>
        <p className="lead">
          Este link expira e cada download fica registrado. Se ele já venceu
          ou foi revogado, peça um novo a quem compartilhou.
        </p>
        <Feedback fb={fb} />
        <div className="actions">
          <Button loading={fb.busy}
            onClick={() => void fb.run(async () => {
              const result = await apiPost("/api/documents/share-download", { token });
              await downloadUrl(String(result.url), "documento");
              return "Download gerado. O link continua valendo até expirar ou atingir o limite.";
            })}>
            Baixar documento
          </Button>
        </div>
      </section>
    </main>
  );
}
