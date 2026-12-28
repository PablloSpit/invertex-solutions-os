"use client";
import { displayLabel } from "@/lib/domain/display-text";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button, EmptyState, Field, Select, StatCard, StatusBadge, Tabs,
  TextInput, Textarea,
} from "@/components/ui";
import { Logo } from "@/components/Logo";
import {
  Feedback, LoadState, apiPost, useFeedback,
} from "./productsShared";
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
          somente os dados da sua empresa liberados pela InVertex.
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

export function PortalClientModule() {
  const router = useRouter();
  const fb = useFeedback();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<
    "visao" | "projetos" | "entregas" | "documentos" | "financeiro"
    | "chamados" | "dados">("visao");
  const [comments, setComments] = useState<Record<string, string>>({});
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketDescription, setTicketDescription] = useState("");
  const [ticketCategory, setTicketCategory] = useState("suporte");
  const [ticketPriority, setTicketPriority] = useState("normal");
  const [ticketProject, setTicketProject] = useState("");
  const [ticketMessages, setTicketMessages] = useState<Record<string, string>>({});
  const [profile, setProfile] = useState({
    contactName: "", phone: "", address: "", city: "", state: "",
  });

  async function load() {
    setLoading(true); setError(null);
    try {
      const response = await fetch("/api/portal/dashboard");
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
        contactName: String(client.contactName ?? ""),
        phone: String(client.phone ?? ""),
        address: String(client.address ?? ""),
        city: String(client.city ?? ""),
        state: String(client.state ?? ""),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar o portal.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await load();
    })();
    return () => { cancelled = true; };
  }, []);

  async function act(body: Record<string, unknown>, success: string) {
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

  const pendingDeliverables = dashboard?.deliverables
    .filter((d) => d.status === "em_revisao") ?? [];
  const openTickets = dashboard?.tickets
    .filter((t) => !["fechado", "cancelado", "resolvido"].includes(String(t.status))) ?? [];
  const openPayments = dashboard?.payments
    .filter((p) => !["pago", "cancelado"].includes(String(p.status))) ?? [];

  return (
    <main className="portal-shell">
      <div className="portal-top">
        <Logo />
        <Button variant="ghost" onClick={() => void logout()}>Sair</Button>
      </div>
      <LoadState loading={loading} error={error} reload={load}
        text="Carregando seu portal…" />
      <Feedback fb={fb} />
      {!loading && !error && mustChangePassword && (
        <section className="card">
          <p className="eyebrow">Primeiro acesso</p>
          <h1>Crie sua senha definitiva</h1>
          <p className="lead">
            Você entrou com a senha provisória. Para abrir o portal, crie
            agora a sua senha (pelo menos 8 caracteres, com letras e
            números). Ela fica salva na sua conta e a provisória deixa
            de valer.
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
      {!loading && !error && !mustChangePassword && dashboard && (
        <>
          <header className="page-head">
            <p className="eyebrow">Portal do Cliente</p>
            <h1>{String(dashboard.client?.companyName ?? "Sua empresa")}</h1>
            <p className="lead">
              Projetos, entregas, documentos, pagamentos e chamados liberados
              para você.
            </p>
          </header>
          <Tabs label="Portal do Cliente" value={tab} onChange={setTab} tabs={[
            { id: "visao", label: "Visão geral" },
            { id: "projetos", label: "Projetos", count: dashboard.projects.length },
            { id: "entregas", label: "Entregas", count: pendingDeliverables.length },
            { id: "documentos", label: "Documentos", count: dashboard.documents.length },
            { id: "financeiro", label: "Contratos e pagamentos" },
            { id: "chamados", label: "Chamados", count: openTickets.length },
            { id: "dados", label: "Meus dados" },
          ]} />

          {tab === "visao" && (
            <>
              <div className="grid stats-grid">
                <StatCard label="Projetos" value={dashboard.projects.length} />
                <StatCard label="Entregas aguardando você"
                  value={pendingDeliverables.length} />
                <StatCard label="Pagamentos em aberto"
                  value={openPayments.length} />
                <StatCard label="Chamados abertos" value={openTickets.length} />
              </div>
              <section className="card">
                <h2>Próximos passos</h2>
                {pendingDeliverables.length === 0 && openPayments.length === 0
                  ? <p className="note">Nada aguardando sua ação agora.</p>
                  : (
                    <ul className="rows">
                      {pendingDeliverables.map((d) => (
                        <li className="row" key={String(d.id)}>
                          <span>Entrega para decidir: {String(d.title)}</span>
                          <Button size="sm" onClick={() => setTab("entregas")}>
                            Revisar
                          </Button>
                        </li>
                      ))}
                      {openPayments.map((p) => (
                        <li className="row" key={String(p.id)}>
                          <span>Pagamento {formatBRL(Number(p.amount ?? 0))}
                            {p.dueDate ? ` · vence ${formatDateBR(String(p.dueDate))}` : ""}</span>
                          <Button size="sm" variant="secondary"
                            onClick={() => setTab("financeiro")}>
                            Ver
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
              </section>
              {(dashboard.sites.length > 0 || dashboard.domains.length > 0) && (
                <section className="card">
                  <h2>Seus sites e domínios</h2>
                  <ul className="rows">
                    {dashboard.sites.map((site) => (
                      <li className="row" key={String(site.id)}>
                        <span>{String(site.name)}<br />
                          <small>{String(site.url)}</small></span>
                        <StatusBadge tone={site.lastStatus === "ok" ? "ok" : "neutral"}>
                          {site.lastStatus === "ok" ? "No ar"
                            : site.lastStatus === "falha" ? "Verificando falha"
                              : String(site.publicationStatus ?? "Publicado")}
                        </StatusBadge>
                      </li>
                    ))}
                    {dashboard.domains.map((domain) => (
                      <li className="row" key={String(domain.id)}>
                        <span>{String(domain.domain)}</span>
                        <small>{domain.expiresAt
                          ? `Vence ${formatDateBR(String(domain.expiresAt))}`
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
                  text="Quando a InVertex liberar um projeto, ele aparece aqui." />
              : dashboard.projects.map((project) => (
                <section className="card" key={String(project.id)}>
                  <div className="card-head">
                    <div><h2>{String(project.name)}</h2>
                      <p className="card-sub">{String(project.product ?? "")}</p></div>
                    <StatusBadge>{displayLabel(project.status)}</StatusBadge>
                  </div>
                  <p className="note">
                    {project.startsOn ? `Início ${formatDateBR(String(project.startsOn))}` : ""}
                    {project.dueOn ? ` · prazo ${formatDateBR(String(project.dueOn))}` : ""}
                    {project.deliveredAt
                      ? ` · entregue ${formatDateTimeBR(String(project.deliveredAt))}` : ""}
                  </p>
                  <div className="actions">
                    {project.productionUrl ? (
                      <a className="btn btn-secondary" href={String(project.productionUrl)}
                        target="_blank" rel="noreferrer">Abrir site</a>
                    ) : null}
                    {project.previewUrl ? (
                      <a className="btn btn-ghost" href={String(project.previewUrl)}
                        target="_blank" rel="noreferrer">Abrir prévia</a>
                    ) : null}
                  </div>
                </section>
              ))
          )}

          {tab === "entregas" && (
            dashboard.deliverables.length === 0
              ? <EmptyState title="Nenhuma entrega liberada"
                  text="Entregas para aprovação aparecem aqui quando forem liberadas." />
              : dashboard.deliverables.map((deliverable) => {
                const id = String(deliverable.id);
                return (
                  <section className="card" key={id}>
                    <div className="card-head">
                      <div><h2>{String(deliverable.title)}</h2>
                        <p className="card-sub">Versão {String(deliverable.version)}
                          {deliverable.dueOn
                            ? ` · prazo ${formatDateBR(String(deliverable.dueOn))}` : ""}</p></div>
                      <StatusBadge tone={deliverable.status === "aprovado" ? "ok"
                        : deliverable.status === "em_revisao" ? "warn" : "neutral"}>
                        {displayLabel(deliverable.status)}
                      </StatusBadge>
                    </div>
                    {deliverable.description
                      ? <p>{String(deliverable.description)}</p> : null}
                    {deliverable.url ? (
                      <div className="actions">
                        <a className="btn btn-secondary" href={String(deliverable.url)}
                          target="_blank" rel="noreferrer">Abrir entrega</a>
                      </div>
                    ) : null}
                    {deliverable.status === "em_revisao" ? (
                      <>
                        <Field label="Comentário"
                          hint="Obrigatório para pedir alteração ou rejeitar">
                          <Textarea value={comments[id] ?? ""}
                            onChange={(e) => setComments({
                              ...comments, [id]: e.target.value,
                            })} />
                        </Field>
                        <div className="actions">
                          <Button loading={fb.busy}
                            onClick={() => void act({
                              action: "decide_deliverable", id,
                              decision: "aprovado", comment: comments[id] ?? "",
                            }, "Entrega aprovada e registrada.")}>
                            Aprovar
                          </Button>
                          <Button variant="secondary" loading={fb.busy}
                            disabled={!comments[id]?.trim()}
                            onClick={() => void act({
                              action: "decide_deliverable", id,
                              decision: "alteracao_solicitada",
                              comment: comments[id],
                            }, "Alteração solicitada com seu comentário.")}>
                            Pedir alteração
                          </Button>
                          <Button variant="danger" loading={fb.busy}
                            disabled={!comments[id]?.trim()}
                            onClick={() => void act({
                              action: "decide_deliverable", id,
                              decision: "rejeitado", comment: comments[id],
                            }, "Entrega rejeitada com seu comentário.")}>
                            Rejeitar
                          </Button>
                        </div>
                      </>
                    ) : deliverable.decisionComment ? (
                      <p className="note">
                        Sua decisão: {String(deliverable.decisionComment)}
                      </p>
                    ) : null}
                  </section>
                );
              })
          )}

          {tab === "documentos" && (
            dashboard.documents.length === 0
              ? <EmptyState title="Nenhum documento liberado"
                  text="Documentos liberados pela InVertex aparecem aqui." />
              : (
                <section className="card">
                  <ul className="rows">
                    {dashboard.documents.map((doc) => (
                      <li className="row" key={String(doc.id)}>
                        <span><strong>{String(doc.title)}</strong>
                          <br /><small>{String(doc.category)} · versão {String(doc.currentVersion)}</small></span>
                        <Button size="sm" loading={fb.busy}
                          onClick={() => void fb.run(async () => {
                            const result = await apiPost("/api/portal/action", {
                              action: "download_document", id: doc.id,
                            });
                            window.open(String(result.url), "_blank",
                              "noopener,noreferrer");
                            return "Download seguro gerado e registrado.";
                          })}>
                          Baixar
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )
          )}

          {tab === "financeiro" && (
            <>
              <section className="card">
                <h2>Contratos</h2>
                {dashboard.contracts.length === 0
                  ? <p className="note">Nenhum contrato liberado.</p>
                  : (
                    <ul className="rows">
                      {dashboard.contracts.map((contract) => (
                        <li className="row" key={String(contract.id)}>
                          <span>{displayLabel(contract.status)}
                            <br /><small>{String(contract.services ?? "")}</small></span>
                          <strong>{formatBRL(Number(contract.totalAmount ?? 0))}</strong>
                        </li>
                      ))}
                    </ul>
                  )}
              </section>
              <section className="card">
                <h2>Faturas e pagamentos</h2>
                {dashboard.payments.length === 0
                  ? <p className="note">Nenhuma fatura liberada.</p>
                  : (
                    <ul className="rows">
                      {dashboard.payments.map((payment) => (
                        <li className="row" key={String(payment.id)}>
                          <span>Parcela {String(payment.installmentNumber ?? "—")}/
                            {String(payment.installments ?? "—")} · {displayLabel(payment.status)}
                            <br /><small>
                              {payment.dueDate
                                ? `Vence ${formatDateBR(String(payment.dueDate))}` : ""}
                              {payment.paidAt
                                ? ` · pago ${formatDateTimeBR(String(payment.paidAt))}` : ""}
                            </small></span>
                          <div className="actions">
                            <strong>{formatBRL(Number(payment.amount ?? 0))}</strong>
                            {payment.paymentLink ? (
                              <a className="btn btn-secondary btn-sm"
                                href={String(payment.paymentLink)}
                                target="_blank" rel="noreferrer">
                                Pagar / abrir boleto
                              </a>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                <p className="note">
                  O link de pagamento aparece quando a InVertex cadastrar.
                </p>
              </section>
            </>
          )}

          {tab === "chamados" && (
            <>
              <div className="actions">
              <AddBox label="Abrir chamado" submitLabel="Enviar chamado"
                onSubmit={async () => {
                        const ok = await act({
                          action: "create_ticket", subject: ticketSubject,
                          description: ticketDescription,
                          category: ticketCategory, priority: ticketPriority,
                          projectId: ticketProject || undefined,
                        }, "Chamado aberto. A equipe acompanha por aqui.");
                        if (ok) { setTicketSubject(""); setTicketDescription(""); }
                        return ok;
                      }
              } error={fb.error}
                onToggle={() => { fb.setError(null); fb.setMessage(null); }}
                canSubmit={Boolean(ticketSubject.trim())}>
                <div className="form-grid">
                  <Field label="Assunto" hint="Resumo do que você precisa">
                    <TextInput value={ticketSubject}
                      onChange={(e) => setTicketSubject(e.target.value)} />
                  </Field>
                  <Field label="Categoria" hint="Ajuda a priorizar">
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
                  <Field label="Prioridade" hint="Urgência real do pedido">
                    <Select value={ticketPriority}
                      onChange={(e) => setTicketPriority(e.target.value)}>
                      <option value="baixa">Baixa</option>
                      <option value="normal">Normal</option>
                      <option value="alta">Alta</option>
                      <option value="critica">Crítica</option>
                    </Select>
                  </Field>
                  <Field label="Projeto" hint="Opcional">
                    <Select value={ticketProject}
                      onChange={(e) => setTicketProject(e.target.value)}>
                      <option value="">Sem projeto</option>
                      {dashboard.projects.map((p) => (
                        <option key={String(p.id)} value={String(p.id)}>
                          {String(p.name)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Field label="Descrição" hint="Detalhes, links e o que já tentou">
                  <Textarea value={ticketDescription}
                    onChange={(e) => setTicketDescription(e.target.value)} />
                </Field>
              </AddBox>
              </div>
              {dashboard.tickets.map((ticket) => {
                const id = String(ticket.id);
                const messages = (ticket.messages as Row[] | undefined) ?? [];
                return (
                  <section className="card" key={id}>
                    <div className="card-head">
                      <div><h2>#{String(ticket.number)} · {String(ticket.subject)}</h2>
                        <p className="card-sub">{displayLabel(ticket.category)} · prioridade {displayLabel(ticket.priority).toLowerCase()}</p></div>
                      <StatusBadge>{displayLabel(ticket.status)}</StatusBadge>
                    </div>
                    {ticket.description ? <p>{String(ticket.description)}</p> : null}
                    {messages.map((message) => (
                      <p className="note" key={String(message.id)}>
                        <strong>{message.fromClient ? "Você" : "InVertex"}:</strong>{" "}
                        {String(message.body)}
                        <br /><small>{formatDateTimeBR(String(message.createdAt ?? ""))}</small>
                      </p>
                    ))}
                    {!["fechado", "cancelado"].includes(String(ticket.status)) && (
                      <>
                        <Field label="Nova mensagem" hint="Continua neste chamado">
                          <Textarea value={ticketMessages[id] ?? ""}
                            onChange={(e) => setTicketMessages({
                              ...ticketMessages, [id]: e.target.value,
                            })} />
                        </Field>
                        <div className="actions">
                          <Button variant="secondary" loading={fb.busy}
                            disabled={!ticketMessages[id]?.trim()}
                            onClick={() => void act({
                              action: "ticket_message", ticketId: id,
                              body: ticketMessages[id],
                            }, "Mensagem enviada no chamado.")}>
                            Enviar mensagem
                          </Button>
                        </div>
                      </>
                    )}
                  </section>
                );
              })}
            </>
          )}

          {tab === "dados" && (
            <section className="card">
              <h2>Dados de contato</h2>
              <p className="note">
                Empresa, documento e e-mail de acesso só mudam com a InVertex.
                Aqui você atualiza contato e endereço.
              </p>
              <div className="form-grid">
                <Field label="Nome do contato" hint="Quem fala com a InVertex">
                  <TextInput value={profile.contactName}
                    onChange={(e) => setProfile({
                      ...profile, contactName: e.target.value,
                    })} />
                </Field>
                <Field label="Telefone/WhatsApp" hint="Com DDD">
                  <TextInput value={profile.phone}
                    onChange={(e) => setProfile({
                      ...profile, phone: e.target.value,
                    })} />
                </Field>
                <Field label="Endereço" hint="Rua, número e complemento">
                  <TextInput value={profile.address}
                    onChange={(e) => setProfile({
                      ...profile, address: e.target.value,
                    })} />
                </Field>
                <Field label="Cidade" hint="Cidade da empresa">
                  <TextInput value={profile.city}
                    onChange={(e) => setProfile({
                      ...profile, city: e.target.value,
                    })} />
                </Field>
                <Field label="UF" hint="Ex.: SP">
                  <TextInput value={profile.state} maxLength={2}
                    onChange={(e) => setProfile({
                      ...profile, state: e.target.value.toUpperCase(),
                    })} />
                </Field>
              </div>
              <div className="actions">
                <Button loading={fb.busy}
                  onClick={() => void act({
                    action: "update_profile", ...profile,
                  }, "Dados de contato atualizados e registrados.")}>
                  Salvar dados
                </Button>
              </div>
            </section>
          )}
        </>
      )}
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
              window.open(String(result.url), "_blank", "noopener,noreferrer");
              return "Download gerado. O link continua valendo até expirar ou atingir o limite.";
            })}>
            Baixar documento
          </Button>
        </div>
      </section>
    </main>
  );
}
