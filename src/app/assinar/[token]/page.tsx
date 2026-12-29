"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  SIGNATURE_CONTRACT_ACCEPTANCE_TEXT, SIGNATURE_PRIVACY_TEXT,
  formatSignatureCountdown, formatSignerDocument, signatureRemainingSeconds,
} from "@/lib/domain/contract-signature";
import { ContractDocument, saveFile, shareFile } from "@/components/modules/ContractView";

interface SignInfo {
  companyName?: string;
  totalAmount?: number | null;
  markdown?: string | null;
  expiresAt: string;
  serverNow: string;
  ttlMinutes: number;
  contractAcceptanceText?: string;
  privacyText?: string;
}

interface SignedResult {
  signedAt: string;
  signerName: string;
  downloadFileName: string;
  downloadPdfBase64: string;
}

/**
 * Assinatura de contrato por link único temporário (15 minutos):
 * cláusulas completas, painel para desenhar a assinatura, caixinhas de
 * aceite do contrato e da privacidade e botão Finalizar. Depois de
 * assinar, o link morre e esta mesma tela mostra "Contrato assinado"
 * com o botão Baixar contrato (PDF com o desenho e a evidência).
 * Registro simples de aceite; a tela não promete validade jurídica de
 * assinatura eletrônica qualificada.
 */
export default function SignContractPage() {
  const params = useParams<{ token: string }>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const [info, setInfo] = useState<SignInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [signerDocument, setSignerDocument] = useState("");
  const [shared, setShared] = useState<string | null>(null);
  const [acceptedContract, setAcceptedContract] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [hasDrawing, setHasDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<SignedResult | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const clockSkewMs = useRef(0);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/sign/${params.token}`)
      .then(async (response) => {
        const body = await response.json();
        if (cancelled) return;
        if (!body.ok) {
          setError(body.error ?? "Link inválido.");
          return;
        }
        clockSkewMs.current =
          new Date(body.serverNow).getTime() - Date.now();
        setInfo(body);
        setRemaining(signatureRemainingSeconds(
          body.expiresAt,
          new Date(Date.now() + clockSkewMs.current),
        ));
      })
      .catch(() => {
        if (!cancelled) setError("Falha ao abrir o link de assinatura.");
      });
    return () => { cancelled = true; };
  }, [params.token]);

  useEffect(() => {
    if (!info || done) return;
    const tick = () => setRemaining(signatureRemainingSeconds(
      info.expiresAt,
      new Date(Date.now() + clockSkewMs.current),
    ));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [info, done]);

  const expired = remaining !== null && remaining <= 0 && !done;

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function drawTo(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const p = point(event);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0A1628";
    ctx.beginPath();
    ctx.moveTo(lastPoint.current?.x ?? p.x, lastPoint.current?.y ?? p.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    lastPoint.current = p;
    setHasDrawing(true);
  }

  /** JPEG com fundo branco do desenho, para embutir no PDF assinado. */
  function signatureJpeg(): string {
    const canvas = canvasRef.current!;
    const copy = document.createElement("canvas");
    copy.width = canvas.width;
    copy.height = canvas.height;
    const ctx = copy.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, copy.width, copy.height);
    ctx.drawImage(canvas, 0, 0);
    return copy.toDataURL("image/jpeg", 0.92);
  }

  async function submit() {
    const canvas = canvasRef.current;
    if (!canvas || !hasDrawing) {
      setError("Desenhe sua assinatura no quadro.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/sign/${params.token}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          signerName: name,
          signerDocument,
          acceptedContract,
          acceptedPrivacy,
          signaturePng: canvas.toDataURL("image/png"),
          signatureJpeg: signatureJpeg(),
        }),
      });
      const body = await response.json();
      if (!body.ok) {
        setError(body.error ?? "Falha ao registrar a assinatura.");
        if (body.code === "expired" || body.code === "signed"
            || body.code === "revoked") {
          setRemaining(0);
        }
      } else {
        setDone({
          signedAt: body.signedAt,
          signerName: body.signerName,
          downloadFileName: body.downloadFileName,
          downloadPdfBase64: body.downloadPdfBase64,
        });
      }
    } catch {
      setError("Falha ao registrar a assinatura. Confira a conexão e tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  function signedFile(result: SignedResult): File {
    const bytes = Uint8Array.from(
      atob(result.downloadPdfBase64), (char) => char.charCodeAt(0));
    return new File([bytes], result.downloadFileName, { type: "application/pdf" });
  }

  const documentOk = formatSignerDocument(signerDocument) !== null;

  return (
    <main className="page sign-page">
      <section className="card">
        <p className="eyebrow">InVertex Solutions</p>
        <h1>{done ? "Contrato assinado" : "Assinar contrato"}</h1>

        {done ? (
          <>
            <p className="alert alert-ok" role="status">
              Contrato assinado por {done.signerName} em{" "}
              {new Date(done.signedAt).toLocaleString("pt-BR")}. Obrigado!
            </p>
            <p className="note">
              Baixe agora a sua cópia em PDF, com as cláusulas, a sua
              assinatura e o registro do aceite. Este link já foi usado e
              não abre mais.
            </p>
            <div className="actions">
              <button type="button" className="btn btn-primary"
                onClick={() => saveFile(signedFile(done))}>
                Baixar contrato
              </button>
              <button type="button" className="btn btn-secondary"
                onClick={() => void shareFile(signedFile(done)).then((result) =>
                  setShared(result === "saved"
                    ? "Este aparelho não compartilha arquivo direto. O PDF foi baixado para você enviar."
                    : null))}>
                Compartilhar
              </button>
            </div>
            {shared && <p className="note" role="status">{shared}</p>}
          </>
        ) : (
          <>
            {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
            {!info && !error && (
              <p className="loading-note" role="status">Abrindo o contrato…</p>
            )}
            {info && (
              <>
                <p className="note">
                  {info.companyName ? `${info.companyName} · ` : ""}
                  {info.totalAmount != null
                    ? `Valor: ${Number(info.totalAmount).toLocaleString("pt-BR", {
                        style: "currency", currency: "BRL",
                      })}`
                    : "Confira todas as cláusulas abaixo antes de assinar."}
                </p>
                <p className={expired ? "alert alert-error" : "alert alert-warn"}
                  role="status">
                  {expired
                    ? "Este link expirou. Peça um novo link para assinar."
                    : `Link temporário: você tem ${formatSignatureCountdown(remaining ?? 0)} `
                      + `para assinar (validade de ${info.ttlMinutes} minutos). `
                      + "Depois de assinar, o link deixa de funcionar."}
                </p>
                {info.markdown && (
                  <>
                    <h2>Cláusulas do contrato</h2>
                    <div className="contract-frame">
                      <ContractDocument markdown={info.markdown} />
                    </div>
                  </>
                )}

                <label className="field">Seu nome completo
                  <input value={name} onChange={(e) => setName(e.target.value)}
                    autoComplete="name" placeholder="Nome de quem assina"
                    disabled={expired} />
                </label>
                <label className="field">Seu CPF ou CNPJ
                  <input value={signerDocument} inputMode="text"
                    onChange={(e) => setSignerDocument(e.target.value)}
                    onBlur={() => setSignerDocument((value) =>
                      formatSignerDocument(value) ?? value)}
                    aria-invalid={signerDocument.trim().length >= 11 && !documentOk}
                    placeholder="Documento de quem assina" disabled={expired} />
                  {signerDocument.trim().length >= 11 && !documentOk && (
                    <small className="field-error">Confira os números do documento.</small>
                  )}
                </label>

                <p className="note">
                  Desenhe sua assinatura no quadro, com o dedo ou o mouse:
                </p>
                <canvas ref={canvasRef} width={720} height={260}
                  className="signature-canvas" aria-label="Quadro de assinatura"
                  onPointerDown={(event) => {
                    if (expired) return;
                    drawing.current = true;
                    lastPoint.current = point(event);
                    drawTo(event);
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={(event) => {
                    if (drawing.current && !expired) drawTo(event);
                  }}
                  onPointerUp={() => {
                    drawing.current = false;
                    lastPoint.current = null;
                  }}
                  onPointerCancel={() => {
                    drawing.current = false;
                    lastPoint.current = null;
                  }} />
                <span className="actions">
                  <button type="button" className="btn btn-ghost"
                    disabled={expired || !hasDrawing}
                    onClick={() => {
                      const canvas = canvasRef.current!;
                      canvas.getContext("2d")!
                        .clearRect(0, 0, canvas.width, canvas.height);
                      setHasDrawing(false);
                    }}>
                    Limpar desenho
                  </button>
                </span>

                <label className="check-card">
                  <input type="checkbox" checked={acceptedContract}
                    disabled={expired}
                    onChange={(e) => setAcceptedContract(e.target.checked)} />
                  <span>
                    {info.contractAcceptanceText
                      ?? SIGNATURE_CONTRACT_ACCEPTANCE_TEXT}
                  </span>
                </label>
                <label className="check-card">
                  <input type="checkbox" checked={acceptedPrivacy}
                    disabled={expired}
                    onChange={(e) => setAcceptedPrivacy(e.target.checked)} />
                  <span>
                    Política de privacidade:{" "}
                    {info.privacyText ?? SIGNATURE_PRIVACY_TEXT}
                  </span>
                </label>

                <button type="button" className="btn btn-primary"
                  disabled={busy || expired || name.trim().length < 2 || !documentOk
                    || !acceptedContract || !acceptedPrivacy || !hasDrawing}
                  onClick={() => void submit()}>
                  {busy ? "Finalizando…" : "Finalizar assinatura"}
                </button>
                <p className="note">
                  Ao finalizar, guardamos nome, documento, desenho da
                  assinatura, data, hora e IP como registro do aceite, e você
                  baixa o contrato assinado em PDF nesta mesma tela.
                </p>
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}
