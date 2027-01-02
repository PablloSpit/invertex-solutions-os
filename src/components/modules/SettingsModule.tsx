"use client";
import { displayLabel, friendlyError, parseReais, reaisInput } from "@/lib/domain/display-text";
import { useEffect, useMemo, useState } from "react";
import type { FinanceSettingsValue } from "@/lib/domain/modules";
import {
  validateFinanceSettings, type FinanceSettingsField,
} from "@/lib/domain/finance";
import { createModulesData } from "@/lib/data/modules";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { Tabs } from "@/components/ui";
import { Accordion, ModuleState, useModuleLoad } from "./shared";
import { NotificationsCard } from "@/components/NotificationsCard";
import { FirebaseCard } from "@/components/FirebaseCard";
import { UserAvatar } from "@/components/UserAvatar";
import { googleAvatarUrl } from "@/lib/domain/avatar";
import { ROLE_LABELS } from "@/lib/domain/roles";
import type { AppRole } from "@/lib/domain/types";
import { createClient } from "@/lib/supabase/client";
import { INTEGRATIONS } from "@/lib/domain/integrations";
import {
  DEFAULT_PRICING, OFFICIAL_PRODUCTS, formatPriceCents,
  type PricingSettings,
} from "@/lib/domain/pricing";
import {
  buildPaymentLinks, validatePaymentLinks,
} from "@/lib/domain/payment-links";

const emptySettings: FinanceSettingsValue = {
  profitSharePercent: {}, commissionPercent: null,
  cashReserveAmount: null, cashReservePercent: null, monthlyGoal: null,
};

const toInput = (value: number | null | undefined) =>
  value == null ? "" : String(value);

/** Campo em R$: "1.000" é mil, não um. Inválido vira NaN (erro no campo). */
const fromMoneyInput = (value: string): number | null =>
  value.trim() === "" ? null : parseReais(value) ?? Number.NaN;

type FieldKey = "pablo" | "matheus" | "commission" | "reserve" | "goal";

// Divisão fixa: quem vendeu 60%, outro sócio 40% — sem campo editável.
const FIELDS: { key: FieldKey; label: string; placeholder: string }[] = [
  { key: "reserve", label: "Reserva de caixa (R$)", placeholder: "ex.: 500" },
  { key: "goal", label: "Meta mensal (R$)", placeholder: "ex.: 1000" },
];

type SettingsPart = "conta" | "financeiro" | "precos" | "links" | "integracoes";
const SETTINGS_PARTS: { id: SettingsPart; label: string }[] = [
  { id: "conta", label: "Conta e avisos" },
  { id: "financeiro", label: "Financeiro" },
  { id: "precos", label: "Produtos e preços" },
  { id: "links", label: "Links de pagamento" },
  { id: "integracoes", label: "Integrações" },
];

export function SettingsModule() {
  const [part, setPart] = useState<SettingsPart>("conta");
  const db = useMemo(() => createModulesData(), []);
  const state = useModuleLoad(async () => {
    const [settings, pricing, links, profile] = await Promise.all([
      db.getFinanceSettings(), db.getPricingSettings(),
      db.getPaymentLinks(), db.currentProfile(),
    ]);
    return {
      data: {
        settings: settings.data, pricing: pricing.data, links: links.data.links,
        ownerKey: links.data.ownerKey,
        role: profile?.role ?? null,
      },
      configured: settings.configured, error: settings.error ?? links.error,
    };
  }, {
    settings: emptySettings, pricing: DEFAULT_PRICING,
    links: {} as Record<string, string>, role: null as string | null,
    ownerKey: null as string | null,
  });

  const [draft, setDraft] = useState<Record<FieldKey, string> | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<FinanceSettingsField, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [account, setAccount] = useState<{
    name: string; email: string; avatarUrl: string | null;
  } | null>(null);
  // Estado real do Firebase para a lista não divergir do cartão acima.
  const [fcmStatus, setFcmStatus] = useState<string | null>(null);

  useEffect(() => {
    if (part !== "integracoes") return;
    fetch("/api/notifications/fcm", { credentials: "same-origin" })
      .then((response) => response.json())
      .then((data: { status?: string }) => setFcmStatus(data.status ?? null))
      .catch(() => undefined);
  }, [part]);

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
    reserve: reaisInput(settings.cashReserveAmount),
    goal: reaisInput(settings.monthlyGoal),
  };
  const set = (key: FieldKey, value: string) => {
    setDraft({ ...values, [key]: value });
    setFieldErrors((current) => ({ ...current, [key]: undefined, profitTotal: undefined }));
  };
  const isMaster = state.data.role === "admin_master";
  const [pricingDraft, setPricingDraft] = useState<Record<string, string> | null>(null);
  const pricingValues: Record<keyof PricingSettings, string> = pricingDraft as Record<keyof PricingSettings, string> ?? {
    otimizacaoSetupCents: reaisInput(state.data.pricing.otimizacaoSetupCents / 100),
    otimizacaoMonthlyCents: reaisInput(state.data.pricing.otimizacaoMonthlyCents / 100),
    fidelizaSetupCents: reaisInput(state.data.pricing.fidelizaSetupCents / 100),
    fidelizaMonthlyCents: reaisInput(state.data.pricing.fidelizaMonthlyCents / 100),
    placaNfcCents: reaisInput(state.data.pricing.placaNfcCents / 100),
    placaNfcPairCents: reaisInput(state.data.pricing.placaNfcPairCents / 100),
    makersCaptacaoMonthlyCents: reaisInput(state.data.pricing.makersCaptacaoMonthlyCents / 100),
    makersConteudoMonthlyCents: reaisInput(state.data.pricing.makersConteudoMonthlyCents / 100),
    makersCompletoMonthlyCents: reaisInput(state.data.pricing.makersCompletoMonthlyCents / 100),
  };
  async function savePricing() {
    const cents = (v: string) => Math.round((fromMoneyInput(v) ?? 0) * 100);
    setBusy(true); setError(null); setMessage(null);
    const result = await db.savePricingSettings({
      otimizacaoSetupCents: cents(pricingValues.otimizacaoSetupCents),
      otimizacaoMonthlyCents: cents(pricingValues.otimizacaoMonthlyCents),
      fidelizaSetupCents: cents(pricingValues.fidelizaSetupCents),
      fidelizaMonthlyCents: cents(pricingValues.fidelizaMonthlyCents),
      placaNfcCents: cents(pricingValues.placaNfcCents),
      placaNfcPairCents: cents(pricingValues.placaNfcPairCents),
      makersCaptacaoMonthlyCents: cents(pricingValues.makersCaptacaoMonthlyCents),
      makersConteudoMonthlyCents: cents(pricingValues.makersConteudoMonthlyCents),
      makersCompletoMonthlyCents: cents(pricingValues.makersCompletoMonthlyCents),
    });
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setPricingDraft(null);
    setMessage("Preços oficiais gravados e já valendo para novos contratos e propostas.");
    state.reload();
  }

  const [linksDraft, setLinksDraft] = useState<Record<string, string> | null>(null);
  const [linkErrors, setLinkErrors] = useState<Record<string, string>>({});
  const linkItems = buildPaymentLinks(
    state.data.pricing, state.data.links, state.data.ownerKey);
  const linkValues: Record<string, string> = linksDraft ?? Object.fromEntries(
    linkItems.map((item) => [item.key, state.data.links[item.key] ?? item.url ?? ""]),
  );
  async function saveLinks() {
    const { links, errors } = validatePaymentLinks(linkValues);
    setLinkErrors(errors);
    if (Object.keys(errors).length > 0) {
      setError("Corrija os links destacados abaixo — nada foi gravado.");
      setMessage(null);
      return;
    }
    setBusy(true); setError(null); setMessage(null);
    const result = await db.savePaymentLinks(links);
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setLinksDraft(null);
    setMessage("Seus links gravados. Eles já aparecem na sua aba Links.");
    state.reload();
  }

  async function save() {
    const value: FinanceSettingsValue = {
      // Cakto/coprodução: quem vende 60%, outro sócio 40% (vice-versa).
      profitSharePercent: { Pablo: 60, Matheus: 40 },
      commissionPercent: 40,
      cashReserveAmount: fromMoneyInput(values.reserve),
      // Regravar aposenta o formato antigo em %: daqui em diante vale o R$.
      cashReservePercent: null,
      monthlyGoal: fromMoneyInput(values.goal),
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
    setMessage("Divisão 60% quem vendeu / 40% outro sócio gravada e aplicada no Financeiro.");
    state.reload();
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>Configurações</h1>
      </header>

      <ModuleState {...state} />
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
        <Tabs label="Partes das configurações" value={part} onChange={setPart}
          tabs={SETTINGS_PARTS} />
        <div className="settings-panel">
          {part === "conta" && account && (
            <section className="card compact-card">
              <h2>Minha conta</h2>
              <div className="account-profile">
                <UserAvatar className="account-avatar" name={account.name}
                  avatarUrl={account.avatarUrl} />
                <span className="account-profile-text">
                  <strong>{account.name}</strong>
                  <small>{account.email}
                    {state.data.role
                      ? ` · ${ROLE_LABELS[state.data.role as AppRole] ?? displayLabel(state.data.role)}`
                      : ""}
                  </small>
                </span>
              </div>
            </section>
          )}
          {part === "financeiro" && <section className="card compact-card">
            <h2>Divisão e reserva</h2>
            <div className="commercial-split-rule" role="note">
              <strong>Divisão fixa Cakto</strong>
              <span>Pablo vendeu: Pablo 60% · Matheus 40%</span>
              <span>Matheus vendeu: Matheus 60% · Pablo 40%</span>
            </div>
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
              Reserva de caixa e meta são valores em R$ (ex.: reserva 500,
              meta 1000), não percentuais. A divisão segue quem vendeu: 60%
              para o vendedor e 40% para o outro sócio.
            </p>
          </section>}

          {part === "precos" && <section className="card compact-card">
            <h2>Produtos e preços oficiais</h2>
            <p className="note">
              Padrão de 26/12/2026, editável aqui. Vale para Scripts,
              calculadora e reconhecimento das vendas da Cakto.
            </p>
            <ul className="rows compact-rows">
              {OFFICIAL_PRODUCTS.map((product) => (
                <li className="row" key={product.id}>
                  <span>
                    <strong>{product.name}</strong>
                    <small>{product.caktoName}</small>
                    <small>
                      {product.kind === "assinatura"
                        ? product.setupCents
                          ? `${formatPriceCents(product.setupCents)} de entrada + ${formatPriceCents(product.monthlyCents ?? 0)}/mês`
                          : `${formatPriceCents(product.monthlyCents ?? 0)}/mês (assinatura)`
                        : `Ofertas: ${product.offersCents.map((c) => formatPriceCents(c, product.currency)).join(" · ")}`}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
            <div className="form-grid">
              {([
                ["otimizacaoSetupCents", "Otimização — entrada (R$)"],
                ["otimizacaoMonthlyCents", "Otimização — mensalidade (R$)"],
                ["fidelizaSetupCents", "Fideliza — entrada/instalação (R$)"],
                ["fidelizaMonthlyCents", "Fideliza — mensalidade (R$)"],
                ["placaNfcCents", "Placa NFC — 1 unidade (R$)"],
                ["placaNfcPairCents", "Placa NFC — 2 unidades (R$)"],
                ["makersCaptacaoMonthlyCents", "Makers Captação — mensalidade (R$)"],
                ["makersConteudoMonthlyCents", "Makers Conteúdo — mensalidade (R$)"],
                ["makersCompletoMonthlyCents", "Makers Completo — mensalidade (R$)"],
              ] as [keyof PricingSettings, string][]).map(([key, label]) => (
                <label key={key} className="field">{label}
                  <input inputMode="decimal" value={pricingValues[key]}
                    disabled={!isMaster}
                    onChange={(e) => setPricingDraft({ ...pricingValues, [key]: e.target.value })} />
                </label>
              ))}
            </div>
            {isMaster ? (
              <button type="button" className="btn btn-secondary" disabled={busy}
                onClick={() => void savePricing()}>
                {busy ? "Gravando…" : "Gravar preços"}
              </button>
            ) : (
              <p className="note">Somente ADM Master altera estes valores.</p>
            )}
          </section>}

          {part === "links" && <section className="card compact-card">
            <h2>Meus links de pagamento (minha Cakto)</h2>
            <p className="note">
              Cole o link de checkout de cada oferta da SUA conta Cakto.
              Ele aparece só na sua aba Links de pagamento — cada sócio
              tem os próprios links, sem misturar. Campo vazio = oferta
              pendente na aba, sem link inventado.
            </p>
            {([
              ["Sites em real", linkItems.filter((i) => i.key.startsWith("site-brl-"))],
              ["Sites em dólar", linkItems.filter((i) => i.key.startsWith("site-usd-"))],
              ["Otimização Google", linkItems.filter((i) => i.key.startsWith("otimizacao-"))],
              ["Fideliza", linkItems.filter((i) => i.key.startsWith("fideliza-"))],
              ["Placas NFC", linkItems.filter((i) => i.key.startsWith("placa-"))],
            ] as [string, typeof linkItems][]).map(([group, items]) => (
              <Accordion key={group} inline title={group}
                hint={`${items.filter((i) => linkValues[i.key]).length} de ${items.length} com link`}>
                {items.map((item) => (
                  <label key={item.key} className="field">
                    {item.label} — {item.priceLabel}
                    <input type="url" inputMode="url" disabled={!isMaster}
                      placeholder="https://pay.cakto.com.br/…"
                      value={linkValues[item.key] ?? ""}
                      aria-invalid={Boolean(linkErrors[item.key])}
                      style={linkErrors[item.key]
                        ? { borderColor: "var(--danger)" } : undefined}
                      onChange={(e) => {
                        setLinksDraft({ ...linkValues, [item.key]: e.target.value });
                        setLinkErrors((c) => ({ ...c, [item.key]: "" }));
                      }} />
                    {linkErrors[item.key] && (
                      <small role="alert" style={{ color: "var(--danger)", fontWeight: 600 }}>
                        {linkErrors[item.key]}
                      </small>
                    )}
                  </label>
                ))}
              </Accordion>
            ))}
            {isMaster ? (
              <button type="button" className="btn btn-secondary" disabled={busy}
                onClick={() => void saveLinks()}>
                {busy ? "Gravando…" : "Gravar links"}
              </button>
            ) : (
              <p className="note">Somente ADM Master altera estes links.</p>
            )}
          </section>}

          {part === "conta" && <NotificationsCard />}

          {part === "integracoes" && <><FirebaseCard isMaster={isMaster} /><section className="card compact-card">
            <h2>Integrações</h2>
            <p className="note">
              Situação registrada de cada conexão. Pendente de configuração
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
                      ? "Não conectado"
                      : item.id === "firebase-fcm" && fcmStatus
                        ? fcmStatus : item.status}
                  </span>
                </li>
              ))}
            </ul>
          </section></>}
        </div>
        </>
      )}
    </div>
  );
}
