"use client";
import { displayLabel, friendlyError } from "@/lib/domain/display-text";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  checklistProgress, HOOK_LABELS, HOOK_TYPES, ideasForOffer, isEscalando,
  isStaleOffer, LAUNCH_CHECKLIST,
  LOW_TICKET_COUNTRIES, PRICE_BANDS, productBriefingMarkdown, rankNiches,
  viability, type HookType, type LowTicketSearchInput, type PriceBand,
} from "@/lib/domain/low-ticket";
import {
  createLowTicketSchedule, createLowTicketSearch, deleteIdea,
  deleteLowTicketSchedule, deleteSwipe, fetchChecklist, fetchLowTicketState,
  fetchSwipe, toggleChecklistItem,
  saveIdea, saveSwipe, toggleIdeaFavorite, toggleLowTicketSchedule,
  toggleOfferFavorite, turnIntoProduct,
  type ChecklistState, type LowTicketOffer, type LowTicketState, type SwipeItem,
} from "@/lib/data/lowTicket";
import { createClient } from "@/lib/supabase/client";

type Tab = "ofertas" | "buscar" | "programar" | "nichos" | "ideias" | "calculadora" | "swipe";

const money = (v: number | null) =>
  v === null ? "preço não encontrado"
    : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Low Ticket Espião — ofertas validadas da Biblioteca de Anúncios da Meta.
 * Anúncio ativo há 15+ dias = oferta vendendo. Painel único: ofertas
 * encontradas/salvas/favoritas, buscar, programar, nichos e minhas ideias.
 */
export function LowTicketModule() {
  const [tab, setTab] = useState<Tab>("ofertas");
  const [data, setData] = useState<LowTicketState>({
    offers: [], ideas: [], schedules: [], runningTasks: 0, configured: true,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<LowTicketSearchInput>({
    niche: "", quantity: 15, country: "BR", minDaysActive: 15, priceBand: "ate_97",
  });
  const [query, setQuery] = useState("");
  const [nicheFilter, setNicheFilter] = useState("");
  const [onlyEscalando, setOnlyEscalando] = useState(false);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [openOffer, setOpenOffer] = useState<string | null>(null);
  const [swipe, setSwipe] = useState<SwipeItem[]>([]);
  const [checklist, setChecklist] = useState<ChecklistState>({ byIdea: {}, byOffer: {} });
  const [openChecklist, setOpenChecklist] = useState<string | null>(null);
  const [hookFilter, setHookFilter] = useState<string>("");
  const [swipeForm, setSwipeForm] = useState({
    title: "", hookType: "dor" as HookType, kind: "criativo", niche: "", url: "", notes: "",
  });
  const [calc, setCalc] = useState({
    price: 47, productCost: 0, feesPercent: 10, refundPercent: 5, targetMarginPercent: 20,
  });
  const [client] = useState(() => createClient());

  const reload = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    const result = await fetchLowTicketState(client);
    setData(result);
    const swipeResult = await fetchSwipe(client);
    setSwipe(swipeResult.items);
    const checklistResult = await fetchChecklist(client);
    setChecklist(checklistResult.state);
    if (result.error) setError(result.error);
    setLoading(false);
  }, [client]);

  useEffect(() => {
    let cancelled = false;
    fetchLowTicketState(client).then((result) => {
      if (cancelled) return;
      setData(result);
      if (result.error) setError(result.error);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [client]);

  useEffect(() => {
    if (!data.runningTasks) return;
    const timer = setInterval(() => { void reload(true); }, 10000);
    return () => clearInterval(timer);
  }, [data.runningTasks, reload]);

  const niches = useMemo(() => {
    const counts = new Map<string, number>();
    for (const offer of data.offers) {
      const niche = offer.niche?.trim();
      if (niche) counts.set(niche, (counts.get(niche) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [data.offers]);

  const visible = useMemo(() => data.offers.filter((offer) => {
    if (onlyEscalando && !isEscalando(offer.activeAds)) return false;
    if (onlyFavorites && !offer.isFavorite) return false;
    if (nicheFilter && offer.niche !== nicheFilter) return false;
    if (query) {
      const hay = `${offer.name} ${offer.niche ?? ""} ${offer.advertiser ?? ""} ${offer.promise ?? ""}`
        .toLowerCase();
      if (!hay.includes(query.toLowerCase())) return false;
    }
    return true;
  }), [data.offers, onlyEscalando, onlyFavorites, nicheFilter, query]);

  const escalando = data.offers.filter((o) => isEscalando(o.activeAds)).length;
  const prices = data.offers.map((o) => o.price).filter((p): p is number => p !== null);
  const avgPrice = prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null;
  const favoriteIdeas = data.ideas.filter((i) => i.isFavorite);

  async function run(action: () => Promise<{ error?: string }>, ok: string, key: string) {
    setBusy(key); setError(null); setMessage(null);
    const result = await action();
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(ok);
    await reload(true);
  }


  const checklistBlock = (
    target: { ideaId?: string; offerId?: string }, doneKeys: string[], id: string,
  ) => {
    const progress = checklistProgress(doneKeys);
    const open = openChecklist === id;
    return (
      <div className="lt-ideas">
        <button type="button" className="btn btn-ghost btn-sm"
          onClick={() => setOpenChecklist(open ? null : id)}>
          Checklist de lançamento · {progress.done}/{progress.total} ({progress.percent}%)
        </button>
        {open ? LAUNCH_CHECKLIST.map((item) => (
          <label key={item.key} className="check-inline">
            <input type="checkbox" checked={doneKeys.includes(item.key)}
              onChange={(e) => void run(
                () => toggleChecklistItem(client, target, item.key, e.target.checked),
                e.target.checked ? `Marcado: ${item.label}` : `Desmarcado: ${item.label}`,
                `check-${id}-${item.key}`)} />
            {item.label}
          </label>
        )) : null}
      </div>
    );
  };

  const offerCard = (offer: LowTicketOffer) => {
    const open = openOffer === offer.id;
    const stale = isStaleOffer(offer.lastSeenAt);
    const offerIdeas = data.ideas.filter((i) => i.offerId === offer.id);
    return (
      <article key={offer.id} className="lt-card">
        {offer.screenshotUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="lt-print" src={offer.screenshotUrl} alt={`Página de ${offer.name}`} loading="lazy" />
        ) : (
          <div className="lt-print lt-print-empty">sem print</div>
        )}
        <div className="lt-card-body">
          <div className="lt-card-top">
            <strong>{offer.name}</strong>
            <span className="lt-score" title="Nota 0–10 pela régua do espião">{offer.score}/10</span>
          </div>
          <p className="lt-meta">
            {[offer.niche, offer.subniche, offer.productFormat, offer.funnelFormat]
              .filter(Boolean).join(" · ") || "nicho não registrado"}
          </p>
          {offer.promise ? <p className="lt-promise">{offer.promise}</p> : null}
          <p className="lt-numbers">
            <strong>{money(offer.price)}</strong>
            {offer.daysActive !== null ? <> · {offer.daysActive} dias ativo</> : null}
            {offer.activeAds !== null ? <> · {offer.activeAds} anúncios</> : null}
          </p>
          <div className="lt-badges">
            {isEscalando(offer.activeAds) ? <span className="badge badge-ok">ESCALANDO</span> : null}
            {stale ? <span className="badge badge-warn">conferir se ainda roda</span> : null}
            {offer.advertiser ? <span className="badge badge-neutral">{offer.advertiser}</span> : null}
          </div>
          <div className="actions">
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => void run(
                () => toggleOfferFavorite(client, offer.id, !offer.isFavorite),
                offer.isFavorite ? "Removida das favoritas." : "Oferta favoritada.",
                `fav-${offer.id}`)}>
              {offer.isFavorite ? "★ Favorita" : "☆ Favoritar"}
            </button>
            {offer.pageUrl ? (
              <a className="btn btn-ghost btn-sm" href={offer.pageUrl} target="_blank" rel="noreferrer">Ver página</a>
            ) : null}
            {offer.libraryUrl ? (
              <a className="btn btn-ghost btn-sm" href={offer.libraryUrl} target="_blank" rel="noreferrer">Ver anúncios</a>
            ) : null}
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => setOpenOffer(open ? null : offer.id)}>
              {open ? "Fechar" : "Ideias de produto"}
            </button>
            <button type="button" className="btn btn-secondary btn-sm"
              onClick={() => void run(async () => {
                const result = await turnIntoProduct(client, {
                  title: offer.name, niche: offer.niche, product: offer.productFormat,
                  briefing: productBriefingMarkdown({
                    title: offer.name, niche: offer.niche, audience: offer.audience,
                    promise: offer.promise, suggestedPrice: offer.price,
                    sourceOfferName: offer.name, sourcePromise: offer.promise,
                    sourcePrice: offer.price, daysActive: offer.daysActive,
                    activeAds: offer.activeAds, score: offer.score,
                  }),
                });
                return { error: result.error };
              }, "Projeto criado no Studio com briefing. Abra o Studio para continuar.", `product-${offer.id}`)}>
              Virar produto
            </button>
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => void run(
                () => saveSwipe(client, {
                  offerId: offer.id, title: offer.name, hookType: "outro",
                  kind: "pagina", niche: offer.niche, url: offer.pageUrl,
                  screenshotUrl: offer.screenshotUrl,
                  notes: offer.promise,
                }), "Página salva no swipe file.", `swipe-${offer.id}`)}>
              Salvar no swipe
            </button>
          </div>
          {open ? (
            <div className="lt-ideas">
              {offerIdeas.length ? offerIdeas.map((idea) => (
                <div key={idea.id} className="lt-idea">
                  <strong>{idea.title}</strong>
                  {idea.promise ? <p>{idea.promise}</p> : null}
                  <p className="lt-meta">
                    {[idea.audience, idea.suggestedPrice !== null ? money(idea.suggestedPrice) : null]
                      .filter(Boolean).join(" · ")}
                  </p>
                  <button type="button" className="btn btn-ghost btn-sm"
                    onClick={() => void run(
                      () => toggleIdeaFavorite(client, idea.id, !idea.isFavorite),
                      idea.isFavorite ? "Ideia removida das favoritas." : "Ideia favoritada.",
                      `idea-${idea.id}`)}>
                    {idea.isFavorite ? "★ Favorita" : "☆ Favoritar ideia"}
                  </button>
                </div>
              )) : <p className="note">Nenhuma ideia salva para esta oferta ainda.</p>}
              {checklistBlock({ offerId: offer.id }, checklist.byOffer[offer.id] ?? [], `offer-${offer.id}`)}
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy === `gen-${offer.id}`}
                onClick={() => void run(async () => {
                  for (const idea of ideasForOffer(offer)) {
                    const result = await saveIdea(client, { offerId: offer.id, ...idea });
                    if (result.error) return result;
                  }
                  return {};
                }, "3 ideias geradas (trocar público, ângulo e formato).", `gen-${offer.id}`)}>
                Gerar ideias (público · ângulo · formato)
              </button>
            </div>
          ) : null}
        </div>
      </article>
    );
  };

  const searchForm = (scheduled: boolean) => (
    <form className="card" onSubmit={(e) => {
      e.preventDefault();
      void run(
        () => scheduled ? createLowTicketSchedule(client, form)
          : createLowTicketSearch(client, form).then((r) => ({ error: r.error })),
        scheduled
          ? "Busca programada: todo dia às 07h a Muse espiona a Biblioteca e as ofertas caem aqui."
          : "Espionagem criada na fila. A Muse procura na Biblioteca de Anúncios e as ofertas caem aqui.",
        scheduled ? "schedule" : "search");
    }}>
      <div className="card-head">
        <h2>{scheduled ? "Programar espionagem" : "Espionar agora"}</h2>
        <p className="card-sub">
          Biblioteca de Anúncios da Meta · produto digital ·
          anúncio ativo há {form.minDaysActive}+ dias · preço conferido na página
        </p>
      </div>
      <div className="lt-form">
        <label>Nicho (opcional)
          <input value={form.niche} placeholder="ex.: maternidade — vazio busca todos"
            onChange={(e) => setForm({ ...form, niche: e.target.value })} />
        </label>
        <label>Quantidade de ofertas
          <input type="number" min={1} max={30} value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} />
        </label>
        <label>País
          <select value={form.country}
            onChange={(e) => setForm({ ...form, country: e.target.value })}>
            {LOW_TICKET_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{c.label} ({c.code})</option>
            ))}
          </select>
        </label>
        <label>Faixa de preço
          <select value={form.priceBand}
            onChange={(e) => setForm({ ...form, priceBand: e.target.value as PriceBand })}>
            {PRICE_BANDS.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </select>
        </label>
        <label>Anúncio ativo há pelo menos (dias)
          <input type="number" min={15} value={form.minDaysActive}
            onChange={(e) => setForm({ ...form, minDaysActive: Number(e.target.value) })} />
        </label>
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy !== null}>
        {scheduled ? "Programar para as 07h" : "Espionar ofertas"}
      </button>
    </form>
  );

  return (
    <section className="lt">
      <header className="lt-hero">
        <div>
          <p className="dash-eyebrow">Biblioteca de Anúncios da Meta</p>
          <h1>Espião Ticket</h1>
          <p className="dash-hero-sub">
            Ninguém paga anúncio por 15 dias se não está vendendo.
            Oferta antiga e ativa é oferta validada.
          </p>
        </div>
        <div className="lt-stats">
          <div><strong>{data.offers.length}</strong><span>ofertas no banco</span></div>
          <div><strong>{escalando}</strong><span>escalando</span></div>
          <div><strong>{avgPrice === null ? "—" : money(avgPrice)}</strong><span>preço médio</span></div>
          <div><strong>{favoriteIdeas.length}</strong><span>ideias favoritas</span></div>
        </div>
      </header>

      {message ? <p className="alert alert-ok">{message}</p> : null}
      {error ? <p className="alert alert-error" role="alert">{friendlyError(error)}</p> : null}
      {data.runningTasks ? (
        <p className="alert alert-warn">
          Espionagem em andamento na fila da Muse ({data.runningTasks}) — esta tela atualiza sozinha.
        </p>
      ) : null}

      <nav className="lt-tabs" aria-label="Espião Ticket">
        {([
          ["ofertas", "Ofertas"], ["buscar", "Buscar"], ["programar", "Programar"],
          ["nichos", "Nichos"], ["ideias", "Minhas ideias"],
          ["calculadora", "Calculadora"], ["swipe", "Swipe file"],
        ] as [Tab, string][]).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id}
            className={tab === id ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
            onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>

      {tab === "buscar" ? searchForm(false) : null}

      {tab === "programar" ? (
        <>
          {searchForm(true)}
          <div className="card">
            <div className="card-head"><h2>Espionagens programadas</h2></div>
            {data.schedules.length ? data.schedules.map((schedule) => (
              <div key={schedule.id} className="row">
                <span>{schedule.label ?? "Espião Ticket"} · {schedule.quantity} ofertas · 07h</span>
                <span className="actions">
                  <button type="button" className="btn btn-ghost btn-sm"
                    onClick={() => void run(
                      () => toggleLowTicketSchedule(client, schedule.id, !schedule.isActive),
                      schedule.isActive ? "Programação pausada." : "Programação ativada.",
                      `sched-${schedule.id}`)}>
                    {schedule.isActive ? "Pausar" : "Ativar"}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm"
                    onClick={() => void run(
                      () => deleteLowTicketSchedule(client, schedule.id),
                      "Programação excluída.", `sched-del-${schedule.id}`)}>
                    Excluir
                  </button>
                </span>
              </div>
            )) : <p className="note">Nenhuma espionagem programada ainda.</p>}
          </div>
        </>
      ) : null}

      {tab === "nichos" ? (
        <div className="card">
          <div className="card-head">
            <h2>Nichos encontrados</h2>
            <p className="card-sub">Toque num nicho para filtrar as ofertas.</p>
          </div>
          {niches.length ? (
            <>
            <h3>Ranking por ofertas escalando</h3>
            <div className="lt-ideas">
              {rankNiches(data.offers).map((row, index) => (
                <div key={row.niche} className="lt-idea">
                  <strong>{index + 1}. {row.niche}</strong>
                  <p className="lt-meta">
                    {row.escalando} escalando · {row.offers} oferta(s) · nota média {row.avgScore.toFixed(1)}
                  </p>
                </div>
              ))}
            </div>
            <div className="lt-niches">
              {niches.map(([niche, count]) => (
                <button key={niche} type="button" className="btn btn-secondary btn-sm"
                  onClick={() => { setNicheFilter(niche); setTab("ofertas"); }}>
                  {niche} · {count}
                </button>
              ))}
            </div>
            </>
          ) : <p className="note">Nenhum nicho ainda — espione as primeiras ofertas na aba Buscar.</p>}
        </div>
      ) : null}

      {tab === "ideias" ? (
        <div className="card">
          <div className="card-head">
            <h2>Minhas ideias</h2>
            <p className="card-sub">Favoritas primeiro, prontas para virar produto.</p>
          </div>
          {data.ideas.length ? data.ideas.map((idea) => (
            <div key={idea.id} className="lt-idea">
              <strong>{idea.isFavorite ? "★ " : ""}{idea.title}</strong>
              {idea.promise ? <p>{idea.promise}</p> : null}
              <p className="lt-meta">
                {[idea.audience, idea.suggestedPrice !== null ? money(idea.suggestedPrice) : null]
                  .filter(Boolean).join(" · ")}
              </p>
              <span className="actions">
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => void run(
                    () => toggleIdeaFavorite(client, idea.id, !idea.isFavorite),
                    idea.isFavorite ? "Ideia removida das favoritas." : "Ideia favoritada.",
                    `idea-${idea.id}`)}>
                  {idea.isFavorite ? "Desfavoritar" : "Favoritar"}
                </button>
                <button type="button" className="btn btn-secondary btn-sm"
                  onClick={() => void run(async () => {
                    const source = data.offers.find((o) => o.id === idea.offerId);
                    const result = await turnIntoProduct(client, {
                      title: idea.title, niche: source?.niche,
                      briefing: productBriefingMarkdown({
                        title: idea.title, niche: source?.niche,
                        audience: idea.audience, promise: idea.promise,
                        suggestedPrice: idea.suggestedPrice,
                        sourceOfferName: source?.name, sourcePromise: source?.promise,
                        sourcePrice: source?.price, daysActive: source?.daysActive,
                        activeAds: source?.activeAds, score: source?.score,
                      }),
                    });
                    return { error: result.error };
                  }, "Projeto criado no Studio com briefing.", `idea-product-${idea.id}`)}>
                  Virar produto
                </button>
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => void run(
                    () => deleteIdea(client, idea.id), "Ideia excluída.", `idea-del-${idea.id}`)}>
                  Excluir
                </button>
              </span>
              {checklistBlock({ ideaId: idea.id }, checklist.byIdea[idea.id] ?? [], `idea-${idea.id}`)}
            </div>
          )) : <p className="note">Nenhuma ideia ainda — abra uma oferta e gere ideias.</p>}
        </div>
      ) : null}

      {tab === "calculadora" ? (() => {
        const result = viability(calc);
        const field = (label: string, key: keyof typeof calc, step = "0.01") => (
          <label>{label}
            <input type="number" min={0} step={step} value={calc[key]}
              onChange={(e) => setCalc({ ...calc, [key]: Number(e.target.value) })} />
          </label>
        );
        return (
          <div className="card">
            <div className="card-head">
              <h2>Calculadora de viabilidade</h2>
              <p className="card-sub">Preço e custos → CPA máximo que o anúncio pode custar.</p>
            </div>
            <div className="lt-form">
              {field("Preço de venda (R$)", "price")}
              {field("Custo de entrega por venda (R$)", "productCost")}
              {field("Taxas checkout/gateway (%)", "feesPercent", "0.1")}
              {field("Reembolsos estimados (%)", "refundPercent", "0.1")}
              {field("Margem desejada (%)", "targetMarginPercent", "0.1")}
            </div>
            {result.viable ? (
              <div className="lt-stats">
                <div><strong>{money(result.netPerSale)}</strong><span>sobra por venda</span></div>
                <div><strong>{money(result.maxCpa)}</strong><span>CPA máximo (empate)</span></div>
                <div><strong>{money(result.targetCpa)}</strong><span>CPA p/ margem desejada</span></div>
                <div><strong>{result.breakEvenRoas ? `${result.breakEvenRoas.toFixed(2)}x` : "—"}</strong><span>ROAS de empate</span></div>
              </div>
            ) : <p className="alert alert-error">Inviável: os custos comem o preço antes do anúncio.</p>}
          </div>
        );
      })() : null}

      {tab === "swipe" ? (
        <>
          <form className="card" onSubmit={(e) => {
            e.preventDefault();
            void run(() => saveSwipe(client, swipeForm), "Item salvo no swipe file.", "swipe-new");
          }}>
            <div className="card-head">
              <h2>Swipe file</h2>
              <p className="card-sub">Criativos e páginas de referência, por tipo de gancho.</p>
            </div>
            <div className="lt-form">
              <label>Título
                <input value={swipeForm.title} required
                  onChange={(e) => setSwipeForm({ ...swipeForm, title: e.target.value })} />
              </label>
              <label>Tipo de gancho
                <select value={swipeForm.hookType}
                  onChange={(e) => setSwipeForm({ ...swipeForm, hookType: e.target.value as HookType })}>
                  {HOOK_TYPES.map((h) => <option key={h} value={h}>{HOOK_LABELS[h]}</option>)}
                </select>
              </label>
              <label>Tipo
                <select value={swipeForm.kind}
                  onChange={(e) => setSwipeForm({ ...swipeForm, kind: e.target.value })}>
                  <option value="criativo">Criativo</option>
                  <option value="pagina">Página</option>
                </select>
              </label>
              <label>Nicho
                <input value={swipeForm.niche}
                  onChange={(e) => setSwipeForm({ ...swipeForm, niche: e.target.value })} />
              </label>
              <label>Link
                <input value={swipeForm.url} placeholder="https://…"
                  onChange={(e) => setSwipeForm({ ...swipeForm, url: e.target.value })} />
              </label>
              <label>Observação
                <input value={swipeForm.notes}
                  onChange={(e) => setSwipeForm({ ...swipeForm, notes: e.target.value })} />
              </label>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy !== null}>
              Salvar no swipe
            </button>
          </form>
          <div className="lt-filters">
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => setHookFilter("")}>Todos os ganchos</button>
            {HOOK_TYPES.map((h) => (
              <button key={h} type="button"
                className={hookFilter === h ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
                onClick={() => setHookFilter(h)}>{HOOK_LABELS[h]}</button>
            ))}
          </div>
          {swipe.filter((i) => !hookFilter || i.hookType === hookFilter).length ? (
            <div className="lt-grid">
              {swipe.filter((i) => !hookFilter || i.hookType === hookFilter).map((item) => (
                <article key={item.id} className="lt-card">
                  {item.screenshotUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="lt-print" src={item.screenshotUrl} alt={item.title} loading="lazy" />
                  ) : <div className="lt-print lt-print-empty">sem print</div>}
                  <div className="lt-card-body">
                    <strong>{item.title}</strong>
                    <p className="lt-meta">
                      {HOOK_LABELS[item.hookType as HookType] ?? item.hookType} · {displayLabel(item.kind)}
                      {item.niche ? ` · ${item.niche}` : ""}
                    </p>
                    {item.notes ? <p className="lt-promise">{item.notes}</p> : null}
                    <div className="actions">
                      {item.url ? <a className="btn btn-ghost btn-sm" href={item.url} target="_blank" rel="noreferrer">Abrir</a> : null}
                      <button type="button" className="btn btn-ghost btn-sm"
                        onClick={() => void run(
                          () => deleteSwipe(client, item.id), "Item excluído do swipe.", `swipe-del-${item.id}`)}>
                        Excluir
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : <p className="note">Nada no swipe com esse gancho ainda.</p>}
        </>
      ) : null}

      {tab === "ofertas" ? (
        <>
          <div className="lt-filters">
            <input value={query} placeholder="Buscar oferta, nicho ou anunciante"
              onChange={(e) => setQuery(e.target.value)} aria-label="Buscar ofertas" />
            <label className="check-inline">
              <input type="checkbox" checked={onlyEscalando}
                onChange={(e) => setOnlyEscalando(e.target.checked)} /><span>Só escalando</span>
            </label>
            <label className="check-inline">
              <input type="checkbox" checked={onlyFavorites}
                onChange={(e) => setOnlyFavorites(e.target.checked)} /><span>Só favoritas</span>
            </label>
            {nicheFilter ? (
              <button type="button" className="btn btn-secondary btn-sm"
                onClick={() => setNicheFilter("")}>Nicho: {nicheFilter} ✕</button>
            ) : null}
          </div>
          {loading ? <p className="note">Carregando ofertas…</p>
            : visible.length ? (
              <div className="lt-grid">{visible.map(offerCard)}</div>
            ) : (
              <div className="empty-state">
                <div className="note" aria-hidden="true" />
                <h2>{data.offers.length ? "Nenhuma oferta com esses filtros" : "Nenhuma oferta espionada ainda"}</h2>
                <p>{data.offers.length
                  ? "Ajuste a busca ou limpe os filtros para ver as ofertas salvas."
                  : "Vá em Buscar e espione as primeiras — padrão 15 ofertas, todos os nichos."}</p>
              </div>
            )}
        </>
      ) : null}
    </section>
  );
}
