"use client";
import { plural } from "@/lib/domain/plural";
import { friendlyError } from "@/lib/domain/display-text";
import { useEffect, useState } from "react";
import { memberQrPayload, validateEnrollment } from "@/lib/domain/comercio-fideliza";
import { qrSvg } from "@/lib/domain/qr-code";
import { Logo } from "@/components/Logo";

interface PublicProgram {
  merchant: {
    displayName: string; slug: string; isTest: boolean;
    logoUrl?: string | null; brandColor?: string | null;
    heroImageUrl?: string | null;
  };
  program: {
    name: string; description: string | null; earningMode: string;
    pointsPerTransaction: number; rewardThreshold: number;
    rewardTitle: string | null; rewardDescription: string | null;
    termsText: string | null;
  };
  googleWalletConfigured: boolean;
}

interface DoneState {
  recovered: boolean;
  customerName: string;
  pointsBalance: number;
  qrToken: string | null;
  walletStatus: string;
  saveUrl: string | null;
}

/** Página pública compacta no celular, sem texto transbordando. */
const PUBLIC_CSS = `
.fideliza-public{max-width:560px;margin:0 auto;padding:20px 16px 36px}
.fideliza-public .page-head{margin-bottom:14px;padding-bottom:0}
.fideliza-public .logo-mark{width:34px;height:34px}
.fideliza-public .logo-wordmark{width:118px}
.fideliza-public h1{font-size:clamp(24px,6vw,30px);line-height:1.15;margin:8px 0 6px;overflow-wrap:anywhere}
.fideliza-public .lead{font-size:15px;line-height:1.5;margin:0}
.fideliza-public .card{padding:18px;margin:12px 0}
.fideliza-public .card h2{font-size:17px;margin:0 0 10px}
.fideliza-public .card p{font-size:14.5px;line-height:1.55}
.fideliza-public .fid-steps{margin:0;padding-left:20px;color:var(--ink-2);font-size:14.5px;line-height:1.55}
.fideliza-public .fid-steps li{margin:0 0 7px}
.fideliza-public .fid-steps li:last-child{margin-bottom:0}
.fideliza-public .fid-balance{font-size:15px;color:var(--navy)}
.fideliza-public .fid-qr{width:220px;max-width:70vw;margin:10px auto}
.fideliza-public .fid-save{width:100%;min-height:54px;font-size:16px;margin:6px 0 10px}
.fideliza-public .fid-submit{width:100%;min-height:52px;font-size:15.5px}
.fideliza-public .alert{padding:12px 14px;font-size:14px;margin:0 0 14px}
.fideliza-public .field{margin:0 0 12px}
.fideliza-public .note{font-size:12.5px;line-height:1.5}
.fideliza-public .fid-brand{display:flex;align-items:center;gap:12px}
.fideliza-public .fid-brand img{width:52px;height:52px;object-fit:contain;border-radius:12px;background:#fff;border:1px solid var(--border);padding:4px;flex:none}
.fideliza-public .fid-hero{width:100%;max-height:150px;aspect-ratio:1032/336;object-fit:contain;background:var(--navy);border-radius:14px;display:block;margin:10px 0 8px}
@media (max-width:640px){
  .fideliza-public{padding:14px 12px 28px}
  .fideliza-public h1{font-size:23px}
  .fideliza-public .lead{font-size:14.5px}
  .fideliza-public .card{padding:14px;margin:10px 0;border-radius:14px}
  .fideliza-public .card h2{font-size:16px}
  .fideliza-public .card p,.fideliza-public .fid-steps{font-size:14px}
  .fideliza-public .field input{padding:11px 12px;min-height:46px}
  .fideliza-public .btn{white-space:normal}
}
`;

export function FidelizaPublicPage({ slug }: { slug: string }) {
  const [data, setData] = useState<PublicProgram | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<DoneState | null>(null);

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
      ok?: boolean; error?: string; recovered?: boolean;
      customerName?: string; pointsBalance?: number;
      qrToken?: string | null; walletStatus?: string; saveUrl?: string | null;
    } | null;
    setBusy(false);
    if (!payload?.ok) {
      setError(payload?.error ?? "Não foi possível concluir. Tente de novo.");
      return;
    }
    setDone({
      recovered: payload.recovered === true,
      customerName: payload.customerName ?? name,
      pointsBalance: payload.pointsBalance ?? 0,
      qrToken: payload.qrToken ?? null,
      walletStatus: payload.walletStatus ?? "nao_configurado",
      saveUrl: payload.saveUrl ?? null,
    });
  }

  if (loadError) {
    return (
      <main className="page fideliza-public">
        <style>{PUBLIC_CSS}</style>
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h1>Comércio Fideliza</h1>
          <p>{loadError}</p>
        </section>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="page fideliza-public">
        <style>{PUBLIC_CSS}</style>
        <p className="loading-note">Carregando…</p>
      </main>
    );
  }

  const { merchant, program } = data;
  const reward = program.rewardTitle ?? "uma recompensa";
  return (
    <main className="page fideliza-public">
      <style>{PUBLIC_CSS}</style>
      <header className="page-head">
        {merchant.logoUrl ? (
          <div className="fid-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={merchant.logoUrl} alt={`Logo de ${merchant.displayName}`} />
            <p className="eyebrow">Programa de fidelidade</p>
          </div>
        ) : (
          <>
            <Logo />
            <p className="eyebrow">Programa de fidelidade</p>
          </>
        )}
        <h1>{merchant.displayName}
          {merchant.isTest && <> <span className="badge badge-warn">Teste fictício</span></>}
        </h1>
        {merchant.heroImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="fid-hero" src={merchant.heroImageUrl}
            alt={`Imagem de ${merchant.displayName}`} />
        )}
        <p className="lead">
          {program.description
            ?? `Junte ${plural(program.rewardThreshold, "ponto", "pontos")} e ganhe ${reward}.`}
        </p>
      </header>

      <section className="card">
        <h2>Como funciona</h2>
        <ol className="fid-steps">
          <li>
            {program.earningMode === "visit"
              ? "A cada visita, você ganha 1 ponto."
              : `A cada compra, você ganha ${plural(program.pointsPerTransaction, "ponto", "pontos")}.`}
            {" "}Com {plural(program.rewardThreshold, "ponto", "pontos")}, você resgata {reward}.
          </li>
          <li>Preencha nome e telefone ou e-mail aqui embaixo.</li>
          <li>Toque em <strong>Adicionar à Carteira do Google</strong> e confirme.
            Seu cartão fica guardado na Carteira do celular.</li>
          <li>No caixa, abra o cartão na Carteira e mostre o QR para
            juntar pontos ou resgatar.</li>
        </ol>
        {program.rewardDescription && <p>{program.rewardDescription}</p>}
        {program.termsText && <p className="note">{program.termsText}</p>}
      </section>

      {done ? (
        <section className="card">
          <h2>{done.recovered ? "Seu cartão foi recuperado" : "Inscrição concluída"}</h2>
          <p className="fid-balance">
            {done.customerName.split(" ")[0]}, seu saldo é{" "}
            <strong>{plural(done.pointsBalance, "ponto", "pontos")}</strong>.
            {done.recovered && " Nada foi duplicado e seus pontos continuam os mesmos."}
          </p>
          {done.saveUrl ? (
            <>
              <a className="btn btn-primary fid-save" href={done.saveUrl}>
                Adicionar à Carteira do Google
              </a>
              <p>
                Toque no botão e confirme em <strong>Adicionar</strong>. Confira
                se a Carteira do celular está na sua conta Google — o cartão
                entra nessa conta. Depois é só abrir a Carteira e mostrar o
                QR do cartão no caixa.
              </p>
            </>
          ) : (
            <p className="alert alert-warn" role="status">
              O botão da Carteira não está disponível agora. Guarde o QR
              abaixo — ele já vale no caixa — e tente de novo mais tarde
              nesta mesma página para adicionar o cartão.
            </p>
          )}
          {done.qrToken ? (
            <>
              <p>Seu QR individual (mostre no caixa):</p>
              <div className="fid-qr"
                dangerouslySetInnerHTML={{
                  __html: qrSvg(memberQrPayload(window.location.origin, done.qrToken), "Seu QR de fidelidade"),
                }} />
            </>
          ) : done.saveUrl ? (
            <p className="note">
              Seu QR já está dentro do cartão: abra a Carteira do Google,
              toque no cartão e mostre o QR no caixa.
            </p>
          ) : null}
        </section>
      ) : (
        <section className="card">
          <h2>Participar ou recuperar meu cartão</h2>
          <p>
            Primeira vez? Preencha e participe. <strong>Já participa?</strong>{" "}
            Preencha com o <strong>mesmo nome e telefone/e-mail do cadastro</strong>{" "}
            e toque no botão: recuperamos seu cartão para você adicionar na
            Carteira de novo, sem duplicar e sem perder os pontos.
          </p>
          {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
          <div className="form-grid">
            <label className="field">Seu nome completo
              <input value={name} autoComplete="name"
                onChange={(e) => setName(e.target.value)} /></label>
            <label className="field">Telefone (WhatsApp)
              <input value={phone} autoComplete="tel" inputMode="tel"
                onChange={(e) => setPhone(e.target.value)} /></label>
            <label className="field">Ou e-mail
              <input value={email} autoComplete="email" inputMode="email"
                onChange={(e) => setEmail(e.target.value)} /></label>
          </div>
          <label className="check-row">
            <input type="checkbox" checked={consent}
              onChange={(e) => setConsent(e.target.checked)} />
            <span>
              Aceito participar e autorizo o uso do meu nome e contato apenas
              para o programa de fidelidade deste comércio.
            </span>
          </label>
          <button type="button" className="btn btn-primary fid-submit" disabled={busy}
            onClick={() => void enroll()}>
            {busy ? "Aguarde…" : "Participar ou recuperar meu cartão"}
          </button>
          <p className="note">
            Guardamos nome, telefone ou e-mail e seus pontos somente para
            operar o programa. Você pode pedir a exclusão no caixa.
            {!data.googleWalletConfigured
              && " No momento você recebe seu QR aqui na tela; o cartão na Carteira entra quando a integração ativar."}
          </p>
        </section>
      )}
    </main>
  );
}
