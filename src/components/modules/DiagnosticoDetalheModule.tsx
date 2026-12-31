"use client";
import { downloadUrl } from "./shared";
import { displayLabel } from "@/lib/domain/display-text";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  Button, ConfirmDialog, EmptyState, ErrorState, Field, LoadingState,
  Modal, PageHeader, Select, StatusBadge, Tabs, TextInput, Textarea,
  Toast, useToast,
} from "@/components/ui";
import {
  ApiError, CHANNEL_LABELS, FINDING_TYPE_LABELS, FindingTypePill,
  PRIORITY_LABELS, StatusPill, apiFetch, formatDate, jsonInit,
  scopeChannels, validateFile, type DiagnosticoAsset,
  type DiagnosticoFinding, type DiagnosticoItem,
  type DiagnosticoRecommendation, type DiagnosticoReport,
} from "./DiagnosticoShared";

interface DetailData {
  item: DiagnosticoItem;
  assets: DiagnosticoAsset[];
  findings: DiagnosticoFinding[];
  recommendations: DiagnosticoRecommendation[];
  reports: DiagnosticoReport[];
}

type TabId = "resumo" | "google" | "site" | "instagram" | "oportunidades"
  | "servicos" | "evidencias" | "interna";

const PRIORITY_ORDER: Record<string, number> = { alta: 0, media: 1, baixa: 2 };
const byPriority = (a: DiagnosticoFinding, b: DiagnosticoFinding) =>
  (PRIORITY_ORDER[a.priority ?? ""] ?? 3) - (PRIORITY_ORDER[b.priority ?? ""] ?? 3);

/**
 * Detalhe do diagnóstico em abas (§22): revisão humana dos achados,
 * PDF, proposta em rascunho e follow-up — sempre por ação explícita.
 * A aba Inteligência interna é separada do que vai ao PDF.
 */
export function DiagnosticoDetalheModule({ diagnosticoId }: { diagnosticoId: string }) {
  const router = useRouter();
  const { toast, showToast } = useToast();
  const [data, setData] = useState<DetailData | null>(null);
  const [tab, setTab] = useState<TabId>("resumo");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [followupOpen, setFollowupOpen] = useState(false);
  const [proposalOpen, setProposalOpen] = useState(false);
  // Erro da janela aberta: aparece dentro dela, sem fechar.
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [proposalId, setProposalId] = useState<string | null>(null);
  const [followupTitle, setFollowupTitle] = useState("");
  const [followupDate, setFollowupDate] = useState("");

  const fetchDetail = useCallback(async (): Promise<DetailData> => {
    const payload = await apiFetch<Partial<DetailData> & { item: DiagnosticoItem }>(
      `/api/diagnosticos/${diagnosticoId}`);
    return {
      item: payload.item,
      assets: payload.assets ?? [],
      findings: payload.findings ?? [],
      recommendations: payload.recommendations ?? [],
      reports: payload.reports ?? [],
    };
  }, [diagnosticoId]);

  const load = useCallback(async () => {
    try {
      setData(await fetchDetail());
      setError(null);
      setForbidden(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setForbidden(true);
      else setError(err instanceof Error ? err.message : "Não foi possível carregar.");
    } finally {
      setLoading(false);
    }
  }, [fetchDetail]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const detail = await fetchDetail();
        if (!cancelled) { setData(detail); setError(null); setForbidden(false); }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403) setForbidden(true);
        else setError(err instanceof Error ? err.message : "Não foi possível carregar.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [fetchDetail]);

  async function act(
    key: string,
    run: () => Promise<void>,
    success: string,
    onError: (message: string) => void = (message) => showToast(message, "error"),
  ): Promise<boolean> {
    setBusy(key);
    try {
      await run();
      await load();
      showToast(success);
      return true;
    } catch (err) {
      onError(err instanceof Error ? err.message : "Não foi possível concluir.");
      return false;
    } finally {
      setBusy(null);
    }
  }

  /** Ação de janela: erro fica na caixa e ela só fecha quando dá certo. */
  async function actInDialog(
    key: string, run: () => Promise<void>, success: string, close: () => void,
  ) {
    setDialogError(null);
    if (await act(key, run, success, setDialogError)) close();
  }

  const closeFollowup = () => { setFollowupOpen(false); setDialogError(null); };
  const discardFollowup = () => {
    closeFollowup();
    setFollowupTitle("");
    setFollowupDate("");
  };
  const closeProposal = () => { setProposalOpen(false); setDialogError(null); };
  const closeDelete = () => { setConfirmDelete(false); setDialogError(null); };

  const patchItem = (body: Record<string, unknown>) =>
    apiFetch(`/api/diagnosticos/${diagnosticoId}`, jsonInit("PATCH", body));

  async function downloadPdf(report: DiagnosticoReport) {
    setBusy(`pdf-${report.id}`);
    try {
      const payload = await apiFetch<{ signed_url?: string }>(
        `/api/diagnosticos/${diagnosticoId}/pdf?report_id=${report.id}`);
      if (payload.signed_url) {
        await downloadUrl(payload.signed_url, "diagnostico.pdf");
      } else {
        showToast("PDF ainda não disponível para baixar.", "error");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Não foi possível baixar.", "error");
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <PageHeader title="Diagnóstico Digital" />
        <LoadingState text="Carregando diagnóstico…" />
      </div>
    );
  }
  if (forbidden) {
    return (
      <div className="page">
        <PageHeader title="Diagnóstico Digital" />
        <EmptyState title="Sem permissão"
          text="Seu papel não tem acesso ao Diagnóstico Digital. Peça a liberação a um administrador." />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="page">
        <PageHeader title="Diagnóstico Digital" />
        <ErrorState text={error ?? "Registro não encontrado."}
          onRetry={() => { setLoading(true); void load(); }} />
        <Link className="btn btn-ghost" href="/diagnosticos">
          Voltar aos diagnósticos salvos
        </Link>
      </div>
    );
  }

  const { item, assets, findings, recommendations, reports } = data;
  const channels = scopeChannels(item.scope);
  const latestReport = reports[0];
  const score = item.score === null || item.score === undefined
    ? null : Number(item.score);
  const coverage = item.score_coverage === null || item.score_coverage === undefined
    ? null : Number(item.score_coverage);
  const partial = Boolean(item.partial) || (coverage !== null && coverage < 100);
  const channelFindings = (channel: string) =>
    findings.filter((finding) => finding.channel === channel);
  const opportunities = findings
    .filter((finding) => finding.finding_type === "oportunidade"
      || finding.finding_type === "ponto_atencao")
    .sort(byPriority);

  const findingActions = {
    onSave: (finding: DiagnosticoFinding, body: Record<string, unknown>) =>
      act(`finding-${finding.id}`, async () => {
        await apiFetch(`/api/diagnosticos/${diagnosticoId}/achados/${finding.id}`,
          jsonInit("PATCH", body));
      }, "Achado atualizado."),
    /** Devolve o erro para a janela de confirmação, ou null se removeu. */
    onDelete: async (finding: DiagnosticoFinding) => {
      let failure: string | null = null;
      await act(`finding-del-${finding.id}`, async () => {
        await apiFetch(`/api/diagnosticos/${diagnosticoId}/achados/${finding.id}`,
          { method: "DELETE" });
      }, "Achado removido.", (message) => { failure = message; });
      return failure;
    },
    onAdd: (body: Record<string, unknown>) =>
      act("finding-add", async () => {
        await apiFetch(`/api/diagnosticos/${diagnosticoId}/achados`,
          jsonInit("POST", body));
      }, "Achado adicionado."),
  };

  return (
    <div className="page">
      <PageHeader
        title={item.trade_name || item.company_name}
        meta={`${CHANNEL_LABELS[item.scope] ?? displayLabel(item.scope)} · atualizado em ${formatDate(item.updated_at || item.created_at)}`}
        actions={(
          <Link className="btn btn-ghost" href="/diagnosticos">
            Diagnósticos salvos
          </Link>
        )}
      />
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      {error && <ErrorState text={error} onRetry={() => void load()} />}

      <div className="actions" aria-label="Ações do diagnóstico">
        <StatusPill status={item.status} />
        <Button size="sm" loading={busy === "analisar"} disabled={busy !== null}
          onClick={() => void act("analisar", async () => {
            await apiFetch(`/api/diagnosticos/${diagnosticoId}/analisar`,
              { method: "POST" });
          }, "Análise concluída. Revise os achados antes do PDF.")}>
          {findings.length ? "Reanalisar" : "Analisar"}
        </Button>
        <Button size="sm" variant="secondary" loading={busy === "aprovar"}
          disabled={busy !== null || item.status === "aprovado"}
          onClick={() => void act("aprovar",
            async () => { await patchItem({ status: "aprovado" }); },
            "Diagnóstico aprovado para gerar o PDF.")}>
          Aprovar
        </Button>
        <Button size="sm" variant="secondary" loading={busy === "pdf"}
          disabled={busy !== null}
          onClick={() => void act("pdf", async () => {
            await apiFetch(`/api/diagnosticos/${diagnosticoId}/pdf`,
              { method: "POST" });
          }, "PDF gerado. Baixe quando quiser — nada foi enviado.")}>
          Gerar PDF
        </Button>
        {latestReport && (
          <Button size="sm" variant="ghost"
            loading={busy === `pdf-${latestReport.id}`} disabled={busy !== null}
            onClick={() => void downloadPdf(latestReport)}>
            Baixar PDF
          </Button>
        )}
        <Button size="sm" variant="ghost" disabled={busy !== null}
          onClick={() => setProposalOpen(true)}>
          Criar proposta rascunho
        </Button>
        <Button size="sm" variant="ghost" disabled={busy !== null}
          onClick={() => setFollowupOpen(true)}>
          Criar follow-up
        </Button>
        <Button size="sm" variant="ghost" loading={busy === "apresentar"}
          disabled={busy !== null || item.status === "apresentado"}
          onClick={() => void act("apresentar",
            async () => { await patchItem({ status: "apresentado" }); },
            "Apresentação registrada.")}>
          Registrar apresentação
        </Button>
      </div>
      {proposalId && (
        <p className="alert alert-ok" role="status">
          Proposta em rascunho criada, sem envio.{" "}
          <Link href="/propostas">Abrir propostas para revisar valores</Link>
        </p>
      )}
      {item.status === "em_analise" && (
        <p className="alert alert-warn" role="status">
          Análise em andamento. Atualize a página em instantes para ver os achados.
        </p>
      )}
      {item.status === "aguardando_materiais" && (
        <p className="alert alert-warn" role="status">
          Aguardando materiais: adicione links ou anexos na aba Evidências e
          depois analise.
        </p>
      )}
      {item.status === "erro" && (
        <p className="alert alert-error" role="alert">
          A última análise encontrou um erro. Confira os links e materiais e
          tente analisar de novo.
        </p>
      )}

      <Tabs label="Abas do diagnóstico" value={tab} onChange={setTab} tabs={[
        { id: "resumo", label: "Resumo" },
        { id: "google", label: "Google", count: channelFindings("google").length },
        { id: "site", label: "Site", count: channelFindings("site").length },
        { id: "instagram", label: "Instagram", count: channelFindings("instagram").length },
        { id: "oportunidades", label: "Oportunidades", count: opportunities.length },
        { id: "servicos", label: "Serviços recomendados", count: recommendations.length },
        { id: "evidencias", label: "Evidências", count: assets.length },
        { id: "interna", label: "Inteligência interna" },
      ]} />

      {tab === "resumo" && (
        <>
          <section className="card">
            <ul className="rows">
              <li className="row"><span>Empresa</span>
                <strong>{item.company_name}</strong></li>
              <li className="row"><span>Segmento / cidade</span>
                <span>{[item.segment, item.city && item.state
                  ? `${item.city}/${item.state}` : item.city]
                  .filter(Boolean).join(" · ") || "—"}</span></li>
              <li className="row"><span>Canais</span>
                <span>{CHANNEL_LABELS[item.scope] ?? displayLabel(item.scope)}</span></li>
              <li className="row"><span>Status</span>
                <StatusPill status={item.status} /></li>
              {item.google_url && (
                <li className="row"><span>Google/Maps</span>
                  <a href={item.google_url} target="_blank" rel="noreferrer">
                    Abrir perfil
                  </a></li>
              )}
              {item.website_url && (
                <li className="row"><span>Site</span>
                  <a href={item.website_url} target="_blank" rel="noreferrer">
                    {item.website_url}
                  </a></li>
              )}
              {item.instagram_url && (
                <li className="row"><span>Instagram</span>
                  <a href={item.instagram_url} target="_blank" rel="noreferrer">
                    Abrir perfil
                  </a></li>
              )}
              <li className="row"><span>Achados</span>
                <span>
                  {findings.filter((f) => f.finding_type === "ponto_forte").length} pontos fortes ·{" "}
                  {findings.filter((f) => f.finding_type === "ponto_atencao").length} de atenção ·{" "}
                  {findings.filter((f) => f.finding_type === "oportunidade").length} oportunidades
                </span></li>
            </ul>
            {findings.length === 0 && (
              <p className="note">
                Nenhum achado ainda. Use Analisar para gerar a primeira leitura
                a partir dos links e materiais.
              </p>
            )}
          </section>

          <section className="card">
            <h2 className="section-title">Score de maturidade digital</h2>
            {score !== null && item.show_score ? (
              <>
                <p className="metric-value">{Math.round(score)}<small>/100</small></p>
                <p className="note">
                  Avaliação própria da InVertex — não é nota oficial do Google
                  ou da Meta.{partial ? " Avaliação parcial: nem todos os canais "
                    + "puderam ser avaliados com os materiais fornecidos." : ""}
                  {coverage !== null ? ` Cobertura: ${Math.round(coverage)}%.` : ""}
                </p>
              </>
            ) : (
              <p className="note">
                {score === null
                  ? "Sem score: ainda não há base suficiente para pontuar sem inventar número."
                  : "Score oculto no PDF por escolha da equipe."}
              </p>
            )}
            <label className="check-inline">
              <input type="checkbox" checked={Boolean(item.show_score)}
                disabled={busy !== null}
                onChange={(event) => void act("score", async () => {
                  await patchItem({ show_score: event.target.checked });
                }, event.target.checked
                  ? "Score visível no PDF." : "Score oculto no PDF.")} />
              Mostrar score no PDF
            </label>
          </section>

          <section className="card">
            <h2 className="section-title">Relatórios gerados</h2>
            {reports.length === 0 && (
              <p className="note">
                Nenhum PDF ainda. Aprove a revisão e use Gerar PDF.
              </p>
            )}
            <ul className="rows">
              {reports.map((report) => (
                <li className="row" key={report.id}>
                  <span>
                    <strong>
                      {report.file_name || "Diagnóstico de Presença Digital"}
                      {report.version ? ` · versão ${report.version}` : ""}
                    </strong>
                    <br /><small>{formatDate(report.created_at)}</small>
                  </span>
                  <Button size="sm" variant="ghost"
                    loading={busy === `pdf-${report.id}`} disabled={busy !== null}
                    onClick={() => void downloadPdf(report)}>
                    Baixar
                  </Button>
                </li>
              ))}
            </ul>
            <p className="note">
              O PDF nunca é enviado automaticamente: baixar e enviar é sempre
              uma ação sua.
            </p>
          </section>

          <section className="card">
            <h2 className="section-title">Organizar</h2>
            <div className="actions">
              {item.status !== "arquivado" && (
                <Button size="sm" variant="ghost" loading={busy === "arquivar"}
                  disabled={busy !== null}
                  onClick={() => void act("arquivar",
                    async () => { await patchItem({ status: "arquivado" }); },
                    "Diagnóstico arquivado.")}>
                  Arquivar
                </Button>
              )}
              <Button size="sm" variant="danger" disabled={busy !== null}
                onClick={() => setConfirmDelete(true)}>
                Excluir diagnóstico
              </Button>
            </div>
          </section>
        </>
      )}

      {(tab === "google" || tab === "site" || tab === "instagram") && (
        <ChannelTab
          channel={tab}
          inScope={channels.includes(tab)}
          findings={channelFindings(tab)}
          busy={busy}
          {...findingActions}
        />
      )}

      {tab === "oportunidades" && (
        <section className="card">
          <h2 className="section-title">Oportunidades e pontos de atenção</h2>
          {opportunities.length === 0 && (
            <EmptyState title="Nenhuma oportunidade registrada"
              text="Analise os canais ou adicione um achado manual abaixo." />
          )}
          {opportunities.map((finding) => (
            <FindingCard key={finding.id} finding={finding} busy={busy}
              onSave={findingActions.onSave} onDelete={findingActions.onDelete} />
          ))}
          <AddFindingForm defaultChannel="integrado"
            defaultType="oportunidade" busy={busy} onAdd={findingActions.onAdd} />
        </section>
      )}

      {tab === "servicos" && (
        <section className="card">
          <h2 className="section-title">Serviços recomendados</h2>
          {recommendations.length === 0 && (
            <EmptyState title="Nenhum serviço recomendado ainda"
              text="As recomendações nascem dos achados da análise, cruzados com o catálogo da InVertex." />
          )}
          <ul className="rows">
            {recommendations.map((recommendation, index) => (
              <li className="row row-stack" key={recommendation.id ?? index}>
                <span>
                  <strong>
                    {recommendation.title || recommendation.name
                      || recommendation.service_key || "Serviço"}
                  </strong>
                  {recommendation.priority && (
                    <> <StatusBadge tone="info">
                      Prioridade {PRIORITY_LABELS[recommendation.priority]
                        ?? displayLabel(recommendation.priority)}
                    </StatusBadge></>
                  )}
                </span>
                {(recommendation.reason || recommendation.description) && (
                  <span className="note">
                    {recommendation.reason || recommendation.description}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="note">
            Preço nunca é inventado aqui: valores entram na proposta em
            rascunho, revisados por você.
          </p>
        </section>
      )}

      {tab === "evidencias" && (
        <EvidenceTab
          diagnosticoId={diagnosticoId}
          assets={assets}
          busy={busy}
          onChanged={load}
          showToast={showToast}
          setBusy={setBusy}
        />
      )}

      {tab === "interna" && (
        <InternalTab
          item={item}
          findings={findings}
          busy={busy}
          onSave={(body) => act("interna",
            async () => { await patchItem(body); },
            "Inteligência interna salva.")}
        />
      )}

      <ConfirmDialog
        open={confirmDelete}
        title="Excluir diagnóstico"
        text={`Excluir o diagnóstico de ${item.company_name}? Achados, anexos e relatórios vinculados também saem. Essa ação não tem volta.`}
        confirmLabel="Excluir"
        danger
        loading={busy === "excluir"}
        error={dialogError}
        onCancel={closeDelete}
        onConfirm={() => void actInDialog("excluir", async () => {
          await apiFetch(`/api/diagnosticos/${diagnosticoId}`,
            { method: "DELETE" });
          router.push("/diagnosticos");
        }, "Diagnóstico excluído.", closeDelete)}
      />

      <Modal open={followupOpen} title="Criar follow-up"
        onClose={closeFollowup} error={dialogError} busy={busy === "followup"}
        footer={(
          <>
            <Button variant="ghost" disabled={busy === "followup"}
              onClick={discardFollowup}>
              Cancelar
            </Button>
            <Button loading={busy === "followup"} disabled={busy !== null}
              onClick={() => void actInDialog("followup", async () => {
                await apiFetch(`/api/diagnosticos/${diagnosticoId}/followup`,
                  jsonInit("POST", {
                    title: followupTitle.trim() || undefined,
                    due_at: followupDate
                      ? new Date(`${followupDate}T12:00:00`).toISOString()
                      : undefined,
                  }));
              }, "Follow-up criado nas tarefas.", discardFollowup)}>
              Criar tarefa
            </Button>
          </>
        )}>
        <Field label="Título">
          <TextInput value={followupTitle} disabled={busy === "followup"}
            placeholder={`Retomar diagnóstico — ${item.company_name}`}
            onChange={(event) => setFollowupTitle(event.target.value)} />
        </Field>
        <Field label="Data">
          <TextInput type="date" value={followupDate}
            disabled={busy === "followup"}
            onChange={(event) => setFollowupDate(event.target.value)} />
        </Field>
        <p className="note">Nenhuma mensagem é enviada ao cliente.</p>
      </Modal>

      <Modal open={proposalOpen} title="Criar proposta rascunho"
        onClose={closeProposal} error={dialogError} busy={busy === "proposta"}
        footer={(
          <>
            <Button variant="ghost" disabled={busy === "proposta"}
              onClick={closeProposal}>
              Cancelar
            </Button>
            <Button loading={busy === "proposta"} disabled={busy !== null}
              onClick={() => void actInDialog("proposta", async () => {
                const payload = await apiFetch<{ proposal?: { id?: string } }>(
                  `/api/diagnosticos/${diagnosticoId}/proposta`,
                  { method: "POST" });
                setProposalId(payload.proposal?.id ?? "criada");
              }, "Proposta em rascunho criada, sem envio.", closeProposal)}>
              Criar rascunho
            </Button>
          </>
        )}>
        <p className="note">
          A proposta nasce em rascunho, vinculada a este diagnóstico, com os
          serviços recomendados. Valores e condições você revisa antes de
          qualquer envio — nada sai automaticamente.
        </p>
      </Modal>
    </div>
  );
}

function ChannelTab({
  channel, inScope, findings, busy, onSave, onDelete, onAdd,
}: {
  channel: "google" | "site" | "instagram";
  inScope: boolean;
  findings: DiagnosticoFinding[];
  busy: string | null;
  onSave: (finding: DiagnosticoFinding, body: Record<string, unknown>) => Promise<boolean>;
  onDelete: (finding: DiagnosticoFinding) => Promise<string | null>;
  onAdd: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const evaluated = findings.some(
    (finding) => finding.finding_type !== "nao_avaliado");
  return (
    <section className="card">
      <h2 className="section-title">{CHANNEL_LABELS[channel]}</h2>
      {!inScope && findings.length === 0 && (
        <p className="note">Canal fora do escopo desta análise.</p>
      )}
      {inScope && !evaluated && (
        <p className="alert alert-warn" role="status">
          Não foi possível avaliar com os materiais fornecidos. Adicione o
          link ou prints deste canal na aba Evidências e reanalise.
        </p>
      )}
      {[...findings].sort(byPriority).map((finding) => (
        <FindingCard key={finding.id} finding={finding} busy={busy}
          onSave={onSave} onDelete={onDelete} />
      ))}
      <AddFindingForm defaultChannel={channel} defaultType="oportunidade"
        busy={busy} onAdd={onAdd} />
    </section>
  );
}

function FindingCard({
  finding, busy, onSave, onDelete,
}: {
  finding: DiagnosticoFinding;
  busy: string | null;
  onSave: (finding: DiagnosticoFinding, body: Record<string, unknown>) => Promise<boolean>;
  onDelete: (finding: DiagnosticoFinding) => Promise<string | null>;
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [title, setTitle] = useState(finding.title);
  const [description, setDescription] = useState(finding.description ?? "");
  const [type, setType] = useState(finding.finding_type);
  const [priority, setPriority] = useState(finding.priority ?? "");
  const [visible, setVisible] = useState(finding.client_visible !== false);
  const [validate, setValidate] = useState(Boolean(finding.needs_validation));

  function startEdit() {
    setTitle(finding.title);
    setDescription(finding.description ?? "");
    setType(finding.finding_type);
    setPriority(finding.priority ?? "");
    setVisible(finding.client_visible !== false);
    setValidate(Boolean(finding.needs_validation));
    setEditing(true);
  }

  if (editing) {
    return (
      <div className="card" style={{ margin: "12px 0" }}>
        <Field label="Título">
          <TextInput value={title}
            onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field label="Descrição">
          <Textarea value={description}
            onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <div className="form-grid">
          <Field label="Tipo">
            <Select value={type}
              onChange={(event) => setType(event.target.value)}>
              {Object.entries(FINDING_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Prioridade">
            <Select value={priority}
              onChange={(event) => setPriority(event.target.value)}>
              <option value="">Sem prioridade</option>
              {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="actions">
          <label className="check-inline">
            <input type="checkbox" checked={visible}
              onChange={(event) => setVisible(event.target.checked)} />
            Visível no PDF
          </label>
          <label className="check-inline">
            <input type="checkbox" checked={validate}
              onChange={(event) => setValidate(event.target.checked)} />
            Precisa validar
          </label>
        </div>
        <div className="actions">
          <Button size="sm" loading={busy === `finding-${finding.id}`}
            disabled={busy !== null || !title.trim()}
            onClick={() => void onSave(finding, {
              title: title.trim(),
              description: description.trim() || null,
              finding_type: type,
              priority: priority || null,
              client_visible: visible,
              needs_validation: validate,
            }).then((saved) => { if (saved) setEditing(false); })}>
            Salvar achado
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancelar
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="row row-stack">
      <span className="actions" style={{ margin: 0 }}>
        <FindingTypePill type={finding.finding_type} />
        {finding.priority && (
          <StatusBadge tone={finding.priority === "alta" ? "danger" : "neutral"}>
            Prioridade {PRIORITY_LABELS[finding.priority] ?? displayLabel(finding.priority)}
          </StatusBadge>
        )}
        {finding.needs_validation && (
          <StatusBadge tone="warn">Precisa validar</StatusBadge>
        )}
        {finding.client_visible === false && (
          <StatusBadge tone="neutral">Fora do PDF</StatusBadge>
        )}
        <small>{CHANNEL_LABELS[finding.channel] ?? displayLabel(finding.channel)}</small>
      </span>
      <strong>{finding.title}</strong>
      {finding.description && <span className="note">{finding.description}</span>}
      {finding.evidence_reference && (
        <small>Evidência: {finding.evidence_reference}</small>
      )}
      {finding.confidence !== null && finding.confidence !== undefined && (
        <small>Confiança da análise: {String(finding.confidence)}</small>
      )}
      <span className="actions" style={{ margin: 0 }}>
        <Button size="sm" variant="ghost" disabled={busy !== null}
          onClick={startEdit}>
          Editar
        </Button>
        <Button size="sm" variant="danger" disabled={busy !== null}
          onClick={() => setConfirming(true)}>
          Remover
        </Button>
      </span>
      <ConfirmDialog
        open={confirming}
        title="Remover achado"
        text={`Remover "${finding.title}" deste diagnóstico?`}
        confirmLabel="Remover"
        danger
        loading={busy === `finding-del-${finding.id}`}
        error={removeError}
        onCancel={() => { setConfirming(false); setRemoveError(null); }}
        onConfirm={() => {
          setRemoveError(null);
          void onDelete(finding).then((failure) => {
            setRemoveError(failure);
            if (!failure) setConfirming(false);
          });
        }}
      />
    </div>
  );
}

function AddFindingForm({
  defaultChannel, defaultType, busy, onAdd,
}: {
  defaultChannel: string;
  defaultType: string;
  busy: string | null;
  onAdd: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [channel, setChannel] = useState(defaultChannel);
  const [type, setType] = useState(defaultType);
  const [priority, setPriority] = useState("media");
  const [visible, setVisible] = useState(true);
  const [validate, setValidate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <div className="actions">
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          Adicionar achado manual
        </Button>
      </div>
    );
  }
  return (
    <Modal open title="Adicionar achado manual" onClose={() => setOpen(false)} error={error}
      busy={busy === "finding-add"}
      footer={<>
        <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
        <Button loading={busy === "finding-add"}
          disabled={busy !== null || !title.trim()}
          onClick={() => void onAdd({
            channel,
            finding_type: type,
            title: title.trim(),
            description: description.trim() || undefined,
            priority,
            client_visible: visible,
            needs_validation: validate,
          }).then((saved) => {
            if (!saved) { setError("Não salvou. Confira e tente de novo."); return; }
            setTitle(""); setDescription(""); setOpen(false);
          })}>
          Adicionar achado
        </Button>
      </>}>
      <Field label="Título do achado *">
        <TextInput value={title}
          onChange={(event) => setTitle(event.target.value)} />
      </Field>
      <Field label="Descrição">
        <Textarea value={description}
          onChange={(event) => setDescription(event.target.value)} />
      </Field>
      <div className="form-grid">
        <Field label="Canal">
          <Select value={channel}
            onChange={(event) => setChannel(event.target.value)}>
            <option value="google">Google</option>
            <option value="site">Site</option>
            <option value="instagram">Instagram</option>
            <option value="integrado">Integrado</option>
          </Select>
        </Field>
        <Field label="Tipo">
          <Select value={type}
            onChange={(event) => setType(event.target.value)}>
            {Object.entries(FINDING_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Prioridade">
          <Select value={priority}
            onChange={(event) => setPriority(event.target.value)}>
            {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="actions">
        <label className="check-inline">
          <input type="checkbox" checked={visible}
            onChange={(event) => setVisible(event.target.checked)} />
          Visível no PDF
        </label>
        <label className="check-inline">
          <input type="checkbox" checked={validate}
            onChange={(event) => setValidate(event.target.checked)} />
          Precisa validar
        </label>
      </div>
    </Modal>
  );
}

function EvidenceTab({
  diagnosticoId, assets, busy, onChanged, showToast, setBusy,
}: {
  diagnosticoId: string;
  assets: DiagnosticoAsset[];
  busy: string | null;
  onChanged: () => Promise<void>;
  showToast: (message: string, tone?: "ok" | "error") => void;
  setBusy: (value: string | null) => void;
}) {
  const [channel, setChannel] = useState("geral");
  const [description, setDescription] = useState("");
  const [confirming, setConfirming] = useState<DiagnosticoAsset | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy("upload");
    const failures: string[] = [];
    for (const file of Array.from(list)) {
      const problem = validateFile(file);
      if (problem) { failures.push(problem); continue; }
      const data = new FormData();
      data.append("file", file);
      data.append("channel", channel);
      if (description.trim()) data.append("description", description.trim());
      try {
        await apiFetch(`/api/diagnosticos/${diagnosticoId}/anexos`,
          { method: "POST", body: data });
      } catch (err) {
        failures.push(err instanceof Error ? err.message : file.name);
      }
    }
    setBusy(null);
    setDescription("");
    await onChanged();
    if (failures.length) showToast(failures.join(" "), "error");
    else showToast("Anexos enviados.");
  }

  async function remove(asset: DiagnosticoAsset) {
    setBusy(`asset-${asset.id}`);
    setRemoveError(null);
    try {
      await apiFetch(
        `/api/diagnosticos/${diagnosticoId}/anexos?asset_id=${asset.id}`,
        { method: "DELETE" });
      await onChanged();
      showToast("Anexo removido.");
      setConfirming(null);
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : "Não foi possível remover.");
    } finally {
      setBusy(null);
    }
  }

  const isImage = (asset: DiagnosticoAsset) =>
    (asset.mime_type ?? asset.content_type ?? "").startsWith("image/")
    || /\.(png|jpe?g|webp)$/i.test(asset.file_name ?? asset.name ?? "");

  return (
    <section className="card">
      <h2 className="section-title">Evidências e materiais</h2>
      <p className="note">
        Prints e documentos privados da equipe. PNG, JPG, WebP ou PDF, até
        15 MB cada.
      </p>
      <div className="form-grid">
        <Field label="Canal do anexo">
          <Select value={channel}
            onChange={(event) => setChannel(event.target.value)}>
            <option value="geral">Geral</option>
            <option value="google">Google</option>
            <option value="site">Site</option>
            <option value="instagram">Instagram</option>
          </Select>
        </Field>
        <Field label="Descrição">
          <TextInput value={description}
            placeholder="Ex.: perfil no Maps, tela inicial"
            onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field label="Enviar arquivos">
          <TextInput type="file" multiple
            accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
            disabled={busy !== null}
            onChange={(event) => {
              void upload(event.target.files);
              event.target.value = "";
            }} />
        </Field>
      </div>
      {busy === "upload" && <LoadingState text="Enviando anexo…" />}
      {assets.length === 0 && busy !== "upload" && (
        <EmptyState title="Nenhuma evidência ainda"
          text="Anexe prints do Google, do site ou do Instagram para a análise ter base." />
      )}
      <ul className="rows">
        {assets.map((asset) => (
          <li className="row" key={asset.id}>
            <span style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
              {asset.signed_url && isImage(asset) && (
                // URL assinada temporária do anexo privado.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={asset.signed_url} alt=""
                  style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 10 }} />
              )}
              <span>
                <strong>{asset.file_name || asset.name || "Anexo"}</strong>
                <br />
                <small>
                  {CHANNEL_LABELS[asset.channel ?? "geral"] ?? asset.channel}
                  {asset.description ? ` · ${asset.description}` : ""}
                  {asset.created_at ? ` · ${formatDate(asset.created_at)}` : ""}
                  {asset.uploaded_by_name ? ` · ${asset.uploaded_by_name}` : ""}
                </small>
              </span>
            </span>
            <span className="actions">
              {asset.signed_url && (
                <a className="btn btn-ghost btn-sm" href={asset.signed_url}
                  target="_blank" rel="noreferrer">
                  Abrir
                </a>
              )}
              <Button size="sm" variant="danger" disabled={busy !== null}
                loading={busy === `asset-${asset.id}`}
                onClick={() => setConfirming(asset)}>
                Remover
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={confirming !== null}
        title="Remover anexo"
        text={`Remover "${confirming?.file_name || confirming?.name || "anexo"}" das evidências?`}
        confirmLabel="Remover"
        danger
        loading={busy !== null}
        error={removeError}
        onCancel={() => { setConfirming(null); setRemoveError(null); }}
        onConfirm={() => { if (confirming) void remove(confirming); }}
      />
    </section>
  );
}

function InternalTab({
  item, findings, busy, onSave,
}: {
  item: DiagnosticoItem;
  findings: DiagnosticoFinding[];
  busy: string | null;
  onSave: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const [notes, setNotes] = useState(item.internal_notes ?? "");
  const [questions, setQuestions] = useState(item.internal_questions ?? "");
  const [nextAction, setNextAction] = useState(item.next_action ?? "");
  const hidden = findings.filter((finding) => finding.client_visible === false);
  const toValidate = findings.filter((finding) => finding.needs_validation);

  return (
    <section className="card">
      <h2 className="section-title">Inteligência interna</h2>
      <p className="alert alert-warn" role="status">
        Área só da equipe: notas, perguntas e próxima ação daqui nunca entram
        no PDF do cliente.
      </p>
      <Field label="Notas internas">
        <Textarea value={notes}
          onChange={(event) => setNotes(event.target.value)} />
      </Field>
      <Field label="Perguntas para a reunião">
        <Textarea value={questions}
          onChange={(event) => setQuestions(event.target.value)} />
      </Field>
      <Field label="Próxima ação">
        <TextInput value={nextAction}
          placeholder="Ex.: apresentar o PDF e propor otimização do perfil"
          onChange={(event) => setNextAction(event.target.value)} />
      </Field>
      <div className="actions">
        <Button size="sm" loading={busy === "interna"} disabled={busy !== null}
          onClick={() => void onSave({
            internal_notes: notes.trim() || null,
            internal_questions: questions.trim() || null,
            next_action: nextAction.trim() || null,
          })}>
          Salvar inteligência interna
        </Button>
      </div>
      <ul className="rows">
        <li className="row"><span>Achados fora do PDF</span>
          <strong>{hidden.length}</strong></li>
        <li className="row"><span>Achados que precisam validar</span>
          <strong>{toValidate.length}</strong></li>
        <li className="row"><span>Objetivo comercial</span>
          <span>{item.commercial_goal || "—"}</span></li>
        <li className="row"><span>Serviços conhecidos</span>
          <span>{item.known_services || "—"}</span></li>
      </ul>
      {toValidate.length > 0 && (
        <>
          <h3>Validar antes de apresentar</h3>
          <ul className="scope-list">
            {toValidate.map((finding) => (
              <li key={finding.id}>{finding.title}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
