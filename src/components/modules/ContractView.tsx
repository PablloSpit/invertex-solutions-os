"use client";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button, Modal } from "@/components/ui";
import { DateInputBR } from "@/components/ui";
import { useAccount } from "@/lib/client/account";
import { personOfAccount } from "@/lib/domain/partner";
import { createModulesData, type PersonOption } from "@/lib/data/modules";
import type { ContractBundle, ContractSignatureEvidence } from "@/lib/data/contractDocument";
import {
  CONTRACT_BLANK, INVERTEX_CONTRACT_ADDRESS, INVERTEX_CONTRACT_CITY,
  INVERTEX_CONTRACT_STATE, defaultScope, parseContractBlocks, serviceKind,
} from "@/lib/domain/contract-document";
import { friendlyError } from "@/lib/domain/display-text";
import { downloadText } from "./shared";
import { saveBlob, shareBlob, useIsNativeApp } from "@/lib/client/fileDownload";

/** Contrato na tela, PDF e compartilhamento. O mesmo em Contratos, na
    ficha do cliente, no link de assinatura e no Portal do Cliente. */

const mark = (text: string): ReactNode => text.split(CONTRACT_BLANK)
  .map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <mark className="contract-blank">a preencher</mark>}{part}
    </Fragment>
  ));

export function ContractDocument({ markdown, signature }: {
  markdown: string; signature?: ContractSignatureEvidence | null;
}) {
  const blocks = useMemo(() => parseContractBlocks(markdown), [markdown]);
  return (
    <article className="contract-doc">
      {blocks.map((block, index) => {
        if (block.kind === "title") return <h3 key={index} className="contract-title">{block.text}</h3>;
        if (block.kind === "heading") return <h4 key={index}>{block.text}</h4>;
        if (block.kind === "party") return <p key={index} className="contract-party">{block.text}</p>;
        if (block.kind === "field") {
          return (
            <p key={index} className="contract-field">
              <strong>{block.label}:</strong> {mark(block.text)}
            </p>
          );
        }
        if (block.kind === "bullet") return <p key={index} className="contract-bullet">{mark(block.text)}</p>;
        return <p key={index}>{mark(block.text)}</p>;
      })}
      {signature && (
        <section className="contract-signed" aria-label="Assinatura">
          <h4>Assinatura</h4>
          {signature.signaturePng && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={signature.signaturePng} alt={`Assinatura de ${signature.signerName}`} />
          )}
          <p><strong>{signature.signerName}</strong></p>
          {signature.signerDocument && <p>CPF/CNPJ: {signature.signerDocument}</p>}
          <p>Assinado em {new Date(signature.signedAt).toLocaleString("pt-BR", {
            timeZone: "America/Sao_Paulo",
          })}</p>
        </section>
      )}
    </article>
  );
}

/** O PDF aceita JPEG: o desenho guardado em PNG vira JPEG com fundo branco. */
async function drawingToJpeg(png: string | null): Promise<Uint8Array | null> {
  if (!png) return null;
  try {
    const image = new Image();
    image.src = png;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    const base64 = canvas.toDataURL("image/jpeg", 0.92).split(",")[1];
    return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

export interface ContractFileSource {
  markdown: string; companyName: string; number?: string | null;
  sellerName?: string | null; signature?: ContractSignatureEvidence | null;
}

async function contractFile(source: ContractFileSource): Promise<File> {
  const [{ buildContractPdf }, acceptance] = await Promise.all([
    import("@/lib/domain/contract-pdf"),
    import("@/lib/domain/contract-signature"),
  ]);
  const { signature } = source;
  const bytes = buildContractPdf({
    markdown: source.markdown, companyName: source.companyName,
    sellerName: source.sellerName,
    signature: signature ? {
      signerName: signature.signerName, signerDocument: signature.signerDocument,
      signedAt: signature.signedAt, signerIp: signature.signerIp,
      jpeg: await drawingToJpeg(signature.signaturePng),
      acceptances: [acceptance.SIGNATURE_CONTRACT_ACCEPTANCE_TEXT,
        acceptance.SIGNATURE_PRIVACY_TEXT],
    } : null,
  });
  const signedName = acceptance.signedContractFileName(source.companyName);
  const name = signature ? signedName : signedName.replace("contrato-assinado", "contrato");
  return new File([bytes as BlobPart], name, { type: "application/pdf" });
}

/** Salva no aparelho: Downloads no APK (ponte nativa), download no navegador. */
export async function saveFile(file: File): Promise<boolean> {
  return saveBlob(file.name, file);
}

/** Abre o compartilhar do aparelho; sem ele, salva o arquivo. */
export async function shareFile(file: File): Promise<"shared" | "saved" | "cancelled"> {
  return shareBlob(file.name, file, "Contrato InVertex Solutions");
}

export function ContractFileActions({ source, onMessage }: {
  source: ContractFileSource; onMessage?: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const nativeApp = useIsNativeApp();
  const [note, setNote] = useState<string | null>(null);
  const tell = (message: string) => { if (onMessage) onMessage(message); else setNote(message); };
  async function run(share: boolean) {
    setBusy(true); setNote(null);
    try {
      const file = await contractFile(source);
      if (!share) {
        tell(await saveFile(file)
          ? "PDF salvo neste aparelho (pasta Downloads)."
          : "Não foi possível salvar o PDF neste aparelho. Tente de novo.");
      } else if (await shareFile(file) === "saved") {
        tell("Este aparelho não compartilha arquivo direto. O PDF foi salvo para você enviar.");
      }
    } catch {
      tell("Não foi possível montar o PDF. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button loading={busy} onClick={() => void run(false)}>Baixar PDF</Button>
      {nativeApp && <Button variant="secondary" loading={busy} onClick={() => void run(true)}>Compartilhar</Button>}
      {note && <p className="note" role="status">{note}</p>}
    </>
  );
}

const text = (value: unknown) => String(value ?? "");

/** Janela do contrato: lê, completa o que falta, baixa e compartilha. */
export function ContractBox({ contractId, onClose, onChanged, startEditing = false }: {
  contractId: string | null; onClose: () => void; onChanged?: () => void;
  startEditing?: boolean;
}) {
  const db = useMemo(() => createModulesData(), []);
  const [bundle, setBundle] = useState<ContractBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [people, setPeople] = useState<PersonOption[]>([]);
  const account = useAccount();
  // Sem vendedor gravado, vale quem está logado.
  const sellerId = form.soldBy || personOfAccount(people, account)?.id || "";

  useEffect(() => {
    if (!contractId) return;
    let cancelled = false;
    void db.listPeople().then((result) => { if (!cancelled) setPeople(result.data); });
    void db.getContractBundle(contractId).then((result) => {
      if (cancelled) return;
      setMessage(null);
      if (result.error !== undefined) { setBundle(null); setError(result.error); return; }
      setError(null); setBundle(result.data);
      setForm(formOf(result.data));
      setEditing(startEditing && !result.data.signature);
    });
    return () => { cancelled = true; };
  }, [contractId, db, startEditing]);

  const current = bundle && bundle.id === contractId ? bundle : null;
  const field = (key: string) => ({
    value: form[key] ?? "",
    onChange: (event: { target: { value: string } }) =>
      setForm((old) => ({ ...old, [key]: event.target.value })),
  });

  async function save() {
    if (!current) return;
    const monthly = form.monthlyAmount.trim() === "" ? null : Number(form.monthlyAmount);
    if (monthly !== null && !(monthly >= 0)) {
      setError("Informe a mensalidade ou zero, se não houver."); return;
    }
    if (monthly && !form.monthlyStartsOn) {
      setError("Informe quando a mensalidade começa."); return;
    }
    const orNull = (key: string) => form[key].trim() || null;
    const companyKeys = ["legalName", "document", "address", "city", "state", "phone", "email"];
    const company = Object.fromEntries(companyKeys
      .map((key) => [key, (form[`company_${key}`] ?? "").trim()]).filter(([, value]) => value));
    const companyBefore = JSON.stringify(Object.fromEntries(companyKeys
      .map((key) => [key, text((current.facts.company as Record<string, unknown> | null)?.[key])])
      .filter(([, value]) => value)));
    setBusy(true); setError(null); setMessage(null);
    const result = await db.saveContractDetails(current, {
      client: {
        legal_name: orNull("legalName"), document: orNull("document"),
        contact_name: orNull("contactName"), address: orNull("address"),
        city: orNull("city"), state: orNull("state"),
        phone: orNull("phone"), email: orNull("email"),
      },
      contract: {
        sold_by: sellerId || null,
        deadline: orNull("deadline"), monthly_amount: monthly,
        monthly_starts_on: monthly ? form.monthlyStartsOn || null : null,
        scope_included: orNull("scopeIncluded"), scope_excluded: orNull("scopeExcluded"),
      },
      // Dados da empresa valem para todos os contratos: só grava se mudou.
      company: JSON.stringify(company) === companyBefore ? undefined : company as Record<string, string>,
    });
    setBusy(false);
    if (result.error !== undefined) { setError(result.error); return; }
    setBundle(result.data);
    setEditing(false);
    setMessage("Contrato atualizado.");
    onChanged?.();
  }

  const scope = current ? defaultScope([
    ...current.facts.services.map((s) => s.name),
    ...(current.facts.items ?? []).map((i) => i.name)]) : null;
  const hasMonthly = current?.facts.services.some((s) =>
    ["google", "fideliza"].includes(serviceKind(s.name)));

  return (
    <Modal open={Boolean(contractId)} wide busy={busy} onClose={onClose}
      title={current ? `Contrato ${current.number ?? ""}`.trim() : "Contrato"}
      error={error ? friendlyError(error) : null}
      footer={current && (editing ? (
        <>
          <Button variant="ghost" disabled={busy}
            onClick={() => { setEditing(false); setError(null); setForm(formOf(current)); }}>Voltar</Button>
          <Button loading={busy} onClick={() => void save()}>Salvar contrato</Button>
        </>
      ) : (
        <>
          {!current.signature && current.status !== "cancelado" && (
            <Button variant="ghost" onClick={() => setEditing(true)}>Editar dados</Button>
          )}
          <ContractFileActions source={current} onMessage={setMessage} />
        </>
      ))}>
      {!current && !error && <p className="loading-note" role="status">Abrindo o contrato…</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}
      {current && !editing && (
        <>
          {current.pendencies.length > 0 && (
            <div className="alert alert-warn" role="status">
              <strong>Falta preencher</strong>
              <span>{current.pendencies.map((p) => p.field).join(" · ")}</span>
            </div>
          )}
          <ContractDocument markdown={current.markdown} signature={current.signature} />
          <button type="button" className="btn btn-ghost btn-sm"
            onClick={() => downloadText("contrato.md", current.markdown)}>
            Baixar só o texto
          </button>
        </>
      )}
      {current && editing && (
        <div className="contract-form">
          <h3>Cliente</h3>
          <div className="form-grid">
            <label className="field">Razão social ou nome completo<input {...field("legalName")} /></label>
            <label className="field">CNPJ ou CPF<input {...field("document")} /></label>
            <label className="field">Responsável<input {...field("contactName")} /></label>
            <label className="field">Endereço<input {...field("address")} /></label>
            <label className="field">Cidade<input {...field("city")} /></label>
            <label className="field">UF<input maxLength={2} {...field("state")} /></label>
            <label className="field">Telefone<input type="tel" {...field("phone")} /></label>
            <label className="field">E-mail<input type="email" {...field("email")} /></label>
          </div>
          <h3>Serviço</h3>
          <div className="form-grid">
            <label className="field">Quem vendeu
              <select value={sellerId}
                onChange={(e) => setForm((old) => ({ ...old, soldBy: e.target.value }))}>
                <option value="" disabled>Selecione</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
              </select></label>
            <label className="field">Prazo de entrega
              <input placeholder="Ex.: 7 dias úteis" {...field("deadline")} /></label>
            <label className="field">Mensalidade (R$){hasMonthly ? "" : ", se houver"}
              <input type="number" min={0} step="0.01" placeholder="0 se não houver"
                {...field("monthlyAmount")} /></label>
            {Number(form.monthlyAmount) > 0 && (
              <label className="field">Mensalidade começa em
                <DateInputBR value={form.monthlyStartsOn}
                  onValueChange={(value) => setForm((old) => ({ ...old, monthlyStartsOn: value }))}
                  aria-label="Início da mensalidade em dia, mês e ano" /></label>
            )}
          </div>
          <label className="field">O que está incluso (um por linha)
            <textarea rows={4} placeholder={scope?.included.join("\n")} {...field("scopeIncluded")} /></label>
          <label className="field">O que não está incluso (um por linha)
            <textarea rows={3} placeholder={scope?.excluded.join("\n")} {...field("scopeExcluded")} /></label>
          <h3>InVertex Solutions</h3>
          <p className="note">Vale para todos os contratos ainda não assinados.</p>
          <div className="form-grid">
            <label className="field">Razão social<input {...field("company_legalName")} /></label>
            <label className="field">CNPJ (quando tiver)<input {...field("company_document")} /></label>
            <label className="field">Endereço<input {...field("company_address")} /></label>
            <label className="field">Cidade<input {...field("company_city")} /></label>
            <label className="field">UF<input maxLength={2} {...field("company_state")} /></label>
            <label className="field">Telefone<input type="tel" {...field("company_phone")} /></label>
            <label className="field">E-mail<input type="email" {...field("company_email")} /></label>
          </div>
        </div>
      )}
    </Modal>
  );
}

function formOf(bundle: ContractBundle): Record<string, string> {
  const { client, company } = bundle.facts;
  return {
    soldBy: text(bundle.sellerId),
    legalName: text(client.legalName), document: text(client.document),
    contactName: text(client.contactName), address: text(client.address),
    city: text(client.city), state: text(client.state),
    phone: text(client.phone), email: text(client.email),
    deadline: text(bundle.facts.deadline),
    monthlyAmount: text(bundle.facts.monthlyAmount),
    monthlyStartsOn: text(bundle.facts.monthlyStartsOn),
    scopeIncluded: text(bundle.facts.scopeIncluded),
    scopeExcluded: text(bundle.facts.scopeExcluded),
    ...Object.fromEntries(["legalName", "document", "address", "city", "state", "phone", "email"]
      .map((key) => [`company_${key}`, text((company as Record<string, unknown> | null)?.[key])])),
    company_address: text(company?.address) || INVERTEX_CONTRACT_ADDRESS,
    company_city: text(company?.city) || INVERTEX_CONTRACT_CITY,
    company_state: text(company?.state) || INVERTEX_CONTRACT_STATE,
  };
}
