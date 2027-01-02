"use client";
import { displayLabel, parseReais, reaisInput } from "@/lib/domain/display-text";
import { useEffect, useMemo, useState } from "react";
import {
  manualMetricsToText, parseManualMetrics,
} from "@/lib/domain/automations";
import { createClient } from "@/lib/supabase/client";
import {
  Button, ConfirmDialog, EmptyState, Field, PageHeader, SearchInput,
  Select, StatusBadge, Tabs, TextInput, Textarea, Toast, useToast,
} from "@/components/ui";
import { VideoEditorPanel } from "./VideoEditorPanel";
import { CreateBox, ModuleState, brl, useModuleLoad } from "./shared";

/**
 * Tela /marketing (mínimo honesto da Fase 3): campanhas manuais e
 * biblioteca de criativos via cliente do navegador (RLS). Métrica é
 * sempre manual e identificada como manual. Google/Meta Ads e
 * Creative AI generativa ficam "pendente de configuração" — sem
 * OAuth/provedor conectado, nenhuma métrica é simulada e nada é
 * publicado.
 */

interface CampaignRow {
  id: string; name: string; client_id: string | null; channel: string;
  objective: string | null; status: string; starts_on: string | null;
  ends_on: string | null; budget_amount: number | null; source: string;
  manual_metrics: Record<string, unknown> | null; notes: string | null;
}
interface CreativeRow {
  id: string; title: string; campaign_id: string | null;
  client_id: string | null; asset_type: string; url: string | null;
  tags: string[]; version: number; rights_notes: string | null;
}
interface MarketingData {
  campaigns: CampaignRow[]; creatives: CreativeRow[];
  clients: { id: string; company_name: string }[];
}

const CAMPAIGN_STATUS: Record<string, string> = {
  planejada: "Planejada", ativa: "Ativa", pausada: "Pausada", encerrada: "Encerrada",
};
const CHANNELS = ["manual", "instagram", "facebook", "google", "whatsapp", "outro"];
const ASSET_TYPES = ["arte", "video", "foto", "texto", "audio", "outro"];

const EMPTY_CAMPAIGN = {
  name: "", clientId: "", channel: "manual", objective: "",
  status: "planejada", startsOn: "", endsOn: "", budget: "",
  metrics: "", notes: "",
};
const EMPTY_CREATIVE = {
  title: "", campaignId: "", clientId: "", assetType: "arte",
  url: "", tags: "", version: "1", rightsNotes: "",
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function MarketingModule() {
  const [area, setArea] = useState<"campanhas" | "video">("campanhas");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("aba") !== "video") return;
    const timer = setTimeout(() => setArea("video"), 0);
    return () => clearTimeout(timer);
  }, []);
  const state = useModuleLoad<MarketingData>(async () => {
    const supabase = createClient();
    if (!supabase) {
      return { data: { campaigns: [], creatives: [], clients: [] }, configured: false };
    }
    const [campaigns, creatives, clients] = await Promise.all([
      supabase.from("marketing_campaigns")
        .select("id,name,client_id,channel,objective,status,starts_on,ends_on,budget_amount,source,manual_metrics,notes")
        .is("deleted_at", null).order("created_at", { ascending: false }).limit(200),
      supabase.from("creative_assets")
        .select("id,title,campaign_id,client_id,asset_type,url,tags,version,rights_notes")
        .is("deleted_at", null).order("created_at", { ascending: false }).limit(200),
      supabase.from("clients").select("id,company_name")
        .is("deleted_at", null).order("company_name").limit(500),
    ]);
    return {
      data: {
        campaigns: (campaigns.data ?? []) as CampaignRow[],
        creatives: (creatives.data ?? []) as CreativeRow[],
        clients: clients.error ? [] : clients.data ?? [],
      },
      configured: true,
      error: campaigns.error?.message ?? creatives.error?.message,
    };
  }, { campaigns: [], creatives: [], clients: [] });

  const [campaignForm, setCampaignForm] = useState(EMPTY_CAMPAIGN);
  const [editingCampaign, setEditingCampaign] = useState<string | null>(null);
  const [creativeForm, setCreativeForm] = useState(EMPTY_CREATIVE);
  const [editingCreative, setEditingCreative] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState<"campanha" | "criativo" | null>(null);
  const [boxError, setBoxError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<
    { table: "marketing_campaigns" | "creative_assets"; id: string; label: string } | null
  >(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { toast, showToast } = useToast();

  const clientName = useMemo(() => {
    const map = new Map(state.data.clients.map((c) => [c.id, c.company_name]));
    return (id: string | null) => (id ? map.get(id) ?? "Cliente" : "Sem cliente");
  }, [state.data.clients]);

  const campaignName = useMemo(() => {
    const map = new Map(state.data.campaigns.map((c) => [c.id, c.name]));
    return (id: string | null) => (id ? map.get(id) ?? "Campanha" : "Sem campanha");
  }, [state.data.campaigns]);

  const campaigns = state.data.campaigns.filter((campaign) => {
    if (statusFilter && campaign.status !== statusFilter) return false;
    if (search && !`${campaign.name} ${campaign.objective ?? ""}`
      .toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });
  const creatives = state.data.creatives.filter((creative) => {
    if (!search) return true;
    return `${creative.title} ${creative.tags.join(" ")}`
      .toLowerCase().includes(search.toLowerCase());
  });

  async function saveCampaign() {
    if (!campaignForm.name.trim()) {
      setBoxError("Informe o nome da campanha."); return;
    }
    if (campaignForm.startsOn && campaignForm.endsOn
      && campaignForm.endsOn < campaignForm.startsOn) {
      setBoxError("A data final não pode ser antes da inicial."); return;
    }
    const metrics = parseManualMetrics(campaignForm.metrics);
    if (!metrics.ok) { setBoxError(metrics.error); return; }
    const budget = campaignForm.budget.trim()
      ? parseReais(campaignForm.budget) : null;
    if (campaignForm.budget.trim() && budget === null) {
      setBoxError("Orçamento inválido."); return;
    }
    const supabase = createClient();
    if (!supabase) { setBoxError("Sistema não conectado neste ambiente."); return; }
    setBusy(true);
    setBoxError(null);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const payload = {
        name: campaignForm.name.trim(),
        client_id: campaignForm.clientId || null,
        channel: campaignForm.channel,
        objective: campaignForm.objective.trim() || null,
        status: campaignForm.status,
        starts_on: campaignForm.startsOn || null,
        ends_on: campaignForm.endsOn || null,
        budget_amount: budget,
        source: "manual",
        manual_metrics: metrics.metrics,
        notes: campaignForm.notes.trim() || null,
      };
      const { error } = editingCampaign
        ? await supabase.from("marketing_campaigns")
          .update(payload).eq("id", editingCampaign)
        : await supabase.from("marketing_campaigns")
          .insert({ ...payload, created_by: auth.user?.id ?? null });
      if (error) throw new Error(error.message);
      showToast(editingCampaign ? "Campanha atualizada." : "Campanha manual criada.");
      setCampaignForm(EMPTY_CAMPAIGN);
      setEditingCampaign(null);
      setBox(null);
      state.reload();
    } catch (err) {
      setBoxError(err instanceof Error ? err.message : "Falha ao salvar a campanha.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCreative() {
    if (!creativeForm.title.trim()) {
      setBoxError("Informe o título do criativo."); return;
    }
    const url = creativeForm.url.trim();
    if (url && !url.startsWith("https://")) {
      setBoxError("A URL do criativo precisa ser https."); return;
    }
    const version = Number(creativeForm.version);
    if (!Number.isInteger(version) || version < 1) {
      setBoxError("Versão deve ser um número inteiro a partir de 1."); return;
    }
    const supabase = createClient();
    if (!supabase) { setBoxError("Sistema não conectado neste ambiente."); return; }
    setBusy(true);
    setBoxError(null);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const payload = {
        title: creativeForm.title.trim(),
        campaign_id: creativeForm.campaignId || null,
        client_id: creativeForm.clientId || null,
        asset_type: creativeForm.assetType,
        url: url || null,
        tags: creativeForm.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
        version,
        rights_notes: creativeForm.rightsNotes.trim() || null,
      };
      const { error } = editingCreative
        ? await supabase.from("creative_assets")
          .update(payload).eq("id", editingCreative)
        : await supabase.from("creative_assets")
          .insert({ ...payload, created_by: auth.user?.id ?? null });
      if (error) throw new Error(error.message);
      showToast(editingCreative ? "Criativo atualizado." : "Criativo adicionado à biblioteca.");
      setCreativeForm(EMPTY_CREATIVE);
      setEditingCreative(null);
      setBox(null);
      state.reload();
    } catch (err) {
      setBoxError(err instanceof Error ? err.message : "Falha ao salvar o criativo.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    const supabase = createClient();
    if (!supabase) { setDeleteError("Sistema não conectado neste ambiente."); return; }
    setBusy(true);
    setDeleteError(null);
    try {
      const { error } = await supabase.from(toDelete.table)
        .update({ deleted_at: new Date().toISOString() }).eq("id", toDelete.id);
      if (error) throw new Error(error.message);
      showToast("Registro excluído.");
      setToDelete(null);
      state.reload();
    } catch {
      setDeleteError("Não foi possível excluir o registro. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  function openBox(next: "campanha" | "criativo") {
    setBoxError(null); setBox(next);
  }

  function closeBox() {
    setBox(null); setBoxError(null);
    if (editingCampaign) { setEditingCampaign(null); setCampaignForm(EMPTY_CAMPAIGN); }
    if (editingCreative) { setEditingCreative(null); setCreativeForm(EMPTY_CREATIVE); }
  }

  function editCampaign(campaign: CampaignRow) {
    openBox("campanha");
    setEditingCampaign(campaign.id);
    setCampaignForm({
      name: campaign.name,
      clientId: campaign.client_id ?? "",
      channel: campaign.channel,
      objective: campaign.objective ?? "",
      status: campaign.status,
      startsOn: campaign.starts_on ?? "",
      endsOn: campaign.ends_on ?? "",
      budget: reaisInput(campaign.budget_amount === null ? null : Number(campaign.budget_amount)),
      metrics: manualMetricsToText(campaign.manual_metrics),
      notes: campaign.notes ?? "",
    });
  }

  function editCreative(creative: CreativeRow) {
    openBox("criativo");
    setEditingCreative(creative.id);
    setCreativeForm({
      title: creative.title,
      campaignId: creative.campaign_id ?? "",
      clientId: creative.client_id ?? "",
      assetType: creative.asset_type,
      url: creative.url ?? "",
      tags: creative.tags.join(", "),
      version: String(creative.version),
      rightsNotes: creative.rights_notes ?? "",
    });
  }

  return (
    <div className="page">
      <PageHeader
        title="Marketing"
      />
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      <Tabs label="Marketing" value={area} onChange={setArea} tabs={[
        { id: "campanhas", label: "Campanhas e criativos" },
        { id: "video", label: "Vídeo e motion" },
      ]} />
      {area === "video" ? <VideoEditorPanel /> : <>
      <ModuleState {...state} />

      <details className="card compact-card">
        <summary className="acc-summary" style={{ cursor: "pointer" }}>
          <strong>Conexões de Ads e Creative AI</strong>
          <br /><small>Google Ads, Meta Ads e Creative AI aguardando conexão. Toque para ver.</small>
        </summary>
        <ul className="rows compact-rows">
          {[
            ["Google Ads", "Falta conectar a conta para importar campanhas e métricas."],
            ["Meta Ads", "Falta conectar a conta para importar campanhas e métricas."],
            ["Creative AI (generativa)", "Falta conectar um provedor. Nada é gerado nem publicado por aqui."],
          ].map(([title, text]) => (
            <li className="row" key={title}>
              <span><strong>{title}</strong><small>{text}</small></span>
              <StatusBadge tone="warn">Pendente</StatusBadge>
            </li>
          ))}
        </ul>
        <p className="note">Quando a conta for conectada, campanhas e métricas entram aqui e este aviso sai.</p>
      </details>

      <div className="filter-bar" role="search">
        <SearchInput label="Buscar campanha ou criativo" placeholder="Buscar…"
          value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Filtrar campanhas por status" value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">Todos os status</option>
          {Object.entries(CAMPAIGN_STATUS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </Select>
      </div>

      <CreateBox open={box === "campanha"} wide
        title={editingCampaign ? "Editar campanha" : "Adicionar campanha"}
        submitLabel="Salvar campanha" onSubmit={() => void saveCampaign()}
        onClose={closeBox} busy={busy} error={boxError}>
        <div className="form-grid">
          <Field label="Nome">
            <TextInput value={campaignForm.name}
              onChange={(e) => setCampaignForm({ ...campaignForm, name: e.target.value })} />
          </Field>
          <Field label="Cliente (opcional)">
            <Select value={campaignForm.clientId}
              onChange={(e) => setCampaignForm({ ...campaignForm, clientId: e.target.value })}>
              <option value="">Sem cliente</option>
              {state.data.clients.map((client) => (
                <option key={client.id} value={client.id}>{client.company_name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Canal">
            <Select value={campaignForm.channel}
              onChange={(e) => setCampaignForm({ ...campaignForm, channel: e.target.value })}>
              {CHANNELS.map((channel) => (
                <option key={channel} value={channel}>{displayLabel(channel)}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={campaignForm.status}
              onChange={(e) => setCampaignForm({ ...campaignForm, status: e.target.value })}>
              {Object.entries(CAMPAIGN_STATUS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Objetivo">
            <TextInput value={campaignForm.objective}
              onChange={(e) => setCampaignForm({ ...campaignForm, objective: e.target.value })} />
          </Field>
          <Field label="Orçamento (R$)">
            <TextInput inputMode="decimal" value={campaignForm.budget}
              placeholder="0,00"
              onChange={(e) => setCampaignForm({ ...campaignForm, budget: e.target.value })} />
          </Field>
          <Field label="Início">
            <TextInput type="date" value={campaignForm.startsOn}
              onChange={(e) => setCampaignForm({ ...campaignForm, startsOn: e.target.value })} />
          </Field>
          <Field label="Fim">
            <TextInput type="date" value={campaignForm.endsOn}
              onChange={(e) => setCampaignForm({ ...campaignForm, endsOn: e.target.value })} />
          </Field>
          <Field label="Métricas manuais (uma por linha)"
            hint="Escreva nome=valor. Ex.: cliques=120">
            <Textarea rows={3} value={campaignForm.metrics}
              onChange={(e) => setCampaignForm({ ...campaignForm, metrics: e.target.value })} />
          </Field>
          <Field label="Observações">
            <Textarea rows={3} value={campaignForm.notes}
              onChange={(e) => setCampaignForm({ ...campaignForm, notes: e.target.value })} />
          </Field>
        </div>
      </CreateBox>

      <div className="card-head">
        <h2 className="section-title">Campanhas</h2>
        {state.configured && !state.error && (
          <Button onClick={() => openBox("campanha")}>Adicionar campanha</Button>
        )}
      </div>
      {campaigns.length === 0 && !state.loading ? (
        <EmptyState title="Nenhuma campanha manual"
          text="Campanhas de Google/Meta Ads só aparecem depois de conectar as contas." />
      ) : (
        <section className="card">
          <ul className="rows">
            {campaigns.map((campaign) => (
              <li className="row" key={campaign.id}>
                <span>
                  <strong>{campaign.name}</strong>{" "}
                  <StatusBadge tone={campaign.status === "ativa" ? "ok" : "neutral"}>
                    {CAMPAIGN_STATUS[campaign.status] ?? displayLabel(campaign.status)}
                  </StatusBadge>{" "}
                  <StatusBadge tone="info">manual</StatusBadge>
                  <br />
                  <small>
                    {clientName(campaign.client_id)} · canal {displayLabel(campaign.channel)}
                    {campaign.objective ? ` · ${campaign.objective}` : ""}
                    {` · ${fmtDate(campaign.starts_on)} a ${fmtDate(campaign.ends_on)}`}
                    {campaign.budget_amount !== null
                      ? ` · orçamento ${brl(Number(campaign.budget_amount))}` : ""}
                  </small>
                  {campaign.manual_metrics
                    && Object.keys(campaign.manual_metrics).length > 0 && (
                    <>
                      <br />
                      <small>
                        Métricas manuais: {Object.entries(campaign.manual_metrics)
                          .map(([key, value]) => `${key}=${String(value)}`).join(" · ")}
                      </small>
                    </>
                  )}
                  {campaign.notes && (<><br /><small>{campaign.notes}</small></>)}
                </span>
                <span className="actions">
                  <Button variant="ghost" size="sm" onClick={() => editCampaign(campaign)}>
                    Editar
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => setToDelete({
                    table: "marketing_campaigns", id: campaign.id, label: campaign.name,
                  })}>
                    Excluir
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="card-head">
        <h2 className="section-title">Biblioteca de criativos</h2>
        {state.configured && !state.error && (
          <Button onClick={() => openBox("criativo")}>Adicionar criativo</Button>
        )}
      </div>
      <CreateBox open={box === "criativo"} wide
        title={editingCreative ? "Editar criativo" : "Adicionar criativo"}
        submitLabel="Salvar criativo" onSubmit={() => void saveCreative()}
        onClose={closeBox} busy={busy} error={boxError}>
        <div className="form-grid">
          <Field label="Título">
            <TextInput value={creativeForm.title}
              onChange={(e) => setCreativeForm({ ...creativeForm, title: e.target.value })} />
          </Field>
          <Field label="Campanha (opcional)">
            <Select value={creativeForm.campaignId}
              onChange={(e) => setCreativeForm({ ...creativeForm, campaignId: e.target.value })}>
              <option value="">Sem campanha</option>
              {state.data.campaigns.map((campaign) => (
                <option key={campaign.id} value={campaign.id}>{campaign.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Cliente (opcional)">
            <Select value={creativeForm.clientId}
              onChange={(e) => setCreativeForm({ ...creativeForm, clientId: e.target.value })}>
              <option value="">Sem cliente</option>
              {state.data.clients.map((client) => (
                <option key={client.id} value={client.id}>{client.company_name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Tipo">
            <Select value={creativeForm.assetType}
              onChange={(e) => setCreativeForm({ ...creativeForm, assetType: e.target.value })}>
              {ASSET_TYPES.map((type) => (
                <option key={type} value={type}>{displayLabel(type)}</option>
              ))}
            </Select>
          </Field>
          <Field label="URL https do arquivo">
            <TextInput value={creativeForm.url} placeholder="https://…"
              onChange={(e) => setCreativeForm({ ...creativeForm, url: e.target.value })} />
          </Field>
          <Field label="Tags (separadas por vírgula)">
            <TextInput value={creativeForm.tags}
              onChange={(e) => setCreativeForm({ ...creativeForm, tags: e.target.value })} />
          </Field>
          <Field label="Versão">
            <TextInput type="number" min={1} step={1} value={creativeForm.version}
              onChange={(e) => setCreativeForm({ ...creativeForm, version: e.target.value })} />
          </Field>
          <Field label="Direitos de uso">
            <TextInput value={creativeForm.rightsNotes}
              placeholder="Ex.: uso autorizado pelo cliente"
              onChange={(e) => setCreativeForm({ ...creativeForm, rightsNotes: e.target.value })} />
          </Field>
        </div>
      </CreateBox>

      {creatives.length === 0 && !state.loading ? (
        <EmptyState title="Nenhum criativo na biblioteca"
          text="Adicione artes, vídeos e textos com URL https, tags, versão e direitos de uso." />
      ) : (
        <section className="card">
          <ul className="rows">
            {creatives.map((creative) => (
              <li className="row" key={creative.id}>
                <span>
                  <strong>{creative.title}</strong>{" "}
                  <StatusBadge tone="neutral">
                    {displayLabel(creative.asset_type)} · v{creative.version}
                  </StatusBadge>
                  <br />
                  <small>
                    {campaignName(creative.campaign_id)} · {clientName(creative.client_id)}
                    {creative.tags.length ? ` · tags: ${creative.tags.join(", ")}` : ""}
                    {creative.rights_notes ? ` · direitos: ${creative.rights_notes}` : ""}
                  </small>
                  {creative.url && (
                    <>
                      <br />
                      <small>
                        <a href={creative.url} target="_blank" rel="noreferrer">
                          Abrir arquivo
                        </a>
                      </small>
                    </>
                  )}
                </span>
                <span className="actions">
                  <Button variant="ghost" size="sm" onClick={() => editCreative(creative)}>
                    Editar
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => setToDelete({
                    table: "creative_assets", id: creative.id, label: creative.title,
                  })}>
                    Excluir
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      </>}
      <ConfirmDialog
        open={toDelete !== null}
        title="Excluir registro?"
        text={`"${toDelete?.label ?? ""}" sai das listas. O registro continua guardado no sistema.`}
        confirmLabel="Excluir"
        danger
        loading={busy}
        onConfirm={() => void confirmDelete()}
        error={deleteError}
        onCancel={() => { setToDelete(null); setDeleteError(null); }}
      />
    </div>
  );
}
