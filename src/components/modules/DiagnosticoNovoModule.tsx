"use client";
import { plural } from "@/lib/domain/plural";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { SearchGroup } from "@/lib/domain/global-search";
import {
  Button, ErrorState, Field, Modal, PageHeader, SearchInput, Select, Tabs,
  TextInput, Textarea, Toast, useToast,
} from "@/components/ui";
import {
  CHANNEL_LABELS, apiFetch, isValidUrl, jsonInit, normalizeUrl,
  scopeChannels, validateFile, type DiagnosticoChannel,
  type DiagnosticoItem,
} from "./DiagnosticoShared";

interface ProfileOption { id: string; full_name: string | null; email: string | null }
interface SelectedCompany { entity: "lead" | "cliente"; id: string; title: string; detail: string }
interface PendingFile {
  key: string; file: File; channel: string; description: string; preview: string | null;
}

const STEPS = [
  { id: "empresa", label: "1 · Empresa" },
  { id: "canais", label: "2 · Canais" },
  { id: "materiais", label: "3 · Links e materiais" },
  { id: "observacoes", label: "4 · Observações" },
  { id: "revisao", label: "5 · Revisão e análise" },
] as const;
type StepId = (typeof STEPS)[number]["id"];

const SCOPE_OPTIONS: { value: DiagnosticoChannel; label: string; hint: string }[] = [
  { value: "google", label: "Google / Perfil da Empresa", hint: "Perfil no Maps, avaliações, fotos e contato." },
  { value: "site", label: "Site", hint: "Página, conteúdo, contato e caminho até a conversão." },
  { value: "instagram", label: "Instagram", hint: "Perfil, bio, destaques, conteúdo e posicionamento." },
  { value: "integrado", label: "Completo", hint: "Google, site e Instagram juntos, com a relação entre os canais." },
];

const EMPTY_FORM = {
  company_name: "", trade_name: "", segment: "", city: "", state: "",
  service_area: "", website_url: "", google_url: "", instagram_url: "",
  other_urls: "", contact_name: "", contact_phone: "", contact_email: "",
  lead_source: "", known_services: "", target_audience: "",
  commercial_goal: "", internal_notes: "", assigned_to: "",
};

/**
 * Novo diagnóstico em etapas (§22): empresa existente ou cadastro novo
 * com confirmação explícita, canais, links e materiais, observações e
 * revisão. Salvar rascunho ou analisar — nada é enviado ao cliente.
 */
export function DiagnosticoNovoModule() {
  const router = useRouter();
  const { toast, showToast } = useToast();
  const [step, setStep] = useState<StepId>("empresa");
  const [mode, setMode] = useState<"existente" | "novo">("existente");
  const [selected, setSelected] = useState<SelectedCompany | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);
  const [companyCard, setCompanyCard] = useState<"existente" | "novo" | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [term, setTerm] = useState("");
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [scope, setScope] = useState<DiagnosticoChannel>("integrado");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"rascunho" | "analisar" | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const filesRef = useRef<PendingFile[]>([]);
  useEffect(() => { filesRef.current = files; }, [files]);

  const set = (key: keyof typeof EMPTY_FORM) =>
    (event: { target: { value: string } }) =>
      setForm((current) => ({ ...current, [key]: event.target.value }));

  useEffect(() => () => {
    filesRef.current.forEach((item) => {
      if (item.preview) URL.revokeObjectURL(item.preview);
    });
  }, []);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.from("profiles").select("id,full_name,email")
      .eq("status", "active").order("full_name")
      .then(({ data }) => setProfiles((data ?? []) as ProfileOption[]));
  }, []);

  useEffect(() => {
    const query = term.trim();
    if (mode !== "existente" || selected || query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      fetch(`/api/search/global?q=${encodeURIComponent(query)}`,
        { signal: controller.signal })
        .then((response) => response.json())
        .then((payload: { ok?: boolean; groups?: SearchGroup[] }) => {
          setGroups((payload.groups ?? []).filter(
            (group) => group.entity === "lead" || group.entity === "cliente"));
          setSearched(true);
        })
        .catch(() => { /* busca cancelada ou indisponível: mantém a tela */ })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term, mode, selected]);

  function pickCompany(company: SelectedCompany) {
    setSelected(company);
    setGroups([]);
    setForm((current) => ({
      ...current,
      company_name: current.company_name || company.title,
    }));
  }

  function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const errors: string[] = [];
    const next: PendingFile[] = [];
    for (const file of Array.from(list)) {
      const problem = validateFile(file);
      if (problem) { errors.push(problem); continue; }
      next.push({
        key: `${file.name}-${file.size}-${Date.now()}-${next.length}`,
        file,
        channel: scope === "integrado" ? "geral" : scope,
        description: "",
        preview: file.type.startsWith("image/")
          ? URL.createObjectURL(file) : null,
      });
    }
    if (next.length) setFiles((current) => [...current, ...next]);
    setError(errors.length ? errors.join(" ") : null);
    if (next.length) showToast(`${plural(next.length, "arquivo adicionado", "arquivos adicionados")}.`);
  }

  function removeFile(key: string) {
    setFiles((current) => {
      const target = current.find((item) => item.key === key);
      if (target?.preview) URL.revokeObjectURL(target.preview);
      return current.filter((item) => item.key !== key);
    });
  }

  function validateStep(current: StepId): string | null {
    if (current === "empresa") {
      if (mode === "existente" && !selected) {
        return "Selecione um lead ou cliente existente, ou cadastre uma empresa nova.";
      }
      if (mode === "novo" && !confirmNew) {
        return "Confirme o cadastro da nova empresa para continuar.";
      }
      if (!form.company_name.trim()) return "Informe o nome da empresa.";
      if (form.contact_email.trim()
        && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contact_email.trim())) {
        return "O e-mail de contato não parece válido.";
      }
    }
    if (current === "materiais") {
      const urls: [string, string][] = [
        ["Site", form.website_url], ["Google/Maps", form.google_url],
        ["Instagram", form.instagram_url],
      ];
      for (const [label, value] of urls) {
        if (value.trim() && !isValidUrl(value)) {
          return `O link de ${label} não parece válido. Confira e tente de novo.`;
        }
      }
      const others = form.other_urls.split("\n").map((line) => line.trim()).filter(Boolean);
      if (others.some((line) => !isValidUrl(line))) {
        return "Uma das outras URLs não parece válida. Confira linha a linha.";
      }
    }
    return null;
  }

  function goTo(target: StepId) {
    const order = STEPS.map((item) => item.id);
    const from = order.indexOf(step);
    const to = order.indexOf(target);
    if (to <= from) { setStep(target); setError(null); return; }
    for (let index = from; index < to; index += 1) {
      const problem = validateStep(order[index]);
      if (problem) { setStep(order[index]); setError(problem); return; }
    }
    setError(null);
    setStep(target);
  }

  const channels = scopeChannels(scope);
  const missingLinks = channels.filter((channel) =>
    (channel === "google" && !form.google_url.trim())
    || (channel === "site" && !form.website_url.trim())
    || (channel === "instagram" && !form.instagram_url.trim()));

  async function save(analyze: boolean) {
    for (const item of STEPS) {
      const problem = validateStep(item.id);
      if (problem) { setStep(item.id); setError(problem); return; }
    }
    setSaving(analyze ? "analisar" : "rascunho");
    setError(null);
    try {
      const clean = (value: string) => value.trim() || undefined;
      const body: Record<string, unknown> = {
        company_name: form.company_name.trim(),
        trade_name: clean(form.trade_name),
        segment: clean(form.segment),
        city: clean(form.city),
        state: clean(form.state),
        service_area: clean(form.service_area),
        website_url: form.website_url.trim() ? normalizeUrl(form.website_url) : undefined,
        google_url: form.google_url.trim() ? normalizeUrl(form.google_url) : undefined,
        instagram_url: form.instagram_url.trim() ? normalizeUrl(form.instagram_url) : undefined,
        other_urls: form.other_urls.split("\n").map((line) => line.trim())
          .filter(Boolean).map(normalizeUrl),
        contact_name: clean(form.contact_name),
        contact_phone: clean(form.contact_phone),
        contact_email: clean(form.contact_email),
        lead_source: clean(form.lead_source),
        known_services: clean(form.known_services),
        target_audience: clean(form.target_audience),
        commercial_goal: clean(form.commercial_goal),
        internal_notes: clean(form.internal_notes),
        scope,
      };
      if (form.assigned_to) body.assigned_to = form.assigned_to;
      if (mode === "existente" && selected) {
        if (selected.entity === "lead") body.lead_id = selected.id;
        else body.client_id = selected.id;
      } else {
        body.create_lead = {
          confirm: true,
          company_name: form.company_name.trim(),
          trade_name: clean(form.trade_name),
          segment: clean(form.segment),
          city: clean(form.city),
          state: clean(form.state),
          contact_name: clean(form.contact_name),
          contact_phone: clean(form.contact_phone),
          contact_email: clean(form.contact_email),
          lead_source: clean(form.lead_source),
        };
      }
      const created = await apiFetch<{ item: DiagnosticoItem }>(
        "/api/diagnosticos", jsonInit("POST", body));
      const id = created.item.id;
      setSavedId(id);

      const uploadFailures: string[] = [];
      for (const pending of files) {
        const data = new FormData();
        data.append("file", pending.file);
        data.append("channel", pending.channel);
        if (pending.description.trim()) {
          data.append("description", pending.description.trim());
        }
        try {
          await apiFetch(`/api/diagnosticos/${id}/anexos`,
            { method: "POST", body: data });
        } catch {
          uploadFailures.push(pending.file.name);
        }
      }
      if (uploadFailures.length) {
        setError(`Diagnóstico salvo, mas estes anexos não subiram: `
          + `${uploadFailures.join(", ")}. Abra o diagnóstico e envie de novo `
          + `na aba Evidências.`);
        return;
      }
      if (analyze) {
        await apiFetch(`/api/diagnosticos/${id}/analisar`, { method: "POST" });
      }
      router.push(`/diagnosticos/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="Novo diagnóstico"
        actions={(
          <Link className="btn btn-ghost" href="/diagnosticos">
            Diagnósticos salvos
          </Link>
        )}
      />
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      {error && <ErrorState title="Confira antes de continuar" text={error} />}
      {savedId && (
        <p className="alert alert-warn" role="status">
          Diagnóstico já salvo.{" "}
          <Link href={`/diagnosticos/${savedId}`}>Abrir diagnóstico</Link>
        </p>
      )}

      <Tabs label="Etapas do novo diagnóstico" value={step} onChange={(target) => { setStep(target); setError(null); }}
        tabs={STEPS.map((item) => ({ id: item.id, label: item.label }))} />

      {step === "empresa" && (
        <section className="card">
          <p className="note">Escolha como a empresa entra neste diagnóstico.</p>
          <div className="actions">
            <Button onClick={() => { setMode("existente"); setCardError(null); setCompanyCard("existente"); }}>
              Lead ou cliente existente
            </Button>
            <Button variant="secondary" onClick={() => { setMode("novo"); setCardError(null); setCompanyCard("novo"); }}>
              Cadastrar empresa nova
            </Button>
          </div>
          {mode === "existente" && selected && (
            <p className="alert alert-ok" role="status">
              Vinculado a {selected.entity === "lead" ? "lead" : "cliente"}:{" "}
              <strong>{selected.title}</strong>
              {selected.detail ? ` — ${selected.detail}` : ""}.{" "}
              <Button size="sm" variant="ghost"
                onClick={() => { setSelected(null); setTerm(""); setSearched(false); }}>
                Trocar
              </Button>
            </p>
          )}
          {mode === "novo" && form.company_name.trim() && (
            <p className="alert alert-ok" role="status">
              Empresa nova: <strong>{form.company_name}</strong>
              {confirmNew ? " · cadastro confirmado" : " · falta confirmar no card"}.
            </p>
          )}
          {(selected || form.company_name.trim()) && (
            <div className="actions">
              <Button size="sm" variant="ghost" onClick={() => { setCardError(null); setCompanyCard(mode); }}>
                Editar dados da empresa
              </Button>
            </div>
          )}
        </section>
      )}

      <Modal open={companyCard === "existente"} title="Lead ou cliente existente"
        onClose={() => setCompanyCard(null)} error={cardError}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setCompanyCard(null)}>Cancelar</Button>
            <Button onClick={() => {
              if (!selected) { setCardError("Selecione um lead ou cliente da lista."); return; }
              setCardError(null); setCompanyCard(null);
            }}>Usar selecionado</Button>
          </>
        )}>
              <Field label="Buscar lead ou cliente">
                <SearchInput value={term} placeholder="Nome da empresa…"
                  onChange={(event) => setTerm(event.target.value)} />
              </Field>
              {searching && <p className="note" role="status">Buscando…</p>}
              {!searching && searched && term.trim().length >= 2 && groups.length === 0 && (
                <p className="note">
                  Nenhum lead ou cliente com esse nome. Confira a escrita ou
                  cadastre a empresa nova acima.
                </p>
              )}
              {groups.map((group) => (
                <div key={group.entity}>
                  <p className="search-group-label">{group.label}</p>
                  <ul className="rows">
                    {group.items.map((item) => (
                      <li className="row" key={`${item.entity}:${item.id}`}>
                        <span>
                          <strong>{item.title}</strong>
                          <br /><small>{item.detail}</small>
                        </span>
                        <Button size="sm" variant="ghost" onClick={() => pickCompany({
                          entity: item.entity as "lead" | "cliente",
                          id: item.id, title: item.title, detail: item.detail,
                        })}>
                          Selecionar
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
        {selected && (
          <p className="alert alert-ok" role="status">
            Selecionado: <strong>{selected.title}</strong>
            {selected.detail ? ` — ${selected.detail}` : ""}
          </p>
        )}
        <details>
          <summary className="acc-summary" style={{ cursor: "pointer", fontWeight: 700 }}>
            Completar dados da empresa
          </summary>
          <div className="form-grid" style={{ marginTop: 16 }}>
            <Field label="Nome da empresa *">
              <TextInput value={form.company_name} onChange={set("company_name")} />
            </Field>
            <Field label="Nome fantasia">
              <TextInput value={form.trade_name} onChange={set("trade_name")} />
            </Field>
            <Field label="Segmento">
              <TextInput value={form.segment} onChange={set("segment")}
                placeholder="Ex.: assistência técnica" />
            </Field>
            <Field label="Cidade">
              <TextInput value={form.city} onChange={set("city")} />
            </Field>
            <Field label="UF">
              <TextInput value={form.state} onChange={set("state")}
                maxLength={2} placeholder="SP" />
            </Field>
            <Field label="Região de atendimento">
              <TextInput value={form.service_area} onChange={set("service_area")} />
            </Field>
            <Field label="Contato principal">
              <TextInput value={form.contact_name} onChange={set("contact_name")} />
            </Field>
            <Field label="Telefone do contato">
              <TextInput value={form.contact_phone} onChange={set("contact_phone")}
                inputMode="tel" />
            </Field>
            <Field label="E-mail do contato">
              <TextInput value={form.contact_email} onChange={set("contact_email")}
                inputMode="email" />
            </Field>
            <Field label="Origem do lead">
              <TextInput value={form.lead_source} onChange={set("lead_source")}
                placeholder="Ex.: indicação, Maps, Instagram" />
            </Field>
            <Field label="Responsável interno">
              <Select value={form.assigned_to} onChange={set("assigned_to")}>
                <option value="">Quem criar</option>
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.full_name || profile.email || "Sem nome"}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </details>
      </Modal>

      <Modal open={companyCard === "novo"} title="Cadastrar empresa nova"
        onClose={() => setCompanyCard(null)} error={cardError}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setCompanyCard(null)}>Cancelar</Button>
            <Button onClick={() => {
              if (!form.company_name.trim()) { setCardError("Informe o nome da empresa."); return; }
              if (!confirmNew) { setCardError("Confirme o cadastro da nova empresa."); return; }
              setCardError(null); setCompanyCard(null);
            }}>Usar esta empresa</Button>
          </>
        )}>
        <label className="check-card">
          <input type="checkbox" checked={confirmNew}
            onChange={(event) => setConfirmNew(event.target.checked)} />
          <span>
            <strong>Confirmo cadastrar esta empresa como novo lead</strong>
            <small>Sem esta confirmação, nenhum cadastro é criado.</small>
          </span>
        </label>
          <div className="form-grid" style={{ marginTop: 16 }}>
            <Field label="Nome da empresa *">
              <TextInput value={form.company_name} onChange={set("company_name")} />
            </Field>
            <Field label="Nome fantasia">
              <TextInput value={form.trade_name} onChange={set("trade_name")} />
            </Field>
            <Field label="Segmento">
              <TextInput value={form.segment} onChange={set("segment")}
                placeholder="Ex.: assistência técnica" />
            </Field>
            <Field label="Cidade">
              <TextInput value={form.city} onChange={set("city")} />
            </Field>
            <Field label="UF">
              <TextInput value={form.state} onChange={set("state")}
                maxLength={2} placeholder="SP" />
            </Field>
            <Field label="Região de atendimento">
              <TextInput value={form.service_area} onChange={set("service_area")} />
            </Field>
            <Field label="Contato principal">
              <TextInput value={form.contact_name} onChange={set("contact_name")} />
            </Field>
            <Field label="Telefone do contato">
              <TextInput value={form.contact_phone} onChange={set("contact_phone")}
                inputMode="tel" />
            </Field>
            <Field label="E-mail do contato">
              <TextInput value={form.contact_email} onChange={set("contact_email")}
                inputMode="email" />
            </Field>
            <Field label="Origem do lead">
              <TextInput value={form.lead_source} onChange={set("lead_source")}
                placeholder="Ex.: indicação, Maps, Instagram" />
            </Field>
            <Field label="Responsável interno">
              <Select value={form.assigned_to} onChange={set("assigned_to")}>
                <option value="">Quem criar</option>
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.full_name || profile.email || "Sem nome"}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
      </Modal>

      {step === "canais" && (
        <section className="card">
          <div className="check-grid" role="radiogroup" aria-label="Canais da análise">
            {SCOPE_OPTIONS.map((option) => (
              <label className="check-card" key={option.value}>
                <input type="radio" name="canal" checked={scope === option.value}
                  onChange={() => setScope(option.value)} />
                <span>
                  <strong>{option.label}</strong>
                  <small>{option.hint}</small>
                </span>
              </label>
            ))}
          </div>
          <p className="note" style={{ marginTop: 14 }}>
            Canal sem link nem material entra como não avaliado.
          </p>
        </section>
      )}

      {step === "materiais" && (
        <section className="card">
          <div className="form-grid">
            {channels.includes("google") && (
              <Field label="Link do Perfil da Empresa no Google/Maps">
                <TextInput value={form.google_url} onChange={set("google_url")}
                  inputMode="url" placeholder="https://maps.google.com/…" />
              </Field>
            )}
            {channels.includes("site") && (
              <Field label="Site">
                <TextInput value={form.website_url} onChange={set("website_url")}
                  inputMode="url" placeholder="empresa.com.br" />
              </Field>
            )}
            {channels.includes("instagram") && (
              <Field label="Instagram">
                <TextInput value={form.instagram_url} onChange={set("instagram_url")}
                  inputMode="url" placeholder="https://instagram.com/empresa" />
              </Field>
            )}
          </div>
          <Field label="Outras URLs relevantes" hint="Uma por linha">
            <Textarea value={form.other_urls} onChange={set("other_urls")}
              rows={3} />
          </Field>

          <h2 className="section-title">Prints e documentos</h2>
          <p className="note">
            PNG, JPG, WebP ou PDF, até 15 MB cada. Os anexos ficam privados,
            visíveis só para a equipe.
          </p>
          <Field label="Adicionar arquivos">
            <TextInput type="file" multiple
              accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
              onChange={(event) => {
                addFiles(event.target.files);
                event.target.value = "";
              }} />
          </Field>
          {files.length === 0 && (
            <p className="note">Nenhum anexo ainda — pode seguir só com os links.</p>
          )}
          <ul className="rows">
            {files.map((pending) => (
              <li className="row" key={pending.key}>
                <span style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
                  {pending.preview && (
                    // Prévia local do arquivo escolhido, antes do envio.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pending.preview} alt=""
                      style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 10 }} />
                  )}
                  <span>
                    <strong>{pending.file.name}</strong>
                    <br />
                    <small>{Math.max(1, Math.round(pending.file.size / 1024))} KB</small>
                  </span>
                </span>
                <span className="actions">
                  <Select aria-label={`Canal de ${pending.file.name}`}
                    value={pending.channel}
                    onChange={(event) => setFiles((current) => current.map((item) =>
                      item.key === pending.key
                        ? { ...item, channel: event.target.value } : item))}>
                    <option value="geral">Geral</option>
                    <option value="google">Google</option>
                    <option value="site">Site</option>
                    <option value="instagram">Instagram</option>
                  </Select>
                  <TextInput aria-label={`Descrição de ${pending.file.name}`}
                    placeholder="Descrição (opcional)" value={pending.description}
                    onChange={(event) => setFiles((current) => current.map((item) =>
                      item.key === pending.key
                        ? { ...item, description: event.target.value } : item))} />
                  <Button size="sm" variant="danger"
                    onClick={() => removeFile(pending.key)}>
                    Remover
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {step === "observacoes" && (
        <section className="card">
          <div className="form-grid">
            <Field label="Produtos/serviços conhecidos">
              <Textarea value={form.known_services} onChange={set("known_services")} />
            </Field>
            <Field label="Público-alvo, se conhecido">
              <Textarea value={form.target_audience} onChange={set("target_audience")} />
            </Field>
            <Field label="Objetivo comercial da análise">
              <Textarea value={form.commercial_goal} onChange={set("commercial_goal")} />
            </Field>
            <Field label="Observações internas"
              hint="Só a equipe vê. Nunca entra no PDF do cliente.">
              <Textarea value={form.internal_notes} onChange={set("internal_notes")} />
            </Field>
          </div>
        </section>
      )}

      {step === "revisao" && (
        <section className="card">
          <ul className="rows">
            <li className="row"><span>Empresa</span>
              <strong>{form.trade_name || form.company_name || "—"}</strong></li>
            <li className="row"><span>Vínculo</span>
              <span>{mode === "existente" && selected
                ? `${selected.entity === "lead" ? "Lead" : "Cliente"} existente: ${selected.title}`
                : "Novo lead (confirmado)"}</span></li>
            <li className="row"><span>Canais</span>
              <span>{CHANNEL_LABELS[scope]}</span></li>
            <li className="row"><span>Links</span>
              <span>{plural([form.google_url, form.website_url, form.instagram_url]
                .filter((value) => value.trim()).length, "informado", "informados")}</span></li>
            <li className="row"><span>Anexos</span>
              <span>{plural(files.length, "arquivo", "arquivos")}</span></li>
            <li className="row"><span>Segmento / cidade</span>
              <span>{[form.segment, form.city && form.state
                ? `${form.city}/${form.state}` : form.city]
                .filter(Boolean).join(" · ") || "—"}</span></li>
          </ul>
          {missingLinks.length > 0 && (
            <p className="alert alert-warn" role="status">
              Sem link de {missingLinks.map((channel) => CHANNEL_LABELS[channel])
                .join(", ")}: esse canal pode ficar como não avaliado se também
              não houver anexo dele.
            </p>
          )}
          <div className="actions">
            <Button variant="secondary" loading={saving === "rascunho"}
              disabled={saving !== null || savedId !== null}
              onClick={() => void save(false)}>
              Salvar rascunho
            </Button>
            <Button loading={saving === "analisar"}
              disabled={saving !== null || savedId !== null}
              onClick={() => void save(true)}>
              Salvar e analisar
            </Button>
          </div>
        </section>
      )}

      <div className="actions">
        {step !== "empresa" && (
          <Button variant="ghost" onClick={() => {
            const order = STEPS.map((item) => item.id);
            goTo(order[order.indexOf(step) - 1]);
          }}>
            Voltar
          </Button>
        )}
        {step !== "revisao" && (
          <Button onClick={() => {
            const order = STEPS.map((item) => item.id);
            goTo(order[order.indexOf(step) + 1]);
          }}>
            Continuar
          </Button>
        )}
      </div>
    </div>
  );
}
