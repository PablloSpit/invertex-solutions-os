"use client";
import { useEffect, useMemo, useState } from "react";
import type { WhatsappVideoRow } from "@/lib/data/whatsappAuto";
import {
  WHATSAPP_CAPTION_VARIABLES, renderWhatsappCaption,
  whatsappImageCategories, whatsappImageSizeLabel,
  type WhatsappCaptionValues,
} from "@/lib/domain/whatsapp-image-bank";
import {
  WHATSAPP_VIDEO_BANK_ACCEPT,
  WHATSAPP_VIDEO_CATEGORY_SUGGESTIONS, whatsappBankVideoError,
  whatsappBankVideoFileMime, whatsappBankVideoLabel,
  whatsappVideoSendPlan,
} from "@/lib/domain/whatsapp-video-bank";
import {
  Button, ConfirmDialog, EmptyState, Field, Modal, SearchInput,
  TextInput, Textarea,
} from "@/components/ui";

/**
 * Banco de vídeos do WhatsApp Auto: grade com preview, adicionar/
 * editar/excluir manualmente e seletor para enviar na conversa com
 * legenda adaptável. Nasce vazio — nenhum item vem pronto; Sites e
 * NFC são só sugestões de categoria. Arsenal só do dono (banco/RLS).
 */

export interface WhatsappVideoFormInput {
  title: string; category: string; captionTemplate: string;
  file: File | null; width: number | null; height: number | null;
  durationSeconds: number | null;
}

const NOT_READY = "Banco de vídeos ainda não está disponível. Recarregue "
  + "a página; se continuar, avise o administrador.";

/** Duração/dimensões quando o aparelho sabe abrir; senão null. */
async function videoMeta(file: File): Promise<{
  width: number; height: number; durationSeconds: number;
} | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (value: {
      width: number; height: number; durationSeconds: number;
    } | null) => { URL.revokeObjectURL(url); resolve(value); };
    const timer = setTimeout(() => done(null), 4000);
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      clearTimeout(timer);
      done(video.videoWidth > 0 ? {
        width: video.videoWidth, height: video.videoHeight,
        durationSeconds: Number.isFinite(video.duration)
          ? Math.round(video.duration) : 0,
      } : null);
    };
    video.onerror = () => { clearTimeout(timer); done(null); };
    video.src = url;
  });
}

const durationLabel = (seconds: number | null) => {
  if (!seconds) return "";
  const m = Math.floor(seconds / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return ` · ${m}:${s}`;
};

/**
 * Preview responsivo: <video controls> quando o aparelho suporta o
 * formato; quando não suporta, selo com o formato (o arquivo fica
 * guardado e sai como documento na conversa).
 */
function VideoPreview({ src, mime }: {
  src: string | null | undefined; mime: string;
}) {
  const [failed, setFailed] = useState(false);
  const [lastSrc, setLastSrc] = useState(src);
  if (src !== lastSrc) { setLastSrc(src); setFailed(false); }
  const supported = typeof document === "undefined"
    || document.createElement("video").canPlayType(mime) !== "";
  if (!src || failed || !supported) {
    return (
      <span className="wa-image-fallback">
        {whatsappBankVideoLabel(mime)}
        <small>
          prévia indisponível neste aparelho; o arquivo está guardado
        </small>
      </span>
    );
  }
  return (
    <video controls playsInline preload="metadata" src={src}
      onError={() => setFailed(true)} />
  );
}

function VideoMeta({ video }: { video: WhatsappVideoRow }) {
  return (
    <small className="wa-image-meta">
      {whatsappBankVideoLabel(video.mime)} · {
        whatsappImageSizeLabel(video.size_bytes)}
      {video.width && video.height
        ? ` · ${video.width}×${video.height}` : ""}
      {durationLabel(video.duration_seconds)}
      {video.category ? ` · ${video.category}` : ""}
    </small>
  );
}

function useVideoFilter(videos: WhatsappVideoRow[]) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("todas");
  const categories = useMemo(
    () => whatsappImageCategories(videos), [videos]);
  const visible = videos.filter((video) => {
    if (category !== "todas" && video.category !== category) {
      return false;
    }
    const q = search.trim().toLowerCase();
    return !q || [video.title, video.category, video.caption_template]
      .some((v) => v.toLowerCase().includes(q));
  });
  return { search, setSearch, category, setCategory, categories,
    visible };
}

function FilterBar({ filter }: {
  filter: ReturnType<typeof useVideoFilter>;
}) {
  return (
    <div className="paylink-filters">
      <SearchInput label="Buscar vídeo" value={filter.search}
        placeholder="Buscar por título, categoria ou legenda"
        onChange={(e) => filter.setSearch(e.target.value)} />
      <Button size="sm"
        variant={filter.category === "todas" ? "secondary" : "ghost"}
        onClick={() => filter.setCategory("todas")}>Todas</Button>
      {filter.categories.map((category) => (
        <Button key={category} size="sm"
          variant={filter.category === category ? "secondary" : "ghost"}
          onClick={() => filter.setCategory(category)}>
          {category}
        </Button>
      ))}
    </div>
  );
}

function VideoFormModal({ open, editing, categories, onClose, onSave }: {
  open: boolean;
  editing: WhatsappVideoRow | null;
  categories: string[];
  onClose: () => void;
  onSave: (input: WhatsappVideoFormInput) => Promise<{ error?: string }>;
}) {
  const [form, setForm] = useState(
    { title: "", category: "", captionTemplate: "" });
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState<{
    width: number; height: number; durationSeconds: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const previewUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setForm(editing
        ? { title: editing.title, category: editing.category,
            captionTemplate: editing.caption_template }
        : { title: "", category: "", captionTemplate: "" });
      setFile(null); setMeta(null); setError(null);
    }
  }

  async function pick(next: File) {
    const problem = whatsappBankVideoError(next);
    setError(problem);
    if (problem) { setFile(null); return; }
    setFile(next);
    setMeta(await videoMeta(next));
    if (!form.title.trim()) {
      setForm((current) => ({ ...current,
        title: next.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 200) }));
    }
  }

  async function save() {
    setBusy(true); setError(null);
    const result = await onSave({
      ...form, file,
      width: meta?.width ?? null, height: meta?.height ?? null,
      durationSeconds: meta?.durationSeconds ?? null,
    });
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    onClose();
  }

  const suggestions = [...new Set([
    ...WHATSAPP_VIDEO_CATEGORY_SUGGESTIONS, ...categories])];

  return (
    <Modal open={open} busy={busy} error={error}
      title={editing ? "Editar vídeo" : "Adicionar vídeo"}
      onClose={onClose} footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button loading={busy}
            disabled={!form.title.trim() || (!editing && !file)}
            onClick={() => void save()}>
            {editing ? "Salvar alterações" : "Salvar no banco"}
          </Button>
        </>
      )}>
      <div className="wa-image-form">
        <Field label={editing
          ? "Trocar arquivo (opcional)" : "Arquivo do vídeo"}
          hint={"MP4, MOV, WEBM, MKV, AVI, M4V, 3GP, MPEG, MPG, WMV, "
            + "FLV, OGV, TS ou MTS, qualquer resolução e duração, "
            + "até 200 MB. MP4/MOV/3GP até 16 MB toca como vídeo na "
            + "conversa; os outros vão como documento com a legenda."}>
          <input type="file" accept={WHATSAPP_VIDEO_BANK_ACCEPT}
            aria-label="Escolher vídeo"
            onChange={(event) => {
              const next = event.target.files?.[0];
              event.target.value = "";
              if (next) void pick(next);
            }} />
        </Field>
        {(previewUrl || editing) && (
          <div className="wa-image-form-preview">
            <div className="wa-video-form-preview">
              <VideoPreview
                src={previewUrl ?? editing?.preview_url}
                mime={(file && whatsappBankVideoFileMime(file))
                  || editing?.mime || "video/mp4"} />
            </div>
            <small className="wa-image-meta">
              {file
                ? `${file.name} · ${whatsappImageSizeLabel(file.size)}`
                  + (meta ? ` · ${meta.width}×${meta.height}`
                    + durationLabel(meta.durationSeconds) : "")
                : editing ? "Arquivo atual do banco" : ""}
            </small>
          </div>
        )}
        <Field label="Título">
          <TextInput value={form.title} maxLength={200}
            placeholder="Ex.: Vídeo do site pronto"
            onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <Field label="Categoria"
          hint="Sugestões: Sites, NFC — ou crie a sua. Nada vem cadastrado.">
          <TextInput value={form.category} maxLength={80}
            list="wa-video-categories"
            placeholder="Sem categoria"
            onChange={(e) => setForm(
              { ...form, category: e.target.value })} />
          <datalist id="wa-video-categories">
            {suggestions.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
        </Field>
        <Field label="Texto/legenda que acompanha o vídeo"
          hint={"Adaptável em cada envio. Variáveis são trocadas pelos "
            + "dados da conversa:"}>
          <Textarea rows={4} value={form.captionTemplate}
            maxLength={4000}
            placeholder={"Ex.: {{nome}}, olha o vídeo do site da "
              + "{{comercio}} 👇"}
            onChange={(e) => setForm(
              { ...form, captionTemplate: e.target.value })} />
        </Field>
        <div className="paylink-filters">
          {WHATSAPP_CAPTION_VARIABLES.map((variable) => (
            <Button key={variable.id} size="sm" variant="ghost"
              title={variable.label}
              onClick={() => setForm((current) => ({
                ...current,
                captionTemplate:
                  `${current.captionTemplate}{{${variable.id}}}`,
              }))}>
              {`{{${variable.id}}}`}
            </Button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/** Aba Banco de vídeos: grade, busca/categoria, editar e excluir. */
export function WhatsappVideoBankSection({ videos, ready,
  onAdd, onUpdate, onDelete }: {
  videos: WhatsappVideoRow[]; ready: boolean;
  onAdd: (input: WhatsappVideoFormInput) => Promise<{ error?: string }>;
  onUpdate: (video: WhatsappVideoRow, input: WhatsappVideoFormInput)
    => Promise<{ error?: string }>;
  onDelete: (video: WhatsappVideoRow) => Promise<{ error?: string }>;
}) {
  const filter = useVideoFilter(videos);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<WhatsappVideoRow | null>(null);
  const [deleting, setDeleting] = useState<WhatsappVideoRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="card">
      <div className="paylink-head">
        <h2>Banco de vídeos</h2>
        <Button disabled={!ready}
          onClick={() => { setEditing(null); setFormOpen(true); }}>
          Adicionar vídeo
        </Button>
      </div>
      <p className="note">
        Seus vídeos prontos para enviar na conversa — ex.: vídeos de
        sites e da placa NFC — com título, categoria e legenda
        adaptável. O banco começa vazio: você adiciona manualmente,
        nada vem pronto. Este arsenal é só seu; cada sócio tem o dele.
      </p>
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {!ready ? (
        <EmptyState title="Banco de vídeos aguardando liberação"
          text={NOT_READY} />
      ) : videos.length === 0 ? (
        <EmptyState title="Nenhum vídeo cadastrado"
          text="Adicione o primeiro vídeo com título, categoria (ex.: Sites ou NFC) e o texto que acompanha. Depois é só escolher na conversa e enviar." />
      ) : (
        <>
          <FilterBar filter={filter} />
          {filter.visible.length === 0 ? (
            <EmptyState title="Nada encontrado"
              text="Nenhum vídeo bate com a busca ou a categoria." />
          ) : (
            <div className="wa-image-grid">
              {filter.visible.map((video) => (
                <article key={video.id} className="wa-image-card">
                  <div className="wa-image-thumb wa-video-thumb">
                    <VideoPreview src={video.preview_url}
                      mime={video.mime} />
                  </div>
                  <strong>{video.title}</strong>
                  <VideoMeta video={video} />
                  {video.caption_template && (
                    <p className="wa-image-caption">
                      {video.caption_template}
                    </p>
                  )}
                  <div className="wa-image-actions">
                    <Button size="sm" variant="secondary"
                      onClick={() => {
                        setEditing(video); setFormOpen(true);
                      }}>Editar</Button>
                    <Button size="sm" variant="ghost"
                      onClick={() => setDeleting(video)}>
                      Excluir</Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
      <VideoFormModal open={formOpen} editing={editing}
        categories={filter.categories}
        onClose={() => setFormOpen(false)}
        onSave={(input) => editing
          ? onUpdate(editing, input) : onAdd(input)} />
      <ConfirmDialog open={Boolean(deleting)} danger
        title="Excluir vídeo do banco?"
        text={deleting
          ? `"${deleting.title}" sai do banco e o arquivo é apagado. `
            + "Mensagens já enviadas não mudam."
          : ""}
        confirmLabel="Excluir" loading={deleteBusy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          setDeleteBusy(true); setError(null);
          void onDelete(deleting).then((result) => {
            setDeleteBusy(false);
            if (result.error) setError(result.error);
            else setDeleting(null);
          });
        }} />
    </section>
  );
}

/**
 * Seletor na conversa real: escolher vídeo, adaptar a legenda com
 * os dados do cliente e enviar pela fila existente do WhatsApp.
 */
export function WhatsappVideoPicker({ open, onClose, videos, ready,
  conversationLabel, captionValues, onSend }: {
  open: boolean; onClose: () => void;
  videos: WhatsappVideoRow[]; ready: boolean;
  conversationLabel: string;
  captionValues: WhatsappCaptionValues;
  onSend: (video: WhatsappVideoRow, caption: string)
    => Promise<{ error?: string; note?: string }>;
}) {
  const filter = useVideoFilter(videos);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selected = videos.find((v) => v.id === selectedId) ?? null;
  const plan = selected
    ? whatsappVideoSendPlan(selected.mime, selected.size_bytes) : null;

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSelectedId(null); setCaption(""); setError(null);
      filter.setSearch(""); filter.setCategory("todas");
    }
  }

  function pick(video: WhatsappVideoRow) {
    setSelectedId(video.id);
    setCaption(renderWhatsappCaption(
      video.caption_template, captionValues));
    setError(null);
  }

  async function send() {
    if (!selected) return;
    setBusy(true); setError(null);
    const result = await onSend(selected, caption.trim());
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    onClose();
  }

  return (
    <Modal open={open} wide busy={busy} error={error}
      title={`Enviar vídeo para ${conversationLabel}`}
      onClose={onClose} footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button loading={busy}
            disabled={!selected || plan?.action === "erro"}
            onClick={() => void send()}>
            Enviar na conversa
          </Button>
        </>
      )}>
      {!ready ? (
        <EmptyState title="Banco de vídeos aguardando liberação"
          text={NOT_READY} />
      ) : videos.length === 0 ? (
        <EmptyState title="Banco de vídeos vazio"
          text="Cadastre vídeos na aba Banco de vídeos do WhatsApp Auto e eles aparecem aqui para enviar." />
      ) : (
        <div className="wa-image-picker">
          <FilterBar filter={filter} />
          <div className="wa-image-grid wa-image-grid-picker">
            {filter.visible.map((video) => (
              <article key={video.id}
                className={`wa-image-card${
                  selected?.id === video.id ? " wa-image-picked" : ""}`}>
                <div className="wa-image-thumb wa-video-thumb">
                  <VideoPreview src={video.preview_url}
                    mime={video.mime} />
                </div>
                <strong>{video.title}</strong>
                <VideoMeta video={video} />
                <Button size="sm"
                  variant={selected?.id === video.id
                    ? "secondary" : "ghost"}
                  aria-pressed={selected?.id === video.id}
                  onClick={() => pick(video)}>
                  {selected?.id === video.id
                    ? "Selecionado" : "Selecionar"}
                </Button>
              </article>
            ))}
          </div>
          {selected && plan && (
            <>
              <Field label="Texto/legenda (pode adaptar antes de enviar)">
                <Textarea rows={4} value={caption} maxLength={4000}
                  placeholder="Legenda que vai junto com o vídeo"
                  onChange={(e) => setCaption(e.target.value)} />
              </Field>
              <p className="note">{plan.note}</p>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
