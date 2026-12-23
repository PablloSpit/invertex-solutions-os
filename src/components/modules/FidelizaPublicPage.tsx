"use client";
import { useEffect, useState } from "react";
import { memberQrPayload, validateEnrollment } from "@/lib/domain/comercio-fideliza";
import { qrSvg } from "@/lib/domain/qr-code";
import { Logo } from "@/components/Logo";

interface PublicProgram {
  merchant: { displayName: string; slug: string; isTest: boolean };
  program: {
    name: string; description: string | null; earningMode: string;
    pointsPerTransaction: number; rewardThreshold: number;
    rewardTitle: string | null; rewardDescription: string | null;
    termsText: string | null;
  };
  googleWalletConfigured: boolean;
}

export function FidelizaPublicPage({ slug }: { slug: string }) {
  const [data, setData] = useState<PublicProgram | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{
    qrToken: string; walletStatus: string; saveUrl: string | null;
  } | null>(null);

  useEffect(() => {
    fetch(`/api/fideliza/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then((payload) => {
        if (payload?.ok) setData(payload);
        else setLoadError(payload?.error ?? "Página não encontrada.");
      })
      .catch(() => setLoadError("Não foi possível carregar. Tente de novo."));
  }, [slug]);

  async function enroll() {
    const invalid = validateEnrollment({ name, phone, email, consent });
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError(null);
    const response = await fetch(`/api/fideliza/${encodeURIComponent(slug)}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, phone, email, consent }),
    }).catch(() => null);
    const payload = await response?.json().catch(() => null) as {
      ok?: boolean; error?: string; qrToken?: string;
      walletStatus?: string; saveUrl?: string | null;
    } | null;
    setBusy(false);
    if (!payload?.ok || !payload.qrToken) {
      setError(payload?.error ?? "Não foi possível concluir a inscrição.");
      return;
    }
    setDone({
      qrToken: payload.qrToken,
      walletStatus: payload.walletStatus ?? "nao_configurado",
      saveUrl: payload.saveUrl ?? null,
    });
  }

  if (loadError) {
    return (
      <main className="page">
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h1>Comércio Fideliza</h1>
          <p>{loadError}</p>
        </section>
      </main>
    );
  }
  if (!data) return <main className="page"><p className="loading-note">Carregando…</p></main>;

  const { merchant, program } = data;
  return (
    <main className="page">
      <header className="page-head">
        <Logo />
        <p className="eyebrow">Programa de fidelidade</p>
        <h1>{merchant.displayName}
          {merchant.isTest && <> <span className="badge badge-warn">Teste fictício</span></>}
        </h1>
        <p className="lead">
          {program.description
            ?? `Junte ${program.rewardThreshold} ponto(s) e ganhe ${program.rewardTitle ?? "uma recompensa"}.`}
        </p>
      </header>

      <section className="card">
        <h2>Como funciona</h2>
        <p>
          {program.earningMode === "visit"
            ? "A cada visita, você ganha 1 ponto."
            : `A cada compra, você ganha ${program.pointsPerTransaction} ponto(s).`}
          {" "}Com {program.rewardThreshold} ponto(s), você resgata{" "}
          {program.rewardTitle ?? "a recompensa"} no caixa mostrando seu QR individual.
        </p>
        {program.rewardDescription && <p>{program.rewardDescription}</p>}
        {program.termsText && <p className="note">{program.termsText}</p>}
      </section>

      {done ? (
        <section className="card">
          <h2>Inscrição concluída</h2>
          <p>Mostre este QR no caixa para juntar pontos e resgatar.</p>
          <div style={{ width: 240, maxWidth: "100%" }}
            dangerouslySetInnerHTML={{
              __html: qrSvg(memberQrPayload(done.qrToken), "Seu QR de fidelidade"),
            }} />
          {done.saveUrl ? (
            <a className="btn btn-primary" href={done.saveUrl}>
              Adicionar ao Google Wallet
            </a>
          ) : (
            <p className="alert alert-warn" role="status">
              Integração Google ainda não configurada. Guarde este QR — ele já
              vale no caixa; o cartão na carteira entra quando a integração ativar.
            </p>
          )}
        </section>
      ) : (
        <section className="card">
          <h2>Participar</h2>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
          <div className="form-grid">
            <label className="field">Seu nome
              <input value={name} autoComplete="name"
                onChange={(e) => setName(e.target.value)} /></label>
            <label className="field">Telefone (WhatsApp)
              <input value={phone} autoComplete="tel" inputMode="tel"
                onChange={(e) => setPhone(e.target.value)} /></label>
            <label className="field">Ou e-mail
              <input value={email} autoComplete="email" inputMode="email"
                onChange={(e) => setEmail(e.target.value)} /></label>
          </div>
          <label className="field">
            <span>
              <input type="checkbox" checked={consent}
                onChange={(e) => setConsent(e.target.checked)} />{" "}
              Aceito participar e autorizo o uso do meu nome e contato apenas
              para o programa de fidelidade deste comércio.
            </span>
          </label>
          <p className="note">
            Privacidade (teste interno, pendente de revisão antes do lançamento
            público): guardamos nome, telefone ou e-mail e seus pontos somente
            para operar a fidelidade. Você pode pedir a exclusão no caixa.
          </p>
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => void enroll()}>
            {busy ? "Inscrevendo…" : "Quero participar"}
          </button>
          {!data.googleWalletConfigured && (
            <p className="note">
              Integração Google ainda não configurada: você recebe seu QR agora
              e o cartão Google Wallet quando a integração ativar.
            </p>
          )}
        </section>
      )}
    </main>
  );
}
