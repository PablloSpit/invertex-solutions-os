"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  BRAND_IMAGE_SPECS, DEFAULT_BRAND_COLOR, LOYALTY_MEMBER_STATUS_LABELS,
  LOYALTY_PROGRAM_STATUS_LABELS, WALLET_OPERATION_LABELS,
  WALLET_PROVIDER_LABELS, WALLET_SYNC_STATUS_LABELS, canRedeem, enrollmentUrl,
  loyaltyCan, loyaltyLabel, loyaltyRoleLabel, memberQrPayload,
  normalizeBrandColor, normalizeSlug, parseCoordinate,
  relevantLocations, validateBranding, validateProgram, validateSlug,
  type BrandImageKind, type LoyaltyRole,
} from "@/lib/domain/comercio-fideliza";
import { qrSvg } from "@/lib/domain/qr-code";
import {
  activityActionLabel, activityEntityLabel,
} from "@/lib/domain/activities";
import {
  createFidelizaData, type FidelizaData, type MemberRow,
} from "@/lib/data/comercioFideliza";
import { Accordion, ModuleState, useModuleLoad } from "./shared";
import { ScrollableTabRow } from "@/components/ui";

const EMPTY: FidelizaData = {
  merchants: [], locations: [], programs: [], members: [], transactions: [],
  merchantUsers: [], walletLogs: [], auditLogs: [], profiles: [],
  myProfileId: null, myRole: null,
};

const TABS = [
  "Visão geral", "Programa", "Cartão", "Clientes", "Operações",
  "Equipe", "Página pública", "Carteiras", "Auditoria",
] as const;

// Sem comércio cadastrado cada aba mostra seu estado vazio (não tela morta).
const TAB_EMPTY_DESCRIPTIONS: Record<(typeof TABS)[number], string> = {
  "Visão geral": "Aqui aparecem o programa, os membros e as unidades do comércio selecionado.",
  "Programa": "Aqui você cria o programa de fidelidade: como o cliente ganha ponto e qual é a recompensa.",
  "Cartão": "Aqui você personaliza o cartão da Carteira do Google: logo, cor e faixa.",
  "Clientes": "Aqui aparecem os clientes inscritos no programa, com saldo de pontos de cada um.",
  "Operações": "Aqui o caixa adiciona pontos e resgata recompensa lendo o QR do cliente.",
  "Equipe": "Aqui você gerencia quem da equipe do comércio pode operar o caixa.",
  "Página pública": "Aqui fica o link e o QR de inscrição que o cliente usa para entrar no programa.",
  "Carteiras": "Aqui você acompanha a sincronização dos cartões com a Carteira do Google.",
  "Auditoria": "Aqui fica o histórico de alterações e operações do comércio.",
};

const TX_LABELS: Record<string, string> = {
  earn: "Pontos adicionados", redeem: "Recompensa resgatada",
  adjustment: "Ajuste", reversal: "Estorno",
};

function QrImage({ text, label, size = 220 }: { text: string; label: string; size?: number }) {
  const svg = useMemo(() => {
    try { return qrSvg(text, label); } catch { return ""; }
  }, [text, label]);
  if (!svg) return <p className="note">QR indisponível para este conteúdo.</p>;
  return (
    <div style={{ width: size, maxWidth: "100%" }}
      dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

interface LookupMember {
  id: string; customerName: string; pointsBalance: number; status: string;
  merchantName: string; isTest: boolean; programName: string;
  earningMode: string; pointsPerTransaction: number;
  rewardThreshold: number; rewardTitle: string | null;
}

export function ComercioFidelizaModule() {
  const db = useMemo(() => createFidelizaData(), []);
  const state = useModuleLoad(() => db.load(), EMPTY);
  const data = state.data;
  const [merchantId, setMerchantId] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number]>("Visão geral");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const merchant = data.merchants.find((m) => m.id === merchantId) ?? data.merchants[0];
  const myMerchantRole: LoyaltyRole | null = data.myRole === "admin_master"
    ? "super_admin"
    : merchant
      ? ((data.merchantUsers.find(
          (u) => u.merchant_id === merchant.id && u.profile_id === data.myProfileId && u.active,
        )?.role as LoyaltyRole | undefined) ?? null)
      : null;
  const canConfigure = myMerchantRole ? loyaltyCan(myMerchantRole, "configure") : false;
  const isSuper = myMerchantRole === "super_admin";

  const programs = merchant ? data.programs.filter((p) => p.merchant_id === merchant.id) : [];
  const program = programs.find((p) => p.status === "active") ?? programs[0];
  const members = merchant ? data.members.filter((m) => m.merchant_id === merchant.id) : [];
  const transactions = merchant
    ? data.transactions.filter((t) => t.merchant_id === merchant.id) : [];
  const locations = merchant
    ? data.locations.filter((l) => l.merchant_id === merchant.id) : [];
  const team = merchant
    ? data.merchantUsers.filter((u) => u.merchant_id === merchant.id && u.active) : [];
  const pointsIssued = transactions
    .filter((t) => t.type === "earn")
    .reduce((sum, t) => sum + t.points_delta, 0);

  async function run(action: () => Promise<{ error?: string }>, ok: string) {
    setBusy(true); setError(null); setMessage(null);
    const result = await action();
    setBusy(false);
    if (result.error) { setError(result.error); return false; }
    setMessage(ok);
    state.reload();
    return true;
  }

  // --- novo comércio
  const [showNewMerchant, setShowNewMerchant] = useState(false);
  const newNameRef = useRef<HTMLInputElement>(null);
  function openNewMerchant() {
    setShowNewMerchant(true);
    window.setTimeout(() => {
      document.getElementById("fideliza-novo-comercio")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
      newNameRef.current?.focus();
    }, 60);
  }
  const [newName, setNewName] = useState("");
  const [newLegal, setNewLegal] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newIsTest, setNewIsTest] = useState(true);
  async function createMerchant() {
    const slug = normalizeSlug(newSlug || newName);
    const invalid = validateSlug(slug);
    if (newName.trim().length < 2) { setError("Informe o nome público do comércio."); return; }
    if (invalid) { setError(invalid); return; }
    const ok = await run(
      () => db.createMerchant({
        displayName: newName.trim(), legalName: newLegal.trim(),
        slug, isTest: newIsTest, ownerUserId: data.myProfileId,
      }),
      `Comércio ${newName.trim()} criado${newIsTest ? " (teste fictício)" : ""}.`,
    );
    if (ok) {
      setNewName(""); setNewLegal(""); setNewSlug("");
      setShowNewMerchant(false); setTab("Visão geral");
    }
  }

  // --- unidade
  const [locName, setLocName] = useState("");
  const [locAddress, setLocAddress] = useState("");
  const [locCity, setLocCity] = useState("");
  const [locState, setLocState] = useState("");
  const [locLat, setLocLat] = useState("");
  const [locLng, setLocLng] = useState("");

  // --- programa
  const [prog, setProg] = useState({
    name: "", description: "", status: "draft", earningMode: "visit",
    pointsPerTransaction: 1, rewardThreshold: 10, rewardTitle: "",
    rewardDescription: "", termsText: "",
  });
  // Recarrega o formulário quando troca de comércio/programa (ajuste no render).
  const [progForId, setProgForId] = useState<string | null>(null);
  if (program && progForId !== program.id) {
    setProgForId(program.id);
    setProg({
      name: program.name, description: program.description ?? "",
      status: program.status, earningMode: program.earning_mode,
      pointsPerTransaction: program.points_per_transaction,
      rewardThreshold: program.reward_threshold,
      rewardTitle: program.reward_title ?? "",
      rewardDescription: program.reward_description ?? "",
      termsText: program.terms_text ?? "",
    });
  }
  async function saveProgram() {
    if (!merchant) return;
    const invalid = validateProgram({
      name: prog.name, rewardTitle: prog.rewardTitle,
      pointsPerTransaction: prog.pointsPerTransaction,
      rewardThreshold: prog.rewardThreshold,
      status: prog.status as never, earningMode: prog.earningMode as never,
    });
    if (invalid) { setError(invalid); return; }
    await run(() => db.saveProgram(program?.id ?? null, {
      merchant_id: merchant.id, name: prog.name.trim(),
      description: prog.description || null, status: prog.status,
      earning_mode: prog.earningMode,
      points_per_transaction: prog.earningMode === "visit" ? 1 : prog.pointsPerTransaction,
      reward_threshold: prog.rewardThreshold,
      reward_title: prog.rewardTitle || null,
      reward_description: prog.rewardDescription || null,
      terms_text: prog.termsText || null,
    }), "Programa salvo.");
  }

  // --- personalização do cartão + proximidade
  const [brand, setBrand] = useState({
    logoUrl: "", heroImageUrl: "", brandColor: DEFAULT_BRAND_COLOR,
    proximityEnabled: false,
  });
  const [brandForId, setBrandForId] = useState<string | null>(null);
  if (merchant && brandForId !== merchant.id) {
    setBrandForId(merchant.id);
    setBrand({
      logoUrl: merchant.logo_url ?? "",
      heroImageUrl: merchant.hero_image_url ?? "",
      brandColor: merchant.brand_color ?? DEFAULT_BRAND_COLOR,
      proximityEnabled: merchant.proximity_enabled === true,
    });
  }
  const [locCoords, setLocCoords] = useState<Record<string, { lat: string; lng: string }>>({});
  async function saveBranding() {
    if (!merchant) return;
    const invalid = validateBranding(brand);
    if (invalid) { setError(invalid); return; }
    const ok = await run(() => db.updateMerchant(merchant.id, {
      logo_url: brand.logoUrl.trim() || null,
      hero_image_url: brand.heroImageUrl.trim() || null,
      brand_color: normalizeBrandColor(brand.brandColor) ?? DEFAULT_BRAND_COLOR,
      proximity_enabled: brand.proximityEnabled,
    }), "Personalização salva.");
    if (ok && program) {
      await walletAction("sync-class", { programId: program.id });
    }
  }
  async function saveLocationCoords(locationId: string) {
    const coords = locCoords[locationId];
    if (!coords) return;
    const latitude = parseCoordinate(coords.lat, "lat");
    const longitude = parseCoordinate(coords.lng, "lng");
    if ((coords.lat.trim() && latitude === null)
      || (coords.lng.trim() && longitude === null)
      || (latitude === null) !== (longitude === null)) {
      setError("Coordenadas inválidas: informe latitude e longitude válidas, ou deixe as duas vazias.");
      return;
    }
    const ok = await run(
      () => db.updateLocation(locationId, { latitude, longitude }),
      "Coordenadas da unidade salvas.");
    if (ok && program && brand.proximityEnabled) {
      await walletAction("sync-class", { programId: program.id });
    }
  }

  const [brandWarning, setBrandWarning] = useState<string | null>(null);
  async function uploadBrand(kind: BrandImageKind, file: File | undefined) {
    if (!merchant || !file) return;
    setBusy(true); setError(null); setMessage(null); setBrandWarning(null);
    const dimensions = await new Promise<{ width: number; height: number } | undefined>(
      (resolve) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve({ width: img.naturalWidth, height: img.naturalHeight }); };
        img.onerror = () => { URL.revokeObjectURL(url); resolve(undefined); };
        img.src = url;
      });
    const result = await db.uploadBrandImage(merchant.id, kind, file, dimensions);
    setBusy(false);
    if (result.error || !result.url) { setError(result.error ?? "Não foi possível enviar a imagem."); return; }
    setBrand((b) => kind === "logo" ? { ...b, logoUrl: result.url as string }
      : { ...b, heroImageUrl: result.url as string });
    setBrandWarning(result.warning ?? null);
    setMessage("Imagem enviada. Confira a prévia e salve para sincronizar o cartão.");
  }

  // --- clientes
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedMember, setSelectedMember] = useState<MemberRow | null>(null);
  const [regeneratedToken, setRegeneratedToken] = useState<string | null>(null);
  const [deletingMember, setDeletingMember] = useState<MemberRow | null>(null);
  async function deleteMember(member: MemberRow) {
    setBusy(true); setError(null); setMessage(null);
    const response = await fetch(
      `/api/comercio-fideliza/members/${member.id}/delete`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmName: member.customer_name }),
      }).catch(() => null);
    const payload = await response?.json().catch(() => null) as
      { ok?: boolean; error?: string } | null;
    setBusy(false);
    if (!payload?.ok) { setError(payload?.error ?? "Não foi possível apagar o cliente."); return; }
    setDeletingMember(null);
    setSelectedMember(null);
    setMessage(`Cliente ${member.customer_name} apagado.`);
    state.reload();
  }
  const [confirmDeleteMerchant, setConfirmDeleteMerchant] = useState(false);
  const [confirmDeleteText, setConfirmDeleteText] = useState("");
  const [confirmDeleteProgram, setConfirmDeleteProgram] = useState(false);
  async function deleteMerchant() {
    if (!merchant) return;
    setBusy(true); setError(null); setMessage(null);
    const response = await fetch(
      `/api/comercio-fideliza/merchants/${merchant.id}/delete`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmName: merchant.display_name }),
      }).catch(() => null);
    const payload = await response?.json().catch(() => null) as
      { ok?: boolean; error?: string } | null;
    setBusy(false);
    if (!payload?.ok) { setError(payload?.error ?? "Não foi possível excluir o comércio."); return; }
    setConfirmDeleteMerchant(false);
    setConfirmDeleteText("");
    setMerchantId("");
    setMessage(`Comércio ${merchant.display_name} excluído.`);
    state.reload();
  }
  async function deleteProgram() {
    if (!program) return;
    setBusy(true); setError(null); setMessage(null);
    const response = await fetch(
      `/api/comercio-fideliza/programs/${program.id}/delete`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmName: program.name }),
      }).catch(() => null);
    const payload = await response?.json().catch(() => null) as
      { ok?: boolean; error?: string } | null;
    setBusy(false);
    if (!payload?.ok) { setError(payload?.error ?? "Não foi possível excluir o programa."); return; }
    setConfirmDeleteProgram(false);
    setProgForId(null);
    setMessage(`Programa ${program.name} excluído.`);
    state.reload();
  }
  const visibleMembers = members.filter((m) =>
    `${m.customer_name} ${m.customer_phone ?? ""} ${m.customer_email ?? ""}`
      .toLowerCase().includes(memberSearch.trim().toLowerCase()));
  async function regenerateQr(member: MemberRow) {
    setBusy(true); setError(null);
    const response = await fetch(
      `/api/comercio-fideliza/members/${member.id}/regenerate-qr`, { method: "POST" },
    ).catch(() => null);
    const payload = await response?.json().catch(() => null) as
      { ok?: boolean; qrToken?: string; error?: string } | null;
    setBusy(false);
    if (!payload?.ok || !payload.qrToken) {
      setError(payload?.error ?? "Não foi possível regenerar o QR.");
      return;
    }
    setRegeneratedToken(payload.qrToken);
    setMessage("QR regenerado. O anterior não vale mais — mostre o novo ao cliente.");
  }

  // --- operações de caixa
  const [code, setCode] = useState("");
  const [lookup, setLookup] = useState<LookupMember | null>(null);
  const [opPoints, setOpPoints] = useState(1);
  const [opNote, setOpNote] = useState("");
  const [confirming, setConfirming] = useState<"earn" | "redeem" | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const operationKey = useRef<string>(crypto.randomUUID());
  async function lookupMember() {
    setBusy(true); setError(null); setReceipt(null);
    const response = await fetch("/api/comercio-fideliza/operations", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "lookup", token: code }),
    }).catch(() => null);
    const payload = await response?.json().catch(() => null) as
      { ok?: boolean; member?: LookupMember; error?: string } | null;
    setBusy(false);
    if (!payload?.ok || !payload.member) {
      setLookup(null);
      setError(payload?.error ?? "Cliente não encontrado.");
      return;
    }
    setLookup(payload.member);
    setOpPoints(payload.member.pointsPerTransaction);
    operationKey.current = crypto.randomUUID();
  }
  async function applyOperation(type: "earn" | "redeem") {
    if (!lookup) return;
    setBusy(true); setError(null);
    const points = type === "redeem" ? lookup.rewardThreshold : opPoints;
    const response = await fetch("/api/comercio-fideliza/operations", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "apply", memberId: lookup.id, type, points,
        note: opNote || undefined,
        externalReference: `caixa:${operationKey.current}`,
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
    setLookup({ ...lookup, pointsBalance: payload.transaction.balanceAfter });
    setReceipt(
      `${TX_LABELS[type]}: ${payload.transaction.pointsDelta > 0 ? "+" : ""}` +
      `${payload.transaction.pointsDelta} ponto(s). Novo saldo: ` +
      `${payload.transaction.balanceAfter}. Carteira Google: ` +
      `${payload.walletSync === "sincronizado" ? "atualizada"
        : payload.walletSync === "pendente" ? "pendente de sincronização"
        : "não configurada"}.`,
    );
    setOpNote("");
    state.reload();
  }

  // --- equipe
  const [teamProfile, setTeamProfile] = useState("");
  const [teamRole, setTeamRole] = useState("merchant_staff");

  // --- carteiras
  const [walletStatus, setWalletStatus] = useState<{
    google: { configured: boolean; enabled: boolean; issuerMasked: string | null; missing: string[] };
    isSuperAdmin: boolean;
  } | null>(null);
  useEffect(() => {
    fetch("/api/comercio-fideliza/wallet")
      .then((r) => r.json())
      .then((payload) => { if (payload?.ok) setWalletStatus(payload); })
      .catch(() => undefined);
  }, []);
  async function walletAction(action: string, extra: Record<string, string>) {
    setBusy(true); setError(null); setMessage(null);
    const response = await fetch("/api/comercio-fideliza/wallet", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    }).catch(() => null);
    const payload = await response?.json().catch(() => null) as
      { ok?: boolean; error?: string; walletSync?: string } | null;
    setBusy(false);
    if (!payload?.ok) { setError(payload?.error ?? "Ação não concluída."); return; }
    setMessage(action === "create-class"
      ? "Classe do programa criada no Google Wallet."
      : action === "sync-class"
        ? "Cartão sincronizado no Google Wallet: personalização e proximidade atualizadas nos cartões já emitidos."
        : `Sincronização: ${payload.walletSync ?? "concluída"}.`);
    state.reload();
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const publicUrl = merchant ? enrollmentUrl(origin, merchant.slug) : "";
  const [copied, setCopied] = useState(false);
  async function copyPublicUrl() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { setCopied(false); }
  }
  function printQr() {
    const printWindow = window.open("", "_blank", "width=520,height=680");
    if (!printWindow || !merchant) return;
    printWindow.document.write(
      `<html><head><title>QR ${merchant.display_name}</title></head>` +
      `<body style="font-family:sans-serif;text-align:center;padding:32px">` +
      `<h1>${merchant.display_name}</h1>` +
      `<p>Escaneie o QR Code ou aproxime o celular da placa NFC para participar.</p>` +
      qrSvg(publicUrl, `QR de inscrição ${merchant.display_name}`) +
      `<p>${publicUrl}</p></body></html>`,
    );
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  }

  return (
    <div className="page">
      <header className="page-head page-head-row">
        <div>
          <p className="eyebrow">Fidelidade digital para comércios locais</p>
          <h1>Comércio Fideliza <span className="badge badge-warn">Teste</span></h1>
          <p className="lead">Cartões de fidelidade digitais para Google Wallet.</p>
        </div>
        {isSuper && (
          <button type="button" className="btn btn-secondary"
            aria-expanded={showNewMerchant} onClick={openNewMerchant}>
            Adicionar novo comércio
          </button>
        )}
      </header>

      <ModuleState {...state} />
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {!state.loading && state.configured && !state.error && (
        <>

          <div className="fid-tabs-top">
            <ScrollableTabRow label="Área do comércio" activeKey={tab}>
              {TABS.filter((t) => t !== "Auditoria" || canConfigure).map((t) => (
                <button key={t} type="button" role="tab" aria-selected={tab === t}
                  className={tab === t ? "tab active" : "tab"}
                  onClick={() => setTab(t)}>
                  {t}
                </button>
              ))}
            </ScrollableTabRow>
            <p className="fid-tabs-help">Escolha a área do comércio selecionado abaixo.</p>
          </div>

          <section className="grid" aria-label="Indicadores">
            <article className="card">
              <p className="metric-label">Comércios ativos</p>
              <p className="metric-value">{data.merchants.filter((m) => m.active).length}</p>
            </article>
            <article className="card">
              <p className="metric-label">Programas ativos</p>
              <p className="metric-value">
                {data.programs.filter((p) => p.status === "active").length}
              </p>
            </article>
            <article className="card">
              <p className="metric-label">Membros ativos</p>
              <p className="metric-value">
                {data.members.filter((m) => m.status === "active").length}
              </p>
            </article>
            <article className="card">
              <p className="metric-label">Pontos emitidos</p>
              <p className="metric-value">{pointsIssued}</p>
            </article>
          </section>

          {isSuper && showNewMerchant && (
            <section className="card" id="fideliza-novo-comercio"
              aria-label="Adicionar novo comércio">
              <h2>Adicionar novo comércio</h2>
              <p className="note">Escolha Teste (fictício) ou Real (cliente).</p>
              <div className="form-grid">
                <label className="field">Nome público
                  <input ref={newNameRef} value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex.: Padaria Teste" /></label>
                <label className="field">Razão social (opcional)
                  <input value={newLegal} onChange={(e) => setNewLegal(e.target.value)} /></label>
                <label className="field">Endereço da página pública
                  <input value={newSlug} onChange={(e) => setNewSlug(e.target.value)}
                    placeholder={normalizeSlug(newName) || "padaria-teste"} /></label>
                <fieldset className="field">
                  <legend>Tipo de comércio</legend>
                  <label className="check-row">
                    <input type="radio" name="novo-comercio-tipo" checked={newIsTest}
                      onChange={() => setNewIsTest(true)} />
                    <span><strong>Teste</strong> — fictício, só para testar. Fica rotulado.</span>
                  </label>
                  <label className="check-row">
                    <input type="radio" name="novo-comercio-tipo" checked={!newIsTest}
                      onChange={() => setNewIsTest(false)} />
                    <span><strong>Real</strong> — vai para o cliente, sem rótulo de teste.</span>
                  </label>
                </fieldset>
              </div>
              <span className="actions">
                <button type="button" className="btn btn-secondary" disabled={busy}
                  onClick={() => void createMerchant()}>
                  Criar comércio
                </button>
                <button type="button" className="btn btn-ghost" disabled={busy}
                  onClick={() => setShowNewMerchant(false)}>
                  Fechar
                </button>
              </span>
            </section>
          )}

          {data.merchants.length === 0 ? (
            <section className="empty-state" aria-live="polite">
              <div className="empty-line" aria-hidden="true" />
              <h2>{tab}: nenhum comércio cadastrado ainda</h2>
              <p>{TAB_EMPTY_DESCRIPTIONS[tab]}</p>
              <p>
                Esta área libera depois do primeiro cadastro. Escolha Teste
                (fictício, só para testar) ou Real (cliente).
              </p>
              {isSuper ? (
                <button type="button" className="btn btn-secondary"
                  onClick={openNewMerchant}>
                  Adicionar novo comércio
                </button>
              ) : (
                <p className="note">Só o ADM Master cadastra um novo comércio.</p>
              )}
            </section>
          ) : merchant && (
            <>
              <section className="card" id="fideliza-comercio-selecionado">
                <div className="form-grid">
                  <label className="field">Comércio
                    <select value={merchant.id}
                      onChange={(e) => { setMerchantId(e.target.value); setSelectedMember(null); }}>
                      {data.merchants.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.display_name}{m.is_test ? " (teste fictício)" : ""}
                        </option>
                      ))}
                    </select></label>
                </div>
                <p className="note">
                  {merchant.display_name}
                  {merchant.is_test && <> <span className="badge badge-warn">Teste fictício</span></>}
                  {" · "}/{merchant.slug}
                  {myMerchantRole && <> · seu papel: {loyaltyRoleLabel(myMerchantRole)}</>}
                </p>
                {isSuper && !confirmDeleteMerchant && (
                  <button type="button" className="btn btn-danger" disabled={busy}
                    onClick={() => setConfirmDeleteMerchant(true)}>
                    Excluir comércio
                  </button>
                )}
                {isSuper && confirmDeleteMerchant && (
                  <div className="alert alert-warn" role="alertdialog"
                    aria-label={`Excluir ${merchant.display_name}`}>
                    <p>
                      Excluir <strong>{merchant.display_name}</strong>? Ele some da
                      lista, a página pública para e os cartões deixam de valer.
                      O histórico de pontos fica guardado na auditoria.
                    </p>
                    <label className="field">Digite o nome do comércio para confirmar
                      <input value={confirmDeleteText} autoComplete="off"
                        placeholder={merchant.display_name}
                        onChange={(e) => setConfirmDeleteText(e.target.value)} /></label>
                    <span className="actions">
                      <button type="button" className="btn btn-danger"
                        disabled={busy || confirmDeleteText.trim().toLowerCase()
                          !== merchant.display_name.trim().toLowerCase()}
                        onClick={() => void deleteMerchant()}>
                        Sim, excluir comércio
                      </button>
                      <button type="button" className="btn btn-ghost" disabled={busy}
                        onClick={() => { setConfirmDeleteMerchant(false); setConfirmDeleteText(""); }}>
                        Cancelar
                      </button>
                    </span>
                  </div>
                )}
              </section>


              {tab === "Visão geral" && (
                <section className="card">
                  <h2>{merchant.display_name}</h2>
                  <p>
                    {program
                      ? `Programa ${program.name} (${loyaltyLabel(LOYALTY_PROGRAM_STATUS_LABELS, program.status)}) — ` +
                        `${program.reward_threshold} ponto(s) por ${program.reward_title ?? "recompensa"}.`
                      : "Nenhum programa criado ainda. Crie na aba Programa."}
                  </p>
                  <p className="note">
                    {members.filter((m) => m.status === "active").length} membro(s) ativo(s) ·{" "}
                    {locations.length} unidade(s) · {team.length} pessoa(s) na equipe.
                  </p>
                  {canConfigure && (
                    <Accordion title="Nova unidade" hint="Endereço e coordenadas para a carteira.">
                      <div className="form-grid">
                        <label className="field">Nome da unidade
                          <input value={locName} onChange={(e) => setLocName(e.target.value)} /></label>
                        <label className="field">Endereço
                          <input value={locAddress} onChange={(e) => setLocAddress(e.target.value)} /></label>
                        <label className="field">Cidade
                          <input value={locCity} onChange={(e) => setLocCity(e.target.value)} /></label>
                        <label className="field">UF
                          <input value={locState} maxLength={2}
                            onChange={(e) => setLocState(e.target.value.toUpperCase())} /></label>
                        <label className="field">Latitude (opcional)
                          <input value={locLat} inputMode="decimal"
                            onChange={(e) => setLocLat(e.target.value)} /></label>
                        <label className="field">Longitude (opcional)
                          <input value={locLng} inputMode="decimal"
                            onChange={(e) => setLocLng(e.target.value)} /></label>
                      </div>
                      <button type="button" className="btn btn-ghost" disabled={busy || !locName.trim()}
                        onClick={() => void run(() => db.createLocation(merchant.id, {
                          name: locName.trim(), address_line: locAddress || null,
                          city: locCity || null, state: locState || null,
                          latitude: locLat ? Number(locLat) : null,
                          longitude: locLng ? Number(locLng) : null,
                        }), "Unidade cadastrada.")}>
                        Cadastrar unidade
                      </button>
                    </Accordion>
                  )}
                  {locations.length > 0 && (
                    <ul>
                      {locations.map((l) => (
                        <li key={l.id}>
                          {l.name}{l.city ? ` — ${l.city}/${l.state ?? ""}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {tab === "Visão geral" && isSuper && (
                <section className="card danger-zone">
                  <h2>Excluir comércio</h2>
                  <p className="note">
                    Remove {merchant.display_name} da lista e para a página
                    pública e os cartões. Histórico preservado na auditoria.
                  </p>
                  <button type="button" className="btn btn-danger" disabled={busy}
                    onClick={() => {
                      setConfirmDeleteMerchant(true);
                      document.getElementById("fideliza-comercio-selecionado")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}>
                    Excluir comércio
                  </button>
                </section>
              )}

              {tab === "Programa" && (
                <section className="card">
                  <h2>Programa de fidelidade</h2>
                  <p className="note">
                    Cliente ganha ponto a cada {prog.earningMode === "visit" ? "visita" : "compra"};
                    ao completar {prog.rewardThreshold || 0}, ganha{" "}
                    {prog.rewardTitle.trim() || "a recompensa"} e o saldo desconta a meta.
                  </p>
                  {!canConfigure && (
                    <p className="alert alert-warn">Atendente não altera regras do programa.</p>
                  )}
                  <div className="form-grid">
                    <label className="field">Nome
                      <input value={prog.name} disabled={!canConfigure}
                        onChange={(e) => setProg({ ...prog, name: e.target.value })} /></label>
                    <label className="field">Como o cliente ganha ponto
                      <select value={prog.earningMode} disabled={!canConfigure}
                        onChange={(e) => setProg({ ...prog, earningMode: e.target.value })}>
                        <option value="visit">Por visita (1 ponto cada)</option>
                        <option value="points">Por compra (pontos definidos abaixo)</option>
                      </select></label>
                    <label className="field">Pontos por compra
                      <input type="number" min={1} value={prog.pointsPerTransaction}
                        disabled={!canConfigure || prog.earningMode === "visit"}
                        onChange={(e) => setProg({ ...prog, pointsPerTransaction: Number(e.target.value) })} /></label>
                    <label className="field">Meta: pontos para ganhar a recompensa
                      <input type="number" min={1} value={prog.rewardThreshold}
                        disabled={!canConfigure}
                        onChange={(e) => setProg({ ...prog, rewardThreshold: Number(e.target.value) })} /></label>
                    <label className="field">Recompensa
                      <input value={prog.rewardTitle} disabled={!canConfigure}
                        placeholder="Ex.: 1 café grátis"
                        onChange={(e) => setProg({ ...prog, rewardTitle: e.target.value })} /></label>
                    <label className="field">Status
                      <select value={prog.status} disabled={!canConfigure}
                        onChange={(e) => setProg({ ...prog, status: e.target.value })}>
                        <option value="draft">Rascunho</option>
                        <option value="active">Ativo</option>
                        <option value="paused">Pausado</option>
                        <option value="archived">Arquivado</option>
                      </select></label>
                    <label className="field">Descrição
                      <textarea value={prog.description} disabled={!canConfigure}
                        onChange={(e) => setProg({ ...prog, description: e.target.value })} /></label>
                    <label className="field">Regulamento
                      <textarea value={prog.termsText} disabled={!canConfigure}
                        onChange={(e) => setProg({ ...prog, termsText: e.target.value })} /></label>
                  </div>
                  {canConfigure && (
                    <span className="actions">
                      <button type="button" className="btn btn-secondary" disabled={busy}
                        onClick={() => void saveProgram()}>
                        Salvar programa
                      </button>
                      {isSuper && program && !confirmDeleteProgram && (
                        <button type="button" className="btn btn-danger" disabled={busy}
                          onClick={() => setConfirmDeleteProgram(true)}>
                          Excluir programa
                        </button>
                      )}
                    </span>
                  )}
                  {isSuper && program && confirmDeleteProgram && (
                    <div className="alert alert-warn" role="alertdialog"
                      aria-label={`Excluir ${program.name}`}>
                      <p>
                        Excluir o programa <strong>{program.name}</strong>?
                        Clientes dele param de pontuar; o histórico fica guardado.
                      </p>
                      <span className="actions">
                        <button type="button" className="btn btn-danger" disabled={busy}
                          onClick={() => void deleteProgram()}>
                          Sim, excluir programa
                        </button>
                        <button type="button" className="btn btn-ghost" disabled={busy}
                          onClick={() => setConfirmDeleteProgram(false)}>
                          Cancelar
                        </button>
                      </span>
                    </div>
                  )}
                </section>
              )}

              {tab === "Cartão" && (
                <section className="card">
                  <h2>Personalização do cartão</h2>
                  <p className="note">
                    Cada comércio tem seu cartão: logo, cor de fundo e faixa de
                    imagem da marca. O Google Wallet usa layout fixo — logo
                    pequeno no topo, nome do programa e faixa larga de imagem;
                    não é design livre de ponta a ponta. Ao salvar, os cartões
                    já emitidos atualizam sozinhos.
                  </p>
                  {!canConfigure && (
                    <p className="alert alert-warn">Atendente não altera a personalização.</p>
                  )}
                  <div className="fid-brand-fields">
                    {(["logo", "hero"] as BrandImageKind[]).map((kind) => {
                      const spec = BRAND_IMAGE_SPECS[kind];
                      const value = kind === "logo" ? brand.logoUrl : brand.heroImageUrl;
                      return (
                        <div key={kind} className="fid-brand-field">
                          <span className="fid-brand-label">{spec.label}</span>
                          <span className="fid-brand-hint">Tamanho: {spec.hint}</span>
                          {value.trim() && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={value.trim()} alt=""
                              className={kind === "logo" ? "fid-brand-thumb-logo" : "fid-brand-thumb-hero"} />
                          )}
                          {canConfigure && (
                            <label className="btn btn-ghost fid-upload">
                              {busy ? "Enviando…" : "Selecionar imagem do aparelho"}
                              <input type="file" accept="image/png,image/jpeg,image/webp"
                                disabled={busy} className="fid-file-input"
                                onChange={(e) => {
                                  void uploadBrand(kind, e.target.files?.[0]);
                                  e.target.value = "";
                                }} />
                            </label>
                          )}
                          <label className="field">Ou cole o endereço (URL https)
                            <input value={value} disabled={!canConfigure}
                              placeholder={kind === "logo" ? "https://…/logo.png" : "https://…/faixa.jpg"}
                              onChange={(e) => setBrand(kind === "logo"
                                ? { ...brand, logoUrl: e.target.value }
                                : { ...brand, heroImageUrl: e.target.value })} /></label>
                        </div>
                      );
                    })}
                    <div className="fid-brand-field">
                      <span className="fid-brand-label">Cor de fundo do cartão</span>
                      <span className="fid-brand-hint">Toque na cor ou digite o código.</span>
                      <div className="fid-color-row">
                        <input type="color" aria-label="Escolher cor de fundo"
                          value={normalizeBrandColor(brand.brandColor) ?? DEFAULT_BRAND_COLOR}
                          disabled={!canConfigure}
                          onChange={(e) => setBrand({ ...brand, brandColor: e.target.value.toUpperCase() })} />
                        <input value={brand.brandColor} disabled={!canConfigure}
                          aria-label="Código da cor" placeholder="#0A1628"
                          onChange={(e) => setBrand({ ...brand, brandColor: e.target.value })} />
                      </div>
                    </div>
                  </div>
                  {brandWarning && <p className="alert alert-warn" role="status">{brandWarning}</p>}

                  <h3>Pré-visualização</h3>
                  <div className="fid-pass" aria-label="Prévia do cartão na Carteira do Google"
                    style={{ background: normalizeBrandColor(brand.brandColor) ?? DEFAULT_BRAND_COLOR }}>
                    <div className="fid-pass-head">
                      {brand.logoUrl.trim() ? (
                        <span className="fid-pass-logo">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={brand.logoUrl.trim()} alt="" />
                        </span>
                      ) : (
                        <span className="fid-pass-logo fid-pass-logo-fallback">
                          {merchant.display_name.slice(0, 1)}
                        </span>
                      )}
                      <div className="fid-pass-titles">
                        <span>{merchant.display_name}</span>
                        <strong>{program?.name ?? "Programa de fidelidade"}</strong>
                      </div>
                    </div>
                    {brand.heroImageUrl.trim() && (
                      <span className="fid-pass-hero">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={brand.heroImageUrl.trim()} alt="" />
                      </span>
                    )}
                    <div className="fid-pass-foot">
                      <div>
                        <span>Pontos</span>
                        <strong>0</strong>
                      </div>
                      <div className="fid-pass-qr">
                        <QrImage text={publicUrl} label="QR ilustrativo da prévia" size={76} />
                      </div>
                    </div>
                  </div>
                  <p className="note">
                    Prévia do layout da Carteira do Google. Imagem fora do
                    tamanho recomendado pode ser cortada pelo Google.
                  </p>

                  <h3>Notificação por proximidade</h3>
                  <p className="note">
                    O celular do cliente mostra o cartão quando ele está
                    perto do comércio. A precisão depende do GPS e quem é
                    avisado é o cliente — o restaurante não é notificado.
                  </p>
                  <label className="check-row">
                    <input type="checkbox" checked={brand.proximityEnabled}
                      disabled={!canConfigure}
                      onChange={(e) => setBrand({ ...brand, proximityEnabled: e.target.checked })} />
                    <span>Avisar o cliente quando estiver perto do comércio</span>
                  </label>
                  <p className="note">
                    {relevantLocations(locations, brand.proximityEnabled).length} local(is)
                    com coordenada entrarão no cartão (limite de 10 do Google).
                  </p>
                  {locations.length === 0 ? (
                    <p className="note">
                      Nenhuma unidade cadastrada. Cadastre na Visão geral com
                      latitude e longitude da loja.
                    </p>
                  ) : locations.map((l) => (
                    <div key={l.id} className="fid-location">
                      <p className="note">
                        <strong>{l.name}</strong>{l.city ? ` — ${l.city}/${l.state ?? ""}` : ""}
                        {l.latitude != null && l.longitude != null
                          ? ` · ${l.latitude}, ${l.longitude}` : " · sem coordenadas"}
                      </p>
                      <div className="form-grid">
                        <label className="field">Latitude
                          <input inputMode="decimal" disabled={!canConfigure}
                            value={locCoords[l.id]?.lat ?? (l.latitude?.toString() ?? "")}
                            placeholder="Ex.: -23.2237"
                            onChange={(e) => setLocCoords({
                              ...locCoords,
                              [l.id]: { lat: e.target.value, lng: locCoords[l.id]?.lng ?? (l.longitude?.toString() ?? "") },
                            })} /></label>
                        <label className="field">Longitude
                          <input inputMode="decimal" disabled={!canConfigure}
                            value={locCoords[l.id]?.lng ?? (l.longitude?.toString() ?? "")}
                            placeholder="Ex.: -45.9009"
                            onChange={(e) => setLocCoords({
                              ...locCoords,
                              [l.id]: { lat: locCoords[l.id]?.lat ?? (l.latitude?.toString() ?? ""), lng: e.target.value },
                            })} /></label>
                      </div>
                      {canConfigure && (
                        <button type="button" className="btn btn-ghost" disabled={busy}
                          onClick={() => void saveLocationCoords(l.id)}>
                          Salvar coordenadas de {l.name}
                        </button>
                      )}
                    </div>
                  ))}
                  <p className="note">
                    Para pegar as coordenadas: abra o Google Maps, toque e
                    segure no ponto exato da loja e copie os números.
                  </p>
                  {canConfigure && (
                    <button type="button" className="btn btn-secondary" disabled={busy}
                      onClick={() => void saveBranding()}>
                      Salvar personalização e sincronizar cartão
                    </button>
                  )}
                </section>
              )}

              {tab === "Clientes" && (
                <section className="card">
                  <h2>Clientes</h2>
                  <label className="field">Pesquisar por nome, telefone ou e-mail
                    <input value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)} /></label>
                  {visibleMembers.length === 0
                    ? <p className="note">Nenhum cliente ainda. Compartilhe a página pública de inscrição.</p>
                    : (
                      <ul>
                        {visibleMembers.map((m) => (
                          <li key={m.id}>
                            <button type="button" className="btn btn-ghost btn-sm"
                              onClick={() => { setSelectedMember(m); setRegeneratedToken(null); }}>
                              {m.customer_name} · {m.points_balance} ponto(s) · {loyaltyLabel(LOYALTY_MEMBER_STATUS_LABELS, m.status)}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  {selectedMember && (
                    <div>
                      <h3>{selectedMember.customer_name}</h3>
                      <p className="note">
                        Saldo: {selectedMember.points_balance} ponto(s) ·{" "}
                        inscrição em {new Date(selectedMember.enrolled_at).toLocaleDateString("pt-BR")} ·{" "}
                        Google Wallet: {selectedMember.google_wallet_object_id
                          ? "cartão emitido" : "não configurado/sem cartão"}
                      </p>
                      {regeneratedToken
                        ? <QrImage text={memberQrPayload(origin, regeneratedToken)}
                            label={`QR de ${selectedMember.customer_name}`} />
                        : (
                          <p className="note">
                            Por segurança, o QR guardado não pode ser exibido de novo.
                            Regenere para mostrar um novo ao cliente (o anterior é invalidado).
                          </p>
                        )}
                      {canConfigure && (
                        <span className="actions">
                          <button type="button" className="btn btn-ghost" disabled={busy}
                            onClick={() => void regenerateQr(selectedMember)}>
                            Regenerar QR
                          </button>
                          <button type="button" className="btn btn-ghost" disabled={busy}
                            onClick={() => void run(
                              () => db.setMemberStatus(
                                selectedMember.id,
                                selectedMember.status === "blocked" ? "active" : "blocked"),
                              "Status do cliente atualizado.")}>
                            {selectedMember.status === "blocked" ? "Desbloquear" : "Bloquear"}
                          </button>
                          <button type="button" className="btn btn-danger" disabled={busy}
                            onClick={() => setDeletingMember(selectedMember)}>
                            Apagar cliente
                          </button>
                        </span>
                      )}
                      {deletingMember && deletingMember.id === selectedMember.id && (
                        <div className="alert alert-warn" role="alertdialog"
                          aria-label={`Apagar ${deletingMember.customer_name}`}>
                          <p>
                            Apagar <strong>{deletingMember.customer_name}</strong>?
                            Ele some da lista, o cartão para de valer e o saldo
                            de {deletingMember.points_balance} ponto(s) é perdido
                            para o cliente. O histórico fica guardado na auditoria.
                          </p>
                          <span className="actions">
                            <button type="button" className="btn btn-danger" disabled={busy}
                              onClick={() => void deleteMember(deletingMember)}>
                              Sim, apagar {deletingMember.customer_name.split(" ")[0]}
                            </button>
                            <button type="button" className="btn btn-ghost" disabled={busy}
                              onClick={() => setDeletingMember(null)}>
                              Cancelar
                            </button>
                          </span>
                        </div>
                      )}
                      <h4>Histórico de pontos</h4>
                      <ul>
                        {transactions.filter((t) => t.member_id === selectedMember.id)
                          .map((t) => (
                            <li key={t.id}>
                              {new Date(t.created_at).toLocaleString("pt-BR")} —{" "}
                              {TX_LABELS[t.type] ?? t.type}:{" "}
                              {t.points_delta > 0 ? "+" : ""}{t.points_delta} (saldo {t.balance_after})
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}

              {tab === "Operações" && (
                <section className="card">
                  <h2>Operações de caixa</h2>
                  <p className="note">
                    Escaneie o QR do cartão do cliente ou cole aqui o link/código dele.
                  </p>
                  <div className="form-grid">
                    <label className="field">Código do cliente
                      <input value={code} autoComplete="off"
                        onChange={(e) => setCode(e.target.value)}
                        placeholder="Cole o link do cartão ou o código" /></label>
                  </div>
                  <button type="button" className="btn btn-secondary" disabled={busy || !code.trim()}
                    onClick={() => void lookupMember()}>
                    Identificar cliente
                  </button>
                  {lookup && (
                    <div>
                      <h3>{lookup.customerName}
                        {lookup.isTest && <> <span className="badge badge-warn">Teste fictício</span></>}
                      </h3>
                      <p className="note">
                        {lookup.merchantName} · {lookup.programName} · saldo{" "}
                        {lookup.pointsBalance} ponto(s)
                        {lookup.rewardTitle
                          ? ` · recompensa: ${lookup.rewardTitle} com ${lookup.rewardThreshold}` : ""}
                      </p>
                      <div className="form-grid">
                        <label className="field">Pontos a adicionar
                          <input type="number" min={1} value={opPoints}
                            onChange={(e) => setOpPoints(Number(e.target.value))} /></label>
                        <label className="field">Observação (opcional)
                          <input value={opNote} onChange={(e) => setOpNote(e.target.value)} /></label>
                      </div>
                      {confirming ? (
                        <div role="alertdialog" aria-label="Revisar operação">
                          <p>
                            Confirmar {confirming === "earn"
                              ? `adicionar ${opPoints} ponto(s)`
                              : `resgatar ${lookup.rewardTitle ?? "recompensa"} por ${lookup.rewardThreshold} ponto(s)`}
                            {" "}para {lookup.customerName}?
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
                          <button type="button" className="btn btn-secondary" disabled={busy}
                            onClick={() => setConfirming("earn")}>
                            Adicionar pontos
                          </button>
                          <button type="button" className="btn btn-ghost"
                            disabled={busy || !canRedeem(lookup.pointsBalance, lookup.rewardThreshold)}
                            onClick={() => setConfirming("redeem")}>
                            Resgatar recompensa
                          </button>
                        </span>
                      )}
                      {receipt && <p className="alert alert-ok" role="status">{receipt}</p>}
                    </div>
                  )}
                  <h3>Movimentações recentes no caixa</h3>
                  {transactions.length === 0 ? (
                    <p className="note">Nenhuma movimentação ainda neste comércio.</p>
                  ) : (
                    <ul>
                      {transactions.slice(0, 15).map((t) => {
                        const who = members.find((m) => m.id === t.member_id);
                        return (
                          <li key={t.id}>
                            {new Date(t.created_at).toLocaleString("pt-BR")} —{" "}
                            {who?.customer_name ?? "Cliente"}:{" "}
                            {TX_LABELS[t.type] ?? t.type}{" "}
                            {t.points_delta > 0 ? "+" : ""}{t.points_delta} (saldo {t.balance_after})
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}

              {tab === "Equipe" && (
                <section className="card">
                  <h2>Equipe</h2>
                  <ul>
                    {team.map((u) => {
                      const person = data.profiles.find((p) => p.id === u.profile_id);
                      return (
                        <li key={u.id}>
                          {person?.full_name ?? person?.email ?? u.profile_id} —{" "}
                          {loyaltyRoleLabel(u.role as LoyaltyRole)}
                          {canConfigure && (
                            <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                              onClick={() => void run(
                                () => db.removeMerchantUser(u.id), "Acesso removido.")}>
                              Remover
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {canConfigure && (
                    <div className="form-grid">
                      <label className="field">Pessoa (usuário ativo do sistema)
                        <select value={teamProfile}
                          onChange={(e) => setTeamProfile(e.target.value)}>
                          <option value="">Selecione…</option>
                          {data.profiles.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.full_name ?? p.email}
                            </option>
                          ))}
                        </select></label>
                      <label className="field">Papel
                        <select value={teamRole} onChange={(e) => setTeamRole(e.target.value)}>
                          <option value="merchant_staff">Atendente</option>
                          <option value="merchant_owner">Dono do comércio</option>
                        </select></label>
                      <button type="button" className="btn btn-secondary"
                        disabled={busy || !teamProfile}
                        onClick={() => void run(
                          () => db.addMerchantUser(merchant.id, teamProfile, teamRole),
                          "Pessoa adicionada à equipe.")}>
                        Adicionar à equipe
                      </button>
                    </div>
                  )}
                </section>
              )}

              {tab === "Página pública" && (
                <section className="card">
                  <h2>Inscrição: NFC ou QR Code</h2>
                  <p>
                    O cliente entra pela mesma página dos dois jeitos: escaneando o
                    QR Code impresso ou aproximando o celular da placa NFC gravada
                    com esta URL.
                  </p>
                  <QrImage text={publicUrl} label={`QR de inscrição ${merchant.display_name}`}
                    size={260} />
                  <p className="note">{publicUrl}</p>
                  <span className="actions">
                    <button type="button" className="btn btn-secondary" onClick={printQr}>
                      Imprimir QR da loja
                    </button>
                    <button type="button" className="btn btn-ghost"
                      onClick={() => void copyPublicUrl()}>
                      {copied ? "URL copiada" : "Copiar URL para a placa NFC"}
                    </button>
                    <a className="btn btn-ghost" href={publicUrl} target="_blank" rel="noreferrer">
                      Abrir página pública
                    </a>
                  </span>
                  <p className="note">
                    Placa NFC: grave a URL acima como link (NDEF URL). Ela só abre a
                    inscrição — pontos e resgate usam o QR individual do cliente no caixa.
                  </p>
                </section>
              )}

              {tab === "Carteiras" && (
                <section className="grid">
                  <article className="card">
                    <h2>Google Wallet</h2>
                    {walletStatus?.google.configured && walletStatus.google.enabled ? (
                      <p>
                        <span className="badge badge-ok">Configurado</span>{" "}
                        Emissor {walletStatus.google.issuerMasked}
                        {program?.google_wallet_class_id
                          ? ` · classe ${program.google_wallet_class_id}`
                          : " · classe do programa ainda não criada"}
                      </p>
                    ) : (
                      <p>
                        <span className="badge badge-warn">Não configurado</span>{" "}
                        Integração Google ainda não configurada. O módulo funciona sem
                        emitir cartão; nenhum passe é fingido.
                        {walletStatus && walletStatus.google.missing.length > 0
                          ? ` Falta: ${walletStatus.google.missing.join(", ")}.` : ""}
                      </p>
                    )}
                    {isSuper && program && (
                      <button type="button" className="btn btn-secondary" disabled={busy}
                        onClick={() => void walletAction("create-class", { programId: program.id })}>
                        Ativar Google Wallet (criar classe)
                      </button>
                    )}
                    <h3>Últimas sincronizações</h3>
                    <ul>
                      {data.walletLogs.filter((l) => l.merchant_id === merchant.id)
                        .slice(0, 10).map((l) => (
                          <li key={l.id}>
                            {new Date(l.created_at).toLocaleString("pt-BR")} —{" "}
                            {loyaltyLabel(WALLET_PROVIDER_LABELS, l.provider)},{" "}
                            {loyaltyLabel(WALLET_OPERATION_LABELS, l.operation)}:{" "}
                            {loyaltyLabel(WALLET_SYNC_STATUS_LABELS, l.status)}
                            {l.error_message ? ` (${l.error_message})` : ""}
                            {isSuper && l.member_id && l.status === "pending" && (
                              <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                                onClick={() => void walletAction(
                                  "retry-sync", { memberId: l.member_id as string })}>
                                Tentar de novo
                              </button>
                            )}
                          </li>
                        ))}
                    </ul>
                  </article>
                  <article className="card">
                    <h2>Apple Wallet</h2>
                    <p>
                      <span className="badge badge-warn">Pendente de configuração</span>
                    </p>
                    <ul>
                      <li>Apple Developer Program</li>
                      <li>Pass Type ID</li>
                      <li>Certificado de assinatura</li>
                      <li>Chave de atualização</li>
                    </ul>
                    <p className="note">
                      Inativo: exige conta Apple Developer dos sócios, Pass Type ID, certificado de assinatura e teste ponta a ponta. Nenhum cartão Apple é emitido.
                    </p>
                  </article>
                </section>
              )}

              {tab === "Auditoria" && canConfigure && (
                <section className="card">
                  <h2>Auditoria</h2>
                  <ul>
                    {data.auditLogs.filter((l) => l.merchant_id === merchant.id)
                      .map((l) => (
                        <li key={l.id}>
                          {new Date(l.created_at).toLocaleString("pt-BR")} — {activityActionLabel(l.action)} ({activityEntityLabel(l.entity)})
                        </li>
                      ))}
                    {transactions.map((t) => (
                      <li key={`tx-${t.id}`}>
                        {new Date(t.created_at).toLocaleString("pt-BR")} —{" "}
                        {TX_LABELS[t.type] ?? t.type}:{" "}
                        {t.points_delta > 0 ? "+" : ""}{t.points_delta} (saldo {t.balance_after})
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
