"use client";

import { useEffect, useMemo, useState } from "react";
import { createWhatsappAutoData, type WhatsappConversationRow } from "@/lib/data/whatsappAuto";
import { Modal } from "@/components/ui";
import {
  SOCIAL_AI_FUNCTIONS, SOCIAL_TABS, defaultSocialHub, metaPartnerGuideMessage, viralScore,
  type SocialAccount, type SocialCaptureLead, type SocialClientAsset,
  type SocialClientService, type SocialContent, type SocialHubConfig,
  type SocialPackage, type SocialPattern, type SocialTrend,
} from "@/lib/domain/socialHub";

type Tab = typeof SOCIAL_TABS[number]["id"];
type EditorKind = "pacote" | "cliente" | "interessado" | "material" | "conta"
  | "concorrente" | "tendencia" | "conteudo" | "padrao" | "fluxo" | "metrica";
type Editor = { kind: EditorKind; id: string; title: string; isNew: boolean };
type AiOption = { ref: string; label: string };
const uid = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const statusLabel: Record<string, string> = {
  ideia: "Ideia", roteiro: "Roteiro", producao: "Produção",
  aguardando_aprovacao: "Aguardando aprovação", aprovado: "Aprovado",
  agendado: "Agendado", publicado: "Publicado", recusado: "Recusado", erro: "Erro",
};

export function SocialMediaHubModule() {
  const [tab, setTab] = useState<Tab>("visao");
  const [config, setConfig] = useState<SocialHubConfig>(defaultSocialHub());
  const [aiOptions, setAiOptions] = useState<AiOption[]>([]);
  const [connectionNote, setConnectionNote] = useState("");
  const [msg, setMsg] = useState("Carregando…");
  const [busy, setBusy] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState("ig-empresa");
  const [aiFunction, setAiFunction] = useState("conteudo");
  const [prompt, setPrompt] = useState("");
  const [aiResult, setAiResult] = useState("");
  const [testType, setTestType] = useState("comentario");
  const [testText, setTestText] = useState("SITE");
  const [testResult, setTestResult] = useState("");
  const [selectedClient, setSelectedClient] = useState("");
  const [guideClient, setGuideClient] = useState<SocialClientService | null>(null);
  const [conversations, setConversations] = useState<WhatsappConversationRow[]>([]);
  const [guideConversation, setGuideConversation] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const wa = useMemo(() => createWhatsappAutoData(), []);

  async function call(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const response = await fetch("/api/social-media-hub", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await response.json();
      if (!json.ok) throw new Error(json.error || "Falha no Social Media Hub.");
      if (json.config) setConfig(json.config);
      if (json.message) setMsg(json.message);
      return json;
    } finally { setBusy(false); }
  }

  useEffect(() => {
    fetch("/api/social-media-hub").then((r) => r.json()).then((json) => {
      if (!json.ok) throw new Error(json.error);
      setConfig(json.config);
      setAiOptions(json.aiOptions || []);
      setConnectionNote(json.connection?.note || "");
      setSelectedAccount(json.config.accounts[1]?.id || json.config.accounts[0]?.id || "");
      setMsg("");
    }).catch((error) => setMsg(error instanceof Error ? error.message : "Erro ao carregar."));
  }, []);

  const account = config.accounts.find((item) => item.id === selectedAccount)
    || config.accounts[0];
  const accountName = (id: string) => {
    const found = config.accounts.find((item) => item.id === id);
    return found ? `${found.label}${found.handle ? ` @${found.handle}` : ""}` : "Conta";
  };
  const pending = config.contents.filter((item) =>
    item.status === "aguardando_aprovacao").length;
  const scheduled = config.contents.filter((item) => item.status === "agendado").length;
  const latestMetrics = useMemo(() => [...config.metrics]
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8), [config.metrics]);

  const save = async (next = config) => {
    try { await call({ action: "save", config: next }); return true; }
    catch (error) {
      setMsg(error instanceof Error ? error.message : "Erro ao salvar.");
      return false;
    }
  };
  const openEditor = (kind: EditorKind, id: string, title: string, isNew = true) =>
    setEditor({ kind, id, title, isNew });
  const editorCollection = (kind: EditorKind) => ({
    pacote: "packages", cliente: "clients", interessado: "captureLeads",
    material: "clientAssets", conta: "accounts", concorrente: "competitors",
    tendencia: "trends", conteudo: "contents", padrao: "patterns",
    fluxo: "flows", metrica: "metrics",
  }[kind] as keyof SocialHubConfig);
  const closeEditor = () => {
    if (editor?.isNew) {
      const key = editorCollection(editor.kind);
      const list = config[key] as { id: string }[];
      setConfig({ ...config, [key]: list.filter((x) => x.id !== editor.id) });
    }
    setEditor(null);
  };
  const patchAccount = (patch: Partial<SocialAccount>) => {
    if (!account) return;
    setConfig({ ...config, accounts: config.accounts.map((item) =>
      item.id === account.id ? { ...item, ...patch } : item) });
  };
  const addAccount = (platform: "instagram" | "threads") => {
    const item: SocialAccount = {
      ...defaultSocialHub().accounts[0], id: uid(platform), platform,
      label: platform === "instagram" ? "Novo Instagram" : "Novo Threads",
      handle: "", type: "outro", whatsapp: account?.whatsapp || "",
    };
    setConfig({ ...config, accounts: [...config.accounts, item] });
    setSelectedAccount(item.id);
    openEditor("conta", item.id, platform === "instagram" ? "Adicionar Instagram" : "Adicionar Threads");
  };
  const addCompetitor = () => { const id = uid("concorrente"); setConfig({ ...config, competitors: [...config.competitors, {
    id, accountId: account?.id || "", handle: "", niche: "",
    priority: "media", notes: "",
  }] }); openEditor("concorrente", id, "Adicionar concorrente"); };
  const addTrend = () => { const id = uid("tendencia"); setConfig({ ...config, trends: [{
    id, accountId: account?.id || "", competitor: "", url: "",
    format: "Reel", theme: "", hook: "", publishedAt: "", views: null,
    profileAverageViews: null, likes: null, comments: null, shares: null, saves: null,
    ageHours: null, hookScore: 5, trendScore: 5, fitScore: 5, notes: "",
  }, ...config.trends] }); openEditor("tendencia", id, "Adicionar conteúdo observado"); };
  const addPattern = () => { const id = uid("padrao"); setConfig({ ...config, patterns: [...config.patterns, {
    id, accountId: account?.id || "", kind: "carrossel",
    name: "Novo padrão", structure: "", visual: "", editing: "", caption: "",
    hashtags: "5 hashtags reais do nicho", cta: "", active: true,
  }] }); openEditor("padrao", id, "Adicionar padrão"); };
  const addContent = (trend?: SocialTrend) => {
    const item: SocialContent = {
      id: uid("conteudo"), accountId: trend?.accountId || account?.id || "",
      clientId: selectedClient,
      platform: account?.platform || "instagram", format: trend?.format || "Carrossel",
      title: trend ? `Modelar: ${trend.theme || trend.hook || "ideia do radar"}` : "Novo conteúdo",
      objective: "", hook: trend?.hook || "", script: "", scenes: "", caption: "",
      hashtags: "", cta: account?.keyword ? `Comente ${account.keyword}` : "",
      mediaUrl: "", status: "ideia", scheduledAt: "", version: 1,
      approvedVersion: null, approvedAt: null, sourceTrendId: trend?.id || "",
      notes: trend ? "Modelar a ideia com texto, arte e prova próprios. Não copiar o concorrente." : "",
      updatedAt: new Date().toISOString(),
    };
    setConfig({ ...config, contents: [item, ...config.contents] });
    openEditor("conteudo", item.id, trend ? "Modelar ideia" : "Adicionar conteúdo");
  };
  const patchContent = (id: string, patch: Partial<SocialContent>) =>
    setConfig({ ...config, contents: config.contents.map((item) => item.id === id
      ? { ...item, ...patch, version: item.version + 1, approvedVersion: null,
        approvedAt: null, updatedAt: new Date().toISOString() } : item) });
  const addPackage = () => { const id = uid("pacote"); setConfig({ ...config, packages: [...config.packages, {
    id, name: "Novo pacote Makers", deliverables: "",
    carouselsPerMonth: null, videosPerMonth: null, storiesPerMonth: null,
    monthlyPriceCents: null, captureIncluded: false, calendarIncluded: true,
    reportIncluded: true, active: true,
  }] }); openEditor("pacote", id, "Adicionar pacote"); };
  const patchPackage = (id: string, patch: Partial<SocialPackage>) =>
    setConfig({ ...config, packages: config.packages.map((x) =>
      x.id === id ? { ...x, ...patch } : x) });
  const addClient = () => {
    const item: SocialClientService = {
      id: uid("cliente-makers"), businessName: "Novo cliente", contactName: "",
      handle: "", packageId: config.packages[0]?.id || "", status: "captacao",
      objective: "", offer: "", keyword: "", whatsapp: "", tone: "",
      audience: "", materialNotes: "", crmClientId: "", email: "",
      caktoSubscriptionId: "", nextReportOn: "", notes: "", metaPartnerStatus: "nao_solicitado",
    };
    setConfig({ ...config, clients: [item, ...config.clients] });
    setSelectedClient(item.id);
    openEditor("cliente", item.id, "Adicionar cliente Makers");
  };
  const patchClient = (id: string, patch: Partial<SocialClientService>) =>
    setConfig({ ...config, clients: config.clients.map((x) =>
      x.id === id ? { ...x, ...patch } : x) });
  const openGuide = async (client: SocialClientService) => {
    setGuideClient(client); setGuideConversation("");
    try {
      const result = await wa.load();
      const list = result.data.conversations.filter((c) => !c.is_group);
      setConversations(list);
      const digits = client.whatsapp.replace(/\D/g, "");
      const match = list.find((c) => digits && c.contact_phone.replace(/\D/g, "").endsWith(digits.slice(-8)));
      if (match) setGuideConversation(match.id);
    } catch { setConversations([]); }
  };
  const sendGuide = async () => {
    if (!guideClient || !guideConversation) return;
    setBusy(true);
    try {
      const result = await wa.sendManual(guideConversation,
        metaPartnerGuideMessage(guideClient, config.settings.metaBusinessId));
      if (result.error) throw new Error(result.error);
      patchClient(guideClient.id, { metaPartnerStatus: "solicitado" });
      setMsg("Passo a passo enviado no WhatsApp Auto. Salve para registrar o status.");
      setGuideClient(null);
    } catch (error) { setMsg(error instanceof Error ? error.message : "Erro ao enviar."); }
    finally { setBusy(false); }
  };
  const addCapture = () => { const id = uid("captacao"); setConfig({ ...config, captureLeads: [{
    id, businessName: "", handle: "", source: "Instagram",
    interest: "", status: "novo", nextAction: "", notes: "",
  }, ...config.captureLeads] }); openEditor("interessado", id, "Adicionar interessado"); };
  const patchCapture = (id: string, patch: Partial<SocialCaptureLead>) =>
    setConfig({ ...config, captureLeads: config.captureLeads.map((x) =>
      x.id === id ? { ...x, ...patch } : x) });
  const addAsset = (asset?: Partial<SocialClientAsset>) => {
    const item: SocialClientAsset = {
      id: uid("material"), clientId: selectedClient, kind: "foto",
      title: "Novo material", url: "", storagePath: "", mime: "", tags: "",
      usageConfirmed: false, notes: "", createdAt: new Date().toISOString(),
      ...asset,
    };
    setConfig({ ...config, clientAssets: [item, ...config.clientAssets] });
    openEditor("material", item.id, "Adicionar material");
  };
  const patchAsset = (id: string, patch: Partial<SocialClientAsset>) =>
    setConfig({ ...config, clientAssets: config.clientAssets.map((x) =>
      x.id === id ? { ...x, ...patch } : x) });
  const uploadAsset = async (file: File) => {
    setBusy(true);
    try {
      const form = new FormData();
      form.set("action", "upload-asset");
      form.set("file", file);
      const response = await fetch("/api/social-media-hub", { method: "POST", body: form });
      const json = await response.json();
      if (!json.ok) throw new Error(json.error || "Falha no envio.");
      addAsset({ title: json.asset.title, storagePath: json.asset.storagePath,
        mime: json.asset.mime,
        kind: json.asset.mime.startsWith("video/") ? "video" : "foto" });
      setMsg("Arquivo enviado. Confira no card, marque o direito de uso e salve.");
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Erro no envio.");
    } finally { setBusy(false); }
  };
  const openAsset = async (asset: SocialClientAsset) => {
    if (asset.url) { window.open(asset.url, "_blank", "noopener"); return; }
    try {
      const json = await call({ action: "signed-asset", storagePath: asset.storagePath });
      window.open(json.url, "_blank", "noopener");
    } catch (error) { setMsg(error instanceof Error ? error.message : "Erro ao abrir."); }
  };
  const addFlow = () => { const id = uid("fluxo"); setConfig({ ...config, flows: [...config.flows, {
    id, accountId: account?.id || "", name: "Novo fluxo",
    trigger: "palavra_chave", keyword: account?.keyword || "", publicReply: "",
    directMessage: "", destination: "direct", enabled: false, requiresApproval: true,
  }] }); openEditor("fluxo", id, "Adicionar fluxo"); };
  const addMetric = () => { const id = uid("metrica"); setConfig({ ...config, metrics: [{
    id, accountId: account?.id || "",
    date: new Date().toISOString().slice(0, 10), followers: null, reach: null,
    views: null, interactions: null, profileVisits: null, linkClicks: null,
    directs: null, leads: null, sales: null, source: "manual", notes: "",
  }, ...config.metrics] }); openEditor("metrica", id, "Adicionar medição"); };

  return (
    <main className="page">
      <header className="page-head">
        <h1>Social Media Hub</h1>
      </header>
      {msg && <p className="alert alert-warn" role="status">{msg}</p>}

      <div className="tabs" role="tablist" aria-label="Social Media Hub">
        {SOCIAL_TABS.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id}
            className={tab === item.id ? "tab active" : "tab"}
            onClick={() => setTab(item.id)}>{item.label}</button>
        ))}
      </div>

      {["contas", "radar", "conteudo", "calendario", "threads", "padroes", "mensagens", "metricas"].includes(tab) && (
      <section className="card">
        <div className="form-grid">
          <label className="field">Conta em edição
            <select value={account?.id || ""} onChange={(e) => setSelectedAccount(e.target.value)}>
              {config.accounts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}{item.handle ? ` @${item.handle}` : " — sem usuário"}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-primary" disabled={busy} onClick={() => void save()}>
            Salvar tudo
          </button>
        </div>
      </section>
      )}

      {tab === "visao" && (
        <>
          <section className="card">
            <h2>Resumo da sua operação</h2>
            <div className="grid stats-grid">
              <article className="card"><h3>{config.accounts.length}</h3><p>Contas cadastradas</p></article>
              <article className="card"><h3>{config.competitors.length}</h3><p>Concorrentes no radar</p></article>
              <article className="card"><h3>{pending}</h3><p>Aguardando aprovação</p></article>
              <article className="card"><h3>{scheduled}</h3><p>Agendados</p></article>
              <article className="card"><h3>{config.clients.filter((x) => x.status === "ativo").length}</h3><p>Clientes Makers ativos</p></article>
              <article className="card"><h3>{config.captureLeads.filter((x) => x.status === "novo").length}</h3><p>Captação nova</p></article>
              <article className="card"><h3>{config.clientAssets.length}</h3><p>Materiais no banco dos clientes</p></article>
            </div>
            <p className="note">Métricas só manuais ou da API oficial.</p>
          </section>
          <section className="card">
            <h2>Contas</h2>
            {config.accounts.map((item) => (
              <p key={item.id}><strong>{item.label}</strong> {item.handle ? `@${item.handle}` : "— usuário não informado"} · {item.platform} · <span className="badge">{item.connected ? "conectada" : item.connectionStatus}</span></p>
            ))}
          </section>
          <section className="card">
            <h2>Últimos eventos</h2>
            {config.events.length ? config.events.slice(0, 10).map((event) => (
              <p key={event.id}><strong>{event.type}</strong> — {event.detail} <span className="badge">{event.status}</span></p>
            )) : <p>Nenhum evento ainda.</p>}
          </section>
        </>
      )}


      {tab === "makers" && (
        <>
          <section className="card">
            <h2>Pacotes Makers</h2>
            <p className="note">157 / 257 / 357 por mês · lançamento: 5 primeiros clientes ou até 31/01/2027.</p>
            <label className="field">ID da InVertex no Meta Business
              <input value={config.settings.metaBusinessId} inputMode="numeric" placeholder="ID que o cliente cola ao conceder acesso"
                onChange={(e) => setConfig({ ...config, settings: { ...config.settings, metaBusinessId: e.target.value.replace(/\D/g, "") } })} />
            </label>
            <button className="btn btn-secondary" disabled={busy} onClick={() => void save()}>Salvar ID Meta</button>{" "}
            <button className="btn btn-secondary" onClick={addPackage}>Adicionar pacote</button>
            {config.packages.map((pack) => (
              <article className="card" key={pack.id}>
                <h3>{pack.name} <span className="badge">{pack.monthlyPriceCents === null ? "preço a definir" : `R$ ${(pack.monthlyPriceCents / 100).toFixed(2).replace(".", ",")}/mês`}</span></h3>
                <button className="btn btn-secondary" onClick={() => openEditor("pacote", pack.id, "Editar pacote", false)}>Editar pacote</button>
              </article>
            ))}
          </section>
          <section className="card">
            <h2>Clientes do serviço</h2>
            <button className="btn btn-secondary" onClick={addClient}>Adicionar cliente Makers</button>
            {config.clients.map((client) => (
              <article className="card" key={client.id}>
                <h3>{client.businessName} <span className="badge">{client.status}</span></h3>
                <div className="form-grid">
                  <label className="field">Comércio<input value={client.businessName} onChange={(e) => patchClient(client.id, { businessName: e.target.value })} /></label>
                  <label className="field">Contato<input value={client.contactName} onChange={(e) => patchClient(client.id, { contactName: e.target.value })} /></label>
                  <label className="field">Instagram<input value={client.handle} placeholder="sem @" onChange={(e) => patchClient(client.id, { handle: e.target.value.replace(/^@/, "") })} /></label>
                  <label className="field">Pacote<select value={client.packageId} onChange={(e) => patchClient(client.id, { packageId: e.target.value })}>
                    {config.packages.map((pack) => <option key={pack.id} value={pack.id}>{pack.name}</option>)}
                  </select></label>
                  <label className="field">Etapa<select value={client.status} onChange={(e) => patchClient(client.id, { status: e.target.value as SocialClientService["status"] })}>
                    <option value="captacao">Captação</option><option value="onboarding">Onboarding</option>
                    <option value="producao">Produção</option><option value="aguardando_aprovacao">Aguardando aprovação</option>
                    <option value="ativo">Ativo</option><option value="pausado">Pausado</option><option value="encerrado">Encerrado</option>
                  </select></label>
                  <label className="field">Objetivo<textarea value={client.objective} onChange={(e) => patchClient(client.id, { objective: e.target.value })} /></label>
                  <label className="field">Oferta<textarea value={client.offer} onChange={(e) => patchClient(client.id, { offer: e.target.value })} /></label>
                  <label className="field">Palavra-chave<input value={client.keyword} onChange={(e) => patchClient(client.id, { keyword: e.target.value })} /></label>
                  <label className="field">WhatsApp do cliente<input value={client.whatsapp} inputMode="tel" onChange={(e) => patchClient(client.id, { whatsapp: e.target.value.replace(/\D/g, "") })} /></label>
                  <label className="field">Tom de voz<textarea value={client.tone} onChange={(e) => patchClient(client.id, { tone: e.target.value })} /></label>
                  <label className="field">Público<textarea value={client.audience} onChange={(e) => patchClient(client.id, { audience: e.target.value })} /></label>
                  <label className="field">Material que o cliente tem<textarea value={client.materialNotes} placeholder="fotos, vídeos, logo, depoimentos…" onChange={(e) => patchClient(client.id, { materialNotes: e.target.value })} /></label>
                  {(client.caktoSubscriptionId || client.email) && (
                    <p className="note">Cakto: {client.caktoSubscriptionId ? "assinatura ligada" : "sem assinatura ligada"}{client.email ? ` · ${client.email}` : ""}</p>
                  )}
                  <label className="field">Próximo relatório<input type="date" value={client.nextReportOn} onChange={(e) => patchClient(client.id, { nextReportOn: e.target.value })} /></label>
                  <label className="field">Observações<textarea value={client.notes} onChange={(e) => patchClient(client.id, { notes: e.target.value })} /></label>
                </div>
                <div className="form-grid">
                  <label className="field">Instagram do cliente (Meta parceiro)
                    <select value={client.metaPartnerStatus} onChange={(e) => patchClient(client.id, { metaPartnerStatus: e.target.value as SocialClientService["metaPartnerStatus"] })}>
                      <option value="nao_solicitado">Não solicitado</option>
                      <option value="solicitado">Solicitado — aguardando cliente</option>
                      <option value="conectado">Conectado — posso publicar</option>
                    </select></label>
                </div>
                <div className="actions">
                  <button className="btn btn-primary" disabled={busy} onClick={() => void openGuide(client)}>Enviar passo a passo pro cliente</button>
                  <button className="btn btn-secondary" onClick={() => { setSelectedClient(client.id); setTab("banco"); }}>Banco</button>
                  <button className="btn btn-secondary" onClick={() => { setSelectedClient(client.id); setTab("calendario"); }}>Calendário</button>
                </div>
              </article>
            ))}
          </section>
          <section className="card">
            <h2>Captação para o serviço</h2>
            
            <button className="btn btn-secondary" onClick={addCapture}>Adicionar interessado</button>
            {config.captureLeads.map((lead) => (
              <article className="card" key={lead.id}>
                <div className="form-grid">
                  <label className="field">Comércio<input value={lead.businessName} onChange={(e) => patchCapture(lead.id, { businessName: e.target.value })} /></label>
                  <label className="field">Instagram<input value={lead.handle} placeholder="sem @" onChange={(e) => patchCapture(lead.id, { handle: e.target.value.replace(/^@/, "") })} /></label>
                  <label className="field">Origem<input value={lead.source} onChange={(e) => patchCapture(lead.id, { source: e.target.value })} /></label>
                  <label className="field">Interesse<textarea value={lead.interest} onChange={(e) => patchCapture(lead.id, { interest: e.target.value })} /></label>
                  <label className="field">Etapa<select value={lead.status} onChange={(e) => patchCapture(lead.id, { status: e.target.value as SocialCaptureLead["status"] })}>
                    <option value="novo">Novo</option><option value="qualificando">Qualificando</option>
                    <option value="whatsapp">No WhatsApp</option><option value="proposta">Proposta</option>
                    <option value="cliente">Virou cliente</option><option value="perdido">Perdido</option>
                  </select></label>
                  <label className="field">Próxima ação<input value={lead.nextAction} onChange={(e) => patchCapture(lead.id, { nextAction: e.target.value })} /></label>
                </div>
              </article>
            ))}
          </section>
        </>
      )}

      {tab === "banco" && (
        <section className="card">
          <h2>Banco de conteúdo do cliente</h2>
          <p className="note">Fotos, vídeos, logo, artes, textos, depoimentos e referências de cada cliente. Material sem direito de uso confirmado não entra em publicação.</p>
          <div className="form-grid">
            <label className="field">Cliente<select value={selectedClient} onChange={(e) => setSelectedClient(e.target.value)}>
              <option value="">Escolha o cliente</option>
              {config.clients.map((client) => <option key={client.id} value={client.id}>{client.businessName}</option>)}
            </select></label>
            <label className="field">Enviar arquivo<input type="file" accept="image/*,video/*,application/pdf,text/plain" disabled={!selectedClient || busy}
              onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadAsset(file); e.target.value = ""; }} /></label>
            <button className="btn btn-secondary" disabled={!selectedClient} onClick={() => addAsset()}>Adicionar material por link</button>
          </div>
          {!config.clients.length && <p>Cadastre um cliente na aba Social Media / Makers primeiro.</p>}
          {config.clientAssets.filter((asset) => !selectedClient || asset.clientId === selectedClient).map((asset) => (
            <article className="card" key={asset.id}>
              <h3>{asset.title} <span className="badge">{asset.usageConfirmed ? "uso confirmado" : "uso não confirmado"}</span></h3>
              <div className="form-grid">
                <label className="field">Cliente<select value={asset.clientId} onChange={(e) => patchAsset(asset.id, { clientId: e.target.value })}>
                  {config.clients.map((client) => <option key={client.id} value={client.id}>{client.businessName}</option>)}
                </select></label>
                <label className="field">Tipo<select value={asset.kind} onChange={(e) => patchAsset(asset.id, { kind: e.target.value as SocialClientAsset["kind"] })}>
                  <option value="foto">Foto</option><option value="video">Vídeo</option><option value="logo">Logo</option>
                  <option value="arte">Arte</option><option value="texto">Texto</option><option value="depoimento">Depoimento</option>
                  <option value="referencia">Referência</option><option value="outro">Outro</option>
                </select></label>
                <label className="field">Título<input value={asset.title} onChange={(e) => patchAsset(asset.id, { title: e.target.value })} /></label>
                <label className="field">Link (se não enviou arquivo)<input value={asset.url} placeholder="https://…" onChange={(e) => patchAsset(asset.id, { url: e.target.value })} /></label>
                <label className="field">Etiquetas<input value={asset.tags} placeholder="fachada, equipe, produto" onChange={(e) => patchAsset(asset.id, { tags: e.target.value })} /></label>
                <label className="field">Observações<textarea value={asset.notes} onChange={(e) => patchAsset(asset.id, { notes: e.target.value })} /></label>
              </div>
              <label><input type="checkbox" checked={asset.usageConfirmed} onChange={(e) => patchAsset(asset.id, { usageConfirmed: e.target.checked })} /> Cliente confirmou o direito de uso</label>
              {(asset.url || asset.storagePath) && (
                <div className="actions"><button className="btn btn-secondary" disabled={busy} onClick={() => void openAsset(asset)}>Abrir material</button></div>
              )}
            </article>
          ))}
        </section>
      )}

      {tab === "contas" && account && (
        <section className="card">
          {connectionNote && <p className="note">{connectionNote}</p>}
          <h2>Contas e conexão</h2>
          <div className="actions">
            <button className="btn btn-secondary" onClick={() => addAccount("instagram")}>Adicionar Instagram</button>
            <button className="btn btn-secondary" onClick={() => addAccount("threads")}>Adicionar Threads</button>
          </div>
          <div className="form-grid">
            <label className="field">Nome interno<input value={account.label} onChange={(e) => patchAccount({ label: e.target.value })} /></label>
            <label className="field">Usuário<input value={account.handle} placeholder="sem @"
              onChange={(e) => patchAccount({ handle: e.target.value.replace(/^@/, "") })} /></label>
            <label className="field">Tipo<select value={account.type}
              onChange={(e) => patchAccount({ type: e.target.value as SocialAccount["type"] })}>
              <option value="pessoal">Pessoal</option><option value="empresa">Empresa</option><option value="outro">Outro</option>
            </select></label>
            <label className="field">WhatsApp de vendas<input value={account.whatsapp} inputMode="tel"
              onChange={(e) => patchAccount({ whatsapp: e.target.value.replace(/\D/g, "") })} /></label>
            <label className="field">Tom de voz<textarea value={account.tone} onChange={(e) => patchAccount({ tone: e.target.value })} /></label>
            <label className="field">Público<textarea value={account.audience} onChange={(e) => patchAccount({ audience: e.target.value })} /></label>
            <label className="field">Objetivo<textarea value={account.objective} onChange={(e) => patchAccount({ objective: e.target.value })} /></label>
          </div>
          <p><span className="badge">{account.connected ? "Conectada" : account.connectionStatus}</span></p>
          <p className="note">A conexão real será feita pela Meta para cada conta, com as permissões aprovadas. Senha do Instagram nunca é pedida aqui.</p>
          <label><input type="checkbox" checked={account.paused}
            onChange={(e) => patchAccount({ paused: e.target.checked })} /> Pausar automações desta conta</label>
        </section>
      )}

      {tab === "radar" && (
        <>
          <section className="card">
            <h2>Concorrentes e referências</h2>
            <button className="btn btn-secondary" onClick={addCompetitor}>Adicionar concorrente</button>
            {config.competitors.map((item) => (
              <div className="form-grid" key={item.id}>
                <label className="field">Conta<select value={item.accountId}
                  onChange={(e) => setConfig({ ...config, competitors: config.competitors.map((x) => x.id === item.id ? { ...x, accountId: e.target.value } : x) })}>
                  {config.accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                </select></label>
                <label className="field">Usuário<input value={item.handle}
                  onChange={(e) => setConfig({ ...config, competitors: config.competitors.map((x) => x.id === item.id ? { ...x, handle: e.target.value.replace(/^@/, "") } : x) })} /></label>
                <label className="field">Nicho<input value={item.niche}
                  onChange={(e) => setConfig({ ...config, competitors: config.competitors.map((x) => x.id === item.id ? { ...x, niche: e.target.value } : x) })} /></label>
                <label className="field">Prioridade<select value={item.priority}
                  onChange={(e) => setConfig({ ...config, competitors: config.competitors.map((x) => x.id === item.id ? { ...x, priority: e.target.value as typeof item.priority } : x) })}>
                  <option value="alta">Alta</option><option value="media">Média</option><option value="baixa">Baixa</option>
                </select></label>
              </div>
            ))}
          </section>
          <section className="card">
            <h2>Tendências e índice de viralização</h2>
            <p className="note">Índice de 0 a 100, estimativa transparente. Sem dado público, a confiança cai; salvamentos e compartilhamentos nunca são inventados.</p>
            <button className="btn btn-secondary" onClick={addTrend}>Adicionar conteúdo observado</button>
            {config.trends.map((trend) => {
              const result = viralScore(trend);
              const patch = (value: Partial<SocialTrend>) => setConfig({
                ...config, trends: config.trends.map((x) => x.id === trend.id ? { ...x, ...value } : x),
              });
              const numberField = (label: string, key: keyof SocialTrend) => (
                <label className="field">{label}<input type="number" min="0"
                  value={trend[key] === null ? "" : String(trend[key])}
                  onChange={(e) => patch({ [key]: e.target.value === "" ? null : Number(e.target.value) } as Partial<SocialTrend>)} /></label>
              );
              return (
                <article className="card" key={trend.id}>
                  <h3>{trend.theme || trend.hook || "Conteúdo observado"} — {result.score}/100</h3>
                  <p>Confiança {result.confidence}{result.missing.length ? ` · sem dado: ${result.missing.join(", ")}` : ""}</p>
                  <p className="note">Velocidade {result.parts.velocidade}/30 · visualizações relativas {result.parts.visualizacoesRelativas}/20 · profundidade {result.parts.profundidade}/20 · gancho {result.parts.gancho}/10 · tendência {result.parts.tendencia}/10 · adequação {result.parts.adequacao}/10</p>
                  <div className="form-grid">
                    <label className="field">Concorrente<input value={trend.competitor} onChange={(e) => patch({ competitor: e.target.value })} /></label>
                    <label className="field">URL pública<input value={trend.url} onChange={(e) => patch({ url: e.target.value })} /></label>
                    <label className="field">Formato<input value={trend.format} onChange={(e) => patch({ format: e.target.value })} /></label>
                    <label className="field">Tema<input value={trend.theme} onChange={(e) => patch({ theme: e.target.value })} /></label>
                    <label className="field">Gancho<textarea value={trend.hook} onChange={(e) => patch({ hook: e.target.value })} /></label>
                    {numberField("Visualizações", "views")}
                    {numberField("Média do perfil", "profileAverageViews")}
                    {numberField("Curtidas", "likes")}
                    {numberField("Comentários", "comments")}
                    {numberField("Compartilhamentos", "shares")}
                    {numberField("Salvamentos", "saves")}
                    {numberField("Idade em horas", "ageHours")}
                    {numberField("Nota do gancho 0–10", "hookScore")}
                    {numberField("Nota da tendência 0–10", "trendScore")}
                    {numberField("Adequação 0–10", "fitScore")}
                  </div>
                  <button className="btn btn-primary" onClick={() => addContent(trend)}>Modelar ideia</button>
                </article>
              );
            })}
          </section>
        </>
      )}

      {(tab === "conteudo" || tab === "calendario" || tab === "threads") && (
        <section className="card">
          <h2>{tab === "threads" ? "Threads" : tab === "calendario" ? "Calendário e aprovações" : "Conteúdo e roteiros"}</h2>
          <p className="note">Editar um conteúdo cria nova versão e cancela a aprovação anterior. Publicação automática fica desligada.</p>
          <button className="btn btn-secondary" onClick={() => addContent()}>Adicionar conteúdo</button>
          {config.contents
            .filter((item) => tab !== "threads" || item.platform === "threads")
            .map((item) => (
              <article className="card" key={item.id}>
                <h3>{item.title} <span className="badge">{statusLabel[item.status]}</span></h3>
                <p>{accountName(item.accountId)} · versão {item.version}
                  {item.approvedVersion === item.version ? " · versão exata aprovada" : " · sem aprovação da versão atual"}</p>
                <div className="form-grid">
                  <label className="field">Conta<select value={item.accountId}
                    onChange={(e) => patchContent(item.id, { accountId: e.target.value })}>
                    {config.accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                  </select></label>
                  <label className="field">Cliente Makers<select value={item.clientId}
                    onChange={(e) => patchContent(item.id, { clientId: e.target.value })}>
                    <option value="">Conta própria</option>
                    {config.clients.map((client) => <option key={client.id} value={client.id}>{client.businessName}</option>)}
                  </select></label>
                  <label className="field">Plataforma<select value={item.platform}
                    onChange={(e) => patchContent(item.id, { platform: e.target.value as SocialContent["platform"] })}>
                    <option value="instagram">Instagram</option><option value="threads">Threads</option>
                  </select></label>
                  <label className="field">Formato<input value={item.format} onChange={(e) => patchContent(item.id, { format: e.target.value })} /></label>
                  <label className="field">Título<input value={item.title} onChange={(e) => patchContent(item.id, { title: e.target.value })} /></label>
                  <label className="field">Objetivo<input value={item.objective} onChange={(e) => patchContent(item.id, { objective: e.target.value })} /></label>
                  <label className="field">Gancho<textarea value={item.hook} onChange={(e) => patchContent(item.id, { hook: e.target.value })} /></label>
                  <label className="field">Roteiro / páginas<textarea value={item.script} onChange={(e) => patchContent(item.id, { script: e.target.value })} /></label>
                  <label className="field">Cenas / edição<textarea value={item.scenes} onChange={(e) => patchContent(item.id, { scenes: e.target.value })} /></label>
                  <label className="field">Legenda<textarea value={item.caption} onChange={(e) => patchContent(item.id, { caption: e.target.value })} /></label>
                  <label className="field">Hashtags<input value={item.hashtags} onChange={(e) => patchContent(item.id, { hashtags: e.target.value })} /></label>
                  <label className="field">CTA<input value={item.cta} onChange={(e) => patchContent(item.id, { cta: e.target.value })} /></label>
                  <label className="field">Mídia https<input value={item.mediaUrl} onChange={(e) => patchContent(item.id, { mediaUrl: e.target.value })} /></label>
                  <label className="field">Status<select value={item.status}
                    onChange={(e) => patchContent(item.id, { status: e.target.value as SocialContent["status"] })}>
                    {Object.entries(statusLabel).map(([value, label]) =>
                      <option key={value} value={value}>{label}</option>)}
                  </select></label>
                  <label className="field">Agendar para<input type="datetime-local" value={item.scheduledAt}
                    onChange={(e) => patchContent(item.id, { scheduledAt: e.target.value })} /></label>
                </div>
                <div className="actions">
                  <button className="btn btn-secondary" disabled={busy} onClick={() => void save()}>Salvar conteúdo</button>
                  <button className="btn btn-primary" disabled={busy} onClick={async () => {
                    try {
                      await call({ action: "save", config });
                      await call({ action: "approve-content", contentId: item.id });
                    } catch (error) { setMsg(error instanceof Error ? error.message : "Erro ao aprovar."); }
                  }}>Aprovar versão exata</button>
                </div>
              </article>
            ))}
        </section>
      )}

      {tab === "padroes" && (
        <section className="card">
          <h2>Padrões por conta</h2>
          <p className="note">InVertex e pessoal têm padrões separados. Você pode criar vários e testar sem apagar os anteriores.</p>
          <button className="btn btn-secondary" onClick={addPattern}>Adicionar padrão</button>
          {config.patterns.map((pattern) => {
            const patch = (value: Partial<SocialPattern>) => setConfig({
              ...config, patterns: config.patterns.map((x) => x.id === pattern.id ? { ...x, ...value } : x),
            });
            return (
              <article className="card" key={pattern.id}>
                <h3>{pattern.name}</h3>
                <div className="form-grid">
                  <label className="field">Conta<select value={pattern.accountId} onChange={(e) => patch({ accountId: e.target.value })}>
                    {config.accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                  </select></label>
                  <label className="field">Tipo<select value={pattern.kind} onChange={(e) => patch({ kind: e.target.value as SocialPattern["kind"] })}>
                    <option value="carrossel">Carrossel</option><option value="reel_ia">Reel com IA</option>
                    <option value="video_rosto">Vídeo com rosto</option><option value="post">Post</option>
                    <option value="stories">Stories</option><option value="threads">Threads</option>
                  </select></label>
                  <label className="field">Nome<input value={pattern.name} onChange={(e) => patch({ name: e.target.value })} /></label>
                  <label className="field">Estrutura<textarea value={pattern.structure} onChange={(e) => patch({ structure: e.target.value })} /></label>
                  <label className="field">Visual<textarea value={pattern.visual} onChange={(e) => patch({ visual: e.target.value })} /></label>
                  <label className="field">Edição<textarea value={pattern.editing} onChange={(e) => patch({ editing: e.target.value })} /></label>
                  <label className="field">Legenda<textarea value={pattern.caption} onChange={(e) => patch({ caption: e.target.value })} /></label>
                  <label className="field">Hashtags<input value={pattern.hashtags} onChange={(e) => patch({ hashtags: e.target.value })} /></label>
                  <label className="field">CTA<input value={pattern.cta} onChange={(e) => patch({ cta: e.target.value })} /></label>
                </div>
                <label><input type="checkbox" checked={pattern.active}
                  onChange={(e) => patch({ active: e.target.checked })} /> Padrão ativo</label>
              </article>
            );
          })}
        </section>
      )}

      {tab === "mensagens" && account && (
        <>
          <section className="card">
            <h2>Mensagens da conta {account.label}</h2>
            <div className="form-grid">
              <label><input type="checkbox" checked={account.welcomeEnabled}
                onChange={(e) => patchAccount({ welcomeEnabled: e.target.checked })} /> Boas-vindas a novo seguidor</label>
              <label className="field">Mensagem de boas-vindas<textarea value={account.welcomeMessage}
                onChange={(e) => patchAccount({ welcomeMessage: e.target.value })} /></label>
              <label><input type="checkbox" checked={account.keywordEnabled}
                onChange={(e) => patchAccount({ keywordEnabled: e.target.checked })} /> Palavra-chave no comentário</label>
              <label className="field">Palavra-chave<input value={account.keyword}
                onChange={(e) => patchAccount({ keyword: e.target.value })} /></label>
              <label className="field">Resposta pública<textarea value={account.keywordReply}
                onChange={(e) => patchAccount({ keywordReply: e.target.value })} /></label>
              <label className="field">Mensagem no Direct<textarea value={account.keywordDirect}
                onChange={(e) => patchAccount({ keywordDirect: e.target.value })} /></label>
              <label className="field">Outro comentário<textarea value={account.fallbackMessage}
                onChange={(e) => patchAccount({ fallbackMessage: e.target.value })} /></label>
              <label className="field">Intenção de venda → WhatsApp<textarea value={account.salesMessage}
                onChange={(e) => patchAccount({ salesMessage: e.target.value })} /></label>
            </div>
            <p className="note">Preço, desconto, promessa, contrato e cobrança sempre exigem aprovação humana. Se a pessoa responder, a conversa continua e a intenção de venda direciona ao WhatsApp do dono da conta.</p>
            <h3>Testar sem enviar</h3>
            <div className="form-grid">
              <label className="field">Evento<select value={testType} onChange={(e) => setTestType(e.target.value)}>
                <option value="novo_seguidor">Novo seguidor</option>
                <option value="comentario">Comentário</option>
                <option value="direct">Direct</option>
              </select></label>
              <label className="field">Texto recebido<input value={testText} onChange={(e) => setTestText(e.target.value)} /></label>
              <button className="btn btn-primary" disabled={busy} onClick={async () => {
                try {
                  await call({ action: "save", config });
                  const json = await call({ action: "test-automation", accountId: account.id,
                    eventType: testType, text: testText });
                  setTestResult(`${json.result.action}: ${json.result.detail}`);
                } catch (error) { setMsg(error instanceof Error ? error.message : "Erro no teste."); }
              }}>Testar automação</button>
            </div>
            {testResult && <p className="alert alert-ok">{testResult}</p>}
          </section>
          <section className="card">
            <h2>Fluxos adicionais</h2>
            <button className="btn btn-secondary" onClick={addFlow}>Adicionar fluxo</button>
            {config.flows.map((flow) => (
              <article className="card" key={flow.id}>
                <div className="form-grid">
                  <label className="field">Nome<input value={flow.name}
                    onChange={(e) => setConfig({ ...config, flows: config.flows.map((x) => x.id === flow.id ? { ...x, name: e.target.value } : x) })} /></label>
                  <label className="field">Gatilho<select value={flow.trigger}
                    onChange={(e) => setConfig({ ...config, flows: config.flows.map((x) => x.id === flow.id ? { ...x, trigger: e.target.value as typeof flow.trigger } : x) })}>
                    <option value="novo_seguidor">Novo seguidor</option>
                    <option value="palavra_chave">Palavra-chave</option>
                    <option value="comentario">Comentário</option>
                    <option value="direct">Direct</option>
                    <option value="intencao_venda">Intenção de venda</option>
                  </select></label>
                  <label className="field">Palavra-chave<input value={flow.keyword}
                    onChange={(e) => setConfig({ ...config, flows: config.flows.map((x) => x.id === flow.id ? { ...x, keyword: e.target.value } : x) })} /></label>
                  <label className="field">Resposta pública<textarea value={flow.publicReply}
                    onChange={(e) => setConfig({ ...config, flows: config.flows.map((x) => x.id === flow.id ? { ...x, publicReply: e.target.value } : x) })} /></label>
                  <label className="field">Direct<textarea value={flow.directMessage}
                    onChange={(e) => setConfig({ ...config, flows: config.flows.map((x) => x.id === flow.id ? { ...x, directMessage: e.target.value } : x) })} /></label>
                  <label className="field">Destino<select value={flow.destination}
                    onChange={(e) => setConfig({ ...config, flows: config.flows.map((x) => x.id === flow.id ? { ...x, destination: e.target.value as typeof flow.destination } : x) })}>
                    <option value="direct">Direct</option><option value="whatsapp">WhatsApp</option><option value="humano">Humano</option>
                  </select></label>
                </div>
                <label><input type="checkbox" checked={flow.enabled}
                  onChange={(e) => setConfig({ ...config, flows: config.flows.map((x) => x.id === flow.id ? { ...x, enabled: e.target.checked } : x) })} /> Fluxo ativo quando a conexão oficial permitir</label>
              </article>
            ))}
          </section>
        </>
      )}

      {tab === "metricas" && (
        <section className="card">
          <h2>Métricas reais</h2>
          <p className="note">Registre manualmente ou aguarde a API oficial. A tela identifica a origem e não completa número faltante.</p>
          <button className="btn btn-secondary" onClick={addMetric}>Adicionar medição</button>
          {latestMetrics.map((metric) => (
            <article className="card" key={metric.id}>
              <h3>{accountName(metric.accountId)} · {metric.date} · {metric.source === "manual" ? "manual" : "API oficial"}</h3>
              <div className="form-grid">
                {(["followers", "reach", "views", "interactions", "profileVisits",
                  "linkClicks", "directs", "leads", "sales"] as const).map((key) => (
                  <label className="field" key={key}>{{
                    followers: "Seguidores", reach: "Alcance", views: "Visualizações",
                    interactions: "Interações", profileVisits: "Visitas ao perfil",
                    linkClicks: "Cliques no link", directs: "Directs", leads: "Leads", sales: "Vendas",
                  }[key]}<input type="number" min="0" value={metric[key] ?? ""}
                    onChange={(e) => setConfig({ ...config, metrics: config.metrics.map((x) =>
                      x.id === metric.id ? { ...x, [key]: e.target.value === "" ? null : Number(e.target.value) } : x) })} /></label>
                ))}
              </div>
            </article>
          ))}
        </section>
      )}

      {tab === "configuracoes" && (
        <>
          <section className="card">
            <h2>IA por função</h2>
            <p className="note">Escolha Muse, Claude Code, Codex ou um modelo grátis do InVertex AI Hub para cada frente.</p>
            <div className="form-grid">
              {SOCIAL_AI_FUNCTIONS.map((fn) => (
                <label className="field" key={fn.id}>{fn.label}
                  <select value={config.aiAssignments[fn.id] || "agent:muse"}
                    onChange={(e) => setConfig({ ...config, aiAssignments: {
                      ...config.aiAssignments, [fn.id]: e.target.value,
                    } })}>
                    {aiOptions.map((option) =>
                      <option key={option.ref} value={option.ref}>{option.label}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <h3>Gerar ou registrar tarefa</h3>
            <div className="form-grid">
              <label className="field">Função<select value={aiFunction} onChange={(e) => setAiFunction(e.target.value)}>
                {SOCIAL_AI_FUNCTIONS.map((fn) => <option key={fn.id} value={fn.id}>{fn.label}</option>)}
              </select></label>
              <label className="field">Cliente Makers (opcional)<select value={selectedClient} onChange={(e) => setSelectedClient(e.target.value)}>
                <option value="">Conta própria</option>
                {config.clients.map((client) => <option key={client.id} value={client.id}>{client.businessName}</option>)}
              </select></label>
              <label className="field">Pedido<textarea value={prompt} onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ex.: crie 5 ideias de carrossel para comércios sem site, com gancho, páginas, legenda, 5 hashtags e CTA SITE" /></label>
              <button className="btn btn-primary" disabled={busy} onClick={async () => {
                try {
                  await call({ action: "save", config });
                  const json = await call({ action: "generate", function: aiFunction,
                    accountId: account?.id, clientId: selectedClient, prompt });
                  setAiResult(json.result?.text || "Concluído.");
                } catch (error) { setMsg(error instanceof Error ? error.message : "Erro na geração."); }
              }}>Executar com a IA escolhida</button>
            </div>
            {aiResult && <pre className="alert" style={{ whiteSpace: "pre-wrap" }}>{aiResult}</pre>}
          </section>
          <section className="card">
            <h2>Regras gerais</h2>
            <div className="form-grid">
              <label className="field">Hashtags por publicação<input type="number" min="0" max="30"
                value={config.settings.hashtagCount}
                onChange={(e) => setConfig({ ...config, settings: {
                  ...config.settings, hashtagCount: Number(e.target.value),
                } })} /></label>
              <label className="field">Frequência<input value={config.settings.frequency}
                onChange={(e) => setConfig({ ...config, settings: { ...config.settings, frequency: e.target.value } })} /></label>
              <label className="field">Horários preferidos<input value={config.settings.preferredTimes}
                onChange={(e) => setConfig({ ...config, settings: { ...config.settings, preferredTimes: e.target.value } })} /></label>
              <label className="field">Palavras/promessas proibidas<textarea value={config.settings.forbiddenWords}
                onChange={(e) => setConfig({ ...config, settings: { ...config.settings, forbiddenWords: e.target.value } })} /></label>
              <label className="field">Ofertas<textarea value={config.settings.offers}
                onChange={(e) => setConfig({ ...config, settings: { ...config.settings, offers: e.target.value } })} /></label>
            </div>
            <label><input type="checkbox" checked={config.settings.alertOwner}
              onChange={(e) => setConfig({ ...config, settings: {
                ...config.settings, alertOwner: e.target.checked,
              } })} /> Avisar o dono da conta em conversa de venda</label>
            <p className="note">Publicação automática: desligada. Aprovação da versão exata continua obrigatória.</p>
            <button className="btn btn-primary" disabled={busy} onClick={() => void save()}>Salvar configurações</button>
          </section>
        </>
      )}

      {editor && (() => {
        const key = editorCollection(editor.kind);
        const item = (config[key] as { id: string }[])
          .find((x) => x.id === editor.id) as Record<string, unknown> | undefined;
        if (!item) return null;
        const patch = (value: Record<string, unknown>) => {
          if (editor.kind === "conteudo") {
            patchContent(editor.id, value as Partial<SocialContent>);
            return;
          }
          const list = config[key] as { id: string }[];
          setConfig({ ...config, [key]: list.map((x) =>
            x.id === editor.id ? { ...x, ...value } : x) });
        };
        type FieldDef = [string, string, string?, [string, string][]?];
        const fields: Record<EditorKind, FieldDef[]> = {
          pacote: [["name", "Nome"], ["deliverables", "O que entra", "textarea"],
            ["carouselsPerMonth", "Carrosséis/mês", "number"],
            ["videosPerMonth", "Vídeos/mês", "number"],
            ["storiesPerMonth", "Stories/mês", "number"],
            ["monthlyPriceCents", "Preço mensal (R$)", "price"],
            ["captureIncluded", "Captação incluída", "checkbox"],
            ["calendarIncluded", "Calendário incluído", "checkbox"],
            ["reportIncluded", "Relatório incluído", "checkbox"],
            ["active", "Pacote ativo", "checkbox"]],
          cliente: [["businessName", "Comércio"], ["contactName", "Contato"],
            ["handle", "Instagram (sem @)"], ["packageId", "Pacote", "package"],
            ["status", "Etapa", "select", [["captacao", "Captação"], ["onboarding", "Onboarding"], ["producao", "Produção"], ["aguardando_aprovacao", "Aguardando aprovação"], ["ativo", "Ativo"], ["pausado", "Pausado"], ["encerrado", "Encerrado"]]],
            ["objective", "Objetivo", "textarea"], ["offer", "Oferta", "textarea"],
            ["keyword", "Palavra-chave"], ["whatsapp", "WhatsApp do cliente", "tel"],
            ["tone", "Tom de voz", "textarea"], ["audience", "Público", "textarea"],
            ["materialNotes", "Material que o cliente tem", "textarea"],
            ["nextReportOn", "Próximo relatório", "date"], ["notes", "Observações", "textarea"]],
          interessado: [["businessName", "Comércio"], ["handle", "Instagram (sem @)"],
            ["source", "Origem"], ["interest", "Interesse", "textarea"],
            ["status", "Etapa", "select", [["novo", "Novo"], ["qualificando", "Qualificando"], ["whatsapp", "No WhatsApp"], ["proposta", "Proposta"], ["cliente", "Virou cliente"], ["perdido", "Perdido"]]],
            ["nextAction", "Próxima ação"], ["notes", "Observações", "textarea"]],
          material: [["clientId", "Cliente", "client"],
            ["kind", "Tipo", "select", [["foto", "Foto"], ["video", "Vídeo"], ["logo", "Logo"], ["arte", "Arte"], ["texto", "Texto"], ["depoimento", "Depoimento"], ["referencia", "Referência"], ["outro", "Outro"]]],
            ["title", "Título"], ["url", "Link (se não enviou arquivo)"],
            ["tags", "Etiquetas"], ["notes", "Observações", "textarea"],
            ["usageConfirmed", "Cliente confirmou o direito de uso", "checkbox"]],
          conta: [["label", "Nome interno"], ["handle", "Usuário (sem @)"],
            ["type", "Tipo", "select", [["pessoal", "Pessoal"], ["empresa", "Empresa"], ["outro", "Outro"]]],
            ["whatsapp", "WhatsApp de vendas", "tel"], ["tone", "Tom de voz", "textarea"],
            ["audience", "Público", "textarea"], ["objective", "Objetivo", "textarea"]],
          concorrente: [["accountId", "Conta", "account"], ["handle", "Usuário (sem @)"],
            ["niche", "Nicho"],
            ["priority", "Prioridade", "select", [["alta", "Alta"], ["media", "Média"], ["baixa", "Baixa"]]],
            ["notes", "Observações", "textarea"]],
          tendencia: [["accountId", "Conta", "account"], ["competitor", "Concorrente"],
            ["url", "URL pública"], ["format", "Formato"], ["theme", "Tema"],
            ["hook", "Gancho", "textarea"], ["views", "Visualizações", "number"],
            ["profileAverageViews", "Média do perfil", "number"],
            ["likes", "Curtidas", "number"], ["comments", "Comentários", "number"],
            ["shares", "Compartilhamentos", "number"], ["saves", "Salvamentos", "number"],
            ["ageHours", "Idade em horas", "number"],
            ["hookScore", "Nota do gancho 0–10", "number"],
            ["trendScore", "Nota da tendência 0–10", "number"],
            ["fitScore", "Adequação 0–10", "number"], ["notes", "Observações", "textarea"]],
          conteudo: [["accountId", "Conta", "account"], ["clientId", "Cliente Makers", "client-optional"],
            ["platform", "Plataforma", "select", [["instagram", "Instagram"], ["threads", "Threads"]]],
            ["format", "Formato"], ["title", "Título"], ["objective", "Objetivo"],
            ["hook", "Gancho", "textarea"], ["script", "Roteiro / páginas", "textarea"],
            ["scenes", "Cenas / edição", "textarea"], ["caption", "Legenda", "textarea"],
            ["hashtags", "Hashtags"], ["cta", "CTA"], ["mediaUrl", "Mídia https"],
            ["status", "Status", "select", Object.entries(statusLabel)],
            ["scheduledAt", "Agendar para", "datetime-local"], ["notes", "Observações", "textarea"]],
          padrao: [["accountId", "Conta", "account"],
            ["kind", "Tipo", "select", [["carrossel", "Carrossel"], ["reel_ia", "Reel com IA"], ["video_rosto", "Vídeo com rosto"], ["post", "Post"], ["stories", "Stories"], ["threads", "Threads"]]],
            ["name", "Nome"], ["structure", "Estrutura", "textarea"],
            ["visual", "Visual", "textarea"], ["editing", "Edição", "textarea"],
            ["caption", "Legenda", "textarea"], ["hashtags", "Hashtags"], ["cta", "CTA"],
            ["active", "Padrão ativo", "checkbox"]],
          fluxo: [["name", "Nome"],
            ["trigger", "Gatilho", "select", [["novo_seguidor", "Novo seguidor"], ["palavra_chave", "Palavra-chave"], ["comentario", "Comentário"], ["direct", "Direct"], ["intencao_venda", "Intenção de venda"]]],
            ["keyword", "Palavra-chave"], ["publicReply", "Resposta pública", "textarea"],
            ["directMessage", "Direct", "textarea"],
            ["destination", "Destino", "select", [["direct", "Direct"], ["whatsapp", "WhatsApp"], ["humano", "Humano"]]],
            ["enabled", "Fluxo ativo quando a conexão oficial permitir", "checkbox"]],
          metrica: [["accountId", "Conta", "account"], ["date", "Data", "date"],
            ["followers", "Seguidores", "number"], ["reach", "Alcance", "number"],
            ["views", "Visualizações", "number"], ["interactions", "Interações", "number"],
            ["profileVisits", "Visitas ao perfil", "number"],
            ["linkClicks", "Cliques no link", "number"], ["directs", "Directs", "number"],
            ["leads", "Leads", "number"], ["sales", "Vendas", "number"],
            ["notes", "Observações", "textarea"]],
        };
        const renderField = ([field, label, type = "text", options]: FieldDef) => {
          const value = item[field];
          if (type === "checkbox") return (
            <label key={field}><input type="checkbox" checked={Boolean(value)}
              onChange={(e) => patch({ [field]: e.target.checked })} /> {label}</label>
          );
          const selectOptions = type === "account"
            ? config.accounts.map((a) => [a.id, a.label] as [string, string])
            : type === "package"
              ? config.packages.map((a) => [a.id, a.name] as [string, string])
              : type === "client"
                ? config.clients.map((a) => [a.id, a.businessName] as [string, string])
                : type === "client-optional"
                  ? [["", "Conta própria"] as [string, string],
                    ...config.clients.map((a) => [a.id, a.businessName] as [string, string])]
                  : options;
          return (
            <label className="field" key={field}>{label}
              {type === "textarea"
                ? <textarea value={String(value ?? "")}
                    onChange={(e) => patch({ [field]: e.target.value })} />
                : selectOptions
                  ? <select value={String(value ?? "")}
                      onChange={(e) => patch({ [field]: e.target.value })}>
                      {selectOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  : <input type={type === "price" || type === "number" ? "number" : type}
                      inputMode={type === "tel" ? "tel" : undefined}
                      min={type === "number" || type === "price" ? "0" : undefined}
                      step={type === "price" ? "0.01" : undefined}
                      value={type === "price"
                        ? (value === null || value === undefined ? "" : Number(value) / 100)
                        : String(value ?? "")}
                      onChange={(e) => patch({ [field]:
                        type === "price"
                          ? (e.target.value === "" ? null : Math.round(Number(e.target.value) * 100))
                          : type === "number"
                            ? (e.target.value === "" ? null : Number(e.target.value))
                            : type === "tel" ? e.target.value.replace(/\D/g, "")
                            : field === "handle" ? e.target.value.replace(/^@/, "")
                            : e.target.value })} />}
            </label>
          );
        };
        return (
          <Modal open wide title={editor.title} onClose={closeEditor} busy={busy}
            error={msg && msg !== "Carregando…" ? msg : null}
            footer={<>
              <button type="button" className="btn btn-ghost" disabled={busy}
                onClick={closeEditor}>Cancelar</button>
              <button type="button" className="btn btn-primary" disabled={busy}
                onClick={async () => { if (await save()) setEditor(null); }}>
                {busy ? "Salvando…" : "Salvar"}
              </button>
            </>}>
            <div className="form-grid">{fields[editor.kind].map(renderField)}</div>
          </Modal>
        );
      })()}
      {guideClient && (
        <Modal open title={`Enviar para ${guideClient.businessName}`} onClose={() => setGuideClient(null)}>
          <label className="field">Cliente no WhatsApp Auto
            <select value={guideConversation} onChange={(e) => setGuideConversation(e.target.value)}>
              <option value="">Selecione a conversa</option>
              {conversations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company_name || c.contact_name || c.contact_phone} · {c.contact_phone}
                </option>
              ))}
            </select></label>
          {!conversations.length && <p className="note">Nenhuma conversa real no WhatsApp Auto ainda. Copie a mensagem abaixo e envie pelo canal que tiver.</p>}
          <label className="field">Mensagem<textarea readOnly rows={10}
            value={metaPartnerGuideMessage(guideClient, config.settings.metaBusinessId)} /></label>
          {!config.settings.metaBusinessId && <p className="note">Preencha o ID da InVertex no Meta Business acima e salve antes de enviar.</p>}
          <div className="actions">
            <button className="btn btn-secondary" onClick={() => void navigator.clipboard?.writeText(
              metaPartnerGuideMessage(guideClient, config.settings.metaBusinessId))}>Copiar mensagem</button>
            <button className="btn btn-primary" disabled={busy || !guideConversation || !config.settings.metaBusinessId}
              onClick={() => void sendGuide()}>Enviar no WhatsApp Auto</button>
          </div>
        </Modal>
      )}
    </main>
  );
}
