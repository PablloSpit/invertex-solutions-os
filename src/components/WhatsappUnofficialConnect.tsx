"use client";
import { useEffect, useState } from "react";
import {
  EMPTY_WHATSAPP_UNOFFICIAL, WHATSAPP_UNOFFICIAL_PROVIDERS,
  type WhatsappUnofficialConfig,
} from "@/lib/domain/whatsapp-unofficial";
import { Button, Field, StatusBadge, TextInput } from "@/components/ui";

/**
 * Conexão WhatsApp por métodos não oficiais (Evolution/WAHA/WPPConnect/
 * Baileys), sem API oficial da Meta. O servidor roda fora (Oracle/VPS);
 * aqui cadastra URL/chave, testa de verdade, gera QR e envia teste.
 * Cada sócio conecta o seu número, isolado por conta.
 */
export function WhatsappUnofficialConnect() {
  const [cfg, setCfg] = useState<WhatsappUnofficialConfig>(EMPTY_WHATSAPP_UNOFFICIAL);
  const [key, setKey] = useState("");
  const [phone, setPhone] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/whatsapp-auto/unofficial").then((r) => r.json())
      .then((j) => { if (j.ok) setCfg(j.config); }).catch(() => undefined);
  }, []);

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(action); setError(null); setMsg(null);
    try {
      const res = await fetch("/api/whatsapp-auto/unofficial", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error || "Erro na conexão.");
      setCfg(j.config);
      if (j.qr) setQr(j.qr);
      setMsg(action === "save" ? "Conexão salva. Agora teste o servidor."
        : action === "test" ? "Servidor respondeu de verdade."
        : action === "connect" ? (j.qr ? "Escaneie o QR com o WhatsApp do número de teste."
          : `Conectar chamado. Estado: ${j.state}. Se não veio QR, toque em Ver status.`)
        : action === "status" ? `Estado da sessão: ${j.state}.`
        : "Mensagem de teste enviada para o número informado.");
      if (action === "save") setKey("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro na conexão.");
    } finally { setBusy(null); }
  }

  const hint = WHATSAPP_UNOFFICIAL_PROVIDERS.find((p) => p.id === cfg.provider)?.hint;
  return (
    <div>
      <h3>Conexão WhatsApp (métodos não oficiais)</h3>
      <p className="note">
        Sem API oficial da Meta: Evolution, WAHA, WPPConnect ou worker Baileys
        rodando no seu servidor (Oracle Cloud gratuito/VPS), com domínio HTTPS.
        Código gratuito; custo é só o servidor ligado. Risco real de bloqueio/
        desconexão pelo WhatsApp: teste primeiro com número secundário, nunca
        direto no principal. Cada sócio cadastra o seu, isolado.
      </p>
      <p><StatusBadge>{cfg.status}</StatusBadge></p>
      <div className="form-grid">
        <Field label="Método">
          <select value={cfg.provider}
            onChange={(e) => setCfg({ ...cfg, provider: e.target.value as WhatsappUnofficialConfig["provider"] })}>
            {WHATSAPP_UNOFFICIAL_PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </Field>
        <Field label="URL pública HTTPS do servidor">
          <TextInput value={cfg.baseUrl} placeholder="https://whatsapp.seudominio.com.br"
            onChange={(e) => setCfg({ ...cfg, baseUrl: e.target.value })} />
        </Field>
        <Field label="Instância / sessão">
          <TextInput value={cfg.instance}
            onChange={(e) => setCfg({ ...cfg, instance: e.target.value })} />
        </Field>
        <Field label={cfg.hasKey ? "Chave do servidor (já cadastrada; vazio mantém)" : "Chave do servidor"}>
          <TextInput type="password" value={key} autoComplete="off"
            placeholder="apikey / X-Api-Key / secretKey"
            onChange={(e) => setKey(e.target.value)} />
        </Field>
        <Field label="Ativar esta conexão">
          <select value={cfg.enabled ? "sim" : "nao"}
            onChange={(e) => setCfg({ ...cfg, enabled: e.target.value === "sim" })}>
            <option value="nao">Desativada (só teste)</option>
            <option value="sim">Ativada</option>
          </select>
        </Field>
        <Field label="Telefone para mensagem de teste (DDI+DDD+número)">
          <TextInput value={phone} placeholder="5512999999999"
            onChange={(e) => setPhone(e.target.value)} />
        </Field>
      </div>
      {hint && <p className="note">{hint}</p>}
      <div className="paylink-filters">
        <Button loading={busy === "save"}
          onClick={() => void act("save", { ...cfg, key })}>Salvar conexão</Button>
        <Button variant="secondary" loading={busy === "test"}
          onClick={() => void act("test")}>Testar servidor</Button>
        <Button variant="secondary" loading={busy === "connect"}
          onClick={() => void act("connect")}>Conectar / gerar QR</Button>
        <Button variant="ghost" loading={busy === "status"}
          onClick={() => void act("status")}>Ver status</Button>
        <Button variant="ghost" loading={busy === "send-test"}
          onClick={() => void act("send-test", { phone })}>Enviar teste</Button>
      </div>
      {qr && (
        <p>
          {/* QR real retornado pelo servidor escolhido */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR de conexão do WhatsApp" width={240} height={240} />
        </p>
      )}
      {msg && <p className="note">{msg}</p>}
      {error && <p className="note">{error}</p>}
      <p className="note">
        Passo a passo: 1) suba o Evolution/WAHA/WPPConnect no Oracle/VPS com
        HTTPS; 2) salve URL, instância e chave aqui; 3) Testar servidor;
        4) Conectar/gerar QR e escaneie com o número secundário; 5) Ver status
        até ficar conectado/open; 6) Enviar teste. Worker atual continua como
        está até este método provar estabilidade lado a lado.
      </p>
    </div>
  );
}
