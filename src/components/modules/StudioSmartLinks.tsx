"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { useCallback, useEffect, useState } from "react";
import type {
  ConciergeConfig, SmartLinkMetrics,
} from "@/lib/domain/studio-smart-link";
import { Accordion, StatusBadge, brl } from "./shared";

interface Offer {
  id: string; title: string; description: string | null;
  price: number | null; cta_label: string; cta_url: string | null;
  tags: string[]; active: boolean; sort_order: number;
}
interface Appointment {
  id: string; name: string; phone: string; email: string | null;
  preferred_date: string | null; preferred_time: string | null;
  note: string | null; status: string; created_at: string;
}
interface SmartLink {
  id: string; business_name: string; niche: string | null;
  headline: string | null; description: string | null;
  whatsapp: string | null; slug: string; status: "ativo" | "inativo";
  path: string; concierge: ConciergeConfig;
  offers: Offer[]; appointments: Appointment[]; metrics: SmartLinkMetrics;
}
interface ClientOption { id: string; company_name: string; phone: string | null }

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "Falha na operação.");
  return data;
}

const EMPTY_OFFER = {
  title: "", description: "", price: "", ctaLabel: "Quero saber mais",
  ctaUrl: "", tags: "",
};

/**
 * Link inteligente dentro do Studio: criar página /link/<slug> do
 * comércio, vitrine de ofertas, concierge de qualificação por regras
 * (IA preparada, desligada até conectar), agendamentos e métricas
 * reais de clique/conversão. Lead capturado cai no CRM.
 */
export function StudioSmartLinks() {
  const [links, setLinks] = useState<SmartLink[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [niche, setNiche] = useState("");
  const [headline, setHeadline] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [clientId, setClientId] = useState("");
  const [openLinkId, setOpenLinkId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [offerDraft, setOfferDraft] = useState(EMPTY_OFFER);
  const [editDraft, setEditDraft] = useState<{ headline: string; whatsapp: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ links: SmartLink[]; clients: ClientOption[] }>(
        "/api/studio/smart-links");
      setLinks(data.links);
      setClients(data.clients);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar links.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function create() {
    if (!businessName.trim()) {
      setError("Informe o nome do comércio.");
      return;
    }
    setBusy("create"); setError(null); setNotice(null);
    try {
      const data = await api<{ link: { path: string } }>("/api/studio/smart-links", {
        method: "POST",
        body: JSON.stringify({
          businessName: businessName.trim(),
          niche: niche.trim() || undefined,
          headline: headline.trim() || undefined,
          whatsapp: whatsapp.trim() || undefined,
          clientId: clientId || undefined,
        }),
      });
      setNotice(`Link criado e ativo em ${data.link.path}. Adicione ofertas na vitrine abaixo.`);
      setBusinessName(""); setHeadline("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao criar link.");
    } finally {
      setBusy(null);
    }
  }

  async function patchLink(link: SmartLink, body: Record<string, unknown>, done: string) {
    setBusy(link.id); setError(null); setNotice(null);
    try {
      await api(`/api/studio/smart-links/${link.id}`, {
        method: "PATCH", body: JSON.stringify(body),
      });
      setNotice(done);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na ação.");
    } finally {
      setBusy(null);
    }
  }

  async function removeLink(link: SmartLink) {
    setBusy(link.id); setError(null); setNotice(null);
    try {
      await api(`/api/studio/smart-links/${link.id}`, { method: "DELETE" });
      setConfirmDeleteId(null);
      setNotice(`Link de ${link.business_name} excluído. Leads já capturados ficam no CRM.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao excluir.");
    } finally {
      setBusy(null);
    }
  }

  async function addOffer(link: SmartLink) {
    if (!offerDraft.title.trim()) {
      setError("Informe o título da oferta.");
      return;
    }
    setBusy(`offer-${link.id}`); setError(null); setNotice(null);
    try {
      await api(`/api/studio/smart-links/${link.id}/offers`, {
        method: "POST",
        body: JSON.stringify({
          title: offerDraft.title.trim(),
          description: offerDraft.description.trim() || undefined,
          price: offerDraft.price.trim() || undefined,
          ctaLabel: offerDraft.ctaLabel.trim() || undefined,
          ctaUrl: offerDraft.ctaUrl.trim() || undefined,
          tags: offerDraft.tags,
          sortOrder: link.offers.length,
        }),
      });
      setOfferDraft(EMPTY_OFFER);
      setNotice("Oferta na vitrine.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao adicionar oferta.");
    } finally {
      setBusy(null);
    }
  }

  async function patchOffer(
    link: SmartLink, offer: Offer, body: Record<string, unknown>, done: string,
  ) {
    setBusy(offer.id); setError(null); setNotice(null);
    try {
      await api(`/api/studio/smart-links/${link.id}/offers`, {
        method: "PATCH", body: JSON.stringify({ offerId: offer.id, ...body }),
      });
      setNotice(done);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na oferta.");
    } finally {
      setBusy(null);
    }
  }

  async function removeOffer(link: SmartLink, offer: Offer) {
    setBusy(offer.id); setError(null); setNotice(null);
    try {
      await api(`/api/studio/smart-links/${link.id}/offers?offerId=${offer.id}`,
        { method: "DELETE" });
      setNotice("Oferta removida da vitrine.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao remover oferta.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="studio-link-inteligente">
      <div className="list-toolbar">
        <h2 id="studio-link-inteligente">Link inteligente</h2>
        <span className="list-count">{links.length} link(s)</span>
      </div>
      <p className="note">
        Link na bio que converte: concierge qualifica em 3 perguntas,
        captura nome e WhatsApp virando lead no CRM, vitrine de ofertas
        com detalhe, agendamento e métricas de clique e conversão.
        Concierge por regras; IA generativa só quando conectar.
      </p>
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {notice && <p className="alert alert-ok" role="status">{notice}</p>}

      <Accordion title="Criar link inteligente para um comércio"
        hint="Sai ativo com concierge padrão; ofertas entram na vitrine depois.">
        <div className="form-grid">
          <label className="field">Nome do comércio
            <input value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Ex.: Clínica Sorriso" /></label>
          <label className="field">Nicho
            <input value={niche} onChange={(e) => setNiche(e.target.value)}
              placeholder="Ex.: odontologia" /></label>
          <label className="field">Chamada da página
            <input value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Ex.: Agende sua avaliação" /></label>
          <label className="field">WhatsApp do comércio
            <input value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="(12) 99999-0000" /></label>
          <label className="field">Cliente vinculado (opcional)
            <select value={clientId} onChange={(e) => {
              setClientId(e.target.value);
              const client = clients.find((c) => c.id === e.target.value);
              if (client && !businessName) setBusinessName(client.company_name);
              if (client?.phone && !whatsapp) setWhatsapp(client.phone);
            }}>
              <option value="">Sem vínculo</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.company_name}</option>
              ))}
            </select></label>
        </div>
        <button type="button" className="btn btn-primary"
          disabled={busy === "create"} onClick={() => void create()}>
          {busy === "create" ? "Criando…" : "Criar link inteligente"}
        </button>
      </Accordion>

      {loading ? (
        <p className="loading-note" role="status">Carregando links…</p>
      ) : links.length === 0 ? (
        <p className="note">Nenhum link ainda. Crie o primeiro acima.</p>
      ) : (
        <ul className="rows">
          {links.map((link) => (
            <li key={link.id} className="row">
              <span>
                <strong>{link.business_name}</strong>
                <small>
                  {link.niche ? ` · ${link.niche}` : ""}
                  {` · ${link.path}`}
                  {` · ${link.metrics.views} visita(s)`}
                  {` · ${link.metrics.clicks} clique(s)`}
                  {` · ${link.metrics.leads} lead(s)`}
                  {` · conversão ${link.metrics.conversionRate}%`}
                  {link.metrics.agendamentos
                    ? ` · ${link.metrics.agendamentos} agendamento(s)` : ""}
                </small>
              </span>
              <StatusBadge status={link.status} />
              <span className="actions">
                <a className="btn btn-ghost btn-sm" href={link.path}
                  target="_blank" rel="noreferrer">Abrir</a>
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(
                      `${window.location.origin}${link.path}`);
                    setNotice("Link inteligente copiado.");
                  }}>Copiar link</button>
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setOpenLinkId(openLinkId === link.id ? null : link.id);
                    setEditDraft({
                      headline: link.headline ?? "",
                      whatsapp: link.whatsapp ?? "",
                    });
                  }}>
                  Gerenciar
                </button>
                <button type="button" className="btn btn-secondary btn-sm"
                  disabled={busy === link.id}
                  onClick={() => void patchLink(link,
                    { status: link.status === "ativo" ? "inativo" : "ativo" },
                    link.status === "ativo"
                      ? "Link desativado: página fora do ar."
                      : "Link ativado.")}>
                  {link.status === "ativo" ? "Desativar" : "Ativar"}
                </button>
                {confirmDeleteId === link.id ? (
                  <>
                    <button type="button" className="btn btn-danger btn-sm"
                      disabled={busy === link.id}
                      onClick={() => void removeLink(link)}>
                      Confirmar exclusão
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm"
                      onClick={() => setConfirmDeleteId(null)}>Voltar</button>
                  </>
                ) : (
                  <button type="button" className="btn btn-ghost btn-sm"
                    onClick={() => setConfirmDeleteId(link.id)}>Excluir</button>
                )}
              </span>

              {openLinkId === link.id && (
                <div style={{ flexBasis: "100%" }}>
                  <div className="form-grid">
                    <label className="field">Chamada da página
                      <input value={editDraft?.headline ?? ""}
                        onChange={(e) => setEditDraft({
                          headline: e.target.value,
                          whatsapp: editDraft?.whatsapp ?? "",
                        })} /></label>
                    <label className="field">WhatsApp do comércio
                      <input value={editDraft?.whatsapp ?? ""}
                        onChange={(e) => setEditDraft({
                          headline: editDraft?.headline ?? "",
                          whatsapp: e.target.value,
                        })} /></label>
                  </div>
                  <div className="actions">
                    <button type="button" className="btn btn-secondary btn-sm"
                      disabled={busy === link.id || !editDraft}
                      onClick={() => editDraft && void patchLink(link, {
                        headline: editDraft.headline,
                        whatsapp: editDraft.whatsapp,
                      }, "Link atualizado.")}>
                      Salvar edição
                    </button>
                  </div>
                  <h3>Concierge de qualificação</h3>
                  <p className="note">
                    {link.concierge.enabled
                      ? `Ativo por regras: ${link.concierge.questions
                        .map((q) => q.label).join(" ")}`
                      : "Desligado: a página captura direto, sem perguntas."}
                    {" "}Modo IA generativa preparado, só liga quando houver
                    IA conectada.
                  </p>
                  <div className="actions">
                    <button type="button" className="btn btn-secondary btn-sm"
                      disabled={busy === link.id}
                      onClick={() => void patchLink(link, {
                        concierge: {
                          ...link.concierge,
                          enabled: !link.concierge.enabled,
                        },
                      }, link.concierge.enabled
                        ? "Concierge desligado."
                        : "Concierge ligado (regras).")}>
                      {link.concierge.enabled
                        ? "Desligar concierge" : "Ligar concierge"}
                    </button>
                  </div>

                  <h3>Vitrine de ofertas ({link.offers.length})</h3>
                  {link.offers.length === 0 ? (
                    <p className="note">
                      Nenhuma oferta ainda. Sem oferta, o concierge captura
                      e o comércio chama no WhatsApp.
                    </p>
                  ) : (
                    <ul className="rows">
                      {link.offers.map((offer) => (
                        <li key={offer.id} className="row">
                          <span>
                            <strong>{offer.title}</strong>
                            <small>
                              {offer.price !== null
                                ? ` · ${brl(Number(offer.price))}` : ""}
                              {offer.tags.length
                                ? ` · etiquetas: ${offer.tags.join(", ")}` : ""}
                              {` · ${link.metrics.clicksByOffer[offer.id] ?? 0} clique(s)`}
                              {offer.active ? "" : " · oculta"}
                            </small>
                          </span>
                          <span className="actions">
                            <button type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busy === offer.id}
                              onClick={() => void patchOffer(link, offer,
                                { active: !offer.active },
                                offer.active
                                  ? "Oferta ocultada."
                                  : "Oferta visível na vitrine.")}>
                              {offer.active ? "Ocultar" : "Mostrar"}
                            </button>
                            <button type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={busy === offer.id}
                              onClick={() => void removeOffer(link, offer)}>
                              Excluir
                            </button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="form-grid">
                    <label className="field">Título da oferta
                      <input value={offerDraft.title}
                        onChange={(e) => setOfferDraft(
                          { ...offerDraft, title: e.target.value })}
                        placeholder="Ex.: Avaliação completa" /></label>
                    <label className="field">Preço (R$, opcional)
                      <input value={offerDraft.price}
                        onChange={(e) => setOfferDraft(
                          { ...offerDraft, price: e.target.value })}
                        placeholder="0,00" /></label>
                    <label className="field">Descrição
                      <input value={offerDraft.description}
                        onChange={(e) => setOfferDraft(
                          { ...offerDraft, description: e.target.value })} /></label>
                    <label className="field">Texto do botão
                      <input value={offerDraft.ctaLabel}
                        onChange={(e) => setOfferDraft(
                          { ...offerDraft, ctaLabel: e.target.value })} /></label>
                    <label className="field">Link do botão (opcional)
                      <input value={offerDraft.ctaUrl}
                        onChange={(e) => setOfferDraft(
                          { ...offerDraft, ctaUrl: e.target.value })}
                        placeholder="https://…" /></label>
                    <label className="field">
                      Etiquetas do concierge (separadas por vírgula)
                      <input value={offerDraft.tags}
                        onChange={(e) => setOfferDraft(
                          { ...offerDraft, tags: e.target.value })}
                        placeholder="inicio, basico, clientes" /></label>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm"
                    disabled={busy === `offer-${link.id}`}
                    onClick={() => void addOffer(link)}>
                    Adicionar oferta
                  </button>

                  <h3>Agendamentos solicitados ({link.appointments.length})</h3>
                  {link.appointments.length === 0 ? (
                    <p className="note">Nenhuma solicitação ainda.</p>
                  ) : (
                    <ul className="rows">
                      {link.appointments.map((item) => (
                        <li key={item.id} className="row">
                          <span>
                            <strong>{item.name}</strong>
                            <small>
                              {` · ${item.phone}`}
                              {item.preferred_date
                                ? ` · ${item.preferred_date}` : ""}
                              {item.preferred_time
                                ? ` às ${item.preferred_time}` : ""}
                              {item.note ? ` · ${item.note}` : ""}
                            </small>
                          </span>
                          <StatusBadge status={item.status} />
                          {item.status === "pendente" && (
                            <span className="actions">
                              <button type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busy === link.id}
                                onClick={() => void patchLink(link, {
                                  appointment: { id: item.id, status: "confirmado" },
                                }, "Agendamento confirmado.")}>
                                Confirmar
                              </button>
                              <button type="button"
                                className="btn btn-ghost btn-sm"
                                disabled={busy === link.id}
                                onClick={() => void patchLink(link, {
                                  appointment: { id: item.id, status: "recusado" },
                                }, "Agendamento recusado.")}>
                                Recusar
                              </button>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
