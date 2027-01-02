"use client";
import { useEffect, useMemo, useState } from "react";
import type { WhatsappImageRow } from "@/lib/data/whatsappAuto";
import {
  WHATSAPP_CAPTION_VARIABLES, WHATSAPP_IMAGE_BANK_ACCEPT,
  renderWhatsappCaption, whatsappBankImageError,
  whatsappBankImageLabel, whatsappImageCategories,
  whatsappImageSendPlan, whatsappImageSizeLabel,
  type WhatsappCaptionValues,
} from "@/lib/domain/whatsapp-image-bank";
import { whatsappImageDimensions } from "@/lib/client/whatsappImageSend";
import {
  Button, ConfirmDialog, EmptyState, Field, Modal, SearchInput,
  TextInput, Textarea,
} from "@/components/ui";

/**
 * Banco de imagens do WhatsApp Auto: grade com preview, adicionar/
 * editar/excluir manualmente e seletor para enviar na conversa com
 * legenda adaptável. Nasce vazio — nenhum item vem pronto.
 */

export interface WhatsappImageFormInput {
  title: string; category: string; captionTemplate: string;
  file: File | null; width: number | null; height: number | null;
}

const NOT_READY = "Banco de imagens ainda não está disponível. Recarregue "
  + "a página; se continuar, avise o administrador.";

/** Preview responsivo; formato que o aparelho não abre (HEIC) rotula. */
function ImagePreview({ src, alt, mime }: {
  src: string | null | undefined; alt: string; mime: string;
}) {
  const [failed, setFailed] = useState(false);
  const [lastSrc, setLastSrc] = useState(src);
  if (src !== lastSrc) { setLastSrc(src); setFailed(false); }
  if (!src || failed) {
    return (
      <span className="wa-image-fallback" aria-label={alt}>
        {whatsappBankImageLabel(mime)}
        <small>prévia indisponível neste aparelho</small>
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} loading="lazy"
      onError={() => setFailed(true)} />
  );
}

function ImageMeta({ image }: { image: WhatsappImageRow }) {
  return (
    <small className="wa-image-meta">
      {whatsappBankImageLabel(image.mime)} · {
        whatsappImageSizeLabel(image.size_bytes)}
      {image.width && image.height
        ? ` · ${image.width}×${image.height}` : ""}
      {image.category ? ` · ${image.category}` : ""}
    </small>
  );
}

function useImageFilter(images: WhatsappImageRow[]) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("todas");
  const categories = useMemo(
    () => whatsappImageCategories(images), [images]);
  const visible = images.filter((image) => {
    if (category !== "todas" && image.category !== category) return false;
    const q = search.trim().toLowerCase();
    return !q || [image.title, image.category, image.caption_template]
      .some((v) => v.toLowerCase().includes(q));
  });
  return { search, setSearch, category, setCategory, categories, visible };
}

function FilterBar({ filter }: {
  filter: ReturnType<typeof useImageFilter>;
}) {
  return (
    <div className="paylink-filters">
      <SearchInput label="Buscar imagem" value={filter.search}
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

function ImageFormModal({ open, editing, categories, onClose, onSave }: {
  open: boolean;
  editing: WhatsappImageRow | null;
  categories: string[];
  onClose: () => void;
  onSave: (input: WhatsappImageFormInput) => Promise<{ error?: string }>;
}) {
  const [form, setForm] = useState(
    { title: "", category: "", captionTemplate: "" });
  const [file, setFile] = useState<File | null>(null);
  const [size, setSize] = useState<
    { width: number; height: number } | null>(null);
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
      setFile(null); setSize(null); setError(null);
    }
  }

  async function pick(next: File) {
    const problem = whatsappBankImageError(next);
    setError(problem);
    if (problem) { setFile(null); return; }
    setFile(next);
    setSize(await whatsappImageDimensions(next));
    if (!form.title.trim()) {
      setForm((current) => ({ ...current,
        title: next.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 200) }));
    }
  }

  async function save() {
    setBusy(true); setError(null);
    const result = await onSave({
      ...form, file,
      width: size?.width ?? null, height: size?.height ?? null,
    });
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    onClose();
  }

  return (
    <Modal open={open} busy={busy} error={error}
      title={editing ? "Editar imagem" : "Adicionar imagem"}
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
          ? "Trocar arquivo (opcional)" : "Arquivo da imagem"}
          hint={"PNG, JPG, JPEG, WEBP, GIF, AVIF, BMP, HEIC ou HEIF, "
            + "qualquer tamanho de tela, até 50 MB. SVG não entra por "
            + "segurança; exporte como PNG."}>
          <input type="file" accept={WHATSAPP_IMAGE_BANK_ACCEPT}
            aria-label="Escolher imagem"
            onChange={(event) => {
              const next = event.target.files?.[0];
              event.target.value = "";
              if (next) void pick(next);
            }} />
        </Field>
        {(previewUrl || editing) && (
          <div className="wa-image-form-preview">
            <ImagePreview
              src={previewUrl ?? editing?.preview_url}
              alt={form.title || "Prévia da imagem"}
              mime={file?.type || editing?.mime || "image/png"} />
            <small className="wa-image-meta">
              {file
                ? `${file.name} · ${whatsappImageSizeLabel(file.size)}`
                  + (size ? ` · ${size.width}×${size.height}` : "")
                : editing ? "Arquivo atual do banco" : ""}
            </small>
          </div>
        )}
        <Field label="Título">
          <TextInput value={form.title} maxLength={200}
            placeholder="Ex.: Antes e depois do site"
            onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <Field label="Categoria"
          hint="Livre: crie as suas (ex.: Sites, Preços, Garantia).">
          <TextInput value={form.category} maxLength={80}
            list="wa-image-categories"
            placeholder="Sem categoria"
            onChange={(e) => setForm(
              { ...form, category: e.target.value })} />
          <datalist id="wa-image-categories">
            {categories.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
        </Field>
        <Field label="Texto/legenda que acompanha a imagem"
          hint={"Adaptável em cada envio. Variáveis são trocadas pelos "
            + "dados da conversa:"}>
          <Textarea rows={4} value={form.captionTemplate}
            maxLength={4000}
            placeholder={"Ex.: {{nome}}, olha como ficou o site da "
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

/** Aba Banco de imagens: grade, busca/categoria, editar e excluir. */
export function WhatsappImageBankSection({ images, ready,
  onAdd, onUpdate, onDelete }: {
  images: WhatsappImageRow[]; ready: boolean;
  onAdd: (input: WhatsappImageFormInput) => Promise<{ error?: string }>;
  onUpdate: (image: WhatsappImageRow, input: WhatsappImageFormInput)
    => Promise<{ error?: string }>;
  onDelete: (image: WhatsappImageRow) => Promise<{ error?: string }>;
}) {
  const filter = useImageFilter(images);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<WhatsappImageRow | null>(null);
  const [deleting, setDeleting] = useState<WhatsappImageRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="card">
      <div className="paylink-head">
        <h2>Banco de imagens</h2>
        <Button disabled={!ready}
          onClick={() => { setEditing(null); setFormOpen(true); }}>
          Adicionar imagem
        </Button>
      </div>
      <p className="note">
        Suas imagens prontas para enviar na conversa, com título,
        categoria e legenda adaptável. O banco começa vazio: você
        adiciona manualmente, nada vem pronto.
      </p>
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {!ready ? (
        <EmptyState title="Banco de imagens aguardando liberação"
          text={NOT_READY} />
      ) : images.length === 0 ? (
        <EmptyState title="Nenhuma imagem cadastrada"
          text="Adicione a primeira imagem com título, categoria e o texto que acompanha. Depois é só escolher na conversa e enviar." />
      ) : (
        <>
          <FilterBar filter={filter} />
          {filter.visible.length === 0 ? (
            <EmptyState title="Nada encontrado"
              text="Nenhuma imagem bate com a busca ou a categoria." />
          ) : (
            <div className="wa-image-grid">
              {filter.visible.map((image) => (
                <article key={image.id} className="wa-image-card">
                  <div className="wa-image-thumb">
                    <ImagePreview src={image.preview_url}
                      alt={image.title} mime={image.mime} />
                  </div>
                  <strong>{image.title}</strong>
                  <ImageMeta image={image} />
                  {image.caption_template && (
                    <p className="wa-image-caption">
                      {image.caption_template}
                    </p>
                  )}
                  <div className="wa-image-actions">
                    <Button size="sm" variant="secondary"
                      onClick={() => {
                        setEditing(image); setFormOpen(true);
                      }}>Editar</Button>
                    <Button size="sm" variant="ghost"
                      onClick={() => setDeleting(image)}>
                      Excluir</Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
      <ImageFormModal open={formOpen} editing={editing}
        categories={filter.categories}
        onClose={() => setFormOpen(false)}
        onSave={(input) => editing
          ? onUpdate(editing, input) : onAdd(input)} />
      <ConfirmDialog open={Boolean(deleting)} danger
        title="Excluir imagem do banco?"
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
 * Seletor na conversa real: escolher imagem, adaptar a legenda com
 * os dados do cliente e enviar pela fila existente do WhatsApp.
 */
export function WhatsappImagePicker({ open, onClose, images, ready,
  conversationLabel, captionValues, onSend }: {
  open: boolean; onClose: () => void;
  images: WhatsappImageRow[]; ready: boolean;
  conversationLabel: string;
  captionValues: WhatsappCaptionValues;
  onSend: (image: WhatsappImageRow, caption: string)
    => Promise<{ error?: string; note?: string }>;
}) {
  const filter = useImageFilter(images);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selected = images.find((i) => i.id === selectedId) ?? null;

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSelectedId(null); setCaption(""); setError(null);
      filter.setSearch(""); filter.setCategory("todas");
    }
  }

  function pick(image: WhatsappImageRow) {
    setSelectedId(image.id);
    setCaption(renderWhatsappCaption(
      image.caption_template, captionValues));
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
      title={`Enviar imagem para ${conversationLabel}`}
      onClose={onClose} footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button loading={busy} disabled={!selected}
            onClick={() => void send()}>
            Enviar na conversa
          </Button>
        </>
      )}>
      {!ready ? (
        <EmptyState title="Banco de imagens aguardando liberação"
          text={NOT_READY} />
      ) : images.length === 0 ? (
        <EmptyState title="Banco de imagens vazio"
          text="Cadastre imagens na aba Banco de imagens do WhatsApp Auto e elas aparecem aqui para enviar." />
      ) : (
        <div className="wa-image-picker">
          <FilterBar filter={filter} />
          <div className="wa-image-grid wa-image-grid-picker">
            {filter.visible.map((image) => (
              <button key={image.id} type="button"
                className={`wa-image-card wa-image-pick${
                  selected?.id === image.id ? " wa-image-picked" : ""}`}
                aria-pressed={selected?.id === image.id}
                onClick={() => pick(image)}>
                <span className="wa-image-thumb">
                  <ImagePreview src={image.preview_url}
                    alt={image.title} mime={image.mime} />
                </span>
                <strong>{image.title}</strong>
                <ImageMeta image={image} />
              </button>
            ))}
          </div>
          {selected && (
            <>
              <Field label="Texto/legenda (pode adaptar antes de enviar)">
                <Textarea rows={4} value={caption} maxLength={4000}
                  placeholder="Legenda que vai junto com a imagem"
                  onChange={(e) => setCaption(e.target.value)} />
              </Field>
              <p className="note">
                {whatsappImageSendPlan(
                  selected.mime, selected.size_bytes).note}
              </p>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
