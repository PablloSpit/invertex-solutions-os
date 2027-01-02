"use client";
import { displayLabel } from "@/lib/domain/display-text";
import { useCallback, useEffect, useMemo, useState } from "react";
import { isUniqueViolation, slugify } from "@/lib/domain/automations";
import { createClient } from "@/lib/supabase/client";
import {
  Button, ConfirmDialog, EmptyState, ErrorState, Field, LoadingState,
  PageHeader, SearchInput, Select, StatusBadge, Tabs, TextInput, Textarea,
  Toast, useToast,
} from "@/components/ui";
import { MasterBrainPanel } from "./MasterBrainPanel";
import { CreateBox } from "./shared";

/**
 * Tela /conhecimento: procedimentos internos com busca (título, corpo
 * e categoria), lista por categoria, criar/editar com slug gerado e
 * versão incrementada a cada edição, arquivar com confirmação.
 * Corpo em Markdown exibido como texto com quebras de linha — sem
 * renderizar HTML, para não abrir brecha de script no conteúdo.
 */

interface ArticleRow {
  id: string; title: string; slug: string; category: string;
  body_markdown: string; status: string; version: number;
  owner_profile: string | null; updated_at: string;
}

const STATUS_LABELS: Record<string, string> = {
  rascunho: "Rascunho", publicado: "Publicado", arquivado: "Arquivado",
};
const CATEGORIES = [
  "procedimento", "comercial", "entrega", "suporte", "financeiro", "outro",
];
const EMPTY_FORM = { title: "", category: "procedimento", body: "", status: "publicado" };

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

export function KnowledgeModule() {
  const [articles, setArticles] = useState<ArticleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState<ArticleRow | null>(null);
  const [viewing, setViewing] = useState<ArticleRow | null>(null);
  const [toArchive, setToArchive] = useState<ArticleRow | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState(false);
  const [boxError, setBoxError] = useState<string | null>(null);
  const [view, setView] = useState<"artigos" | "cerebro">("artigos");
  const { toast, showToast } = useToast();

  const reload = useCallback(async (term: string) => {
    const supabase = createClient();
    if (!supabase) {
      setConfigured(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let query = supabase.from("knowledge_articles")
        .select("id,title,slug,category,body_markdown,status,version,owner_profile,updated_at")
        .is("deleted_at", null)
        .order("category", { ascending: true })
        .order("title", { ascending: true })
        .limit(200);
      const clean = term.trim().replace(/[,()*%_"\\]/g, " ").trim();
      if (clean) {
        query = query.or(
          `title.ilike."%${clean}%",body_markdown.ilike."%${clean}%",category.ilike."%${clean}%"`);
      }
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      setArticles((data ?? []) as ArticleRow[]);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Falha ao carregar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void reload(search), search ? 350 : 0);
    return () => clearTimeout(timer);
  }, [search, reload]);

  const categories = useMemo(
    () => [...new Set(articles.map((article) => article.category))].sort(),
    [articles]);

  const visible = articles.filter((article) => {
    if (categoryFilter && article.category !== categoryFilter) return false;
    if (statusFilter && article.status !== statusFilter) return false;
    return true;
  });

  const grouped = useMemo(() => {
    const map = new Map<string, ArticleRow[]>();
    for (const article of visible) {
      const list = map.get(article.category) ?? [];
      list.push(article);
      map.set(article.category, list);
    }
    return [...map.entries()];
  }, [visible]);

  async function save() {
    if (!form.title.trim()) {
      setBoxError("Informe o título do artigo."); return;
    }
    const supabase = createClient();
    if (!supabase) { setBoxError("Sistema não conectado neste ambiente."); return; }
    setBusy(true);
    setBoxError(null);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const userId = auth.user?.id ?? null;
      if (editing) {
        const { error } = await supabase.from("knowledge_articles").update({
          title: form.title.trim(),
          category: form.category,
          body_markdown: form.body,
          status: form.status,
          version: editing.version + 1,
          updated_by: userId,
        }).eq("id", editing.id);
        if (error) throw new Error(error.message);
        showToast(`Artigo atualizado (versão ${editing.version + 1}).`);
      } else {
        // Slug gerado do título; colisão ganha sufixo -2, -3…
        const base = slugify(form.title);
        let inserted = false;
        for (let attempt = 1; attempt <= 5 && !inserted; attempt += 1) {
          const { error } = await supabase.from("knowledge_articles").insert({
            title: form.title.trim(),
            slug: attempt === 1 ? base : `${base}-${attempt}`,
            category: form.category,
            body_markdown: form.body,
            status: form.status,
            version: 1,
            owner_profile: userId,
            created_by: userId,
            updated_by: userId,
          });
          if (!error) inserted = true;
          else if (!isUniqueViolation(error)) throw new Error(error.message);
        }
        if (!inserted) throw new Error("Não foi possível gerar um slug único para o artigo.");
        showToast("Artigo criado.");
      }
      setForm(EMPTY_FORM);
      setEditing(null);
      setBox(false);
      await reload(search);
    } catch (err) {
      setBoxError(err instanceof Error ? err.message : "Falha ao salvar o artigo.");
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    if (!toArchive) return;
    const supabase = createClient();
    if (!supabase) { setArchiveError("Sistema não conectado neste ambiente."); return; }
    setBusy(true);
    setArchiveError(null);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase.from("knowledge_articles").update({
        status: "arquivado",
        version: toArchive.version + 1,
        updated_by: auth.user?.id ?? null,
      }).eq("id", toArchive.id);
      if (error) throw new Error(error.message);
      showToast("Artigo arquivado.");
      if (viewing?.id === toArchive.id) setViewing(null);
      setToArchive(null);
      await reload(search);
    } catch {
      setArchiveError("Não foi possível arquivar o artigo. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  function closeBox() {
    setBox(false); setBoxError(null);
    if (editing) { setEditing(null); setForm(EMPTY_FORM); }
  }

  function startEdit(article: ArticleRow) {
    setBoxError(null); setBox(true);
    setEditing(article);
    setForm({
      title: article.title, category: article.category,
      body: article.body_markdown, status: article.status,
    });
  }

  return (
    <div className="page">
      <PageHeader
        title="Base de conhecimento"
        actions={configured && view === "artigos" && (
          <Button onClick={() => { setBoxError(null); setBox(true); }}>
            Adicionar artigo
          </Button>
        )}
      />
      <Toast message={toast?.message ?? null} tone={toast?.tone} />

      {!configured && (
        <EmptyState title="Sistema não conectado neste ambiente"
          text="Nada é exibido nem salvo sem conexão. Fale com o administrador e recarregue a página." />
      )}

      {configured && (
        <Tabs label="Conhecimento" value={view} onChange={setView} tabs={[
          { id: "artigos", label: "Artigos" },
          { id: "cerebro", label: "Cérebro Mestre" },
        ]} />
      )}
      {configured && view === "cerebro" && <MasterBrainPanel />}

      {configured && view === "artigos" && (
        <>
          <div className="filter-bar" role="search">
            <SearchInput label="Buscar artigo" placeholder="Buscar por título, texto ou categoria…"
              value={search} onChange={(e) => setSearch(e.target.value)} />
            <Select aria-label="Filtrar por categoria" value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="">Todas as categorias</option>
              {categories.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </Select>
            <Select aria-label="Filtrar por status" value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Todos os status</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </div>

          <CreateBox open={box} wide
            title={editing
              ? `Editar artigo (versão ${editing.version} → ${editing.version + 1})`
              : "Adicionar artigo"}
            submitLabel={editing ? "Salvar nova versão" : "Salvar artigo"}
            onSubmit={() => void save()} onClose={closeBox}
            busy={busy} error={boxError}>
            <div className="form-grid">
              <Field label="Título"
                hint={editing
                  ? `Endereço do artigo: ${editing.slug}`
                  : `Endereço do artigo: ${slugify(form.title || "artigo")}`}>
                <TextInput value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </Field>
              <Field label="Categoria">
                <Select value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {[...new Set([...CATEGORIES, form.category])].map((category) => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Status">
                <Select value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Conteúdo (Markdown, exibido como texto)">
              <Textarea rows={8} value={form.body}
                placeholder={"Passo a passo do procedimento…"}
                onChange={(e) => setForm({ ...form, body: e.target.value })} />
            </Field>
          </CreateBox>

          {loading && <LoadingState />}
          {!loading && loadError && (
            <ErrorState text={loadError} onRetry={() => void reload(search)} />
          )}
          {!loading && !loadError && visible.length === 0 && (
            <EmptyState title="Nenhum artigo encontrado"
              text={search
                ? "Nada com esse termo no título, texto ou categoria."
                : "Use Adicionar artigo para registrar o primeiro procedimento."} />
          )}

          {!loading && grouped.map(([category, list]) => (
            <section key={category}>
              <h2 className="section-title">{category}</h2>
              <div className="card">
                <ul className="rows">
                  {list.map((article) => (
                    <li className="row" key={article.id}>
                      <span>
                        <strong>{article.title}</strong>{" "}
                        <StatusBadge tone={article.status === "publicado" ? "ok"
                          : article.status === "arquivado" ? "neutral" : "warn"}>
                          {STATUS_LABELS[article.status] ?? displayLabel(article.status)}
                        </StatusBadge>
                        <br />
                        <small>
                          {article.slug} · versão {article.version}
                          {` · atualizado em ${fmtDateTime(article.updated_at)}`}
                        </small>
                      </span>
                      <span className="actions">
                        <Button variant="secondary" size="sm"
                          onClick={() => setViewing(
                            viewing?.id === article.id ? null : article)}>
                          {viewing?.id === article.id ? "Fechar" : "Ler"}
                        </Button>
                        <Button variant="ghost" size="sm"
                          onClick={() => startEdit(article)}>
                          Editar
                        </Button>
                        {article.status !== "arquivado" && (
                          <Button variant="danger" size="sm"
                            onClick={() => setToArchive(article)}>
                            Arquivar
                          </Button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ))}

          {viewing && (
            <section className="card" aria-label={`Artigo ${viewing.title}`}>
              <div className="card-head">
                <h3>{viewing.title}</h3>
                <StatusBadge tone="info">
                  {viewing.category} · v{viewing.version}
                </StatusBadge>
              </div>
              <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {viewing.body_markdown || "Artigo sem conteúdo ainda."}
              </div>
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={toArchive !== null}
        title="Arquivar artigo?"
        text={`"${toArchive?.title ?? ""}" sai de circulação. Para trazer de volta, edite o status.`}
        confirmLabel="Arquivar"
        danger
        loading={busy}
        onConfirm={() => void archive()}
        error={archiveError}
        onCancel={() => { setToArchive(null); setArchiveError(null); }}
      />
    </div>
  );
}
