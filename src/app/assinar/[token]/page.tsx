"use client";
import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";

/**
 * Assinatura simples de contrato por link: nome + desenho no canvas +
 * aceite. Registra data/hora e IP no servidor. Não é assinatura
 * eletrônica qualificada e a tela não promete validade jurídica.
 */
export default function SignContractPage() {
  const params = useParams<{ token: string }>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [info, setInfo] = useState<{
    signed: boolean; signerName?: string | null; signedAt?: string | null;
    companyName?: string; totalAmount?: number | null; markdown?: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [hasDrawing, setHasDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/sign/${params.token}`)
      .then(async (response) => {
        const body = await response.json();
        if (!body.ok) setError(body.error ?? "Link inválido.");
        else setInfo(body);
      })
      .catch(() => setError("Falha ao abrir o link de assinatura."));
  }, [params.token]);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  async function submit() {
    const canvas = canvasRef.current;
    if (!canvas || !hasDrawing) { setError("Desenhe sua assinatura no quadro."); return; }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/sign/${params.token}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          signerName: name, accepted,
          signaturePng: canvas.toDataURL("image/png"),
        }),
      });
      const body = await response.json();
      if (!body.ok) setError(body.error ?? "Falha ao registrar a assinatura.");
      else setDone(body.signedAt);
    } catch {
      setError("Falha ao registrar a assinatura.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page sign-page">
      <section className="card">
        <h1>Assinar contrato</h1>
        {error && <p className="alert alert-error" role="alert">{error}</p>}
        {info && (
          <>
            <p className="note">
              {info.companyName ? `${info.companyName} · ` : ""}
              {info.totalAmount != null
                ? `Valor: ${Number(info.totalAmount).toLocaleString("pt-BR", {
                    style: "currency", currency: "BRL",
                  })}`
                : "Confira os termos abaixo antes de assinar."}
            </p>
            {info.markdown && <pre className="markdown-preview">{info.markdown}</pre>}
          </>
        )}
        {(info?.signed || done) ? (
          <p className="alert alert-success">
            Assinatura registrada
            {info?.signerName ? ` por ${info.signerName}` : ""}
            {(done ?? info?.signedAt)
              ? ` em ${new Date(done ?? info!.signedAt!).toLocaleString("pt-BR")}`
              : ""}. Obrigado!
          </p>
        ) : info && (
          <>
            <label className="field">Seu nome completo
              <input value={name} onChange={(e) => setName(e.target.value)}
                autoComplete="name" placeholder="Nome de quem assina" />
            </label>
            <p className="note">Desenhe sua assinatura com o dedo ou o mouse:</p>
            <canvas ref={canvasRef} width={720} height={260}
              className="signature-canvas" aria-label="Quadro de assinatura"
              onPointerDown={(event) => {
                drawing.current = true;
                const ctx = canvasRef.current!.getContext("2d")!;
                const p = point(event);
                ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.strokeStyle = "#0A1628";
                ctx.beginPath(); ctx.moveTo(p.x, p.y);
              }}
              onPointerMove={(event) => {
                if (!drawing.current) return;
                const ctx = canvasRef.current!.getContext("2d")!;
                const p = point(event);
                ctx.lineTo(p.x, p.y); ctx.stroke();
                setHasDrawing(true);
              }}
              onPointerUp={() => { drawing.current = false; }}
              onPointerLeave={() => { drawing.current = false; }} />
            <span className="actions">
              <button type="button" className="btn btn-ghost" onClick={() => {
                const canvas = canvasRef.current!;
                canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height);
                setHasDrawing(false);
              }}>Limpar desenho</button>
            </span>
            <label className="check-card">
              <input type="checkbox" checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)} />
              <span>Li o contrato e aceito assinar eletronicamente por este link.</span>
            </label>
            <button type="button" className="btn btn-primary"
              disabled={busy || name.trim().length < 2 || !accepted || !hasDrawing}
              onClick={() => void submit()}>
              {busy ? "Registrando…" : "Assinar contrato"}
            </button>
            <p className="note">
              Registro simples de aceite: guardamos nome, desenho, data/hora e IP.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
