"use client";
import { plural } from "@/lib/domain/plural";
import { friendlyError } from "@/lib/domain/display-text";
import { useEffect, useRef, useState } from "react";
import { canRedeem } from "@/lib/domain/comercio-fideliza";
import { Logo } from "@/components/Logo";

interface CardData {
  canOperate: boolean;
  merchant: {
    displayName: string; slug: string; isTest: boolean;
    logoUrl?: string | null; brandColor?: string | null;
    heroImageUrl?: string | null;
  };
  program: { name: string; rewardTitle: string | null; rewardThreshold: number };
  card: {
    firstName: string;
    pointsBalance: number;
    status: string;
    memberId?: string;
    customerName?: string;
    pointsPerTransaction?: number;
  };
}

/** Página do cartão compacta no celular, mesmo padrão da página pública. */
const CARD_CSS = `
.fideliza-public{max-width:560px;margin:0 auto;padding:20px 16px 36px}
.fideliza-public .page-head{margin-bottom:14px;padding-bottom:0}
.fideliza-public .logo-mark{width:34px;height:34px}
.fideliza-public .logo-wordmark{width:118px}
.fideliza-public h1{font-size:clamp(24px,6vw,30px);line-height:1.15;margin:8px 0 6px;overflow-wrap:anywhere}
.fideliza-public .lead{font-size:15px;line-height:1.5;margin:0}
.fideliza-public .card{padding:18px;margin:12px 0}
.fideliza-public .card h2{font-size:17px;margin:0 0 10px}
.fideliza-public .card p{font-size:14.5px;line-height:1.55}
.fideliza-public .fid-balance{font-size:20px;color:var(--navy);font-weight:700}
.fideliza-public .fid-submit{width:100%;min-height:52px;font-size:15.5px}
.fideliza-public .alert{padding:12px 14px;font-size:14px;margin:0 0 14px}
.fideliza-public .field{margin:0 0 12px}
.fideliza-public .note{font-size:12.5px;line-height:1.5}
.fideliza-public .fid-brand{display:flex;align-items:center;gap:12px}
.fideliza-public .fid-brand img{width:52px;height:52px;object-fit:contain;border-radius:12px;background:#fff;border:1px solid var(--border);padding:4px;flex:none}
.fideliza-public .fid-hero{width:100%;max-height:150px;aspect-ratio:1032/336;object-fit:contain;background:var(--navy);border-radius:14px;display:block;margin:10px 0 8px}
.fideliza-public .actions{display:flex;gap:10px;flex-wrap:wrap}
@media (max-width:640px){
  .fideliza-public{padding:14px 12px 28px}
  .fideliza-public h1{font-size:23px}
  .fideliza-public .lead{font-size:14.5px}
  .fideliza-public .card{padding:14px;margin:10px 0;border-radius:14px}
  .fideliza-public .card h2{font-size:16px}
  .fideliza-public .card p{font-size:14px}
  .fideliza-public .field input{padding:11px 12px;min-height:46px}
  .fideliza-public .btn{white-space:normal}
}
`;

/**
 * Destino do QR do cartão. Cliente/sem login vê o cartão e a instrução de
 * mostrar no caixa; operador logado com papel no comércio pontua/resgata
 * aqui mesmo (a operação exige a sessão dele no servidor).
 */
export function FidelizaCardPage({ token }: { token: string }) {
  const [data, setData] = useState<CardData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [points, setPoints] = useState(1);
  const [confirming, setConfirming] = useState<"earn" | "redeem" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const operationKey = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    fetch(`/api/fideliza/cartao/${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((payload) => {
        if (payload?.ok) {
          setData(payload);
          setPoints(payload.card?.pointsPerTransaction ?? 1);
        } else {
          setLoadError(payload?.error ?? "Cartão não encontrado.");
        }
      })
      .catch(() => setLoadError("Não foi possível carregar. Tente de novo."));
  }, [token]);

  async function applyOperation(type: "earn" | "redeem") {
    if (!data?.card.memberId) return;
    setBusy(true); setError(null);
    const response = await fetch("/api/comercio-fideliza/operations", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "apply",
        memberId: data.card.memberId,
        type,
        points: type === "redeem" ? data.program.rewardThreshold : points,
        externalReference: `cartao:${operationKey.current}`,
      }),
    }).catch(() => null);
    const payload = await response?.json().catch(() => null) as {
      ok?: boolean; error?: string; walletSync?: string;
      transaction?: { pointsDelta: number; balanceAfter: number };
    } | null;
    setBusy(false);
    setConfirming(null);
    if (!payload?.ok || !payload.transaction) {
      setError(payload?.error ?? "Não foi possível registrar a operação.");
      return;
    }
    operationKey.current = crypto.randomUUID();
    setData({
      ...data,
      card: { ...data.card, pointsBalance: payload.transaction.balanceAfter },
    });
    setReceipt(
      `${type === "earn" ? "Pontos adicionados" : "Recompensa resgatada"}: `
      + `${payload.transaction.pointsDelta > 0 ? "+" : ""}`
      + `${plural(payload.transaction.pointsDelta, "ponto", "pontos")}. Novo saldo: `
      + `${payload.transaction.balanceAfter}. Carteira Google: `
      + `${payload.walletSync === "sincronizado" ? "atualizada"
        : payload.walletSync === "pendente" ? "pendente de sincronização"
        : "não configurada"}.`,
    );
  }

  if (loadError) {
    return (
      <main className="page fideliza-public">
        <style>{CARD_CSS}</style>
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h1>Cartão de fidelidade</h1>
          <p>{loadError}</p>
          <p className="note">
            Se você já participa de um programa, peça ajuda no caixa do
            comércio para recuperar seu cartão.
          </p>
        </section>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="page fideliza-public">
        <style>{CARD_CSS}</style>
        <p className="loading-note">Carregando…</p>
      </main>
    );
  }

  const { merchant, program, card } = data;
  const reward = program.rewardTitle ?? "uma recompensa";
  const missing = Math.max(0, program.rewardThreshold - card.pointsBalance);
  return (
    <main className="page fideliza-public">
      <style>{CARD_CSS}</style>
      <header className="page-head">
        {merchant.logoUrl ? (
          <div className="fid-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={merchant.logoUrl} alt={`Logo de ${merchant.displayName}`} />
            <p className="eyebrow">Cartão de fidelidade</p>
          </div>
        ) : (
          <>
            <Logo />
            <p className="eyebrow">Cartão de fidelidade</p>
          </>
        )}
        <h1>{merchant.displayName}
          {merchant.isTest && <> <span className="badge badge-warn">Teste fictício</span></>}
        </h1>
        <p className="lead">{program.name}</p>
        {merchant.heroImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="fid-hero" src={merchant.heroImageUrl}
            alt={`Imagem de ${merchant.displayName}`} />
        )}
      </header>

      <section className="card">
        <h2>{data.canOperate ? card.customerName : `Olá, ${card.firstName}`}</h2>
        <p className="fid-balance"
          style={merchant.brandColor ? { color: merchant.brandColor } : undefined}>
          {plural(card.pointsBalance, "ponto", "pontos")}</p>
        <p>
          {missing > 0
            ? `Faltam ${plural(missing, "ponto", "pontos")} para resgatar ${reward}.`
            : `Você já pode resgatar ${reward} no caixa.`}
        </p>
        {card.status !== "active" && (
          <p className="alert alert-error" role="alert">
            Este cartão não está ativo. Peça ajuda no caixa.
          </p>
        )}
      </section>

      {data.canOperate ? (
        <section className="card">
          <h2>Operação de caixa</h2>
          {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
          {receipt && <p className="alert alert-ok" role="status">{receipt}</p>}
          <div className="form-grid">
            <label className="field">Pontos a adicionar
              <input type="number" min={1} value={points}
                onChange={(e) => setPoints(Number(e.target.value))} /></label>
          </div>
          {confirming ? (
            <div role="alertdialog" aria-label="Revisar operação">
              <p>
                Confirmar {confirming === "earn"
                  ? `adicionar ${plural(points, "ponto", "pontos")}`
                  : `resgatar ${reward} por ${plural(program.rewardThreshold, "ponto", "pontos")}`}
                {" "}para {card.customerName}?
              </p>
              <span className="actions">
                <button type="button" className="btn btn-secondary" disabled={busy}
                  onClick={() => void applyOperation(confirming)}>
                  Confirmar
                </button>
                <button type="button" className="btn btn-ghost" disabled={busy}
                  onClick={() => setConfirming(null)}>
                  Cancelar
                </button>
              </span>
            </div>
          ) : (
            <span className="actions">
              <button type="button" className="btn btn-secondary"
                disabled={busy || card.status !== "active"}
                onClick={() => setConfirming("earn")}>
                Adicionar pontos
              </button>
              <button type="button" className="btn btn-ghost"
                disabled={busy || card.status !== "active"
                  || !canRedeem(card.pointsBalance, program.rewardThreshold)}
                onClick={() => setConfirming("redeem")}>
                Resgatar recompensa
              </button>
            </span>
          )}
          <p className="note">
            <a href="/comercio-fideliza">Abrir o painel do Comércio Fideliza</a>
          </p>
        </section>
      ) : (
        <section className="card">
          <h2>Como usar</h2>
          <p>
            Mostre o QR do seu cartão na Carteira do Google no caixa para
            pontuar e resgatar. Esta página só mostra seu saldo — quem
            registra os pontos é o comércio.
          </p>
          <p>
            <a className="btn btn-secondary fid-submit"
              href={`/fideliza/${merchant.slug}`}>
              Adicionar ou recuperar meu cartão
            </a>
          </p>
        </section>
      )}
    </main>
  );
}
