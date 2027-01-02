"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  createWhatsappAutoData, EMPTY_WHATSAPP_AUTO,
  type WhatsappConversationRow,
} from "@/lib/data/whatsappAuto";
import {
  DEFAULT_WHATSAPP_SCRIPTS, WHATSAPP_AUDIO_ROTEIROS, WHATSAPP_AI_GUIDE_RULES, WHATSAPP_HOUSE_RULES,
  WHATSAPP_LABEL_SYNC_LABELS, WHATSAPP_PRODUCT_LABELS,
  WHATSAPP_SCHEDULE_LABELS, WHATSAPP_SCRIPT_FIELDS,
  WHATSAPP_SESSION_LABELS, WHATSAPP_SIM_SCENARIOS,
  WHATSAPP_STAGE_LABELS, WHATSAPP_SYNC_REQUEST_LABELS,
  WHATSAPP_TAG_LABELS, temperatureLabel,
  whatsappPanelCounts, whatsappQrValido,
  whatsappSimReply, type WhatsappProduct, type WhatsappSettings,
  type WhatsappSimProfile, type WhatsappSimState, type WhatsappTag,
} from "@/lib/domain/whatsapp-auto";
import { formatSeconds, useVoiceRecorder } from "@/lib/client/useVoiceRecorder";
import { WhatsappMessageContent } from "@/components/WhatsappMessageContent";
import {
  WhatsappImageBankSection, WhatsappImagePicker,
} from "@/components/WhatsappImageBank";
import {
  WhatsappVideoBankSection, WhatsappVideoPicker,
} from "@/components/WhatsappVideoBank";
import { WhatsappAiCommandSection }
  from "@/components/WhatsappAiCommand";
import { WhatsappSlotStrip } from "@/components/WhatsappSlotStrip";
import {
  WHATSAPP_WATCHDOG_MINUTES, maskWhatsappPhone, maskWhatsappPreview,
  searchWhatsappHub, whatsappDaySummary, whatsappHubMatchIds,
  whatsappWatchdog,
} from "@/lib/domain/whatsapp-hub";
import { WhatsappUnofficialConnect } from "@/components/WhatsappUnofficialConnect";
import { qrSvg } from "@/lib/domain/qr-code";
import {
  Button, EmptyState, Field, Modal, SearchInput, StatCard, StatusBadge,
  Tabs, TextInput, Textarea,
} from "@/components/ui";
import { ModuleState, useModuleLoad } from "./shared";

type Tab = "conversas" | "resumo" | "aprovacoes" | "audios" | "imagens"
  | "videos" | "configuracoes" | "teste";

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
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioSeconds, setAudioSeconds] = useState<number | null>(null);
  const recorder = useVoiceRecorder((file, seconds) => {
    setAudioFile(file); setAudioSeconds(seconds);
  });
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioProduct, setAudioProduct] =
    useState<WhatsappProduct>("sites");
  const [audioStage, setAudioStage] =
    useState<keyof typeof WHATSAPP_AUDIO_ROTEIROS.sites>("abertura");
  const [roteiroText, setRoteiroText] = useState(
    WHATSAPP_AUDIO_ROTEIROS.sites.abertura);
  const [showRoteiro, setShowRoteiro] = useState(true);
  const [tpSpeed, setTpSpeed] = useState(24);
  const [tpPlaying, setTpPlaying] = useState(false);
  const tpRef = useRef<HTMLDivElement | null>(null);
  const audioPreviewRef = useRef<HTMLDivElement | null>(null);
  // URL do player estável: recriar a cada render reiniciava o áudio
  // ao tentar ouvir o que acabou de gravar.
  const audioPreviewUrl = useMemo(
    () => (audioFile ? URL.createObjectURL(audioFile) : null),
    [audioFile]);
  useEffect(() => () => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
  }, [audioPreviewUrl]);
  // Terminou de gravar/escolher: desce sozinho até o player, para
  // ouvir antes de salvar sem caçar o áudio no fim do card.
  useEffect(() => {
    if (!audioModal || !audioFile) return;
    const timer = setTimeout(() => {
      audioPreviewRef.current?.scrollIntoView(
        { behavior: "smooth", block: "nearest" });
    }, 80);
    return () => clearTimeout(timer);
  }, [audioModal, audioFile]);
  // Teleprompter: rola o roteiro devagar enquanto grava (ou no
  // teste de leitura), na velocidade escolhida.
  useEffect(() => {
    if (!tpPlaying && !recorder.recording) return;
    const timer = setInterval(() => {
      const el = tpRef.current;
      if (el) el.scrollTop += tpSpeed / 20;
    }, 50);
    return () => clearInterval(timer);
  }, [tpPlaying, recorder.recording, tpSpeed]);
  function pickRoteiro(product: WhatsappProduct,
    stage: keyof typeof WHATSAPP_AUDIO_ROTEIROS.sites) {
    setAudioProduct(product); setAudioStage(stage);
    setRoteiroText("");
    const field = WHATSAPP_SCRIPT_FIELDS.find((f) => f.id === stage);
    setAudioForm({
      title: `${WHATSAPP_PRODUCT_LABELS[product]} — ${field ? field.label.split(" (")[0] : stage}`,
      context: `${WHATSAPP_PRODUCT_LABELS[product]}: ${stage}`,
    });
    setShowRoteiro(true); setTpPlaying(false);
    if (tpRef.current) tpRef.current.scrollTop = 0;
  }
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
  // Olhinho: esconde números e prévias (gravação/compartilhar tela).
  const [hideNumbers, setHideNumbers] = useState<boolean>(() => {
    try { return localStorage.getItem("wa-hide-numbers") === "1"; }
    catch { return false; }
  });
  function toggleHideNumbers() {
    setHideNumbers((v) => {
      try { localStorage.setItem("wa-hide-numbers", v ? "0" : "1"); }
      catch {}
      return !v;
    });
  }
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [videoPickerOpen, setVideoPickerOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [scriptProduct, setScriptProduct] =
    useState<WhatsappProduct>("sites");
  // Interruptor da bolinha: só existe dentro do aplicativo Android,
  // que expõe a ponte nativa InVertexNative.
  const [bubbleNative, setBubbleNative] = useState<boolean | null>(() => {
    if (typeof window === "undefined") return null;
    const native = (window as unknown as {
      InVertexNative?: { isBubbleEnabled?: () => boolean };
    }).InVertexNative;
    if (!native?.isBubbleEnabled) return null;
    try { return Boolean(native.isBubbleEnabled()); }
    catch { return false; }
  });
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
    return true;
  }).filter((c) => {
    const ids = whatsappHubMatchIds(
      data.conversations, data.messages, search);
    return !ids || ids.has(c.id);
  });
  const searchHits = search.trim().length >= 2
    ? searchWhatsappHub(data.conversations, data.messages, search, 30)
    : [];
  const selected = data.conversations.find((c) => c.id === selectedId)
    ?? visible[0] ?? null;
  const selectedMessages = selected
    ? data.messages.filter((m) => m.conversation_id === selected.id)
    : [];
  const sessionStatus = data.session?.status ?? "aguardando_conexao";
  const daySummary = whatsappDaySummary({
    conversations: data.conversations, messages: data.messages,
    schedules: data.schedules, sessionStatus,
    nowIso: new Date().toISOString(),
  });
  const watchdog = whatsappWatchdog({
    status: sessionStatus, lastSeenAt: data.session?.last_seen_at,
    nowIso: new Date().toISOString(),
  });
  const scriptsEmpty = !settings.scripts
    || Object.values(settings.scripts).every((byStage) =>
      Object.values(byStage ?? {}).every((v) => !String(v ?? "").trim()));
  // Conexão eterna: sem prazo; só desconecta se o WhatsApp
  // desconectar (status), nunca por data guardada.
  const expired = sessionStatus === "desconectado";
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
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      void db.load(slot).then((result) => {
        if (!result.error) setData(result.data);
      }).catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, [db, setData, slot]);

  // Vigia a cada 30 minutos com a aba aberta: recarrega o estado da
  // conexão e avisa se caiu/voltou. O worker também manda sinal de
  // vida a cada 30 min e religa sozinho quando a sessão cai sem
  // logout; encerrada no aparelho, só Reconectar por QR/código.
  const lastWatchdogState = useRef<string | null>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      void db.load(slot).then((result) => {
        if (result.error) return;
        setData(result.data);
        const report = whatsappWatchdog({
          status: result.data.session?.status ?? "aguardando_conexao",
          lastSeenAt: result.data.session?.last_seen_at,
          nowIso: new Date().toISOString(),
        });
        if (lastWatchdogState.current
          && lastWatchdogState.current !== report.state) {
          setNotice(report.state === "conectado"
            ? "Vigia: WhatsApp conectado de novo."
            : `Vigia: ${report.label}. ${report.detail}`);
        }
        lastWatchdogState.current = report.state;
      }).catch(() => undefined);
    }, WHATSAPP_WATCHDOG_MINUTES * 60_000);
    return () => clearInterval(timer);
  }, [db, setData, slot]);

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
    const result = await db.addAudio({ title: audioForm.title, context: audioForm.context, file: audioFile, durationSeconds: audioSeconds });
    setBusy(null);
    if (result.error) { setAudioError(result.error); return; }
    setAudioModal(false);
    setAudioForm({ title: "", context: "" });
    setAudioFile(null); setAudioSeconds(null);
    setNotice("Áudio cadastrado no banco e disponível para a IA usar no contexto certo.");
    state.reload();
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
          <Tabs label="Seções do WhatsApp Auto" value={tab}
            onChange={setTab} tabs={[
              { id: "conversas", label: "Conversas",
                count: data.conversations.length },
              { id: "resumo", label: "Resumo do dia",
                count: daySummary.pendencias.length
                  + daySummary.decisoes.length },
              { id: "aprovacoes", label: "Aprovações do piloto",
                count: suggestions.length },
              { id: "audios", label: "Banco de áudios",
                count: data.audios.length },
              { id: "imagens", label: "Banco de imagens",
                count: data.images.length },
              { id: "videos", label: "Banco de vídeos",
                count: data.videos.length },
              { id: "configuracoes", label: "Configurações" },
              { id: "teste", label: "Teste simulado" },
            ]} />
          {tab === "conversas" && (<>
          <section className="card compact-card">
            <div className="paylink-head">
              <h2>{sessionStatus === "conectado" && !expired
                ? "WhatsApp conectado"
                : expired ? "Conexão vencida"
                : WHATSAPP_SESSION_LABELS[sessionStatus]}</h2>
              <StatusBadge tone={sessionStatus === "conectado" && !expired
                ? "ok" : "warn"}>
                {data.session?.phone
                  ? hideNumbers
                    ? maskWhatsappPhone(data.session.phone)
                    : data.session.phone
                  : "Nenhum número conectado"}
              </StatusBadge>
            </div>
            <div className="paylink-filters" style={{ marginBottom: 8 }}>
              <Button variant="secondary" size="sm"
                aria-pressed={hideNumbers}
                onClick={toggleHideNumbers}>
                {hideNumbers ? "Mostrar números e prévias"
                  : "Esconder números e prévias"}
              </Button>
              <span className="note" role="status">
                Painel {slot}: {data.receivedBySlot[slot] ?? 0} mensagem(ns)
                recebida(s) registrada(s) neste número.
              </span>
            </div>
            <WhatsappSlotStrip module order={data.slotOrder} slot={slot}
              sessions={data.slotSessions}
              receivedBySlot={data.receivedBySlot}
              hideNumbers={hideNumbers}
              onSelect={(n) => { setSlot(n); setSelectedId(null);
                setMobileChat(false); setQrRequested(false);
                setPairingRequested(false);
                void db.load(n).then((r) => { if (!r.error) setData(r.data); }); }}
              onOrder={(order) => {
                setData((d) => ({ ...d, slotOrder: order }));
                try { localStorage.setItem("wa-slot-order", JSON.stringify(order)); } catch {}
                void db.saveSlotOrder(order);
              }} />
            <p className="note" role="status">
              <strong>{watchdog.label}.</strong> {watchdog.detail}
            </p>
            {sessionStatus === "conectado" && !expired ? (
              <p className="note">
                Número conectado, sem prazo de validade.
                Mensagem que chegar aparece aqui sozinha.
              </p>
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
              {!(sessionStatus === "conectado" && !expired) && (
                <Button loading={busy === "conectar"}
                  onClick={() => { setQrRequested(true);
                    void run("conectar", () => db.requestConnection(slot),
                      "Gerando QR Code."); }}>
                  {sessionStatus === "desconectado"
                    ? "Reconectar WhatsApp" : "Conectar WhatsApp"}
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
            {!(sessionStatus === "conectado" && !expired) && (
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
          </>)}


          {tab === "conversas" && (
            <section className="card wa-card">
              <div className="paylink-filters">
                <SearchInput label="Buscar conversa" value={search}
                  placeholder="Buscar por pessoa ou palavra em tudo que chegou"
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
              {searchHits.length > 0 && (
                <div aria-label="Resultados da busca">
                  {searchHits.map((hit, i) => (
                    <button key={`${hit.conversationId}-${i}`} type="button"
                      className="wa-item"
                      onClick={() => { setSelectedId(hit.conversationId);
                        setMobileChat(true); }}>
                      <span className="wa-item-main">
                        <span className="wa-item-top">
                          <strong>{hit.name}</strong>
                          <small>{hit.matchedIn === "mensagem"
                            ? "na mensagem" : "na conversa"}</small>
                        </span>
                        <span className="wa-item-last">
                          {hideNumbers
                            ? maskWhatsappPreview(hit.snippet)
                            : hit.snippet}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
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
                              {hideNumbers
                                ? maskWhatsappPreview(
                                  c.last_message_preview
                                  ?? last?.body ?? last?.transcription)
                                : c.last_message_preview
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
                            {hideNumbers
                              ? maskWhatsappPhone(selected.contact_phone)
                              : selected.contact_phone}
                            {selected.city ? ` · ${selected.city}` : ""}
                            {isLeadOrClient(selected)
                              ? ` · ${WHATSAPP_STAGE_LABELS[selected.stage]}`
                              : ""}
                          </p>
                        </div>
                        <Button variant="primary" size="sm" loading={busy==="contrato"}
                          onClick={()=>void run("contrato",async()=>{const r=await fetch("/api/whatsapp-auto/contract-link",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({conversationId:selected.id})});const b=await r.json();if(!b.ok)return{error:b.error??"Falha ao gerar contrato."};setReplyText(b.message);return{}},"Link do contrato gerado com valor/serviços da conversa e mensagem pronta para aprovação/envio.")}>
                          Gerar link do contrato
                        </Button>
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
                            const active = selected.tags.includes(tag);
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
<WhatsappMessageContent m={m} />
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
                      <div className="wa-reply">
                        <TextInput value={replyText}
                          placeholder="Responder como você…"
                          onChange={(e) => setReplyText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && replyText.trim()) {
                              void run("manual", () => db.sendManual(
                                selected.id, replyText),
                                "Mensagem na fila de envio.")
                                .then(() => setReplyText(""));
                            }
                          }} />
                        <Button loading={busy === "manual"}
                          onClick={() => void run("manual",
                            () => db.sendManual(selected.id, replyText),
                            "Mensagem na fila de envio.")
                            .then(() => setReplyText(""))}>
                          Enviar
                        </Button>
                        <Button variant="secondary"
                          onClick={() => setImagePickerOpen(true)}>
                          Banco de imagens
                        </Button>
                        <Button variant="secondary"
                          onClick={() => setVideoPickerOpen(true)}>
                          Banco de vídeos
                        </Button>
                        <Button variant="ghost" loading={busy === "resolver"}
                          onClick={() => void run("resolver",
                            () => db.updateConversation(selected.id, {
                              resolved: !selected.resolved,
                            }), selected.resolved
                              ? "Conversa reaberta." : "Conversa resolvida.")}>
                          {selected.resolved ? "Reabrir" : "Resolver"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {tab === "resumo" && (
            <section className="card">
              <div className="paylink-head">
                <h2>Resumo do dia</h2>
                <Button variant="secondary" size="sm"
                  onClick={() => state.reload()}>
                  Atualizar resumo
                </Button>
              </div>
              <p className="note">
                Rotina automática: o atendimento prepara, o supervisor
                confere e você só entra no que precisa do seu sim.
                Nada é enviado sem sua aprovação.
              </p>
              <div className="grid stats-grid">
                <StatCard label="Recebidas hoje"
                  value={daySummary.receivedToday} />
                <StatCard label="Enviadas hoje"
                  value={daySummary.sentToday} />
                <StatCard label="Não lidas"
                  value={daySummary.unreadTotal} />
                <StatCard label="Recebidas neste número (total)"
                  value={data.receivedBySlot[slot] ?? 0} />
              </div>
              <h3>Pendências ({daySummary.pendencias.length})</h3>
              {daySummary.pendencias.length === 0 ? (
                <p className="note">Nada pendente agora.</p>
              ) : daySummary.pendencias.map((item, i) => (
                <p key={`p-${i}`} className="note">
                  <strong>{item.name}:</strong> {item.detail}
                  {item.conversationId && (
                    <Button size="sm" variant="ghost"
                      onClick={() => {
                        setSelectedId(item.conversationId);
                        setTab("conversas"); setMobileChat(true);
                      }}>Abrir conversa</Button>
                  )}
                </p>
              ))}
              <h3>Decisões suas ({daySummary.decisoes.length})</h3>
              {daySummary.decisoes.length === 0 ? (
                <p className="note">
                  Nenhuma decisão esperando você agora.
                </p>
              ) : daySummary.decisoes.map((item, i) => (
                <p key={`d-${i}`} className="note">
                  <strong>{item.name}:</strong> {item.detail}
                  {item.conversationId && (
                    <Button size="sm" variant="ghost"
                      onClick={() => {
                        setSelectedId(item.conversationId);
                        setTab("conversas"); setMobileChat(true);
                      }}>Abrir conversa</Button>
                  )}
                </p>
              ))}
              <p className="note" role="status">
                {daySummary.supervisorNote}
              </p>
              {scriptsEmpty && (
                <p className="note">
                  Scripts ainda não preenchidos: a estrutura está
                  pronta, mas a IA não responde sozinha até você
                  cadastrar os scripts em Configurações. Nada aqui
                  finge resposta automática.
                </p>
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
                <div key={a.id} className="paylink-head">
                  <p><strong>{a.title}</strong>
                    {a.context ? ` — ${a.context}` : ""}
                    {a.duration_seconds ? ` (${a.duration_seconds}s)` : ""}</p>
                  {a.play_url && <audio controls src={a.play_url} />}
                  <Button size="sm" variant="ghost" onClick={() =>
                    void run(`audio-del-${a.id}`,
                      () => db.deleteAudio(a.id), "Áudio removido.")}>
                    Excluir</Button>
                </div>
              ))}
            </section>
          )}

          {tab === "imagens" && (
            <WhatsappImageBankSection images={data.images}
              ready={data.imagesReady}
              onAdd={async (input) => {
                const result = await db.addImage(input);
                if (!result.error) {
                  setNotice("Imagem salva no banco.");
                  state.reload();
                }
                return result;
              }}
              onUpdate={async (image, input) => {
                const result = await db.updateImage(image.id,
                  { ...input, currentPath: image.file_path });
                if (!result.error) {
                  setNotice("Imagem atualizada.");
                  state.reload();
                }
                return result;
              }}
              onDelete={async (image) => {
                const result = await db.deleteImage(
                  image.id, image.file_path);
                if (!result.error) {
                  setNotice("Imagem excluída do banco.");
                  state.reload();
                }
                return result;
              }} />
          )}

          {tab === "videos" && (
            <WhatsappVideoBankSection videos={data.videos}
              ready={data.videosReady}
              onAdd={async (input) => {
                const result = await db.addVideo(input);
                if (!result.error) {
                  setNotice("Vídeo salvo no banco.");
                  state.reload();
                }
                return result;
              }}
              onUpdate={async (video, input) => {
                const result = await db.updateVideo(video.id,
                  { ...input, currentPath: video.file_path });
                if (!result.error) {
                  setNotice("Vídeo atualizado.");
                  state.reload();
                }
                return result;
              }}
              onDelete={async (video) => {
                const result = await db.deleteVideo(
                  video.id, video.file_path);
                if (!result.error) {
                  setNotice("Vídeo excluído do banco.");
                  state.reload();
                }
                return result;
              }} />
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
              <WhatsappAiCommandSection value={data.aiCommand}
                ready={data.aiCommandReady}
                onSave={async (config) => {
                  const result = await db.saveAiCommand(config);
                  if (!result.error) state.reload();
                  return result;
                }} />
              <h3>Scripts por produto: guia da IA, não resposta fixa</h3>
              <p className="note">{WHATSAPP_AI_GUIDE_RULES.join(" ")}</p>
              <p className="note">Campos vazios de propósito: preencha
                manualmente, do seu jeito, e salve. Nada vem pronto.</p>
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
                  <Field key={field.id} label={field.label}>
                    <Textarea rows={3}
                      placeholder="Preencha manualmente…"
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
                );
              })}
              <Button loading={busy === "config"}
                onClick={() => void run("config",
                  () => db.saveSettings(settings),
                  "Configurações salvas.")}>
                Salvar configurações
              </Button>
              <WhatsappUnofficialConnect />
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

      {selected && (
        <WhatsappImagePicker open={imagePickerOpen}
          onClose={() => setImagePickerOpen(false)}
          images={data.images} ready={data.imagesReady}
          conversationLabel={conversationName(selected)}
          captionValues={{
            nome: selected.contact_name ?? selected.company_name,
            comercio: selected.company_name,
            cidade: selected.city,
            telefone: selected.contact_phone,
          }}
          onSend={async (image, caption) => {
            const result = await db.sendBankImage(
              selected.id, image, caption);
            if (!result.error) {
              setNotice(result.converted
                ? "Imagem convertida para JPG e na fila de envio; "
                  + "o original continua no banco."
                : "Imagem na fila de envio da conversa.");
              state.reload();
            }
            return result;
          }} />
      )}
      {selected && (
        <WhatsappVideoPicker open={videoPickerOpen}
          onClose={() => setVideoPickerOpen(false)}
          videos={data.videos} ready={data.videosReady}
          conversationLabel={conversationName(selected)}
          captionValues={{
            nome: selected.contact_name ?? selected.company_name,
            comercio: selected.company_name,
            cidade: selected.city,
            telefone: selected.contact_phone,
          }}
          onSend={async (video, caption) => {
            const result = await db.sendBankVideo(
              selected.id, video, caption);
            if (!result.error) {
              setNotice(result.asDocument
                ? "Vídeo na fila de envio como documento, com a "
                  + "legenda; o original continua no banco."
                : "Vídeo na fila de envio da conversa.");
              state.reload();
            }
            return result;
          }} />
      )}
      <Modal open={audioModal} title="Adicionar áudio" className="modal-audio"
        busy={busy === "audio"}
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
        <div className="form-grid">
          <Field label="Serviço do roteiro">
            <select value={audioProduct} onChange={(e) =>
              pickRoteiro(e.target.value as WhatsappProduct, audioStage)}>
              {Object.entries(WHATSAPP_PRODUCT_LABELS)
                .map(([product, label]) => (
                  <option key={product} value={product}>{label}</option>
                ))}
            </select>
          </Field>
          <Field label="Etapa do script de vendas">
            <select value={audioStage} onChange={(e) =>
              pickRoteiro(audioProduct,
                e.target.value as typeof audioStage)}>
              {WHATSAPP_SCRIPT_FIELDS.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.label.split(" (")[0]}
                </option>
              ))}
            </select>
          </Field>
        </div>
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
        <div className="paylink-filters">
          <Button size="sm" variant="secondary"
            onClick={() => setShowRoteiro(!showRoteiro)}>
            {showRoteiro ? "Ocultar roteiro" : "Ver roteiro antes de gravar"}
          </Button>
        </div>
        {showRoteiro && (
          <>
            <p className="note"><strong>Guia desta etapa</strong>{" "}
              (como a IA conduz; não é para ler em voz alta):{" "}
              {(settings.scripts ?? DEFAULT_WHATSAPP_SCRIPTS)
                [audioProduct][audioStage]}</p>
            <details>
              <summary>Passo a passo completo do script
                de {WHATSAPP_PRODUCT_LABELS[audioProduct]}</summary>
              {WHATSAPP_SCRIPT_FIELDS.map((field) => (
                <p key={field.id} className="note">
                  <strong>{field.label.split(" (")[0]}:</strong>{" "}
                  {(settings.scripts ?? DEFAULT_WHATSAPP_SCRIPTS)
                    [audioProduct][field.id]}
                </p>
              ))}
            </details>
            <Field label="Roteiro para ler no teleprompter (pode editar)">
              <Textarea rows={4} value={roteiroText}
                placeholder="Escreva ou cole aqui o texto que você vai ler no teleprompter…"
                onChange={(e) => setRoteiroText(e.target.value)} />
            </Field>
            <div ref={tpRef} aria-label="Teleprompter"
              style={{ height: 180, overflowY: "auto",
                touchAction: "pan-y",
                background: "#0A1628", color: "#fff",
                borderRadius: 12, padding: "70px 18px",
                fontSize: 26, lineHeight: 1.55, fontWeight: 600,
                textAlign: "center" }}>
              {roteiroText}
            </div>
            <div className="paylink-filters">
              <Button size="sm" variant="ghost"
                onClick={() => setTpPlaying(!tpPlaying)}>
                {tpPlaying ? "Pausar rolagem" : "Testar rolagem"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => {
                setTpPlaying(false);
                if (tpRef.current) tpRef.current.scrollTop = 0;
              }}>Reiniciar</Button>
              <label className="note">Velocidade{" "}
                <input type="range" min={8} max={70} value={tpSpeed}
                  aria-label="Velocidade do teleprompter"
                  onChange={(e) => setTpSpeed(Number(e.target.value))} />
              </label>
            </div>
          </>
        )}
        <Field label="Gravar agora ou escolher arquivo de áudio">
          <div className="paylink-filters">
            {recorder.recording ? (
              <Button onClick={recorder.stop}>
                Parar ({formatSeconds(recorder.seconds)})</Button>
            ) : (
              <Button variant="secondary" onClick={() => {
                setShowRoteiro(true);
                if (tpRef.current) tpRef.current.scrollTop = 0;
                void recorder.start();
              }}>Gravar áudio lendo o roteiro</Button>
            )}
            <input type="file" aria-label="Escolher áudio"
              accept="audio/*,.mp3,.ogg,.opus,.m4a,.wav,.aac,.amr,.3gp,.webm"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                if (file && !file.type.startsWith("audio/")
                  && !/\.(mp3|ogg|opus|m4a|wav|aac|amr|3gp|webm)$/i
                    .test(file.name)) {
                  setAudioError("Esse arquivo não é áudio. Escolha mp3, ogg, m4a ou wav.");
                  return;
                }
                setAudioError(null);
                setAudioFile(file); setAudioSeconds(null);
              }} />
          </div>
          <p className="note">Escolher arquivo aceita só áudio
            (mp3, ogg/opus, m4a, wav). Documentos não aparecem
            porque não são áudio.</p>
          {audioFile && audioPreviewUrl && (
            <div ref={audioPreviewRef} className="audio-preview">
              <p className="note"><strong>Ouvir antes de salvar</strong>
                {" — "}{audioFile.name}
                {audioSeconds ? ` (${audioSeconds}s)` : ""}</p>
              <audio controls preload="metadata" src={audioPreviewUrl} />
            </div>
          )}
          {recorder.error && <p className="alert alert-error"
            role="alert">{recorder.error}</p>}
        </Field>
      </Modal>
    </div>
  );
}
