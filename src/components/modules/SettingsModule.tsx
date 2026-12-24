"use client";
import { useEffect, useMemo, useState } from "react";
import type { FinanceSettingsValue } from "@/lib/domain/modules";
import {
  validateFinanceSettings, type FinanceSettingsField,
} from "@/lib/domain/finance";
import { createModulesData } from "@/lib/data/modules";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { ModuleState, useModuleLoad } from "./shared";
import { NotificationsCard } from "@/components/NotificationsCard";
import { UserAvatar } from "@/components/UserAvatar";
import { googleAvatarUrl } from "@/lib/domain/avatar";
import { ROLE_LABELS } from "@/lib/domain/roles";
import type { AppRole } from "@/lib/domain/types";
import { createClient } from "@/lib/supabase/client";
import { INTEGRATIONS } from "@/lib/domain/integrations";

const emptySettings: FinanceSettingsValue = {
  profitSharePercent: {}, commissionPercent: null,
  cashReserveAmount: null, cashReservePercent: null, monthlyGoal: null,
};

const toInput = (value: number | null | undefined) =>
  value == null ? "" : String(value);

/** Aceita "500", "500,50", "1.000,50" e "R$ 500"; texto inválido vira NaN (erro no campo). */
const fromInput = (value: string): number | null => {
  const clean = value.trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (clean === "") return null;
  const normalized = clean.includes(",")
    ? clean.replace(/\./g, "").replace(",", ".")
    : clean;
  return Number(normalized);
};

type FieldKey = "pablo" | "matheus" | "commission" | "reserve" | "goal";

const FIELDS: { key: FieldKey; label: string; placeholder: string }[] = [
  { key: "pablo", label: "Lucro — Pablo %", placeholder: "a definir" },
  { key: "matheus", label: "Lucro — Matheus %", placeholder: "a definir" },
  { key: "commission", label: "Comissão %", placeholder: "a definir" },
  { key: "reserve", label: "Reserva de caixa (R$)", placeholder: "ex.: 500" },
  { key: "goal", label: "Meta mensal (R$)", placeholder: "ex.: 1000" },
];

export function SettingsModule() {
  const db = useMemo(() => createModulesData(), []);
  const state = useModuleLoad(async () => {
    const [settings, profile] = await Promise.all([
      db.getFinanceSettings(), db.currentProfile(),
    ]);
    return {
      data: { settings: settings.data, role: profile?.role ?? null },
      configured: settings.configured, error: settings.error,
    };
  }, { settings: emptySettings, role: null as string | null });

  const [draft, setDraft] = useState<Record<FieldKey, string> | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<FinanceSettingsField, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [account, setAccount] = useState<{
    name: string; email: string; avatarUrl: string | null;
  } | null>(null);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      const user = data.user;
      if (!user) return;
      const meta = user.user_metadata ?? {};
      setAccount({
        name: String(meta.full_name ?? meta.name ?? user.email?.split("@")[0] ?? "InVertex"),
        email: user.email ?? "",
        avatarUrl: googleAvatarUrl(meta),
      });
    }).catch(() => undefined);
  }, []);

  const settings = state.data.settings;
  // Reserva antiga só em % NÃO entra no campo em R$ (10% não vira R$ 10):
  // o campo fica vazio e o aviso abaixo explica a migração ao regravar.
  const legacyReservePercent =
    settings.cashReserveAmount == null ? settings.cashReservePercent ?? null : null;
  const values: Record<FieldKey, string> = draft ?? {
    pablo: toInput(settings.profitSharePercent.Pablo),
    matheus: toInput(settings.profitSharePercent.Matheus),
    commission: toInput(settings.commissionPercent),
    reserve: toInput(settings.cashReserveAmount),
    goal: toInput(settings.monthlyGoal),
  };
  const set = (key: FieldKey, value: string) => {
    setDraft({ ...values, [key]: value });
    setFieldErrors((current) => ({ ...current, [key]: undefined, profitTotal: undefined }));
  };
  const isMaster = state.data.role === "admin_master";

  async function save() {
    const value: FinanceSettingsValue = {
      profitSharePercent: {
        Pablo: fromInput(values.pablo),
        Matheus: fromInput(values.matheus),
      },
      commissionPercent: fromInput(values.commission),
      cashReserveAmount: fromInput(values.reserve),
      // Regravar aposenta o formato antigo em %: daqui em diante vale o R$.
      cashReservePercent: null,
      monthlyGoal: fromInput(values.goal),
    };
    const errors = validateFinanceSettings(value);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setError("Corrija os campos destacados abaixo — nada foi gravado.");
      setMessage(null);
      return;
    }
    setBusy(true); setError(null); setMessage(null);
    const result = await db.saveFinanceSettings(value);
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setDraft(null);
    setMessage("Configurações financeiras gravadas.");
    state.reload();
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Integrações e sincronização</p>
        <h1>Configurações</h1>
        <p className="lead">Percentuais, reserva e meta.</p>
      </header>

      <ModuleState {...state} />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {!state.loading && state.configured && !state.error && (
        <div className="grid">
          {account && (
            <section className="card compact-card">
              <h2>Minha conta</h2>
              <div className="account-profile">
                <UserAvatar className="account-avatar" name={account.name}
                  avatarUrl={account.avatarUrl} />
                <span className="account-profile-text">
                  <strong>{account.name}</strong>
                  <small>{account.email}
                    {state.data.role
                      ? ` · ${ROLE_LABELS[state.data.role as AppRole] ?? state.data.role}`
                      : ""}
                  </small>
                </span>
              </div>
              <p className="note">Foto puxada da sua conta Google.</p>
            </section>
          )}
          <section className="card compact-card">
            <h2>Financeiro</h2>
            {legacyReservePercent != null && (
              <p className="alert alert-warn" role="status">
                Reserva antiga gravada como {legacyReservePercent}% (formato antigo).
                Ela continua valendo como percentual na divisão até você digitar o
                valor em R$ abaixo e gravar — aí passa a valer só o valor em R$.
              </p>
            )}
            <div className="form-grid">
              {FIELDS.map(({ key, label, placeholder }) => (
                <label key={key} className="field">{label}
                  <input inputMode="decimal" value={values[key]} disabled={!isMaster}
                    placeholder={placeholder} aria-invalid={Boolean(fieldErrors[key])}
                    style={fieldErrors[key] ? { borderColor: "var(--danger)" } : undefined}
                    onChange={(e) => set(key, e.target.value)} />
                  {fieldErrors[key] && (
                    <small role="alert" style={{ color: "var(--danger)", fontWeight: 600 }}>
                      {fieldErrors[key]}
                    </small>
                  )}
                </label>
              ))}
            </div>
            {fieldErrors.profitTotal && (
              <p role="alert" style={{ color: "var(--danger)", fontWeight: 600, fontSize: 14 }}>
                {fieldErrors.profitTotal}
              </p>
            )}
            {isMaster ? (
              <button type="button" className="btn btn-secondary" disabled={busy}
                onClick={() => void save()}>
                {busy ? "Gravando…" : "Gravar configurações"}
              </button>
            ) : (
              <p className="note">Somente ADM Master altera estes valores.</p>
            )}
            <p className="note">
              Reserva de caixa e meta são valores em R$ (ex.: reserva 500, meta 1000),
              não percentuais. Percentuais de lucro precisam somar 100% para a divisão calcular.
            </p>
          </section>

          <NotificationsCard />

          <section className="card compact-card">
            <h2>Integrações</h2>
            <p className="note">
              Status verdadeiro de cada conexão. Pendente de configuração
              não funciona até os sócios conectarem a credencial.
            </p>
            <ul className="rows compact-rows">
              {INTEGRATIONS.map((item) => (
                <li className="row" key={item.id}>
                  <span>{item.name}
                    <small> · {item.provider}</small>
                    <details>
                      <summary>Ficha da integração</summary>
                      <small>
                        Finalidade: {item.purpose}<br />
                        Dados: {item.data}<br />
                        Acesso: {item.scopes}<br />
                        Responsável: {item.owner}<br />
                        Última sincronização/erro: {item.lastSync}<br />
                        Reconectar: {item.reconnect}
                        {item.id === "agentes" && (
                          <> <a href="/usuarios">Abrir Conexões IA</a></>
                        )}
                        {item.docsUrl && (
                          <> <a href={item.docsUrl} target="_blank" rel="noreferrer">Documentação oficial</a></>
                        )}
                      </small>
                    </details>
                  </span>
                  <span className="badge">
                    {item.id === "supabase" && !isSupabaseConfigured
                      ? "Não conectado" : item.status}
                  </span>
                </li>
              ))}
            </ul>
            <p className="note">
              Envio somente em horário comercial, individual, pelo canal de origem.
              Conflito de sincronização nunca sobrescreve silenciosamente.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
