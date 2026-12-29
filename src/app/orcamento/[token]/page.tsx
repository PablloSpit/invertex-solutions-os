"use client";
import { friendlyError } from "@/lib/domain/display-text";
import {
  formatQuoteMoney, type QuoteCurrency,
} from "@/lib/domain/quoteflow";
import { use, useEffect, useState } from "react";

/**
 * Orçamento público do cliente (celular primeiro, identidade InVertex).
 * Abrir não aprova: decisão exige nome + confirmação explícita.
 */
interface PublicItem {
  name: string; description: string | null; unit: string | null;
  quantity: number; unitPriceCents: number | null;
  discountPercent: number; increasePercent: number;
  recurring: boolean; lineTotalCents: number | null;
}
interface PublicQuote {
  numero: number | string; cliente: string | null; estado: string;
  estadoLabel: string; moeda: QuoteCurrency; itens: PublicItem[];
  subtotalCentavos: number | null; descontoPercentual: number;
  descontoCentavos: number; aumentoPercentual: number;
  aumentoCentavos: number; valorUnicoCentavos: number;
  valorRecorrenteCentavos: number; totalCentavos: number;
  validade: string | null; prazo: string | null; condicoes: string | null;
}

const dateBR = (key: string | null) => {
  if (!key) return null;
  const [y, m, d] = key.slice(0, 10).split("-");
  return d && m && y ? `${d}/${m}/${y}` : key;
};

export default function OrcamentoPublicoPage({
  params,
}: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [quote, setQuote] = useState<PublicQuote | null>(null);
  const [usable, setUsable] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/orcamento-publico/${token}`)
      .then(async (response) => {
        const payload = await response.json() as Record<string, unknown>;
        if (!payload.ok) {
          throw new Error(String(payload.error ?? "Link inválido."));
        }
        setQuote(payload.orcamento as PublicQuote);
        setUsable(Boolean(payload.utilizavel));
        setReason(String(payload.motivo ?? ""));
      })
      .catch((err: unknown) => setError(
        err instanceof Error ? err.message : "Link inválido."));
  }, [token]);

  const respond = async (action: "aprovado" | "recusado") => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/orcamento-publico/${token}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, name, comment, confirm }),
      });
      const payload = await response.json() as Record<string, unknown>;
      if (!payload.ok) throw new Error(String(payload.error ?? "Falha."));
      setDone(action);
      setUsable(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao responder.");
    } finally {
      setBusy(false);
    }
  };

  const money = (cents: number | null) =>
    formatQuoteMoney(cents, quote?.moeda ?? "BRL");

  return (
    <main style={{
      maxWidth: 680, margin: "0 auto", padding: "28px 20px 48px",
      fontFamily: "Arial, sans-serif", color: "#0A1628",
    }}>
      <p style={{ color: "#0057FF", fontWeight: 800, margin: 0 }}>
        InVertex Solutions
      </p>
      <h1 style={{ margin: "8px 0 4px" }}>
        Orçamento{quote ? ` nº ${quote.numero}` : ""}
      </h1>
      {quote?.cliente && (
        <p style={{ color: "#5B6B82", marginTop: 0 }}>Para: {quote.cliente}</p>
      )}
      {error && <p role="alert">{friendlyError(error)}</p>}
      {!quote && !error && <p>Carregando…</p>}
      {quote && (
        <>
          <p>
            <strong>{quote.estadoLabel}</strong>
            {quote.validade ? ` · válido até ${dateBR(quote.validade)}` : ""}
            {quote.prazo ? ` · prazo: ${quote.prazo}` : ""}
          </p>
          <section aria-label="Itens" style={{
            border: "1px solid #D7E2F2", borderRadius: 14, padding: 16,
          }}>
            {quote.itens.map((item, index) => (
              <div key={index} style={{
                display: "flex", justifyContent: "space-between", gap: 12,
                padding: "10px 0",
                borderBottom: index < quote.itens.length - 1
                  ? "1px solid #E7EEF8" : "none",
              }}>
                <div>
                  <strong>{item.quantity} × {item.name}</strong>
                  {item.recurring ? " (por mês)" : ""}
                  <div style={{ color: "#5B6B82", fontSize: 14 }}>
                    {money(item.unitPriceCents)} cada
                    {item.discountPercent
                      ? ` · desconto ${item.discountPercent}%` : ""}
                    {item.increasePercent
                      ? ` · aumento ${item.increasePercent}%` : ""}
                    {item.description ? ` · ${item.description}` : ""}
                  </div>
                </div>
                <strong>{money(item.lineTotalCents)}</strong>
              </div>
            ))}
            <div style={{ marginTop: 14, display: "grid", gap: 4 }}>
              {quote.subtotalCentavos !== null && (
                <span>Subtotal: {money(quote.subtotalCentavos)}</span>
              )}
              {quote.descontoCentavos > 0 && (
                <span>
                  Desconto{quote.descontoPercentual
                    ? ` (${quote.descontoPercentual}%)` : ""}: −
                  {money(quote.descontoCentavos)}
                </span>
              )}
              {quote.aumentoCentavos > 0 && (
                <span>
                  Aumento{quote.aumentoPercentual
                    ? ` (${quote.aumentoPercentual}%)` : ""}: +
                  {money(quote.aumentoCentavos)}
                </span>
              )}
              <span>Valor único: {money(quote.valorUnicoCentavos)}</span>
              {quote.valorRecorrenteCentavos > 0 && (
                <span>
                  Recorrente: {money(quote.valorRecorrenteCentavos)} por mês
                </span>
              )}
              <strong style={{ fontSize: 20, color: "#0057FF" }}>
                Total: {money(quote.totalCentavos)}
              </strong>
            </div>
          </section>
          {quote.condicoes && (
            <section aria-label="Condições" style={{ marginTop: 18 }}>
              <h2 style={{ fontSize: 17 }}>Condições</h2>
              <p style={{ whiteSpace: "pre-wrap" }}>{quote.condicoes}</p>
            </section>
          )}
          <p style={{ marginTop: 18 }}>
            <a href={`/api/orcamento-publico/${token}?pdf=1`}>
              Baixar este orçamento em PDF
            </a>
          </p>
          {done ? (
            <p role="status" style={{
              background: "#EEF4FF", borderRadius: 12, padding: 14,
            }}>
              {done === "aprovado"
                ? "Orçamento aprovado. Obrigado! A InVertex Solutions entra em contato para os próximos passos."
                : "Resposta registrada. Obrigado pelo retorno — vamos avaliar o ajuste."}
            </p>
          ) : usable ? (
            <form onSubmit={(event) => event.preventDefault()}
              style={{ display: "grid", gap: 12, marginTop: 18 }}>
              <label>
                Seu nome
                <input value={name} onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  style={{
                    display: "block", width: "100%", padding: 11,
                    marginTop: 4, border: "1px solid #C9D6EA",
                    borderRadius: 10, boxSizing: "border-box",
                  }} />
              </label>
              <label>
                Comentário (obrigatório para recusar)
                <textarea value={comment} rows={3}
                  onChange={(e) => setComment(e.target.value)}
                  style={{
                    display: "block", width: "100%", padding: 11,
                    marginTop: 4, border: "1px solid #C9D6EA",
                    borderRadius: 10, boxSizing: "border-box",
                  }} />
              </label>
              <label>
                <input type="checkbox" checked={confirm}
                  onChange={(e) => setConfirm(e.target.checked)} />
                {" "}Confirmo explicitamente esta resposta.
              </label>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button type="button" disabled={busy || !confirm || !name.trim()}
                  onClick={() => void respond("aprovado")}
                  style={{
                    background: "#0057FF", color: "#fff", border: 0,
                    borderRadius: 10, padding: "12px 20px",
                    fontWeight: 700, cursor: "pointer",
                  }}>
                  Aprovar orçamento
                </button>
                <button type="button"
                  disabled={busy || !confirm || !name.trim() || !comment.trim()}
                  onClick={() => void respond("recusado")}
                  style={{
                    background: "#fff", color: "#0A1628",
                    border: "1px solid #C9D6EA", borderRadius: 10,
                    padding: "12px 20px", fontWeight: 700, cursor: "pointer",
                  }}>
                  Recusar
                </button>
              </div>
            </form>
          ) : (
            <p role="status">{reason}</p>
          )}
        </>
      )}
    </main>
  );
}
