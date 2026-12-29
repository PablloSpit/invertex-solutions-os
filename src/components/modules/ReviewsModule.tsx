"use client";
import { AddBox, useTwoStepConfirm } from "./shared";
import { displayLabel, friendlyError } from "@/lib/domain/display-text";
import { useEffect, useMemo, useState } from "react";
import {
  Button, EmptyState, Field, PageHeader, Select, StatCard, StatusBadge,
  TextInput, Textarea,
} from "@/components/ui";
import {
  Feedback, LoadState, apiPost, copyText, useApiData, useFeedback,
} from "./productsShared";
import { formatDateTimeBR } from "@/lib/domain/products";

/** Reviews Google por OAuth oficial; resposta só com aprovação humana. */

type Row = Record<string, unknown>;
interface ReviewsData {
  connections: Row[]; reviews: Row[]; clients: Row[]; projects: Row[];
  configured: boolean; missing: string[]; redirectUri: string;
  setupSteps: string[];
}
const EMPTY: ReviewsData = {
  connections: [], reviews: [], clients: [], projects: [],
  configured: false, missing: [], redirectUri: "", setupSteps: [],
};
const STATUS_LABEL: Record<string, string> = {
  pendente_configuracao: "Pendente de configuração",
  aguardando_autorizacao: "Aguardando autorização",
  conectado: "Conectado", erro: "Erro", desativado: "Desativado",
};

export function ReviewsModule() {
  const confirmTwice = useTwoStepConfirm();
  const state = useApiData<ReviewsData>("/api/reviews", EMPTY);
  const fb = useFeedback();
  const [displayName, setDisplayName] = useState("");
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [locationName, setLocationName] = useState("");
  const [reviewLink, setReviewLink] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const data = state.data;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauth = params.get("oauth");
    if (oauth === "conectado") fb.setMessage("Google conectado e avaliações sincronizadas.");
    else if (oauth === "autorizado") fb.setMessage("Autorizado. Informe o location_id e sincronize.");
    else if (oauth === "erro") fb.setError(params.get("mensagem") ?? "Falha no OAuth do Google.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clientName = useMemo(() => {
    const map = new Map(data.clients.map((c) => [String(c.id), String(c.company_name)]));
    return (id: unknown) => id ? map.get(String(id)) ?? "Cliente" : "Sem cliente";
  }, [data.clients]);
  const selected = data.connections.find((c) => String(c.id) === selectedId)
    ?? data.connections[0];
  const reviews = selected
    ? data.reviews.filter((r) => String(r.connection_id) === String(selected.id))
    : [];

  async function act(
    url: string, body: Record<string, unknown>, success: string,
  ) {
    return fb.run(async () => {
      await apiPost(url, body);
      await state.reload();
      return success;
    });
  }

  return (
    <div className="page">
      <PageHeader title="Reviews Google" actions={!state.loading && !state.error && (
          <AddBox label="Adicionar conexão" submitLabel="Salvar conexão"
            onSubmit={async () => {
                    const ok = await act("/api/reviews", {
                      action: "create_connection", displayName,
                      clientId: clientId || undefined,
                      projectId: projectId || undefined,
                      locationId, locationName, reviewLink,
                    }, data.configured
                      ? "Conexão criada. Autorize com a conta do dono/gerente do perfil."
                      : "Conexão registrada como pendente de configuração.");
                    if (ok) setDisplayName("");
                    return ok;
                  }
          } error={fb.error}
            onToggle={() => { fb.setError(null); fb.setMessage(null); }}
            canSubmit={Boolean(displayName.trim())}>
            <div className="form-grid">
              <Field label="Nome do perfil">
                <TextInput value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)} />
              </Field>
              <Field label="Cliente">
                <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                  <option value="">Sem cliente</option>
                  {data.clients.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.company_name)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Projeto Otimização Google">
                <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">Sem projeto</option>
                  {data.projects.map((p) => (
                    <option key={String(p.id)} value={String(p.id)}>
                      {String(p.company_name)} · {displayLabel(p.status)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Número do local no Google" hint="Só os números do local verificado">
                <TextInput value={locationId} inputMode="numeric"
                  onChange={(e) => setLocationId(e.target.value)} />
              </Field>
              <Field label="Nome do local">
                <TextInput value={locationName}
                  onChange={(e) => setLocationName(e.target.value)} />
              </Field>
              <Field label="Link para avaliar" hint="Link oficial https do Google">
                <TextInput value={reviewLink} inputMode="url"
                  placeholder="https://g.page/r/…"
                  onChange={(e) => setReviewLink(e.target.value)} />
              </Field>
            </div>
            <p className="note">
              Nunca peça a senha Google do cliente. Ele autoriza na página
              do Google e pode cancelar quando quiser.
            </p>
          </AddBox>
      )} />
      <LoadState {...state} text="Carregando Reviews Google…" />
      <Feedback fb={fb} />
      {!state.loading && !state.error && (
        <>
          {!data.configured && (
            <section className="card">
              <p className="alert alert-warn" role="status">
                <strong>Pendente de configuração.</strong>
                <span>Faltam as chaves de acesso do Google no servidor. Nenhuma avaliação é simulada.</span>
              </p>
              <h2>Como conectar</h2>
              <ol>
                {data.setupSteps.map((step) => <li key={step}>{step}</li>)}
              </ol>
              <div className="copy-row">
                <code>{data.redirectUri}</code>
                <Button variant="secondary"
                  onClick={() => void copyText(data.redirectUri)
                    .then(() => fb.setMessage("Endereço de retorno copiado."))}>
                  Copiar endereço de retorno
                </Button>
              </div>
            </section>
          )}

          <div className="grid stats-grid">
            <StatCard label="Conexões" value={data.connections.length} />
            <StatCard label="Conectadas"
              value={data.connections.filter((c) => c.status === "conectado").length} />
            <StatCard label="Avaliações sincronizadas" value={data.reviews.length} />
            <StatCard label="Sem resposta"
              value={data.reviews.filter((r) => !r.reply_comment).length} />
          </div>

          <section className="card">
            <h2>Nova conexão</h2>
            <div className="form-grid">
              <Field label="Nome do perfil" hint="Como a equipe reconhece">
                <TextInput value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)} />
              </Field>
              <Field label="Cliente" hint="Dono do perfil no Google">
                <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                  <option value="">Sem cliente</option>
                  {data.clients.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.company_name)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Projeto Otimização Google" hint="Vínculo opcional">
                <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">Sem projeto</option>
                  {data.projects.map((p) => (
                    <option key={String(p.id)} value={String(p.id)}>
                      {String(p.business_name)} · {String(p.status)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="location_id" hint="Somente o número do local verificado">
                <TextInput value={locationId} inputMode="numeric"
                  onChange={(e) => setLocationId(e.target.value)} />
              </Field>
              <Field label="Nome do local" hint="Como aparece no Google">
                <TextInput value={locationName}
                  onChange={(e) => setLocationName(e.target.value)} />
              </Field>
              <Field label="Link para avaliar" hint="Link oficial https do Google">
                <TextInput value={reviewLink} inputMode="url"
                  placeholder="https://g.page/r/…"
                  onChange={(e) => setReviewLink(e.target.value)} />
              </Field>
            </div>
            <div className="actions">
              <Button loading={fb.busy} disabled={!displayName.trim()}
                onClick={() => void act("/api/reviews", {
                  action: "create_connection", displayName,
                  clientId: clientId || undefined,
                  projectId: projectId || undefined,
                  locationId, locationName, reviewLink,
                }, data.configured
                  ? "Conexão criada. Autorize com a conta do dono/gerente do perfil."
                  : "Conexão registrada como pendente de configuração.")
                  .then(() => setDisplayName(""))}>
                Criar conexão
              </Button>
            </div>
            <p className="note">
              Nunca peça a senha Google do cliente. A autorização é OAuth
              oficial, revogável pelo cliente na conta dele.
            </p>
          </section>

          <section className="card">
            <h2>Conexões</h2>
            {data.connections.length === 0 ? (
              <EmptyState title="Nenhuma conexão ainda"
                text="Crie a conexão e siga o passo a passo de configuração." />
            ) : (
              <ul className="rows">
                {data.connections.map((connection) => (
                  <li className="row" key={String(connection.id)}>
                    <span><strong>{String(connection.display_name)}</strong>
                      <br /><small>{clientName(connection.client_id)}
                        {connection.location_id
                          ? ` · location ${connection.location_id}` : " · sem location_id"}
                        {connection.average_rating
                          ? ` · média ${connection.average_rating}` : ""}
                        {connection.review_count
                          ? ` · ${connection.review_count} avaliação(ões)` : ""}
                        {connection.last_sync_at
                          ? ` · atualizado ${formatDateTimeBR(String(connection.last_sync_at))}` : ""}
                      </small>
                      {connection.last_error
                        ? <><br /><small>{friendlyError(String(connection.last_error))}</small></> : null}
                    </span>
                    <div className="actions">
                      <StatusBadge tone={connection.status === "conectado" ? "ok"
                        : connection.status === "erro" ? "danger" : "warn"}>
                        {STATUS_LABEL[String(connection.status)] ?? String(connection.status)}
                      </StatusBadge>
                      <Button size="sm" variant="secondary"
                        onClick={() => setSelectedId(String(connection.id))}>
                        Avaliações
                      </Button>
                      <Button size="sm" variant="secondary" loading={fb.busy}
                        disabled={!data.configured}
                        onClick={() => void fb.run(async () => {
                          const result = await apiPost("/api/reviews", {
                            action: "oauth_start", id: connection.id,
                          });
                          window.location.href = String(result.authUrl);
                        })}>
                        Autorizar com Google
                      </Button>
                      <Button size="sm" loading={fb.busy}
                        disabled={!data.configured || !connection.location_id}
                        onClick={() => void act("/api/reviews/sync",
                          { id: connection.id },
                          "Avaliações sincronizadas da API oficial.")}>
                        Sincronizar
                      </Button>
                      {connection.review_link ? (
                        <Button size="sm" variant="ghost"
                          onClick={() => void copyText(String(connection.review_link))
                            .then(() => fb.setMessage("Link de avaliação copiado."))}>
                          Copiar link de avaliação
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {selected && (
            <section className="card">
              <h2>Avaliações · {String(selected.display_name)}</h2>
              {reviews.length === 0 ? (
                <EmptyState title="Nenhuma avaliação sincronizada"
                  text={data.configured
                    ? "Autorize com Google, confira o location_id verificado e sincronize."
                    : "Pendente de configuração: siga o passo a passo acima. Nada é simulado."} />
              ) : reviews.map((review) => {
                const id = String(review.id);
                const draft = drafts[id] ?? String(review.reply_draft ?? "");
                return (
                  <article className="card" key={id}>
                    <div className="card-head">
                      <div>
                        <h3>{String(review.reviewer_name ?? "Cliente Google")}</h3>
                        <p className="card-sub">
                          {review.star_rating ? `${review.star_rating} estrela(s)` : "Sem nota"}
                          {review.review_updated_at
                            ? ` · ${formatDateTimeBR(String(review.review_updated_at))}` : ""}
                        </p>
                      </div>
                      <StatusBadge tone={review.reply_comment ? "ok" : "warn"}>
                        {review.reply_comment ? "Respondida" : "Sem resposta"}
                      </StatusBadge>
                    </div>
                    <p>{String(review.comment ?? "Avaliação sem comentário.")}</p>
                    {review.reply_comment ? (
                      <p className="note">
                        Resposta publicada: {String(review.reply_comment)}
                      </p>
                    ) : (
                      <>
                        <Field label="Rascunho de resposta"
                          hint="Salvar não publica; publicar exige aprovação">
                          <Textarea value={draft}
                            onChange={(e) => setDrafts({
                              ...drafts, [id]: e.target.value,
                            })} />
                        </Field>
                        <div className="actions">
                          <Button variant="secondary" loading={fb.busy}
                            disabled={!draft.trim()}
                            onClick={() => void act("/api/reviews", {
                              action: "save_draft", id, draft,
                            }, "Rascunho salvo. Nada foi publicado.")}>
                            Salvar rascunho
                          </Button>
                          <Button loading={fb.busy}
                            disabled={!data.configured || !review.reply_draft}
                            onClick={() => {
                              if (confirmTwice(
                                "Aprovar e publicar esta resposta no Google agora?")) {
                                void act("/api/reviews/reply",
                                  { id, approved: true },
                                  "Resposta aprovada e publicada no Google.");
                              }
                            }}>
                            Aprovar e publicar
                          </Button>
                        </div>
                        {!review.reply_draft && (
                          <p className="note">Salve o rascunho antes de aprovar.</p>
                        )}
                      </>
                    )}
                  </article>
                );
              })}
            </section>
          )}
        </>
      )}
    </div>
  );
}
