"use client";
import { useMemo, useState } from "react";
import type { FinanceSettingsValue } from "@/lib/domain/modules";
import { createModulesData } from "@/lib/data/modules";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { ModuleState, useModuleLoad } from "./shared";

const emptySettings: FinanceSettingsValue = {
  profitSharePercent: {}, commissionPercent: null,
  cashReservePercent: null, monthlyGoal: null,
};

const toInput = (value: number | null | undefined) =>
  value == null ? "" : String(value);
const fromInput = (value: string): number | null =>
  value.trim() === "" ? null : Number(value);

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

  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const settings = state.data.settings;
  const values = draft ?? {
    pablo: toInput(settings.profitSharePercent.Pablo),
    matheus: toInput(settings.profitSharePercent.Matheus),
    commission: toInput(settings.commissionPercent),
    reserve: toInput(settings.cashReservePercent),
    goal: toInput(settings.monthlyGoal),
  };
  const set = (key: string, value: string) =>
    setDraft({ ...values, [key]: value });
  const isMaster = state.data.role === "admin_master";

  async function save() {
    const value: FinanceSettingsValue = {
      profitSharePercent: {
        Pablo: fromInput(values.pablo),
        Matheus: fromInput(values.matheus),
      },
      commissionPercent: fromInput(values.commission),
      cashReservePercent: fromInput(values.reserve),
      monthlyGoal: fromInput(values.goal),
    };
    const percents = [
      value.profitSharePercent.Pablo, value.profitSharePercent.Matheus,
      value.commissionPercent, value.cashReservePercent,
    ];
    if (percents.some((p) => p !== null && !(p >= 0 && p <= 100))) {
      setError("Percentuais devem ficar entre 0 e 100, ou vazios ([DEFINIR]).");
      return;
    }
    setBusy(true); setError(null); setMessage(null);
    const result = await db.saveFinanceSettings(value);
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setDraft(null);
    setMessage("Configurações financeiras gravadas no Supabase.");
    state.reload();
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Integrações, sincronização e itens [DEFINIR]</p>
        <h1>Configurações</h1>
        <p className="lead">Percentuais, reserva e meta editáveis aqui; vazio continua [DEFINIR] e nenhum cálculo inventa valor.</p>
        <span className="phase-badge">Dados reais do Supabase</span>
      </header>

      <ModuleState {...state} />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {!state.loading && state.configured && !state.error && (
        <div className="grid">
          <section className="card">
            <h2>Financeiro [DEFINIR]</h2>
            <div className="form-grid">
              <label className="field">Lucro — Pablo %
                <input inputMode="decimal" value={values.pablo} disabled={!isMaster}
                  placeholder="[DEFINIR]" onChange={(e) => set("pablo", e.target.value)} /></label>
              <label className="field">Lucro — Matheus %
                <input inputMode="decimal" value={values.matheus} disabled={!isMaster}
                  placeholder="[DEFINIR]" onChange={(e) => set("matheus", e.target.value)} /></label>
              <label className="field">Comissão %
                <input inputMode="decimal" value={values.commission} disabled={!isMaster}
                  placeholder="[DEFINIR]" onChange={(e) => set("commission", e.target.value)} /></label>
              <label className="field">Reserva de caixa %
                <input inputMode="decimal" value={values.reserve} disabled={!isMaster}
                  placeholder="[DEFINIR]" onChange={(e) => set("reserve", e.target.value)} /></label>
              <label className="field">Meta mensal (R$)
                <input inputMode="decimal" value={values.goal} disabled={!isMaster}
                  placeholder="[DEFINIR]" onChange={(e) => set("goal", e.target.value)} /></label>
            </div>
            {isMaster ? (
              <button type="button" className="btn btn-secondary" disabled={busy}
                onClick={() => void save()}>
                {busy ? "Gravando…" : "Gravar configurações"}
              </button>
            ) : (
              <p className="note">Somente ADM Master altera estes valores.</p>
            )}
            <p className="note">Percentuais de lucro precisam somar 100% para a divisão calcular.</p>
          </section>

          <section className="card">
            <h2>Integrações</h2>
            <ul className="rows">
              <li className="row"><span>Supabase (banco/Auth)</span>
                <span className="badge">{isSupabaseConfigured ? "Conectado" : "Não conectado"}</span></li>
              <li className="row"><span>Planilhas Google<small> · fila imediata por evento; credencial só no servidor</small></span>
                <span className="badge">Fila ativa</span></li>
              <li className="row"><span>Ponte das Muses<small> · chave de agente por pessoa em Usuários</small></span>
                <span className="badge">Fila ativa</span></li>
              <li className="row"><span>Busca automática<small> · 07h, lote sempre aguardando aprovação manual</small></span>
                <span className="badge">Regra ativa</span></li>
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
