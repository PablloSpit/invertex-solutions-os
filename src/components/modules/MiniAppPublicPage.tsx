"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { useEffect, useState } from "react";
import type { MiniAppField } from "@/lib/domain/studio-mini-apps";
import { Logo } from "@/components/Logo";

interface PublicApp {
  app: {
    name: string; businessName: string; niche: string | null;
    description: string | null; slug: string;
  };
  template: {
    key: string; name: string; publicAction: string;
    submitLabel: string; successMessage: string; fields: MiniAppField[];
  };
}

const PUBLIC_CSS = `
.miniapp-public{max-width:560px;margin:0 auto;padding:20px 16px 36px}
.miniapp-public h1{font-size:clamp(24px,6vw,30px);line-height:1.15;margin:8px 0 6px;overflow-wrap:anywhere}
.miniapp-public .lead{font-size:15px;line-height:1.5;margin:0}
.miniapp-public .card{padding:18px;margin:12px 0}
.miniapp-public .field{margin:0 0 12px}
.miniapp-public .fid-submit{width:100%;min-height:52px;font-size:15.5px}
.miniapp-public .alert{padding:12px 14px;font-size:14px;margin:0 0 14px}
@media (max-width:640px){
  .miniapp-public{padding:14px 12px 28px}
  .miniapp-public h1{font-size:23px}
  .miniapp-public .card{padding:14px;border-radius:14px}
  .miniapp-public .field input,.miniapp-public .field select,.miniapp-public .field textarea{padding:11px 12px;min-height:46px}
}
`;

function inputType(field: MiniAppField): string {
  switch (field.type) {
    case "telefone": return "tel";
    case "email": return "email";
    case "data": return "date";
    case "hora": return "time";
    case "numero": case "dinheiro": return "text";
    default: return "text";
  }
}

/** Página pública do mini app: formulário do modelo, envio salvo no Studio. */
export function MiniAppPublicPage({ slug }: { slug: string }) {
  const [data, setData] = useState<PublicApp | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/app/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then((payload) => {
        if (payload?.ok) setData(payload);
        else setLoadError(payload?.error ?? "Mini app não encontrado.");
      })
      .catch(() => setLoadError("Não foi possível carregar. Tente de novo."));
  }, [slug]);

  async function submit() {
    setBusy(true); setError(null);
    const response = await fetch(`/api/app/${encodeURIComponent(slug)}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    }).catch(() => null);
    const payload = await response?.json().catch(() => null) as {
      ok?: boolean; error?: string; message?: string;
    } | null;
    setBusy(false);
    if (!payload?.ok) {
      setError(payload?.error ?? "Não foi possível enviar. Tente de novo.");
      return;
    }
    setDone(payload.message ?? "Recebido.");
  }

  if (loadError) {
    return (
      <main className="page miniapp-public">
        <style>{PUBLIC_CSS}</style>
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h1>Mini app indisponível</h1>
          <p>{loadError}</p>
        </section>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="page miniapp-public">
        <style>{PUBLIC_CSS}</style>
        <p className="loading-note" role="status">Carregando…</p>
      </main>
    );
  }

  return (
    <main className="page miniapp-public">
      <style>{PUBLIC_CSS}</style>
      <header className="page-head">
        <Logo />
        <p className="eyebrow">{data.template.name}</p>
        <h1>{data.app.businessName}</h1>
        <p className="lead">{data.app.description ?? data.template.publicAction}</p>
      </header>

      {done ? (
        <section className="card" role="status">
          <h2>Pronto</h2>
          <p>{done}</p>
          <button type="button" className="btn btn-secondary"
            onClick={() => { setDone(null); setValues({}); }}>
            Enviar outro
          </button>
        </section>
      ) : (
        <section className="card" aria-label={data.template.publicAction}>
          <h2>{data.template.publicAction}</h2>
          {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
          {data.template.fields.map((field) => (
            <label key={field.key} className="field">
              {field.label}{field.required ? " *" : ""}
              {field.type === "selecao" ? (
                <select value={values[field.key] ?? ""}
                  onChange={(e) => setValues(
                    { ...values, [field.key]: e.target.value })}>
                  <option value="">Selecione</option>
                  {(field.options ?? []).map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              ) : field.type === "texto_longo" ? (
                <textarea rows={4} value={values[field.key] ?? ""}
                  placeholder={field.placeholder}
                  onChange={(e) => setValues(
                    { ...values, [field.key]: e.target.value })} />
              ) : (
                <input type={inputType(field)}
                  inputMode={field.type === "dinheiro" || field.type === "numero"
                    ? "decimal" : undefined}
                  value={values[field.key] ?? ""}
                  placeholder={field.placeholder}
                  onChange={(e) => setValues(
                    { ...values, [field.key]: e.target.value })} />
              )}
              {field.help && <small className="note">{field.help}</small>}
            </label>
          ))}
          <button type="button" className="btn btn-primary fid-submit"
            disabled={busy} onClick={() => void submit()}>
            {busy ? "Enviando…" : data.template.submitLabel}
          </button>
          <p className="note">
            Seus dados vão só para {data.app.businessName}. Nada é publicado.
          </p>
        </section>
      )}
    </main>
  );
}
