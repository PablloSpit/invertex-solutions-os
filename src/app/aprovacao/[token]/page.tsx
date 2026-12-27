"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { use, useEffect, useState } from "react";

/**
 * Tela do cliente para aprovação formal (celular primeiro). Abrir não
 * aprova; resposta exige nome + confirmação explícita. Sem indexação.
 */
export default function AprovacaoPage({
  params,
}: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/aprovacao-publica/${token}`)
      .then(async (response) => {
        const payload = await response.json() as Record<string, unknown>;
        if (!payload.ok) throw new Error(String(payload.error ?? "Link inválido."));
        setData(payload);
      })
      .catch((err: unknown) => setError(
        err instanceof Error ? err.message : "Link inválido."));
  }, [token]);

  const respond = async (action: string) => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/aprovacao-publica/${token}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, name, comment, confirm }),
      });
      const payload = await response.json() as Record<string, unknown>;
      if (!payload.ok) throw new Error(String(payload.error ?? "Falha."));
      setDone(action);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao responder.");
    } finally {
      setBusy(false);
    }
  };

  const approval = (data?.aprovacao ?? {}) as Record<string, unknown>;
  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: 20 }}>
      <p style={{ color: "#5B6B82", fontSize: 13 }}>InVertex Solutions</p>
      <h1 style={{ color: "#0A1628" }}>Aprovação formal</h1>
      {error && <p role="alert">{friendlyError(error)}</p>}
      {!data && !error && <p>Carregando…</p>}
      {data && !done && (
        <>
          <h2>{String(approval.titulo ?? "")}</h2>
          {approval.resumo ? <p>{String(approval.resumo)}</p> : null}
          <p>Versão {String(approval.versao ?? 1)}
            {approval.valor ? ` · Valor ${String(approval.valor)}` : ""}
            {approval.prazo ? ` · Prazo ${String(approval.prazo)}` : ""}</p>
          <pre style={{ whiteSpace: "pre-wrap", background: "#f4f7fb", padding: 12 }}>
            {JSON.stringify(approval.conteudo ?? {}, null, 2)}
          </pre>
          {approval.textoAceite ? <p>{String(approval.textoAceite)}</p> : null}
          {approval.textoPrivacidade
            ? <p><small>{String(approval.textoPrivacidade)}</small></p> : null}
          {data.utilizavel ? (
            <form onSubmit={(event) => event.preventDefault()}>
              <label>
                Seu nome
                <input value={name} onChange={(e) => setName(e.target.value)}
                  style={{ display: "block", width: "100%", padding: 10 }} />
              </label>
              <label>
                Comentário (obrigatório para ajustes/recusa)
                <textarea value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  style={{ display: "block", width: "100%", padding: 10 }} />
              </label>
              <label style={{ display: "block", margin: "12px 0" }}>
                <input type="checkbox" checked={confirm}
                  onChange={(e) => setConfirm(e.target.checked)} />
                {" "}Confirmo explicitamente esta resposta.
              </label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" disabled={busy || !confirm}
                  onClick={() => void respond("aprovada")}>Aprovar</button>
                <button type="button" disabled={busy || !confirm}
                  onClick={() => void respond("ajustes_solicitados")}>
                  Solicitar ajustes
                </button>
                <button type="button" disabled={busy || !confirm}
                  onClick={() => void respond("recusada")}>Recusar</button>
              </div>
            </form>
          ) : <p>{String(data.motivo ?? "Link não aceita resposta.")}</p>}
        </>
      )}
      {done && (
        <>
          <p>Resposta registrada: {done}. Obrigado.</p>
          <a href={`/api/aprovacao-publica/${token}?comprovante=pdf`}>
            Baixar comprovante em PDF
          </a>
        </>
      )}
    </main>
  );
}
