"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button, EmptyState, ErrorState, Field, LoadingState, Modal, SearchInput,
  Select, StatusBadge, Tabs, TextInput, Textarea, Toast, useToast,
} from "@/components/ui";
import { confirmar } from "@/components/ui/confirm";
import {
  BRAIN_ORIGIN_LABELS, BRAIN_SECTIONS, searchBrain,
  type BrainItem, type BrainLayer, type BrainSection,
} from "@/lib/domain/master-brain";
import { friendlyError } from "@/lib/domain/display-text";
import { CreateBox, downloadText } from "./shared";

/** Cérebro Mestre: o que os funcionários IA consultam antes da tarefa. */
type Part = "empresa" | "socio" | "cliente" | "objecoes" | "padroes" | "historico";
interface Overview {
  partner: string; offer: string[]; company: BrainItem[];
  partnerItems: BrainItem[]; clients: { id: string; name: string }[];
}
interface ClientView { facts: { name: string; lines: string[] }; items: BrainItem[] }
interface Form { layer: BrainLayer; id?: string; section: BrainSection; title: string; body: string }

const FORM: Form = { layer: "empresa", section: "regras", title: "", body: "" };

async function call<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, body ? {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  } : { cache: "no-store" });
  const json = await response.json().catch(() => null);
  if (!json?.ok) throw new Error(json?.error || "Não foi possível concluir. Tente de novo.");
  return json as T;
}
const message = (error: unknown) =>
  friendlyError(error instanceof Error ? error.message : "Não foi possível concluir.");
const when = (iso: string) => iso ? new Date(iso).toLocaleString("pt-BR", {
  day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit",
}) : "";

export function MasterBrainPanel() {
  const [data, setData] = useState<Overview | null>(null);
  const [client, setClient] = useState<ClientView | null>(null);
  const [clientId, setClientId] = useState("");
  const [part, setPart] = useState<Part>("empresa");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ layer: BrainLayer; item: BrainItem } | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast, showToast } = useToast();

  const load = useCallback(async () => {
    try {
      setData(await call<Overview>("/api/cerebro"));
      setError(null);
    } catch (e) { setError(message(e)); }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function pickClient(id: string) {
    setClientId(id); setClient(null);
    if (!id) return;
    try { setClient(await call<ClientView>(`/api/cerebro?cliente=${id}`)); }
    catch (e) { showToast(message(e), "error"); }
  }

  function apply(layer: BrainLayer, items: BrainItem[]) {
    if (layer === "cliente") setClient((c) => c && { ...c, items });
    else setData((d) => d && (layer === "empresa"
      ? { ...d, company: items } : { ...d, partnerItems: items }));
  }

  async function save() {
    if (!form) return;
    setBusy(true); setFormError(null);
    try {
      const { items } = await call<{ items: BrainItem[] }>("/api/cerebro",
        { action: "salvar", clientId, ...form });
      apply(form.layer, items);
      setForm(null);
      showToast("Salvo no Cérebro Mestre.");
    } catch (e) { setFormError(message(e)); } finally { setBusy(false); }
  }

  async function change(layer: BrainLayer, item: BrainItem, action: string, done: string) {
    if (action === "arquivar" && !await confirmar(`Arquivar "${item.title}"?`)) return;
    setBusy(true);
    try {
      const { items } = await call<{ items: BrainItem[] }>("/api/cerebro",
        { action, layer, clientId, id: item.id });
      apply(layer, items);
      setOpen(null);
      showToast(done);
    } catch (e) { showToast(message(e), "error"); } finally { setBusy(false); }
  }

  const layerOf = useMemo(() => {
    const map: { layer: BrainLayer; item: BrainItem }[] = [
      ...(data?.company ?? []).map((item) => ({ layer: "empresa" as const, item })),
      ...(data?.partnerItems ?? []).map((item) => ({ layer: "socio" as const, item })),
      ...(client?.items ?? []).map((item) => ({ layer: "cliente" as const, item })),
    ];
    return map;
  }, [data, client]);

  if (error) return <ErrorState text={error} onRetry={() => void load()} />;
  if (!data) return <LoadingState />;

  const found = new Set(searchBrain(layerOf.map((entry) => entry.item), search));
  const shown = layerOf.filter(({ layer, item }) => {
    if (search.trim()) return found.has(item);
    if (part === "objecoes") return item.section === "objecoes";
    if (part === "padroes") return item.section === "padroes";
    return layer === part && !(layer === "empresa"
      && ["objecoes", "padroes"].includes(item.section));
  });
  const history = layerOf.flatMap(({ layer, item }) =>
    item.history.filter((entry) => entry.at).map((entry) => ({ ...entry, layer, item })))
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100);
  const suggestions = layerOf.filter(({ item }) => item.status === "sugestao");
  const layerNames: Record<BrainLayer, string> = {
    empresa: "Empresa", socio: data.partner, cliente: client?.facts.name ?? "Cliente",
  };
  const newLayer: BrainLayer = part === "socio" || part === "cliente" ? part : "empresa";

  /** Cópia legível do que está ativo e carregado na tela. */
  function download() {
    const block = (title: string, items: BrainItem[]) => {
      const active = items.filter((item) => item.status === "ativo");
      return active.length ? [`# ${title}`, ...active.map((item) =>
        `## ${item.title}\n${BRAIN_SECTIONS[item.section]}\n\n${item.body}`)] : [];
    };
    downloadText("cerebro-mestre.md", [
      "# Serviços e preços oficiais", ...(data?.offer ?? []),
      ...block("Empresa", data?.company ?? []),
      ...block(`Só ${data?.partner ?? ""}`, data?.partnerItems ?? []),
      ...(client ? [`# ${client.facts.name}`, ...client.facts.lines] : []),
      ...block("Memória do cliente", client?.items ?? []),
    ].join("\n\n"));
  }

  const row = ({ layer, item }: { layer: BrainLayer; item: BrainItem }) => (
    <li className="row" key={`${layer}-${item.id}`}>
      <span>
        <strong>{item.title}</strong>{" "}
        {item.status !== "ativo" && (
          <StatusBadge tone={item.status === "sugestao" ? "warn" : "neutral"}>
            {item.status === "sugestao" ? "Para aprovar" : "Arquivado"}
          </StatusBadge>
        )}
        <br />
        <small>{BRAIN_SECTIONS[item.section]} · {layerNames[layer]}</small>
      </span>
      <span className="actions">
        <Button variant="secondary" size="sm"
          onClick={() => setOpen({ layer, item })}>Abrir</Button>
      </span>
    </li>
  );

  return (
    <>
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      <div className="filter-bar" role="search">
        <SearchInput label="Buscar no Cérebro Mestre" placeholder="Buscar por palavra"
          value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button disabled={part === "cliente" && !client} onClick={() => {
          setFormError(null);
          setForm({ ...FORM, layer: newLayer,
            section: part === "objecoes" || part === "padroes" ? part
              : part === "cliente" ? "contexto" : part === "socio" ? "tom" : "regras" });
        }}>Adicionar</Button>
        <Button variant="secondary" onClick={download}>Baixar</Button>
      </div>
      {!search.trim() && (
        <Tabs label="Cérebro Mestre" value={part} onChange={setPart} tabs={[
          { id: "empresa", label: "Empresa" },
          { id: "socio", label: `Só ${data.partner}` },
          { id: "cliente", label: "Por cliente" },
          { id: "objecoes", label: "Objeções e respostas" },
          { id: "padroes", label: "Padrões aprovados" },
          { id: "historico", label: "Histórico" },
        ]} />
      )}

      {suggestions.length > 0 && !search.trim() && part !== "historico" && (
        <section className="card">
          <h2 className="section-title">Sugestões para aprovar</h2>
          <ul className="rows">{suggestions.map(row)}</ul>
        </section>
      )}

      {part === "cliente" && !search.trim() && (
        <Field label="Cliente">
          <Select value={clientId} onChange={(e) => void pickClient(e.target.value)}>
            <option value="">Escolha o cliente</option>
            {data.clients.map((entry) => (
              <option key={entry.id} value={entry.id}>{entry.name}</option>
            ))}
          </Select>
        </Field>
      )}
      {part === "cliente" && clientId && !client && !search.trim() && <LoadingState />}
      {((part === "empresa") || (part === "cliente" && client)) && !search.trim() && (
        <section className="card">
          <h2 className="section-title">
            {part === "empresa" ? "Serviços e preços oficiais" : client?.facts.name}
          </h2>
          <ul className="rows">
            {(part === "empresa" ? data.offer : client?.facts.lines ?? [])
              .map((line) => <li className="row" key={line}><span>{line}</span></li>)}
          </ul>
        </section>
      )}

      {part === "historico" && !search.trim() ? (
        history.length === 0
          ? <EmptyState title="Nenhuma alteração ainda" />
          : (
            <section className="card"><ul className="rows">
              {history.map((entry, index) => (
                <li className="row" key={`${entry.at}-${index}`}>
                  <span><strong>{entry.title}</strong><br />
                    <small>{entry.action} por {entry.by} · {when(entry.at)}</small></span>
                  <span className="actions">
                    <Button variant="secondary" size="sm" onClick={() =>
                      setOpen({ layer: entry.layer, item: entry.item })}>Abrir</Button>
                  </span>
                </li>
              ))}
            </ul></section>
          )
      ) : shown.length > 0 ? (
        <section className="card"><ul className="rows">{shown.map(row)}</ul></section>
      ) : (part !== "cliente" || client || search.trim()) && (
        <EmptyState title={search.trim() ? "Nada encontrado" : "Nada cadastrado aqui"} />
      )}

      <Modal open={open !== null} title={open?.item.title ?? ""} busy={busy}
        onClose={() => setOpen(null)} footer={open && (
          <>
            {open.item.status === "sugestao" && (
              <Button loading={busy} onClick={() => void change(
                open.layer, open.item, "aprovar", "Sugestão aprovada.")}>Aprovar</Button>
            )}
            {open.item.status === "arquivado" ? (
              <Button loading={busy} onClick={() => void change(
                open.layer, open.item, "restaurar", "Item restaurado.")}>Restaurar</Button>
            ) : (
              <Button variant="danger" loading={busy} onClick={() => void change(
                open.layer, open.item, "arquivar", "Item arquivado.")}>Arquivar</Button>
            )}
            <Button variant="secondary" disabled={busy} onClick={() => {
              const { layer, item } = open;
              setOpen(null); setFormError(null);
              setForm({ layer, id: item.id, section: item.section,
                title: item.title, body: item.body });
            }}>Editar</Button>
          </>
        )}>
        {open && (
          <>
            <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{open.item.body}</p>
            <p className="note">
              {BRAIN_ORIGIN_LABELS[open.item.origin]} · {layerNames[open.layer]}
            </p>
            {open.item.history.some((entry) => entry.at) && (
              <details>
                <summary>Alterações</summary>
                <ul className="rows">
                  {open.item.history.map((entry, index) => (
                    <li className="row" key={index}><span>
                      <strong>{entry.action}</strong>{" "}
                      <small>{[entry.by, when(entry.at)].filter(Boolean).join(" · ")}</small>
                      <br />{entry.title}: {entry.body}
                    </span></li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </Modal>

      <CreateBox open={form !== null} wide
        title={form?.id ? "Editar item" : "Adicionar ao Cérebro Mestre"}
        submitLabel="Salvar" onSubmit={() => void save()}
        onClose={() => setForm(null)} busy={busy} error={formError}>
        {form && (
          <>
            <div className="form-grid">
              <Field label="Título">
                <TextInput value={form.title} maxLength={140}
                  onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </Field>
              <Field label="Seção">
                <Select value={form.section} onChange={(e) => setForm({
                  ...form, section: e.target.value as BrainSection })}>
                  {Object.entries(BRAIN_SECTIONS).map(([id, label]) => (
                    <option key={id} value={id}>{label}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Conteúdo">
              <Textarea rows={8} value={form.body} maxLength={6000}
                onChange={(e) => setForm({ ...form, body: e.target.value })} />
            </Field>
          </>
        )}
      </CreateBox>
    </>
  );
}
