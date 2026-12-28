"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  createWhatsappAutoData, EMPTY_WHATSAPP_AUTO, whatsappHasTag,
  whatsappOwnLabels,
  type WhatsappAutoData, type WhatsappConversationRow,
} from "@/lib/data/whatsappAuto";
import {
  DEFAULT_WHATSAPP_SCRIPTS, WHATSAPP_HOUSE_RULES,
  WHATSAPP_LABEL_SYNC_LABELS, WHATSAPP_PRODUCT_LABELS,
  WHATSAPP_SCHEDULE_LABELS, WHATSAPP_SCRIPT_FIELDS, WHATSAPP_SCRIPT_MAX,
  WHATSAPP_SESSION_LABELS, WHATSAPP_SIM_SCENARIOS,
  WHATSAPP_STAGE_LABELS, WHATSAPP_SYNC_REQUEST_LABELS,
  WHATSAPP_TAG_LABELS, temperatureLabel,
  whatsappFileError, whatsappPanelCounts, whatsappQrValido,
  whatsappServiceStopped,
  whatsappSimReply, type WhatsappProduct, type WhatsappSettings,
  type WhatsappSimProfile, type WhatsappSimState, type WhatsappTag,
} from "@/lib/domain/whatsapp-auto";
import { WhatsappMessageContent } from "@/components/WhatsappMessageContent";
import { FilePreview, WhatsappComposer } from "@/components/WhatsappComposer";
import { formatSeconds, useVoiceRecorder } from "@/lib/client/useVoiceRecorder";
import { WhatsappSlotStrip } from "@/components/WhatsappSlotStrip";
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
// Busca de novo as conversas e as mensagens da conversa aberta.
function reloadWhatsapp(db: ReturnType<typeof createWhatsappAutoData>,
  slot: number, openId: string | null,
  setData: (data: WhatsappAutoData) => void) {
  return db.load(slot, openId).then((result) => {
    if (!result.error) setData(result.data);
  }).catch(() => undefined);
}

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
  // Filtro: "todas", etiqueta oficial do sistema ou etiqueta do
  // WhatsApp Business sincronizada ("label:<id>").
  const [tagFilter, setTagFilter] = useState<string>("todas");
  const [scheduleForm, setScheduleForm] = useState(
    { when: "", body: "" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [audioModal, setAudioModal] = useState(false);
  const [audioForm, setAudioForm] = useState(
    { title: "", context: "" });
  const [audioFile, setAudioFile] = useState<
    { file: File; seconds: number | null } | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioRecorder = useVoiceRecorder((file, seconds) => {
    setAudioError(null); setAudioFile({ file, seconds });
  });
  const [settingsForm, setSettingsForm] =
    useState<WhatsappSettings | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [simInput, setSimInput] = useState("");
  const [simLog, setSimLog] = useState<
    { from: "cliente" | "atendimento"; text: string }[]>([]);
  const [simProfile, setSimProfile] = useState<WhatsappSimProfile>({
    product: "sites", niche: "", city: "", pain: "", objection: "",
  });
  const [simState, setSimState] = useState<WhatsappSimState>({
    stage: "novo", temperature: 5, nextAction: "Abrir pelo nome e dor",
    presented: false, priced: false,
  });
  const [qrRequested, setQrRequested] = useState(false);
  const [slot, setSlot] = useState(1);
  const [pairingPhone, setPairingPhone] = useState("");
  const [pairingRequested, setPairingRequested] = useState(false);
  const [proxyForm, setProxyForm] = useState(
    { proxyType: "http", host: "", port: "", username: "", password: "" });
  const [mobileChat, setMobileChat] = useState(false);
  const [scriptProduct, setScriptProduct] =
    useState<WhatsappProduct>("sites");
  // Interruptor da bolinha: só existe dentro do aplicativo Android,
  // que expõe a ponte nativa InVertexNative.
  const [bubbleNative, setBubbleNative] = useState<boolean | null>(null);
  useEffect(() => {
    const native = (window as unknown as {
      InVertexNative?: { isBubbleEnabled?: () => boolean };
    }).InVertexNative;
    if (!native?.isBubbleEnabled) return;
    const timer = setTimeout(() => {
      try { setBubbleNative(Boolean(native.isBubbleEnabled?.())); }
      catch { setBubbleNative(false); }
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  function toggleBubble(next: boolean) {
    const native = (window as unknown as {
      InVertexNative?: { setBubbleEnabled?: (v: boolean) => void };
    }).InVertexNative;
    native?.setBubbleEnabled?.(next);
    setBubbleNative(next);
    setNotice(next
      ? "Bolinha ligada. Se o Android pedir permissão, permita e volte."
      : "Bolinha desligada.");
  }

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
  const labelById = new Map(data.labels.map((l) => [l.id, l]));
  const labelsOf = (conversationId: string) =>
    data.conversationLabels
      .filter((cl) => cl.conversation_id === conversationId
        && cl.sync_state !== "pendente_remocao")
      .map((cl) => ({ link: cl, label: labelById.get(cl.label_id) }))
      .filter((x) => x.label);
  const schedulesOf = (conversationId: string) =>
    data.schedules.filter((sc) => sc.conversation_id === conversationId
      && ["agendado", "aguardando_aprovacao", "aprovado",
        "notificado"].includes(sc.status));
  const visible = data.conversations.filter((c) => {
    if (c.is_group) return false;
    if (tagFilter.startsWith("label:")) {
      const labelId = tagFilter.slice(6);
      if (!data.conversationLabels.some((cl) =>
        cl.conversation_id === c.id && cl.label_id === labelId
        && cl.sync_state !== "pendente_remocao")) return false;
    } else if (tagFilter !== "todas"
      && !c.tags.includes(tagFilter as WhatsappTag)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [c.contact_name, c.company_name, c.contact_phone, c.city,
      c.last_message_preview]
      .some((v) => v?.toLowerCase().includes(q));
  });
  const selected = data.conversations.find((c) => c.id === selectedId)
    ?? visible[0] ?? null;
  const selectedMessages = selected
    ? data.messages.filter((m) => m.conversation_id === selected.id)
    : [];
  const sessionStatus = data.session?.status ?? "aguardando_conexao";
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

  // Atualiza sozinha: QR novo, conexão e mensagem recebida aparecem
  // sem recarregar a página. Pausa com a aba do navegador escondida.
  const { setData } = state;
  const openId = selected?.id ?? null;
  const refresh = () => reloadWhatsapp(db, slot, openId, setData);
  // Trocar de conversa busca as mensagens dela na hora.
  useEffect(() => {
    if (openId) void reloadWhatsapp(db, slot, openId, setData);
  }, [db, setData, slot, openId]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      void reloadWhatsapp(db, slot, openId, setData);
    }, 4000);
    return () => clearInterval(timer);
  }, [db, setData, slot, openId]);

  async function run(key: string, action: () => Promise<{ error?: string }>,
    okMessage: string) {
    setBusy(key); setActionError(null); setNotice(null);
    const result = await action();
    setBusy(null);
    if (result.error) { setActionError(result.error); return false; }
    setNotice(okMessage); void refresh();
    return true;
  }

  function closeAudio() {
    audioRecorder.cancel();
    setAudioModal(false); setAudioError(null); setAudioFile(null);
    setAudioForm({ title: "", context: "" });
  }

  async function submitAudio() {
    setBusy("audio"); setAudioError(null);
    const result = await db.addAudio({ ...audioForm,
      file: audioFile?.file ?? null,
      durationSeconds: audioFile?.seconds ?? null });
    setBusy(null);
    if (result.error) { setAudioError(result.error); return; }
    closeAudio();
    setNotice("Áudio cadastrado no banco.");
    void refresh();
  }

  function simulate(textOverride?: string) {
    const text = (textOverride ?? simInput).trim();
    if (!text) return;
    const scripts = settings.scripts ?? DEFAULT_WHATSAPP_SCRIPTS;
    const result = whatsappSimReply(
      simProfile, scripts, simState, text);
    setSimState(result.state);
    setSimLog((log) => [...log,
      { from: "cliente", text },
      { from: "atendimento", text: result.reply }]);
    setSimInput("");
  }
  function resetSim() {
    setSimLog([]);
    setSimState({ stage: "novo", temperature: 5,
      nextAction: "Abrir pelo nome e dor",
      presented: false, priced: false });
  }

  const conversationName = (c: WhatsappConversationRow) =>
    c.company_name || c.contact_name || c.contact_phone;
  // Temperatura/etapa/resumo só para lead ou cliente; conversa
  // pessoal sincronizada mostra só nome, prévia, hora e não lidas.
  const isLeadOrClient = (c: WhatsappConversationRow) =>
    Boolean(c.lead_id || c.client_id);

  return (
    <div className="page">
      <header className="page-head">
        <h1>WhatsApp Auto</h1>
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
              <h2>{sessionStatus === "conectado"
                ? "WhatsApp conectado"
                : WHATSAPP_SESSION_LABELS[sessionStatus]}</h2>
              <StatusBadge tone={sessionStatus === "conectado"
                ? "ok" : "warn"}>
                {data.session?.phone ?? "Nenhum número conectado"}
              </StatusBadge>
            </div>
            <WhatsappSlotStrip module order={data.slotOrder} slot={slot}
              sessions={data.slotSessions}
              onSelect={(n) => { setSlot(n); setSelectedId(null);
                setMobileChat(false); setQrRequested(false);
                setPairingRequested(false);
                void db.load(n).then((r) => { if (!r.error) setData(r.data); }); }}
              onOrder={(order) => {
                setData((d) => ({ ...d, slotOrder: order }));
                try { localStorage.setItem("wa-slot-order", JSON.stringify(order)); } catch {}
                void db.saveSlotOrder(order);
              }} />
            {sessionStatus === "conectado" ? (
              <p className="note">{whatsappServiceStopped(
                data.session?.last_seen_at, new Date().getTime())
                ? "O WhatsApp parou de atualizar. Conversas e envios voltam quando o serviço do WhatsApp for ligado de novo."
                : "Número conectado."}</p>
            ) : qrValido && qrMarkup ? (
              <>
                <p className="note">
                  Escaneie com o celular: WhatsApp, Configurações,
                  Aparelhos conectados, Conectar aparelho.
                </p>
                <div style={{ width: 264, maxWidth: "80vw",
                  margin: "12px auto", background: "#ffffff",
                  padding: 12, borderRadius: 16,
                  border: "1px solid var(--border, #d7dee8)" }}
                  dangerouslySetInnerHTML={{ __html: qrMarkup }} />
              </>
            ) : qrRequested ? (
              <p className="note" role="status">
                Gerando QR Code… ele aparece aqui sozinho em segundos.
              </p>
            ) : (
              <p className="note">
                Toque em Conectar WhatsApp para ver o QR Code aqui.
              </p>
            )}
            <div className="paylink-filters">
              {sessionStatus !== "conectado" && (
                <Button loading={busy === "conectar"}
                  onClick={() => { setQrRequested(true);
                    void run("conectar", () => db.requestConnection(slot),
                      "Gerando QR Code."); }}>
                  Conectar WhatsApp
                </Button>
              )}
              <Button variant="secondary"
                loading={busy === "sincronizar"}
                disabled={!data.labelsReady
                  || data.syncRequest?.status === "pendente"
                  || data.syncRequest?.status === "em_execucao"}
                onClick={() => void run("sincronizar",
                  () => db.requestSync(),
                  "Sincronização pedida. O worker puxa conversas, "
                  + "histórico e etiquetas e o sistema reanalisa "
                  + "cada conversa.")}>
                Sincronizar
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
            {sessionStatus !== "conectado" && (
              <div className="paylink-filters" style={{ marginTop: 10, alignItems: "center" }}>
                <input type="tel" inputMode="tel" value={pairingPhone}
                  placeholder="Número com DDD: o código é digitado no WhatsApp desse número (SMS só na ativação do chip)"
                  aria-label="Número do WhatsApp com DDD"
                  onChange={(e) => setPairingPhone(e.target.value)}
                  style={{ flex: "1 1 220px", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border, #d7dee8)" }} />
                <Button variant="secondary" loading={busy === "codigo"}
                  disabled={pairingPhone.replace(/\D/g, "").length < 10}
                  onClick={() => { setPairingRequested(true);
                    void run("codigo", () => db.requestPairingCode(pairingPhone, slot),
                      "Gerando código de pareamento."); }}>
                  Conectar por código
                </Button>
                {data.session?.pairing_code && (
                  <strong aria-label="Código de pareamento">
                    {data.session.pairing_code.slice(0, 4)}-{data.session.pairing_code.slice(4)}
                  </strong>
                )}
                {pairingRequested && !data.session?.pairing_code && (
                  <span role="status">Gerando código…</span>
                )}
              </div>
            )}
            <div style={{ marginTop: 14, paddingTop: 14,
              borderTop: "1px solid var(--border, #d7dee8)" }}>
              <strong>IP próprio do painel {slot}</strong>
              <p className="note" style={{ margin: "2px 0 8px" }}>
                {data.slotProxy
                  ? `Proxy configurado: ${data.slotProxy.proxyType}://${data.slotProxy.host}:${data.slotProxy.port}. Vale na próxima reconexão do painel.`
                  : "Sem proxy próprio: este painel usa o IP do servidor, igual aos outros sem proxy. Vários números no mesmo IP aumentam risco de bloqueio. IP diferente confiável por número normalmente exige proxy ou servidor próprio; proxy público gratuito é risco de bloqueio e roubo de sessão, não use."}
              </p>
              <div className="paylink-filters" style={{ alignItems: "center" }}>
                <select aria-label="Tipo do proxy" value={proxyForm.proxyType}
                  onChange={(e) => setProxyForm({ ...proxyForm, proxyType: e.target.value })}
                  style={{ padding: "10px", borderRadius: 10 }}>
                  <option value="http">HTTP</option>
                  <option value="https">HTTPS</option>
                  <option value="socks5">SOCKS5</option>
                </select>
                <input aria-label="Endereço do proxy" placeholder="Endereço do proxy"
                  value={proxyForm.host}
                  onChange={(e) => setProxyForm({ ...proxyForm, host: e.target.value })}
                  style={{ flex: "1 1 160px", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border, #d7dee8)" }} />
                <input aria-label="Porta do proxy" placeholder="Porta" inputMode="numeric"
                  value={proxyForm.port}
                  onChange={(e) => setProxyForm({ ...proxyForm, port: e.target.value.replace(/\D/g, "") })}
                  style={{ width: 90, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border, #d7dee8)" }} />
                <input aria-label="Usuário do proxy" placeholder="Usuário (se tiver)"
                  value={proxyForm.username}
                  onChange={(e) => setProxyForm({ ...proxyForm, username: e.target.value })}
                  style={{ flex: "1 1 130px", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border, #d7dee8)" }} />
                <input aria-label="Senha do proxy" placeholder="Senha (não é exibida)" type="password"
                  value={proxyForm.password}
                  onChange={(e) => setProxyForm({ ...proxyForm, password: e.target.value })}
                  style={{ flex: "1 1 130px", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border, #d7dee8)" }} />
                <Button variant="secondary" loading={busy === "proxy"}
                  disabled={!proxyForm.host.trim() || !proxyForm.port}
                  onClick={() => void run("proxy", () => db.saveSlotProxy(slot, {
                    proxyType: proxyForm.proxyType, host: proxyForm.host,
                    port: Number(proxyForm.port), username: proxyForm.username,
                    password: proxyForm.password,
                  }), "Proxy do painel salvo. Vale na próxima reconexão.")}>
                  Salvar IP do painel
                </Button>
                {data.slotProxy && (
                  <Button variant="secondary" loading={busy === "proxy-remover"}
                    onClick={() => void run("proxy-remover",
                      () => db.saveSlotProxy(slot, null),
                      "Proxy removido. Painel volta ao IP do servidor.")}>
                    Remover proxy
                  </Button>
                )}
              </div>
            </div>
            {bubbleNative !== null && (
              <div style={{ display: "flex", alignItems: "center",
                justifyContent: "space-between", gap: 12,
                marginTop: 14, paddingTop: 14,
                borderTop: "1px solid var(--border, #d7dee8)" }}>
                <div>
                  <strong>Bolinha sobre outros aplicativos</strong>
                  <p className="note" style={{ margin: "2px 0 0" }}>
                    Ligada, ela fica na tela ao minimizar e abre só
                    as conversas do WhatsApp IA.
                  </p>
                </div>
                <button type="button" role="switch"
                  aria-checked={bubbleNative}
                  aria-label="Bolinha sobre outros aplicativos"
                  onClick={() => toggleBubble(!bubbleNative)}
                  style={{ flex: "0 0 auto", width: 56, height: 32,
                    borderRadius: 999, border: "none", cursor: "pointer",
                    padding: 3, transition: "background .2s",
                    background: bubbleNative ? "#0057FF" : "#c3ccd8" }}>
                  <span style={{ display: "block", width: 26, height: 26,
                    borderRadius: "50%", background: "#ffffff",
                    transition: "transform .2s",
                    transform: bubbleNative
                      ? "translateX(24px)" : "translateX(0)" }} />
                </button>
              </div>
            )}
            {!data.labelsReady ? (
              <p className="note">
                Etiquetas do WhatsApp, botão Sincronizar e
                agendamentos aguardam a atualização 060 do banco.
              </p>
            ) : data.syncRequest ? (
              <p className="note" role="status">
                {WHATSAPP_SYNC_REQUEST_LABELS[data.syncRequest.status]}
                {data.syncRequest.status === "concluida"
                  ? ` (${data.syncRequest.conversations_analyzed} `
                    + "conversas reanalisadas por regras locais, "
                    + "sem IA generativa)"
                  : ""}
                {data.syncRequest.detail
                  && data.syncRequest.status === "falhou"
                  ? `: ${data.syncRequest.detail}` : ""}
              </p>
            ) : null}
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
            <section className="card wa-card">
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
                {data.labels
                  .filter((l) => !l.system_tag)
                  .map((label) => (
                    <Button key={label.id} size="sm"
                      variant={tagFilter === `label:${label.id}`
                        ? "secondary" : "ghost"}
                      onClick={() => setTagFilter(`label:${label.id}`)}>
                      {label.name}
                    </Button>
                  ))}
              </div>
              {visible.length === 0 ? (
                <EmptyState title="Nenhuma conversa ainda"
                  text="Com o número conectado, suas conversas individuais do WhatsApp aparecem aqui e atualizam sozinhas. Grupos não entram." />
              ) : (
                <div className={`wa-layout${mobileChat ? " wa-open" : ""}`}>
                  <div className="wa-list">
                    {visible.map((c) => {
                      const msgs = data.messages.filter(
                        (m) => m.conversation_id === c.id);
                      const last = msgs[msgs.length - 1];
                      const unread = c.unread_count;
                      const when = c.last_message_at
                        ?? last?.sent_at ?? last?.created_at;
                      const today = when
                        && when.slice(0, 10) === todayKey();
                      return (
                        <button key={c.id} type="button"
                          className={`wa-item${selected?.id === c.id
                            ? " wa-item-active" : ""}`}
                          onClick={() => { setSelectedId(c.id);
                            setMobileChat(true); }}>
                          <span className="wa-avatar" aria-hidden="true">
                            {c.avatar_url
                              // eslint-disable-next-line @next/next/no-img-element
                              ? <img src={c.avatar_url} alt="" />
                              : conversationName(c).trim()
                                .charAt(0).toUpperCase() || "?"}
                          </span>
                          <span className="wa-item-main">
                            <span className="wa-item-top">
                              <strong>{conversationName(c)}</strong>
                              <small>{when ? new Date(when)
                                .toLocaleString("pt-BR", today
                                  ? { hour: "2-digit", minute: "2-digit",
                                      timeZone: "America/Sao_Paulo" }
                                  : { day: "2-digit", month: "2-digit",
                                      timeZone: "America/Sao_Paulo" })
                                : ""}</small>
                            </span>
                            <span className="wa-item-last">
                              {c.last_message_preview
                                ?? last?.body ?? last?.transcription
                                ?? ""}
                            </span>
                            {(isLeadOrClient(c) || unread > 0) && (
                              <span className="wa-item-meta">
                                {isLeadOrClient(c) && (<>
                                  {c.temperature}/10 {temperatureLabel(
                                    c.temperature)} · {
                                    WHATSAPP_STAGE_LABELS[c.stage]}
                                  {c.tags.map((t) => ` · ${
                                    WHATSAPP_TAG_LABELS[t]}`).join("")}
                                </>)}
                                {unread > 0 && (
                                  <span className="wa-unread">{unread}</span>
                                )}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {selected && (
                    <div className="wa-chat">
                      <div className="wa-chat-head">
                        <Button variant="ghost" size="sm"
                          onClick={() => setMobileChat(false)}>
                          Voltar
                        </Button>
                        <div>
                          <strong>{conversationName(selected)}</strong>
                          <p className="note">
                            {selected.contact_phone}
                            {selected.city ? ` · ${selected.city}` : ""}
                            {isLeadOrClient(selected)
                              ? ` · ${WHATSAPP_STAGE_LABELS[selected.stage]}`
                              : ""}
                          </p>
                        </div>
                        <Button variant="secondary" size="sm"
                          loading={busy === "assumir"}
                          onClick={() => void run("assumir",
                            () => db.updateConversation(selected.id, {
                              human_takeover: !selected.human_takeover,
                            }), selected.human_takeover
                              ? "Conversa devolvida ao automático."
                              : "Você assumiu a conversa.")}>
                          {selected.human_takeover
                            ? "Devolver ao automático" : "Assumir conversa"}
                        </Button>
                      </div>
                      {isLeadOrClient(selected) && (
                        <p className="note">
                          Dor: {selected.summary_pain ?? "não registrada"} ·
                          Orçamento: {selected.summary_budget ?? "—"} ·
                          Objeção: {selected.summary_objection ?? "—"} ·
                          Próximo passo: {selected.summary_next_step ?? "—"}
                        </p>
                      )}
                      {data.labelsReady && (
                        <div className="paylink-filters">
                          {labelsOf(selected.id).map(({ link, label }) => (
                            <span key={link.id} className="note">
                              {label!.name} (
                              {WHATSAPP_LABEL_SYNC_LABELS[link.sync_state]})
                            </span>
                          ))}
                          {(Object.keys(WHATSAPP_TAG_LABELS) as WhatsappTag[])
                            .map((tag) => {
                            const active = whatsappHasTag(
                              data, selected, tag);
                            return (
                              <Button key={tag} size="sm"
                                variant={active ? "secondary" : "ghost"}
                                loading={busy === `tag-${tag}`}
                                onClick={() => void run(`tag-${tag}`,
                                  () => db.toggleSystemTag(
                                    selected.id, tag, !active),
                                  active
                                    ? "Etiqueta removida aqui; o worker "
                                      + "remove no WhatsApp e confirma."
                                    : "Etiqueta aplicada aqui; o worker "
                                      + "aplica no WhatsApp e confirma.")}>
                                {active ? "✓ " : "+ "}
                                {WHATSAPP_TAG_LABELS[tag]}
                              </Button>
                            );
                          })}
                          {whatsappOwnLabels(data, selected.id)
                            .map(({ label, active }) => (
                              <Button key={label.id} size="sm"
                                variant={active ? "secondary" : "ghost"}
                                loading={busy === `tag-${label.id}`}
                                onClick={() => void run(`tag-${label.id}`,
                                  () => db.toggleSystemTag(selected.id,
                                    { labelId: label.id }, !active),
                                  active ? "Etiqueta saindo do WhatsApp."
                                    : "Etiqueta indo para o WhatsApp.")}>
                                {active ? "✓ " : "+ "}{label.name}
                              </Button>
                            ))}
                        </div>
                      )}
                      {data.labelsReady
                        && schedulesOf(selected.id).length > 0 && (
                        <div>
                          {schedulesOf(selected.id).map((sc) => (
                            <p key={sc.id} className="note">
                              Agendamento: {new Date(sc.scheduled_for)
                                .toLocaleString("pt-BR", {
                                  timeZone: "America/Sao_Paulo",
                                })} · {WHATSAPP_SCHEDULE_LABELS[sc.status]}
                              {sc.client_authorized
                                ? " · cliente autorizou na conversa"
                                : " · sem autorização do cliente"}
                              {" — "}{sc.message_body}
                              {(sc.status === "agendado"
                                || sc.status === "aguardando_aprovacao")
                                && (
                                <Button size="sm" variant="ghost"
                                  loading={busy === `cancel-${sc.id}`}
                                  onClick={() => void run(
                                    `cancel-${sc.id}`,
                                    () => db.cancelSchedule(sc.id),
                                    "Agendamento cancelado.")}>
                                  Cancelar
                                </Button>
                              )}
                            </p>
                          ))}
                        </div>
                      )}
                      {data.labelsReady && (
                        <div className="paylink-filters">
                          <TextInput type="datetime-local"
                            aria-label="Data e horário do agendamento"
                            value={scheduleForm.when}
                            onChange={(e) => setScheduleForm(
                              { ...scheduleForm, when: e.target.value })} />
                          <TextInput
                            placeholder="Mensagem combinada para o horário"
                            aria-label="Mensagem combinada"
                            value={scheduleForm.body}
                            onChange={(e) => setScheduleForm(
                              { ...scheduleForm, body: e.target.value })} />
                          <Button size="sm" variant="secondary"
                            loading={busy === "agendar"}
                            disabled={!scheduleForm.when
                              || !scheduleForm.body.trim()}
                            onClick={() => void run("agendar",
                              () => db.createSchedule({
                                conversationId: selected.id,
                                scheduledFor: new Date(
                                  scheduleForm.when).toISOString(),
                                messageBody: scheduleForm.body,
                              }),
                              "Agendamento criado. No piloto vira "
                              + "sugerida para aprovação; fora do "
                              + "piloto, sem autorização do cliente, "
                              + "só você é avisado.")
                              .then(() => setScheduleForm(
                                { when: "", body: "" }))}>
                            Agendar
                          </Button>
                        </div>
                      )}
                      <div className="wa-bubbles">
                        {selectedMessages.length === 0 ? (
                          <p className="note">Sem mensagens registradas.</p>
                        ) : selectedMessages.map((m) => (
                          <div key={m.id} className={`wa-bubble ${
                            m.direction === "recebida"
                              ? "wa-in" : "wa-out"}${
                            m.status === "sugerida" ? " wa-suggested" : ""}`}>
<WhatsappMessageContent m={m} onRetryMedia={(id) => void run("midia-retry", () => db.requestMediaRetry(id), "Tentando baixar a mídia de novo.")} />
                            <small>
                              {m.participant_name
                                ?? (m.sender === "cliente" ? "Cliente"
                                  : m.sender === "ia" ? "Atendimento"
                                  : "Você")} · {new Date(
                                    m.sent_at ?? m.created_at)
                                .toLocaleTimeString("pt-BR", {
                                  hour: "2-digit", minute: "2-digit",
                                  timeZone: "America/Sao_Paulo",
                                })}
                              {m.direction === "enviada" && (
                                <span className={m.read_at
                                  ? "wa-ticks wa-ticks-read" : "wa-ticks"}>
                                  {m.read_at || m.delivered_at
                                    ? " ✓✓" : " ✓"}
                                </span>
                              )}
                              {m.status === "sugerida"
                                ? " · aguardando sua aprovação" : ""}
                            </small>
                            {m.status === "sugerida" && (
                              <div className="wa-suggest-actions">
                                <Textarea rows={2}
                                  value={edits[m.id] ?? m.body ?? ""}
                                  onChange={(e) => setEdits(
                                    { ...edits, [m.id]: e.target.value })} />
                                <Button size="sm"
                                  loading={busy === `ok-${m.id}`}
                                  onClick={() => void run(`ok-${m.id}`,
                                    () => db.decideSuggestion(m.id,
                                      m.conversation_id, "aprovada",
                                      edits[m.id] ?? m.body ?? ""),
                                    "Resposta aprovada.")}>
                                  Aprovar e enviar
                                </Button>
                                <Button size="sm" variant="danger"
                                  loading={busy === `no-${m.id}`}
                                  onClick={() => void run(`no-${m.id}`,
                                    () => db.decideSuggestion(m.id,
                                      m.conversation_id, "recusada"),
                                    "Resposta recusada.")}>
                                  Recusar
                                </Button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                      <WhatsappComposer key={selected.id}
                        busy={busy === "manual"}
                        onText={(text) => run("manual",
                          () => db.sendManual(selected.id, text),
                          "Mensagem na fila de envio.")}
                        onFile={(file, caption) => run("manual",
                          () => db.sendFile(selected.id, file, caption),
                          "Arquivo na fila de envio.")}>
                        <Button variant="ghost" loading={busy === "resolver"}
                          onClick={() => void run("resolver",
                            () => db.updateConversation(selected.id, {
                              resolved: !selected.resolved,
                            }), selected.resolved
                              ? "Conversa reaberta." : "Conversa resolvida.")}>
                          {selected.resolved ? "Reabrir" : "Resolver"}
                        </Button>
                      </WhatsappComposer>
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
                <div key={a.id} className="wa-audio-row">
                  <div>
                    <strong>{a.title}</strong>
                    {a.context && <small>{a.context}</small>}
                  </div>
                  {a.play_url && (
                    <audio controls preload="none" src={a.play_url}
                      className="wa-media-audio" />
                  )}
                </div>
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
              <h3>Scripts por produto: como ele guia o cliente</h3>
              <div className="paylink-filters">
                {Object.entries(WHATSAPP_PRODUCT_LABELS)
                  .map(([product, label]) => (
                    <Button key={product} size="sm"
                      variant={scriptProduct === product
                        ? "secondary" : "ghost"}
                      onClick={() => setScriptProduct(
                        product as WhatsappProduct)}>
                      {label}
                    </Button>
                  ))}
              </div>
              {WHATSAPP_SCRIPT_FIELDS.map((field) => {
                const scripts = settings.scripts
                  ?? DEFAULT_WHATSAPP_SCRIPTS;
                return (
                  <div key={field.id}>
                  <Field label={field.label}>
                    <Textarea rows={3}
                      value={scripts[scriptProduct][field.id]}
                      onChange={(e) => setSettingsForm({
                        ...settings,
                        scripts: { ...scripts,
                          [scriptProduct]: {
                            ...scripts[scriptProduct],
                            [field.id]: e.target.value,
                          } },
                      })} />
                  </Field>
                    <ScriptFileButton onText={(text) => setSettingsForm({
                      ...settings,
                      scripts: { ...scripts,
                        [scriptProduct]: {
                          ...scripts[scriptProduct], [field.id]: text,
                        } },
                    })} />
                  </div>
                );
              })}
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
                Conversa de mentira usando os scripts configurados
                (regras locais, sem IA enquanto não houver chave).
                Nada é enviado para ninguém. Preço e link só depois
                da apresentação.
              </p>
              <div className="form-grid">
                <Field label="Produto">
                  <select value={simProfile.product}
                    onChange={(e) => { setSimProfile({ ...simProfile,
                      product: e.target.value as WhatsappProduct });
                      resetSim(); }}>
                    {Object.entries(WHATSAPP_PRODUCT_LABELS)
                      .map(([product, label]) => (
                        <option key={product} value={product}>
                          {label}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label="Nicho do cliente simulado">
                  <TextInput value={simProfile.niche}
                    placeholder="Ex.: assistência técnica"
                    onChange={(e) => setSimProfile(
                      { ...simProfile, niche: e.target.value })} />
                </Field>
                <Field label="Cidade">
                  <TextInput value={simProfile.city}
                    placeholder="Ex.: Jacareí"
                    onChange={(e) => setSimProfile(
                      { ...simProfile, city: e.target.value })} />
                </Field>
                <Field label="Dor do cliente">
                  <TextInput value={simProfile.pain}
                    placeholder="Ex.: sem site, perde cliente no Google"
                    onChange={(e) => setSimProfile(
                      { ...simProfile, pain: e.target.value })} />
                </Field>
                <Field label="Objeção provável">
                  <TextInput value={simProfile.objection}
                    placeholder="Ex.: acha caro"
                    onChange={(e) => setSimProfile(
                      { ...simProfile, objection: e.target.value })} />
                </Field>
              </div>
              <p className="note">
                Etapa: {WHATSAPP_STAGE_LABELS[simState.stage]} ·
                Temperatura: {simState.temperature}/10
                {" "}{temperatureLabel(simState.temperature)} ·
                Próxima ação: {simState.nextAction}
              </p>
              <div className="paylink-filters">
                {WHATSAPP_SIM_SCENARIOS.map((scenario) => (
                  <Button key={scenario.id} size="sm" variant="ghost"
                    onClick={() => simulate(scenario.text)}>
                    {scenario.label}
                  </Button>
                ))}
                <Button size="sm" variant="secondary" onClick={resetSim}>
                  Recomeçar
                </Button>
              </div>
              <div className="wa-bubbles">
                {simLog.length === 0 ? (
                  <p className="note">
                    Mande a primeira mensagem como cliente ou toque
                    num cenário pronto.
                  </p>
                ) : simLog.map((line, i) => (
                  <div key={i} className={`wa-bubble ${
                    line.from === "cliente" ? "wa-in" : "wa-out"}`}>
                    <p>{line.text}</p>
                    <small>{line.from === "cliente"
                      ? "Cliente simulado" : "Atendimento (script)"}</small>
                  </div>
                ))}
              </div>
              <div className="wa-reply">
                <TextInput value={simInput}
                  placeholder="Mensagem do cliente simulado…"
                  onChange={(e) => setSimInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") simulate();
                  }} />
                <Button onClick={() => simulate()}>Enviar como cliente</Button>
              </div>
            </section>
          )}
        </>
      )}

      <Modal open={audioModal} title="Adicionar áudio"
        onClose={closeAudio} footer={(
          <>
            <Button variant="ghost"
              onClick={closeAudio}>Cancelar</Button>
            <Button loading={busy === "audio"}
              disabled={audioRecorder.recording}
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
        <div className="wa-audio-capture">
          {audioRecorder.error && (
            <p className="alert alert-error" role="alert">
              {audioRecorder.error}
            </p>
          )}
          {audioFile && <FilePreview file={audioFile.file} />}
          <input ref={audioInputRef} type="file" accept="audio/*" hidden
            aria-label="Escolher áudio"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const problem = whatsappFileError(file);
              setAudioError(problem);
              if (!problem) setAudioFile({ file, seconds: null });
            }} />
          <div className="actions">
            {audioRecorder.recording ? (
              <>
                <Button onClick={audioRecorder.stop}>
                  Concluir {formatSeconds(audioRecorder.seconds)}
                </Button>
                <Button variant="ghost"
                  onClick={audioRecorder.cancel}>Descartar</Button>
              </>
            ) : (
              <>
                <Button variant="secondary"
                  onClick={() => void audioRecorder.start()}>
                  {audioFile ? "Gravar de novo" : "Gravar áudio"}
                </Button>
                <Button variant="ghost"
                  onClick={() => audioInputRef.current?.click()}>
                  Escolher arquivo
                </Button>
              </>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}

/** Carrega o texto de um arquivo .txt no campo do script. */
function ScriptFileButton({ onText }: { onText: (text: string) => void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function load(file: File) {
    setError(null);
    if (!/\.(txt|md)$/i.test(file.name)) {
      setError("Envie o script em arquivo .txt.");
      return;
    }
    const text = (await file.text()).replace(/^\uFEFF/, "").trim();
    if (!text) { setError("O arquivo está vazio."); return; }
    if (text.length > WHATSAPP_SCRIPT_MAX) {
      setError(`O script passa de ${WHATSAPP_SCRIPT_MAX} letras.`);
      return;
    }
    onText(text);
  }
  return (
    <span className="wa-script-file">
      <input ref={inputRef} type="file" accept=".txt,.md,text/plain" hidden
        aria-label="Escolher arquivo do script"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void load(file);
        }} />
      <Button size="sm" variant="ghost"
        onClick={() => inputRef.current?.click()}>
        Enviar arquivo do script
      </Button>
      {error && <span className="wa-composer-error" role="alert">{error}</span>}
    </span>
  );
}
