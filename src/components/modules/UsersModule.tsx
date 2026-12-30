"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AGENT_PROVIDERS, AGENT_SCOPES, AI_CONNECTION_STATUSES,
  DEFAULT_AGENT_SCOPES, agentKeyPrefix, agentProviderLabel,
  normalizeAgentScopes, parseAiConnections,
  type AgentProvider, type AgentScope,
  type AiConnectionRecord, type AiConnectionStatus,
} from "@/lib/domain/agentBridge";
import { can, guardLastAdminMaster, ROLE_LABELS, validateInvite } from "@/lib/domain/roles";
import {
  createModulesData, type InviteRow, type ProfileRow,
} from "@/lib/data/modules";
import type { AppRole } from "@/lib/domain/types";
import { createClient } from "@/lib/supabase/client";
import { Accordion, LocalModeBanner, useTwoStepConfirm } from "./shared";
import { UserAvatar } from "@/components/UserAvatar";
import { PermissionsMatrix } from "./PermissionsMatrix";
import { googleAvatarUrl } from "@/lib/domain/avatar";

interface ProfileOption {
  id: string;
  full_name: string | null;
  email: string;
  role: AppRole;
  status: string;
}

interface AuthAttemptRow {
  id: string; ip: string; email: string | null; method: string;
  reason: string; created_at: string;
}
interface BlockedIpRow {
  ip: string; reason: string; attempts_count: number;
  blocked_until: string; unblocked_at: string | null;
}

interface AgentKeyRow {
  id: string;
  profile_id: string;
  owner_name: string | null;
  owner_email: string;
  name: string;
  key_prefix: string;
  created_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  provider?: string | null;
  scopes?: string[] | null;
  expires_at?: string | null;
}

/** Chave nova: invx_ + 32 bytes aleatórios em base64url. Só o hash vai ao banco. */
async function generateAgentKey(): Promise<{ key: string; hash: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const base64 = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const key = `invx_${base64}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const hash = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  return { key, hash };
}

function expiryFromDays(days: string): string | null {
  if (!days) return null;
  const date = new Date();
  date.setDate(date.getDate() + Number(days));
  return date.toISOString();
}

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR") : "nunca";

export function UsersModule() {
  const confirmTwice = useTwoStepConfirm();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AppRole>("comercial");
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [allProfiles, setAllProfiles] = useState<ProfileRow[]>([]);
  const [usersBusy, setUsersBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const clientRef = useRef(createClient());
  const [myRole, setMyRole] = useState<AppRole | null>(null);
  const [me, setMe] = useState<{ id: string; avatarUrl: string | null } | null>(null);
  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [keys, setKeys] = useState<AgentKeyRow[]>([]);
  const [keyOwner, setKeyOwner] = useState("");
  const [keyName, setKeyName] = useState("Muse");
  const [keyProvider, setKeyProvider] = useState<AgentProvider>("muse");
  const [keyScopes, setKeyScopes] = useState<AgentScope[]>([...DEFAULT_AGENT_SCOPES]);
  const [keyExpiryDays, setKeyExpiryDays] = useState("");
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [generatedProvider, setGeneratedProvider] = useState<string | null>(null);
  const [keyCopied, setKeyCopied] = useState(false);
  const [keysError, setKeysError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<AuthAttemptRow[]>([]);
  const [blockedIps, setBlockedIps] = useState<BlockedIpRow[]>([]);
  const [keysBusy, setKeysBusy] = useState(false);
  const [aiConnections, setAiConnections] = useState<
    Record<string, AiConnectionRecord>>(() => parseAiConnections(null));
  const [aiBusy, setAiBusy] = useState(false);

  const loadKeys = useCallback(async () => {
    const client = clientRef.current;
    if (!client) return;
    const { data: auth } = await client.auth.getUser();
    if (!auth.user) return;
    const { data: me } = await client
      .from("profiles").select("id,full_name,email,role,status")
      .eq("id", auth.user.id).maybeSingle();
    if (!me) return;
    setMyRole(me.role as AppRole);
    setMe({ id: auth.user.id, avatarUrl: googleAvatarUrl(auth.user.user_metadata) });
    setKeyOwner((current) => current || me.id);
    if (me.role !== "admin_master") return;
    const [{ data: allProfiles }, { data: keyRows, error: keysRpcError }] =
      await Promise.all([
        client.from("profiles").select("id,full_name,email,role,status")
          .eq("status", "active").order("full_name"),
        client.rpc("list_agent_keys"),
      ]);
    setProfiles((allProfiles ?? []) as ProfileOption[]);
    const db = createModulesData(client);
    const [profilesResult, invitesResult, aiResult] = await Promise.all([
      db.listProfiles(), db.listInvites(), db.getAiConnections(),
    ]);
    setAiConnections(aiResult.data);
    setAllProfiles(profilesResult.data);
    setInvites(invitesResult.data);
    const [{ data: attemptRows }, { data: blockedRows }] = await Promise.all([
      client.from("auth_attempts")
        .select("id,ip,email,method,reason,created_at")
        .order("created_at", { ascending: false }).limit(50),
      client.from("blocked_ips")
        .select("ip,reason,attempts_count,blocked_until,unblocked_at")
        .order("blocked_until", { ascending: false }).limit(50),
    ]);
    setAttempts((attemptRows ?? []) as AuthAttemptRow[]);
    const now = Date.now();
    setBlockedIps(((blockedRows ?? []) as BlockedIpRow[])
      .filter((row) => new Date(row.blocked_until).getTime() > now));
    if (keysRpcError) {
      setKeysError("Chaves de agente indisponíveis agora. Atualize a página.");
    } else {
      setKeys((keyRows ?? []) as AgentKeyRow[]);
    }
  }, []);

  useEffect(() => { void loadKeys(); }, [loadKeys]);

  async function saveAiConnections() {
    setAiBusy(true);
    setError(null);
    const db = createModulesData(clientRef.current);
    const result = await db.saveAiConnections(aiConnections);
    setAiBusy(false);
    if (result.error) setError(result.error);
    else setMessage("Registro das Conexões IA salvo. Nada foi conectado ainda.");
  }

  async function createKey(providerOverride?: AgentProvider) {
    const client = clientRef.current;
    const provider = providerOverride ?? keyProvider;
    const owner = keyOwner || me?.id || "";
    if (!client || !owner) {
      setKeysError("Não foi possível gerar a chave. Atualize a página e tente de novo.");
      return;
    }
    setKeysBusy(true);
    setKeysError(null);
    setGeneratedKey(null);
    setGeneratedProvider(null);
    setKeyCopied(false);
    try {
      const { key, hash } = await generateAgentKey();
      const expiresAt = expiryFromDays(keyExpiryDays);
      let { error: rpcError } = await client.rpc("create_agent_key", {
        p_profile_id: owner,
        p_name: providerOverride
          ? agentProviderLabel(provider)
          : keyName.trim() || agentProviderLabel(provider),
        p_key_hash: hash,
        p_key_prefix: agentKeyPrefix(key),
        p_provider: provider,
        p_scopes: normalizeAgentScopes(keyScopes),
        p_expires_at: expiresAt,
      });
      if (rpcError && provider === "muse" && !expiresAt) {
        // Banco ainda sem a migration 032: chave Muse no formato antigo.
        ({ error: rpcError } = await client.rpc("create_agent_key", {
          p_profile_id: owner,
          p_name: keyName.trim() || "Muse",
          p_key_hash: hash,
          p_key_prefix: agentKeyPrefix(key),
        }));
      }
      if (rpcError) {
        // Diagnóstico sem segredo: código do banco/PostgREST vai para a
        // tela e para o console; chave e hash nunca são registrados.
        // Mensagens em português levantadas pela própria RPC são seguras
        // e dizem exatamente o que corrigir.
        console.error("[agent-keys] create_agent_key falhou", {
          code: rpcError.code, message: rpcError.message,
          provider, scopes: normalizeAgentScopes(keyScopes),
        });
        const known = [
          "Somente ADM Master gera chave de agente.",
          "Hash de chave inválido.",
          "Provedor de IA inválido.",
          "Validade da chave precisa ser no futuro.",
          "Dono da chave precisa ser usuário ativo.",
        ];
        setKeysError(known.includes(rpcError.message)
          ? rpcError.message
          : `Não foi possível gerar a chave (erro ${rpcError.code || "desconhecido"}). ` +
            "Se persistir, avise o suporte e tente de novo.");
        return;
      }
      setGeneratedKey(key);
      setGeneratedProvider(agentProviderLabel(provider));
      await loadKeys();
      requestAnimationFrame(() => {
        document.getElementById("chave-gerada-ia")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    } catch (err) {
      console.error("[agent-keys] geração local falhou", err);
      setKeysError("Não foi possível gerar a chave. Tente de novo.");
    } finally {
      setKeysBusy(false);
    }
  }

  async function copyGeneratedKey() {
    if (!generatedKey) return;
    try {
      await navigator.clipboard.writeText(generatedKey);
      setKeyCopied(true);
    } catch {
      setKeysError("Não foi possível copiar. Copie a chave manualmente.");
    }
  }

  async function revokeKey(keyId: string) {
    const client = clientRef.current;
    if (!client) return;
    if (!confirmTwice("Revogar esta chave? A IA dela para de acessar na hora.")) return;
    setKeysBusy(true);
    const { error: rpcError } = await client.rpc("revoke_agent_key", { p_key_id: keyId });
    if (rpcError) setKeysError("Não foi possível revogar a chave. Tente de novo.");
    await loadKeys();
    setKeysBusy(false);
  }

  async function unblockIp(ip: string) {
    const client = clientRef.current;
    if (!client) return;
    if (!confirmTwice(`Desbloquear o IP ${ip}?`)) return;
    setUsersBusy(true);
    const { data: auth } = await client.auth.getUser();
    const { error: unblockError } = await client.from("blocked_ips").update({
      blocked_until: new Date().toISOString(),
      unblocked_by: auth.user?.id ?? null,
      unblocked_at: new Date().toISOString(),
    }).eq("ip", ip);
    setUsersBusy(false);
    if (unblockError) setError(unblockError.message);
    else {
      setMessage(`IP ${ip} desbloqueado.`);
      await loadKeys();
    }
  }

  async function invite() {
    const valid = validateInvite(email, role, myRole ?? "somente_leitura");
    if (!valid.ok) { setError(valid.error); setMessage(null); return; }
    setUsersBusy(true); setError(null); setMessage(null);
    try {
      // Servidor registra o convite e, com service_role configurada, envia
      // o e-mail pelo Supabase Auth. Sem service_role, o convite fica
      // registrado e a pessoa entra com Google/e-mail autorizado.
      const response = await fetch("/api/users/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(valid.value),
      });
      const payload = await response.json().catch(() => ({})) as {
        ok?: boolean; emailed?: boolean; error?: string; warning?: string;
      };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error ?? "Falha ao registrar convite.");
      }
      setEmail("");
      setMessage(payload.emailed
        ? `Convite enviado por e-mail para ${valid.value.email} como ${ROLE_LABELS[valid.value.role]}.`
        : `Convite de ${valid.value.email} registrado como ${ROLE_LABELS[valid.value.role]}. ` +
          `Peça para a pessoa entrar com esse e-mail (Google ou link de acesso); ` +
          `o papel e a ativação são aplicados na entrada.` +
          (payload.warning ? ` (${payload.warning})` : ""));
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao registrar convite.");
    } finally {
      setUsersBusy(false);
    }
  }

  async function changeProfile(profile: ProfileRow, patch: { role?: AppRole; status?: string }) {
    const guard = guardLastAdminMaster(
      allProfiles.map((p) => ({
        id: p.id, email: p.email, role: p.role,
        status: p.status as "active" | "inactive" | "archived",
      })),
      profile.id,
    );
    const demoting = patch.role !== undefined && patch.role !== "admin_master";
    const deactivating = patch.status !== undefined && patch.status !== "active";
    if ((demoting || deactivating) && !guard.ok) { setError(guard.error); return; }
    setUsersBusy(true); setError(null);
    const result = await createModulesData(clientRef.current)
      .updateProfile(profile.id, patch);
    setUsersBusy(false);
    if (result.error) setError(result.error);
    else {
      setMessage(`Usuário ${profile.email} atualizado.`);
      await loadKeys();
    }
  }

  async function revokeInvite(inviteId: string) {
    setUsersBusy(true);
    const result = await createModulesData(clientRef.current).revokeInvite(inviteId);
    setUsersBusy(false);
    if (result.error) setError(result.error);
    else await loadKeys();
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Convites e papéis · cadastro somente por convite</p>
        <h1>Usuários</h1>
        <p className="lead">Acesso só por convite.</p>
      </header>
      <LocalModeBanner />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {myRole === "admin_master" && (
        <section className="card compact-card" aria-label="Conexões IA">
          <h2>Conexões IA</h2>
          <p className="note">Cada IA usa a chave do dono e só pega a fila dele.</p>
          <div className="ai-connections">
            {AGENT_PROVIDERS.filter((p) => p.id !== "outra").map((provider) => {
              const providerKeys = keys.filter(
                (k) => (k.provider ?? "muse") === provider.id && !k.revoked_at);
              const used = providerKeys.some((k) => k.last_used_at);
              const status = used
                ? "Chave já usada"
                : providerKeys.length > 0
                  ? "Chave gerada — aguardando conexão"
                  : provider.id === "muse"
                    ? "Sem chave ativa"
                    : "Preparado — não conectado";
              return (
                <article key={provider.id} className="ai-connection">
                  <strong>{provider.label}</strong>
                  <span className="badge badge-neutral">{status}</span>
                  <button type="button" className="btn btn-ghost btn-sm"
                    disabled={keysBusy}
                    onClick={() => {
                      setKeyProvider(provider.id);
                      setKeyName(provider.label);
                      void createKey(provider.id);
                    }}>
                    {keysBusy ? "Gerando…" : `Gerar chave ${provider.label}`}
                  </button>
                  <label className="field">Função
                    <input
                      value={aiConnections[provider.id]?.role ?? ""}
                      onChange={(e) => setAiConnections((current) => ({
                        ...current,
                        [provider.id]: {
                          ...current[provider.id], role: e.target.value,
                        },
                      }))} />
                  </label>
                  <label className="field">Situação
                    <select
                      value={aiConnections[provider.id]?.status ?? "preparado"}
                      onChange={(e) => setAiConnections((current) => ({
                        ...current,
                        [provider.id]: {
                          ...current[provider.id],
                          status: e.target.value as AiConnectionStatus,
                        },
                      }))}>
                      {AI_CONNECTION_STATUSES.map((statusOption) => (
                        <option key={statusOption.id} value={statusOption.id}>
                          {statusOption.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">Observação
                    <input
                      value={aiConnections[provider.id]?.note ?? ""}
                      onChange={(e) => setAiConnections((current) => ({
                        ...current,
                        [provider.id]: {
                          ...current[provider.id], note: e.target.value,
                        },
                      }))} />
                  </label>
                </article>
              );
            })}
          </div>
          <div className="ai-connections">
            <article className="ai-connection">
              <strong>OpenCode (IAs free)</strong>
              <span className="badge badge-neutral">Não conectado — aguardando sua chave</span>
              <p className="note">Tarefas simples e de baixo risco, sempre revisadas. Crie a conta, gere a chave e cole na Vercel Production como OPENCODE_API_KEY, sem mandar no chat.</p>
            </article>
            <article className="ai-connection">
              <strong>Codex revisando o Claude Code</strong>
              <span className="badge badge-neutral">Preparado — revisão manual</span>
              <p className="note">Plugin oficial no notebook, revisão em ponto crítico. Loop automático proibido.</p>
            </article>
          </div>
          <p className="note">
            Registro de função e situação de cada IA (ex.: Claude Code com
            assinatura paga, aguardando conectar). Salvar aqui não conecta
            nada — a conexão é a chave do dono + comando abaixo, quando
            você mandar.
          </p>
          <span className="actions">
            <button type="button" className="btn btn-secondary"
              disabled={aiBusy} onClick={() => void saveAiConnections()}>
              {aiBusy ? "Salvando…" : "Salvar registro das IAs"}
            </button>
          </span>
          <details className="ai-instructions">
            <summary>Como conectar Codex, Claude Code e OpenCode (quando quiser)</summary>
            <p className="note">
              Gere a chave do provedor abaixo, guarde na variável
              INVERTEX_AGENT_KEY do seu computador (nunca no chat nem no
              repositório) e rode um dos comandos. Endereço MCP:
              https://invertex-solutions-os.vercel.app/api/mcp
            </p>
            <p className="note"><strong>OpenCode (IAs free)</strong> — tarefas simples e de baixo risco, sempre com revisão. Crie a conta, gere a chave e cole na Vercel Production como OPENCODE_API_KEY, sem mandar no chat. Sem a chave, fica não conectado.</p>
            <p className="note"><strong>Codex revisando o Claude Code</strong> — revisão manual em ponto crítico (plugin openai/codex-plugin-cc). Loop automático proibido.</p>
            <p className="note"><strong>Codex</strong></p>
            <pre className="code-block">codex mcp add invertex --url https://invertex-solutions-os.vercel.app/api/mcp --bearer-token-env-var INVERTEX_AGENT_KEY</pre>
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => void navigator.clipboard?.writeText(
                "codex mcp add invertex --url https://invertex-solutions-os.vercel.app/api/mcp --bearer-token-env-var INVERTEX_AGENT_KEY")}>
              Copiar comando do Codex
            </button>
            <p className="note"><strong>Claude Code</strong></p>
            <pre className="code-block">{'claude mcp add --transport http invertex https://invertex-solutions-os.vercel.app/api/mcp --header "Authorization: Bearer $INVERTEX_AGENT_KEY"'}</pre>
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => void navigator.clipboard?.writeText(
                'claude mcp add --transport http invertex https://invertex-solutions-os.vercel.app/api/mcp --header "Authorization: Bearer $INVERTEX_AGENT_KEY"')}>
              Copiar comando do Claude Code
            </button>
          </details>
        </section>
      )}

      {keysError && <p className="alert alert-error" role="alert">{keysError}</p>}
      {generatedKey && (
        <div id="chave-gerada-ia" className="alert alert-ok" role="status">
          <strong>
            Chave {generatedProvider ?? "de agente"} gerada — copie agora,
            ela não aparece de novo:
          </strong>
          <p><code style={{ wordBreak: "break-all" }}>{generatedKey}</code></p>
          <button type="button" className="btn btn-secondary"
            onClick={() => void copyGeneratedKey()}>
            {keyCopied ? "Copiada ✓" : "Copiar chave"}
          </button>
        </div>
      )}

      {myRole === "admin_master" && (
        <Accordion title="Chaves de agente (Muse, Codex, Claude Code)"
          hint="Cada pessoa tem a própria chave; ela aparece uma única vez.">
          <p>
            A chave só pega as buscas da fila do dono e devolve os leads
            dele. Ela aparece uma única vez; no banco fica só o hash.
          </p>
          <div className="form-grid">
            <label className="field">Dono da chave
              <select value={keyOwner} onChange={(e) => setKeyOwner(e.target.value)}>
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.full_name ?? profile.email} ({profile.email})
                  </option>
                ))}
              </select></label>
            <label className="field">IA (provedor)
              <select value={keyProvider}
                onChange={(e) => {
                  const provider = e.target.value as AgentProvider;
                  setKeyProvider(provider);
                  setKeyName(agentProviderLabel(provider));
                }}>
                {AGENT_PROVIDERS.map((provider) => (
                  <option key={provider.id} value={provider.id}>{provider.label}</option>
                ))}
              </select></label>
            <label className="field">Nome da chave
              <input value={keyName} onChange={(e) => setKeyName(e.target.value)}
                placeholder="Muse" /></label>
            <label className="field">Validade
              <select value={keyExpiryDays}
                onChange={(e) => setKeyExpiryDays(e.target.value)}>
                <option value="">Sem validade</option>
                <option value="30">30 dias</option>
                <option value="90">90 dias</option>
                <option value="180">180 dias</option>
              </select></label>
            <fieldset className="field">
              <legend>Permissões</legend>
              {AGENT_SCOPES.map((scope) => (
                <label key={scope.id} className="check-row">
                  <input type="checkbox" checked={keyScopes.includes(scope.id)}
                    disabled={scope.id === "tasks:read" && keyScopes.includes("tasks:work") && keyScopes.includes("tasks:read")}
                    onChange={(e) => setKeyScopes(normalizeAgentScopes(
                      e.target.checked
                        ? [...keyScopes, scope.id]
                        : scope.id === "tasks:read"
                          ? []
                          : keyScopes.filter((id) => id !== scope.id)))} />
                  <span>{scope.label}</span>
                </label>
              ))}
            </fieldset>
          </div>
          <button type="button" id="gerar-chave-ia" className="btn btn-secondary"
            disabled={keysBusy || !keyOwner || keyScopes.length === 0}
            onClick={() => void createKey()}>
            {keysBusy ? "Gerando…" : "Gerar chave de agente"}
          </button>
          {keys.length > 0 && (
            <ul className="rows compact-rows">{keys.map((key) => (
              <li key={key.id} className="row">
                <span>
                  <strong>{key.owner_name ?? key.owner_email}</strong> · {key.name}
                  <small>
                    {" · "}{agentProviderLabel(key.provider)} · {key.key_prefix}…
                    {" · criada em "}{formatDate(key.created_at)}
                    {" · último uso: "}{formatDate(key.last_used_at)}
                    {key.expires_at ? ` · validade ${formatDate(key.expires_at)}` : ""}
                    {key.scopes?.length ? ` · ${key.scopes.join(", ")}` : ""}
                    {key.revoked_at ? ` · revogada em ${formatDate(key.revoked_at)}` : " · ativa"}
                  </small>
                </span>
                {!key.revoked_at && (
                  <button type="button" className="btn btn-ghost" disabled={keysBusy}
                    onClick={() => void revokeKey(key.id)}>
                    Revogar
                  </button>
                )}
              </li>
            ))}</ul>
          )}
        </Accordion>
      )}

      <Accordion title="Convidar pessoa" hint="Cadastro somente por convite, com papel definido.">
        <div className="form-grid">
          <label className="field">E-mail Google autorizado
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="pessoa@exemplo.com" /></label>
          <label className="field">Papel
            <select value={role} onChange={(e) => setRole(e.target.value as AppRole)}>
              {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
        </div>
        <button type="button" className="btn btn-secondary" disabled={usersBusy}
          onClick={() => void invite()}>
          {usersBusy ? "Registrando…" : "Convidar"}
        </button>
        {invites.length > 0 && (
          <ul className="rows compact-rows">{invites.map((inviteItem) => (
            <li key={inviteItem.id} className="row">
              <span>{inviteItem.email}
                <small> · {ROLE_LABELS[inviteItem.role]} · {inviteItem.status}
                  {" · expira "}{new Date(inviteItem.expires_at).toLocaleDateString("pt-BR")}</small>
              </span>
              {inviteItem.status === "pending" && (
                <button type="button" className="btn btn-ghost" disabled={usersBusy}
                  onClick={() => void revokeInvite(inviteItem.id)}>
                  Revogar
                </button>
              )}
            </li>
          ))}</ul>
        )}
      </Accordion>

      {myRole === "admin_master" && (
        <section className="card compact-card">
          <h2>Usuários do sistema ({allProfiles.length})</h2>
          {allProfiles.length === 0
            ? <p className="note">Nenhum perfil carregado.</p>
            : (
              <ul className="rows compact-rows">
                {allProfiles.map((profile) => (
                  <li key={profile.id} className="row">
                    <span className="user-row-name">
                      <UserAvatar className="user-avatar"
                        name={profile.full_name ?? profile.email}
                        avatarUrl={me?.id === profile.id ? me.avatarUrl : null} />
                      <strong>{profile.full_name ?? profile.email}</strong>
                      <small> · {profile.email} · {profile.status === "active" ? "ativo" : profile.status}</small>
                    </span>
                    <span className="actions">
                      <select aria-label={`Papel de ${profile.email}`} value={profile.role}
                        disabled={usersBusy}
                        onChange={(e) => void changeProfile(profile, { role: e.target.value as AppRole })}>
                        {Object.entries(ROLE_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                      {profile.status === "active" ? (
                        <button type="button" className="btn btn-ghost" disabled={usersBusy}
                          onClick={() => void changeProfile(profile, { status: "inactive" })}>
                          Desativar
                        </button>
                      ) : (
                        <button type="button" className="btn btn-ghost" disabled={usersBusy}
                          onClick={() => void changeProfile(profile, { status: "active" })}>
                          Ativar
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          <p className="note">O último ADM Master ativo não pode ser desativado nem rebaixado (trava na tela e no banco).</p>
        </section>
      )}
      {myRole === "admin_master" && (
        <Accordion title="Tentativas de acesso e IPs bloqueados"
          hint="Conta sem autorização é recusada e registrada; 3 tentativas em 24h bloqueiam o IP por 24h">
          <p>
            Ninguém cria conta nem entra sem convite. Perfil ativo nunca é
            barrado pelo bloqueio — ele vale para tentativa não autorizada.
          </p>
          {blockedIps.length === 0
            ? <p className="note">Nenhum IP bloqueado agora.</p>
            : (
              <ul className="rows compact-rows">
                {blockedIps.map((row) => (
                    <li key={row.ip} className="row">
                      <span>
                        <strong>{row.ip}</strong>
                        <small> · {row.attempts_count} tentativa(s) · bloqueado até{" "}
                          {new Date(row.blocked_until).toLocaleString("pt-BR")}</small>
                      </span>
                      <button type="button" className="btn btn-ghost" disabled={usersBusy}
                        onClick={() => void unblockIp(row.ip)}>
                        Desbloquear
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          {attempts.length === 0
            ? <p className="note">Nenhuma tentativa não autorizada registrada.</p>
            : (
              <ul className="rows compact-rows">
                {attempts.map((attempt) => (
                  <li key={attempt.id} className="row">
                    <span>
                      <strong>{attempt.email ?? "sem e-mail"}</strong>
                      <small> · IP {attempt.ip} · {attempt.method} · {attempt.reason}</small>
                    </span>
                    <span className="badge badge-neutral">
                      {new Date(attempt.created_at).toLocaleString("pt-BR")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
        </Accordion>
      )}

      <Accordion title="Papéis e permissões" hint="Permissão por módulo e ação, validada no servidor.">
        {myRole === "admin_master"
          ? <PermissionsMatrix />
          : (
            <ul className="rows compact-rows">
              {(Object.keys(ROLE_LABELS) as AppRole[]).map((r) => (
                <li key={r} className="row"><span><strong>{ROLE_LABELS[r]}</strong>
                  <small> · financeiro {can(r, "finance.view") ? "sim" : "não"}
                    {" · "}usuários {can(r, "users.manage") ? "sim" : "não"}
                    {" · "}aprovar lote {can(r, "batch.approve") ? "sim" : "não"}</small></span></li>
              ))}
            </ul>
          )}
        <p className="note">Desativar usuário encerra o acesso sem apagar histórico. O último ADM Master ativo não pode ser removido nem desativado.</p>
      </Accordion>
    </div>
  );
}
