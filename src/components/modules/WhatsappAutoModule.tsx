"use client";
import { useEffect, useMemo, useState } from "react";
import {
  createWhatsappAutoData, EMPTY_WHATSAPP_AUTO,
  type WhatsappConversationRow,
} from "@/lib/data/whatsappAuto";
import {
  WHATSAPP_HOUSE_RULES, WHATSAPP_SESSION_LABELS, WHATSAPP_STAGE_LABELS,
  WHATSAPP_TAG_LABELS, temperatureLabel, whatsappPanelCounts,
  whatsappQrValido, whatsappReplyMode, whatsappSessionExpired,
  type WhatsappSettings, type WhatsappTag,
} from "@/lib/domain/whatsapp-auto";
import { qrSvg } from "@/lib/domain/qr-code";
import {
  Button, EmptyState, Field, Modal, SearchInput, StatCard, StatusBadge,
  Tabs, TextInput, Textarea,
} from "@/components/ui";
import { ModuleState, useModuleLoad } from "./shared";

type Tab = "conversas" | "aprovacoes" | "audios" | "configuracoes" | "teste";

const todayKey = () => new Date().toLocaleDateString("en-CA", {
  timeZone: "America/Sao_Paulo",
});

/**
 * Aba WhatsApp Auto. Painel, conversas, fila de aprovação do piloto,
 * banco de áudios e configurações reais por dono. O QR de conexão vem
 * do worker pela API ponte e aparece aqui para escanear; a tela
 * atualiza sozinha a cada poucos segundos. Nada é conectado de
 * mentira e nenhuma mensagem sai sem aprovação no piloto.
 */
export function WhatsappAutoModule() {
  const db = useMemo(() => createWhatsappAutoData(), []);
  const state = useModuleLoad(async () => {
    const result = await db.load();
    return {
      data: result.data, configured: result.configured,
      error: result.error,
    };
  }, EMPTY_WHATSAPP_AUTO);

  const [tab, setTab] = useState<Tab>("conversas");
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState<WhatsappTag | "todas">("todas");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [audioModal, setAudioModal] = useState(false);
  const [audioForm, setAudioForm] = useState(
    { title: "", context: "", fileUrl: "" });
  const [audioError, setAudioError] = useState<string | null>(null);
  const [settingsForm, setSettingsForm] =
    useState<WhatsappSettings | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [simInput, setSimInput] = useState("");
  const [simLog, setSimLog] = useState<{ from: string; text: string }[]>([]);

  const data = state.data;
  const settings = settingsForm ?? data.settings;
  const counts = whatsappPanelCounts(data.conversations.map((c) => ({
    stage: c.stage, temperature: c.temperature, tags: c.tags,
    humanTakeover: c.human_takeover, resolved: c.resolved,
    waitingOwner: c.waiting_owner, waitingClient: c.waiting_client,
    closedToday: Boolean(c.closed_at
      && c.closed_at.slice(0, 10) === todayKey()),
  })));
  const suggestions = data.messages.filter((m) => m.status === "sugerida");
  const visible = data.conversations.filter((c) => {
    if (tagFilter !== "todas" && !c.tags.includes(tagFilter)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [c.contact_name, c.company_name, c.contact_phone, c.city]
      .some((v) => v?.toLowerCase().includes(q));
  });
  const selected = data.conversations.find((c) => c.id === selectedId)
    ?? visible[0] ?? null;
  const selectedMessages = selected
    ? data.messages.filter((m) => m.conversation_id === selected.id)
    : [];
  const sessionStatus = data.session?.status ?? "aguardando_conexao";
  const expired = whatsappSessionExpired(
    data.session?.expires_at ?? null, new Date().toISOString());
  const qrValido = sessionStatus !== "conectado" && whatsappQrValido(
    data.session?.qr_code ?? null, data.session?.qr_expires_at ?? null,
    new Date().toISOString());
  const qrCode = qrValido ? data.session?.qr_code ?? null : null;
  const qrMarkup = useMemo(() => {
    if (!qrCode) return "";
    try {
      return qrSvg(qrCode, "QR Code para conectar o WhatsApp");
    } catch { return ""; }
  }, [qrCode]);
  const expiresLabel = data.session?.expires_at
    ? new Date(data.session.expires_at).toLocaleDateString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    }) : null;

  // Atualiza sozinha: QR novo, conexão e mensagem recebida aparecem
  // sem recarregar a página. Pausa com a aba do navegador escondida.
  const { setData } = state;
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      void db.load().then((result) => {
        if (!result.error) setData(result.data);
      }).catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, [db, setData]);

  async function run(key: string, action: () => Promise<{ error?: string }>,
    okMessage: string) {
    setBusy(key); setActionError(null); setNotice(null);
    const result = await action();
    setBusy(null);
    if (result.error) setActionError(result.error);
    else { setNotice(okMessage); state.reload(); }
  }

  async function submitAudio() {
    setBusy("audio"); setAudioError(null);
    const result = await db.addAudio(audioForm);
    setBusy(null);
    if (result.error) { setAudioError(result.error); return; }
    setAudioModal(false);
    setAudioForm({ title: "", context: "", fileUrl: "" });
    setNotice("Áudio cadastrado no banco.");
    state.reload();
  }

  function simulate() {
    const text = simInput.trim();
    if (!text) return;
    const mode = whatsappReplyMode({
      settings, humanTakeover: false, resolved: false, stage: "novo",
    });
    const reply = mode === "pausado"
      ? "Pausado: emergência ligada, nenhuma resposta sairia."
      : "Entendi. Para te passar o caminho certo: qual é o nome do "
        + "seu comércio e em qual cidade você está?";
    setSimLog((log) => [...log,
      { from: "Cliente (simulado)", text },
      { from: mode === "sugerir"
        ? "Resposta sugerida (aguardaria sua aprovação)"
        : "Resposta automática (simulada)", text: reply }]);
    setSimInput("");
  }

  const conversationName = (c: WhatsappConversationRow) =>
    c.company_name || c.contact_name || c.contact_phone;

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Funcionário de WhatsApp</p>
        <h1>WhatsApp Auto</h1>
        <p className="lead">
          Atendimento e fechamento no seu número, 24h, com a sua cara.
          Cada sócio vê só as próprias conversas. No piloto, cada
          resposta espera a sua aprovação antes de sair.
        </p>
      </header>

      <ModuleState {...state} />
      {actionError && (
        <p className="alert alert-error" role="alert">{actionError}</p>
      )}
      {notice && <p className="alert" role="status">{notice}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
          <section className="card compact-card">
            <div className="paylink-head">
              <h2>
                {expired ? "Conexão vencida"
                  : WHATSAPP_SESSION_LABELS[sessionStatus]}
              </h2>
              <StatusBadge tone={sessionStatus === "conectado" && !expired
                ? "ok" : "warn"}>
                {data.session?.phone ?? "Nenhum número conectado"}
              </StatusBadge>
            </div>
            <p className="note">
              {sessionStatus === "conectado" && !expired
                ? `Número conectado${expiresLabel
                  ? `. Reconexão em 90 dias, até ${expiresLabel}` : ""}. `
                  + "Mensagem que chegar aparece aqui sozinha."
                : qrValido
                  ? "Escaneie com o celular: WhatsApp, Configurações, "
                    + "Aparelhos conectados, Conectar aparelho. Se o QR "
                    + "vencer, um novo aparece aqui sozinho."
                  : "Toque em Conectar WhatsApp e aguarde o QR aparecer "
                    + "aqui. Nada é enviado sem a sua aprovação no piloto."}
            </p>
            {qrValido && qrMarkup && (
              <div
                style={{
                  width: 264, maxWidth: "80vw", margin: "12px auto",
                  background: "#ffffff", padding: 12, borderRadius: 16,
                  border: "1px solid var(--border, #d7dee8)",
                }}
                dangerouslySetInnerHTML={{ __html: qrMarkup }} />
            )}
            <div className="paylink-filters">
              <Button loading={busy === "conectar"}
                onClick={() => void run("conectar",
                  () => db.requestConnection(),
                  "Pedido registrado. Aguardando o QR Code.")}>
                Conectar WhatsApp
              </Button>
              <Button variant={settings.emergencyPaused
                ? "primary" : "danger"} loading={busy === "emergencia"}
                onClick={() => void run("emergencia", () => db.saveSettings({
                  ...settings,
                  emergencyPaused: !settings.emergencyPaused,
                }), settings.emergencyPaused
                  ? "Atendimento liberado." : "Tudo pausado.")}>
                {settings.emergencyPaused
                  ? "Liberar atendimento" : "Pausar tudo (emergência)"}
              </Button>
            </div>
          </section>

          <div className="grid stats-grid">
            <StatCard label="Conversas ativas" value={counts.active} />
            <StatCard label="Aguardando você" value={counts.waitingOwner} />
            <StatCard label="Aguardando cliente"
              value={counts.waitingClient} />
            <StatCard label="Vendas do dia" value={counts.salesToday} />
          </div>

          <Tabs label="Seções do WhatsApp Auto" value={tab}
            onChange={setTab} tabs={[
              { id: "conversas", label: "Conversas",
                count: data.conversations.length },
              { id: "aprovacoes", label: "Aprovações do piloto",
                count: suggestions.length },
              { id: "audios", label: "Banco de áudios",
                count: data.audios.length },
              { id: "configuracoes", label: "Configurações" },
              { id: "teste", label: "Teste simulado" },
            ]} />

          {tab === "conversas" && (
            <section className="card">
              <div className="paylink-filters">
                <SearchInput label="Buscar conversa" value={search}
                  placeholder="Buscar por nome, comércio, telefone ou cidade"
                  onChange={(e) => setSearch(e.target.value)} />
                <Button variant={tagFilter === "todas"
                  ? "secondary" : "ghost"} size="sm"
                  onClick={() => setTagFilter("todas")}>Todas</Button>
                {(Object.keys(WHATSAPP_TAG_LABELS) as WhatsappTag[])
                  .map((tag) => (
                    <Button key={tag} size="sm"
                      variant={tagFilter === tag ? "secondary" : "ghost"}
                      onClick={() => setTagFilter(tag)}>
                      {WHATSAPP_TAG_LABELS[tag]}
                    </Button>
                  ))}
              </div>
              {visible.length === 0 ? (
                <EmptyState title="Nenhuma conversa ainda"
                  text="Quando um cliente chamar no seu número conectado, a conversa aparece aqui com resumo, temperatura e próximo passo." />
              ) : (
                <div className="grid">
                  <div>
                    {visible.map((c) => (
                      <p key={c.id}>
                        <Button variant={selected?.id === c.id
                          ? "secondary" : "ghost"}
                          onClick={() => setSelectedId(c.id)}>
                          {conversationName(c)} · {c.temperature}/10{" "}
                          {temperatureLabel(c.temperature)} ·{" "}
                          {WHATSAPP_STAGE_LABELS[c.stage]}
                        </Button>
                      </p>
                    ))}
                  </div>
                  {selected && (
                    <div>
                      <h2>{conversationName(selected)}</h2>
                      <p className="note">
                        {selected.contact_phone}
                        {selected.city ? ` · ${selected.city}` : ""}
                        {" · "}{WHATSAPP_STAGE_LABELS[selected.stage]}
                        {selected.tags.length > 0
                          ? ` · ${selected.tags
                            .map((t) => WHATSAPP_TAG_LABELS[t]).join(", ")}`
                          : ""}
                      </p>
                      <p><strong>Dor:</strong>{" "}
                        {selected.summary_pain ?? "Ainda não registrada"}</p>
                      <p><strong>Orçamento:</strong>{" "}
                        {selected.summary_budget ?? "Ainda não registrado"}</p>
                      <p><strong>Objeção:</strong>{" "}
                        {selected.summary_objection ?? "Nenhuma registrada"}</p>
                      <p><strong>Próximo passo:</strong>{" "}
                        {selected.summary_next_step ?? "A definir"}</p>
                      <div className="paylink-filters">
                        <Button variant="secondary"
                          loading={busy === "assumir"}
                          onClick={() => void run("assumir",
                            () => db.updateConversation(selected.id, {
                              human_takeover: !selected.human_takeover,
                            }), selected.human_takeover
                              ? "Conversa devolvida ao atendimento automático."
                              : "Você assumiu a conversa.")}>
                          {selected.human_takeover
                            ? "Devolver ao automático" : "Assumir conversa"}
                        </Button>
                        <Button variant="ghost" loading={busy === "resolver"}
                          onClick={() => void run("resolver",
                            () => db.updateConversation(selected.id, {
                              resolved: !selected.resolved,
                            }), selected.resolved
                              ? "Conversa reaberta." : "Conversa resolvida.")}>
                          {selected.resolved ? "Reabrir" : "Marcar resolvida"}
                        </Button>
                      </div>
                      {selectedMessages.length === 0 ? (
                        <p className="note">Sem mensagens registradas.</p>
                      ) : selectedMessages.map((m) => (
                        <p key={m.id}>
                          <strong>
                            {m.sender === "cliente" ? "Cliente"
                              : m.sender === "ia" ? "Atendimento" : "Você"}
                            {m.status === "sugerida"
                              ? " (aguardando aprovação)" : ""}:
                          </strong>{" "}
                          {m.body ?? m.transcription ?? `[${m.kind}]`}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {tab === "aprovacoes" && (
            <section className="card">
              <h2>Fila de aprovação do piloto</h2>
              <p className="note">
                Resposta sugerida só sai depois que você aprovar.
                Edite antes de aprovar se o tom não estiver do seu jeito.
              </p>
              {suggestions.length === 0 ? (
                <EmptyState title="Nada aguardando aprovação"
                  text="Quando houver resposta sugerida, ela aparece aqui para aprovar, editar ou recusar." />
              ) : suggestions.map((m) => {
                const conv = data.conversations
                  .find((c) => c.id === m.conversation_id);
                return (
                  <div key={m.id} className="card compact-card">
                    <h3>{conv ? conversationName(conv) : "Conversa"}</h3>
                    <Field label="Resposta sugerida">
                      <Textarea rows={3}
                        value={edits[m.id] ?? m.body ?? ""}
                        onChange={(e) => setEdits(
                          { ...edits, [m.id]: e.target.value })} />
                    </Field>
                    <div className="paylink-filters">
                      <Button loading={busy === `ok-${m.id}`}
                        onClick={() => void run(`ok-${m.id}`,
                          () => db.decideSuggestion(m.id,
                            m.conversation_id, "aprovada",
                            edits[m.id] ?? m.body ?? ""),
                          "Resposta aprovada.")}>
                        Aprovar e enviar
                      </Button>
                      <Button variant="danger" loading={busy === `no-${m.id}`}
                        onClick={() => void run(`no-${m.id}`,
                          () => db.decideSuggestion(m.id,
                            m.conversation_id, "recusada"),
                          "Resposta recusada.")}>
                        Recusar
                      </Button>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {tab === "audios" && (
            <section className="card">
              <div className="paylink-head">
                <h2>Banco de áudios</h2>
                <Button onClick={() => setAudioModal(true)}>
                  Adicionar áudio
                </Button>
              </div>
              <p className="note">
                Áudios seus explicando site, preço, prazo e garantia.
                Só são enviados quando o contexto encaixa, esperando o
                tempo de gravação.
              </p>
              {data.audios.length === 0 ? (
                <EmptyState title="Nenhum áudio cadastrado"
                  text="Cadastre o primeiro áudio com título e o contexto em que ele deve ser usado." />
              ) : data.audios.map((a) => (
                <p key={a.id}><strong>{a.title}</strong>
                  {a.context ? ` — ${a.context}` : ""}</p>
              ))}
            </section>
          )}

          {tab === "configuracoes" && (
            <section className="card">
              <h2>Configurações do seu atendimento</h2>
              <div className="form-grid">
                <Field label="Piloto: aprovar cada resposta antes de enviar">
                  <select value={settings.pilotApproval ? "sim" : "nao"}
                    onChange={(e) => setSettingsForm({
                      ...settings, pilotApproval: e.target.value === "sim",
                    })}>
                    <option value="sim">Ligado (recomendado no começo)</option>
                    <option value="nao">Desligado (automático)</option>
                  </select>
                </Field>
                <Field label="Atraso para responder (segundos)">
                  <TextInput type="number" min={0} max={3600}
                    value={settings.delaySeconds}
                    onChange={(e) => setSettingsForm({
                      ...settings, delaySeconds: Number(e.target.value),
                    })} />
                </Field>
                <Field label="Limite de mensagens por hora">
                  <TextInput type="number" min={1} max={1000}
                    value={settings.hourlyLimit}
                    onChange={(e) => setSettingsForm({
                      ...settings, hourlyLimit: Number(e.target.value),
                    })} />
                </Field>
                <Field label="Teto mensal da IA (R$, vazio = sem teto)">
                  <TextInput type="number" min={0} step="0.01"
                    value={settings.monthlyAiCapCents === null
                      ? "" : settings.monthlyAiCapCents / 100}
                    onChange={(e) => setSettingsForm({
                      ...settings,
                      monthlyAiCapCents: e.target.value === ""
                        ? null
                        : Math.round(Number(e.target.value) * 100),
                    })} />
                </Field>
                <Field label="Seu tom de escrita">
                  <TextInput value={settings.tone}
                    placeholder="Ex.: direto, curto, sem emoji"
                    onChange={(e) => setSettingsForm(
                      { ...settings, tone: e.target.value })} />
                </Field>
              </div>
              <Button loading={busy === "config"}
                onClick={() => void run("config",
                  () => db.saveSettings(settings),
                  "Configurações salvas.")}>
                Salvar configurações
              </Button>
              <h3>Regras da casa</h3>
              {WHATSAPP_HOUSE_RULES.map((rule) => (
                <p key={rule} className="note">{rule}</p>
              ))}
            </section>
          )}

          {tab === "teste" && (
            <section className="card">
              <h2>Teste de conversa simulada</h2>
              <p className="note">
                Finge ser o cliente e veja como o atendimento responde,
                sem enviar nada para ninguém.
              </p>
              {simLog.map((line, i) => (
                <p key={i}><strong>{line.from}:</strong> {line.text}</p>
              ))}
              <Field label="Mensagem do cliente">
                <TextInput value={simInput}
                  placeholder="Ex.: quanto custa um site?"
                  onChange={(e) => setSimInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") simulate();
                  }} />
              </Field>
              <Button onClick={simulate}>Simular resposta</Button>
            </section>
          )}
        </>
      )}

      <Modal open={audioModal} title="Adicionar áudio"
        onClose={() => setAudioModal(false)} footer={(
          <>
            <Button variant="ghost"
              onClick={() => setAudioModal(false)}>Cancelar</Button>
            <Button loading={busy === "audio"}
              onClick={() => void submitAudio()}>Salvar áudio</Button>
          </>
        )}>
        {audioError && (
          <p className="alert alert-error" role="alert">{audioError}</p>
        )}
        <Field label="Título">
          <TextInput value={audioForm.title}
            placeholder="Ex.: Explicando o prazo do site"
            onChange={(e) => setAudioForm(
              { ...audioForm, title: e.target.value })} />
        </Field>
        <Field label="Quando usar (contexto)">
          <TextInput value={audioForm.context}
            placeholder="Ex.: cliente perguntou o prazo"
            onChange={(e) => setAudioForm(
              { ...audioForm, context: e.target.value })} />
        </Field>
        <Field label="Link do arquivo de áudio">
          <TextInput value={audioForm.fileUrl}
            placeholder="Cole o link do áudio gravado"
            onChange={(e) => setAudioForm(
              { ...audioForm, fileUrl: e.target.value })} />
        </Field>
      </Modal>
    </div>
  );
}
