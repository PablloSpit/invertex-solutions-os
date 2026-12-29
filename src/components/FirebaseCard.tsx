"use client";
import { plural } from "@/lib/domain/plural";
import { friendlyError } from "@/lib/domain/display-text";
import { useCallback, useEffect, useState } from "react";

/**
 * Configurações → Integrações → Firebase (FCM) + Central de
 * Notificações, no padrão visual existente. Estado real do servidor:
 * sem credencial, "pendente de configuração" — nada simulado.
 * Somente ADM Master gerencia e envia (a API também confere).
 */
interface FcmState {
  status: string;
  configured: boolean;
  projectId: string | null;
  enabled: boolean;
  migrationPending: boolean;
  deviceCount?: number;
  users?: { id: string; name: string; email?: string | null; role: string }[];
  history?: {
    id: string; title: string; audience: string; recipients: number;
    web_sent: number; fcm_sent?: number; fcm_failed?: number;
    error: string | null; created_at: string;
  }[];
}

export function FirebaseCard({ isMaster }: { isMaster: boolean }) {
  const [state, setState] = useState<FcmState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("/dashboard");
  const [audience, setAudience] = useState<"todos" | "socios" | "usuarios">("socios");
  const [noticeType, setNoticeType] = useState("aviso");
  const [selected, setSelected] = useState<string[]>([]);

  const reload = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications/fcm", { credentials: "same-origin" });
      const data = await response.json().catch(() => ({})) as FcmState & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Não foi possível ler o Firebase.");
      setState(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível ler o Firebase.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/notifications/fcm", { credentials: "same-origin" });
        const data = await response.json().catch(() => ({})) as FcmState & { error?: string };
        if (!response.ok) throw new Error(data.error ?? "Não foi possível ler o Firebase.");
        if (!cancelled) setState(data);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Não foi possível ler o Firebase.");
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function action(payload: Record<string, unknown>, okMessage: string) {
    setBusy(true); setError(null); setMessage(null);
    try {
      const response = await fetch("/api/notifications/fcm", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({})) as {
        ok?: boolean; error?: string; skipped?: string; sent?: number; recipients?: number;
      };
      if (!response.ok || data.ok === false) {
        throw new Error(data.error ?? data.skipped ?? "A ação falhou.");
      }
      setMessage(data.recipients != null
        ? `${okMessage} Destinatários: ${data.recipients}; envios: ${data.sent ?? 0}.`
        : okMessage);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "A ação falhou.");
    } finally {
      setBusy(false);
    }
  }

  if (!isMaster) return null;
  return (
    <section className="card compact-card">
      <h2>Firebase — notificações do aplicativo</h2>
      <p className="note">
        Push nativo no APK Android, além do aviso do navegador e da busca
        periódica do app. A credencial privada fica só no servidor.
      </p>
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}
      <ul className="rows compact-rows">
        <li className="row">
          <span>Estado</span>
          <span className="badge">{state?.status ?? "carregando…"}</span>
        </li>
        <li className="row">
          <span>Projeto Firebase</span>
          <span className="badge">{state?.projectId ?? "não cadastrado"}</span>
        </li>
        <li className="row">
          <span>Aparelhos com token ativo</span>
          <span className="badge">{state?.deviceCount ?? 0}</span>
        </li>
      </ul>
      {state && !state.configured && (
        <p className="alert alert-warn" role="status">
          Pendente de configuração: crie o projeto no Firebase, cadastre a
          conta de serviço no servidor (Vercel) e volte aqui para testar a
          conexão. Enquanto isso, o aplicativo recebe pela busca periódica.
        </p>
      )}
      {state?.migrationPending && (
        <p className="alert alert-warn" role="status">
          Falta uma atualização do banco para usar esta conexão.
        </p>
      )}
      <div className="actions">
        <button type="button" className="btn btn-secondary" disabled={busy}
          onClick={() => void action(
            { action: "set-enabled", enabled: !(state?.enabled ?? true) },
            state?.enabled ? "Firebase desativado." : "Firebase ativado.")}>
          {state?.enabled ? "Desativar Firebase" : "Ativar Firebase"}
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy}
          onClick={() => void action(
            { action: "test-connection" }, "Conexão com o Firebase validada.")}>
          Testar conexão
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy}
          onClick={() => void action(
            { action: "test-send" }, "Teste enviado para você.")}>
          Enviar teste para mim
        </button>
      </div>

      <h3>Central de Notificações</h3>
      <label className="field">Título
        <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)}
          placeholder="Ex.: Nova atualização disponível" />
      </label>
      <label className="field">Mensagem
        <input value={body} maxLength={240} onChange={(e) => setBody(e.target.value)}
          placeholder="Texto curto do aviso" />
      </label>
      <label className="field">Tela ao tocar
        <input value={link} onChange={(e) => setLink(e.target.value)}
          placeholder="/dashboard" />
      </label>
      <label className="field">Tipo do aviso
        <select value={noticeType} onChange={(e) => setNoticeType(e.target.value)}>
          <option value="aviso">Aviso do sistema</option>
          <option value="venda">Venda</option>
          <option value="contrato">Contrato gerado</option>
          <option value="whatsapp_ia">WhatsApp IA</option>
          <option value="lead_interessado">Lead interessado</option>
          <option value="lead_respondeu">Lead respondeu</option>
          <option value="cobranca">Cobrança / mensalidade</option>
          <option value="tarefa">Tarefa</option>
        </select>
      </label>
      <label className="field">Enviar para
        <select value={audience}
          onChange={(e) => setAudience(e.target.value as typeof audience)}>
          <option value="socios">Sócios (ADM Master)</option>
          <option value="todos">Todos os usuários ativos</option>
          <option value="usuarios">Usuários específicos</option>
        </select>
      </label>
      {audience === "usuarios" && (
        <ul className="rows compact-rows">
          {(state?.users ?? []).map((user) => (
            <li className="row" key={user.id}>
              <span>{user.name}{user.email && user.email !== user.name ? <small> · {user.email}</small> : null}</span>
              <button type="button" className="btn btn-ghost"
                onClick={() => setSelected((current) => current.includes(user.id)
                  ? current.filter((id) => id !== user.id)
                  : [...current, user.id])}>
                {selected.includes(user.id) ? "Selecionado" : "Selecionar"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {(title || body) && (
        <p className="note">Prévia: <strong>{title || "Título"}</strong> — {body || "Mensagem"}</p>
      )}
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={busy}
          onClick={() => void action({
            action: "broadcast", title, body, link, audience, profileIds: selected, type: noticeType,
          }, "Aviso enviado.")}>
          {busy ? "Aguarde…" : "Enviar aviso"}
        </button>
      </div>
      {(state?.history?.length ?? 0) > 0 && (
        <>
          <h3>Histórico de envios</h3>
          <ul className="rows compact-rows">
            {state?.history?.map((item) => (
              <li className="row" key={item.id}>
                <span>{item.title}
                  <small> · {item.audience} · {plural(item.recipients, "destinatário", "destinatários")}
                    · {new Date(item.created_at).toLocaleString("pt-BR")}
                    {item.error ? ` · ${item.error}` : ""}</small>
                </span>
                <span className="badge">{plural(item.web_sent + (item.fcm_sent ?? 0), "envio", "envios")}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
