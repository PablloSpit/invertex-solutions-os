"use client";
import { AddBox, useTwoStepConfirm } from "./shared";
import { useMemo, useState } from "react";
import {
  Button, DataTable, DateInputBR, EmptyState, Field, PageHeader, Select,
  StatCard, StatusBadge, Tabs, TextInput, Textarea,
} from "@/components/ui";
import {
  Feedback, LoadState, apiPost, useApiData, useFeedback,
} from "./productsShared";
import { formatDateBR, formatDateTimeBR } from "@/lib/domain/products";

/** Sites/domínios por cliente + monitoramento real da Fase 3. */

type Row = Record<string, unknown>;
interface SitesData {
  domains: Row[]; sites: Row[]; checks: Row[]; clients: Row[];
  projects: Row[]; contracts: Row[]; people: Row[];
}
const EMPTY: SitesData = {
  domains: [], sites: [], checks: [], clients: [], projects: [],
  contracts: [], people: [],
};
const EXPIRY_LABEL: Record<string, string> = {
  vencido: "Vencido", vence_em_breve: "Vence em breve",
  ok: "Em dia", sem_data: "Sem data",
};

export function SitesDomainsModule() {
  const confirmTwice = useTwoStepConfirm();
  const state = useApiData<SitesData>("/api/sites-dominios", EMPTY);
  const fb = useFeedback();
  const [tab, setTab] = useState<"dominios" | "sites" | "historico">("dominios");
  const [domain, setDomain] = useState("");
  const [domainClient, setDomainClient] = useState("");
  const [domainProject, setDomainProject] = useState("");
  const [domainContract, setDomainContract] = useState("");
  const [registrar, setRegistrar] = useState("");
  const [provider, setProvider] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [responsible, setResponsible] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [autoRenew, setAutoRenew] = useState(false);
  const [alertDays, setAlertDays] = useState("30");
  const [dnsRecords, setDnsRecords] = useState("");
  const [domainPortal, setDomainPortal] = useState(false);

  const [siteName, setSiteName] = useState("");
  const [siteUrl, setSiteUrl] = useState("");
  const [siteClient, setSiteClient] = useState("");
  const [siteProject, setSiteProject] = useState("");
  const [siteDomain, setSiteDomain] = useState("");
  const [platform, setPlatform] = useState("");
  const [hosting, setHosting] = useState("");
  const [template, setTemplate] = useState("");
  const [publication, setPublication] = useState("publicado");
  const [sitePortal, setSitePortal] = useState(false);

  const data = state.data;
  const clientName = useMemo(() => {
    const map = new Map(data.clients.map((c) => [String(c.id), String(c.company_name)]));
    return (id: unknown) => id ? map.get(String(id)) ?? "Cliente" : "Sem cliente";
  }, [data.clients]);
  const siteNameById = useMemo(() => {
    const map = new Map(data.sites.map((s) => [String(s.id), String(s.name)]));
    return (id: unknown) => map.get(String(id)) ?? "Site";
  }, [data.sites]);

  async function act(body: Record<string, unknown>, success: string) {
    return fb.run(async () => {
      await apiPost("/api/sites-dominios", body);
      await state.reload();
      return success;
    });
  }

  return (
    <div className="page">
      <PageHeader title="Sites e Domínios" />
      <LoadState {...state} text="Carregando sites e domínios…" />
      <Feedback fb={fb} />
      {!state.loading && !state.error && (
        <>
          <Tabs label="Sites e domínios" value={tab} onChange={setTab} tabs={[
            { id: "dominios", label: "Domínios", count: data.domains.length },
            { id: "sites", label: "Sites", count: data.sites.length },
            { id: "historico", label: "Histórico" },
          ]} />
          <div className="grid stats-grid">
            <StatCard label="Domínios" value={data.domains.length} />
            <StatCard label="Vencendo/vencidos"
              value={data.domains.filter((d) => {
                const expiry = d.expiry as Row | undefined;
                return expiry?.state === "vencido"
                  || expiry?.state === "vence_em_breve";
              }).length} />
            <StatCard label="Sites monitorados"
              value={data.sites.filter((s) => s.active).length} />
            <StatCard label="Sites com falha"
              value={data.sites.filter((s) => s.last_status === "falha").length} />
          </div>


          {tab === "dominios" && (
            <>
              <section className="card">
                <div className="card-head">
                  <h2>Domínios</h2>
                  <AddBox label="Adicionar domínio" title="Cadastrar domínio"
                    submitLabel="Cadastrar domínio" canSubmit={Boolean(domain.trim())}
                    error={fb.error}
                    onSubmit={async () => {
                      const ok = await act({
                        action: "create_domain", domain,
                        clientId: domainClient || undefined,
                        projectId: domainProject || undefined,
                        contractId: domainContract || undefined,
                        registrar, provider, ownerName,
                        responsiblePersonId: responsible || undefined,
                        expiresAt: expiresAt || undefined, autoRenew,
                        renewalAlertDays: Number(alertDays), dnsRecords,
                        portalVisible: domainPortal, status: "ativo",
                      }, "Domínio cadastrado com alerta de vencimento.");
                      if (ok) setDomain("");
                      return ok;
                    }}>
                <div className="form-grid">
                  <Field label="Domínio" hint="Ex.: empresa.com.br">
                    <TextInput value={domain} inputMode="url"
                      onChange={(e) => setDomain(e.target.value)} />
                  </Field>
                  <Field label="Cliente" hint="Dono do site">
                    <Select value={domainClient}
                      onChange={(e) => setDomainClient(e.target.value)}>
                      <option value="">Sem cliente</option>
                      {data.clients.map((c) => (
                        <option key={String(c.id)} value={String(c.id)}>
                          {String(c.company_name)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Projeto" hint="Vínculo opcional">
                    <Select value={domainProject}
                      onChange={(e) => setDomainProject(e.target.value)}>
                      <option value="">Sem projeto</option>
                      {data.projects
                        .filter((p) => !domainClient
                          || String(p.client_id ?? "") === domainClient)
                        .map((p) => (
                          <option key={String(p.id)} value={String(p.id)}>
                            {String(p.name)}
                          </option>
                        ))}
                    </Select>
                  </Field>
                  <Field label="Contrato" hint="Domínio incluso por 1 ano nos contratos vigentes">
                    <Select value={domainContract}
                      onChange={(e) => setDomainContract(e.target.value)}>
                      <option value="">Sem contrato</option>
                      {data.contracts
                        .filter((c) => !domainClient
                          || String(c.client_id ?? "") === domainClient)
                        .map((c) => (
                          <option key={String(c.id)} value={String(c.id)}>
                            {{ rascunho: "Rascunho", ativo: "Ativo", assinado: "Assinado", encerrado: "Encerrado", cancelado: "Cancelado" }[String(c.status)] ?? String(c.status)} · {formatDateBR(String(c.created_at ?? ""))}
                          </option>
                        ))}
                    </Select>
                  </Field>
                  <Field label="Registrador" hint="Ex.: Registro.br">
                    <TextInput value={registrar}
                      onChange={(e) => setRegistrar(e.target.value)} />
                  </Field>
                  <Field label="Provedor DNS/hospedagem" hint="Registro manual">
                    <TextInput value={provider}
                      onChange={(e) => setProvider(e.target.value)} />
                  </Field>
                  <Field label="Titular" hint="Como consta no registrador">
                    <TextInput value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)} />
                  </Field>
                  <Field label="Responsável" hint="Quem acompanha a renovação">
                    <Select value={responsible}
                      onChange={(e) => setResponsible(e.target.value)}>
                      <option value="">Sem responsável</option>
                      {data.people.map((p) => (
                        <option key={String(p.id)} value={String(p.id)}>
                          {String(p.full_name)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Vencimento (dd/mm/aaaa)" hint="Base do alerta de renovação">
                    <DateInputBR value={expiresAt} onValueChange={setExpiresAt} />
                  </Field>
                  <Field label="Alertar quantos dias antes" hint="Padrão 30 dias">
                    <TextInput type="number" min={0} max={365} value={alertDays}
                      onChange={(e) => setAlertDays(e.target.value)} />
                  </Field>
                </div>
                <Field label="DNS — registro manual"
                  hint="Um registro por linha. Isto anota; não altera DNS no provedor">
                  <Textarea value={dnsRecords}
                    placeholder={"A @ 203.0.113.10\nCNAME www empresa.com.br"}
                    onChange={(e) => setDnsRecords(e.target.value)} />
                </Field>
                <label className="check-inline">
                  <input type="checkbox" checked={autoRenew}
                    onChange={(e) => setAutoRenew(e.target.checked)} />
                  Renovação automática ativa no registrador
                </label>{" "}
                <label className="check-inline">
                  <input type="checkbox" checked={domainPortal}
                    onChange={(e) => setDomainPortal(e.target.checked)} />
                  Mostrar no Portal do Cliente
                </label>
                  </AddBox>
                </div>
              </section>

              <section className="card">
                <h2>Domínios cadastrados</h2>
                {data.domains.length === 0 ? (
                  <EmptyState title="Nenhum domínio ainda"
                    text="Cadastre o primeiro domínio para acompanhar o vencimento." />
                ) : (
                  <DataTable caption="Domínios"
                    columns={["Domínio", "Cliente", "Vencimento", "Alerta", "Portal", "Ações"]}>
                    {data.domains.map((row) => {
                      const expiry = row.expiry as Row | undefined;
                      const stateName = String(expiry?.state ?? "sem_data");
                      return (
                        <tr key={String(row.id)}>
                          <td><strong>{String(row.domain)}</strong>
                            <br /><small>{String(row.registrar ?? "registrador não informado")}
                              {row.auto_renew ? " · renovação automática" : ""}</small></td>
                          <td>{clientName(row.client_id)}</td>
                          <td>{row.expires_at
                            ? formatDateBR(String(row.expires_at)) : "Sem data"}</td>
                          <td><StatusBadge tone={stateName === "ok" ? "ok"
                            : stateName === "vencido" ? "danger" : "warn"}>
                            {EXPIRY_LABEL[stateName] ?? stateName}
                            {expiry?.daysLeft !== null && expiry?.daysLeft !== undefined
                              ? ` (${expiry.daysLeft} dia(s))` : ""}
                          </StatusBadge></td>
                          <td>{row.portal_visible ? "Liberado" : "Oculto"}</td>
                          <td><Button size="sm" variant="danger" loading={fb.busy}
                            onClick={() => {
                              if (confirmTwice("Remover este cadastro de domínio?")) {
                                void act({ action: "delete_domain", id: row.id },
                                  "Cadastro de domínio removido.");
                              }
                            }}>
                            Remover
                          </Button></td>
                        </tr>
                      );
                    })}
                  </DataTable>
                )}
                <p className="note">
                  DNS exibido é registro manual identificado. Alterar DNS de
                  verdade exige integração com o provedor e confirmação.
                </p>
              </section>
            </>
          )}

          {tab === "sites" && (
            <>
              <section className="card">
                <div className="card-head">
                  <h2>Sites monitorados</h2>
                  <AddBox label="Adicionar site" title="Cadastrar site monitorado"
                    submitLabel="Cadastrar site"
                    canSubmit={Boolean(siteName.trim() && siteUrl.trim())}
                    error={fb.error}
                    onSubmit={async () => {
                      const ok = await act({
                        action: "create_site", name: siteName, url: siteUrl,
                        clientId: siteClient || undefined,
                        projectId: siteProject || undefined,
                        domainId: siteDomain || undefined, platform,
                        hostingProvider: hosting, builderTemplate: template,
                        publicationStatus: publication,
                        portalVisible: sitePortal, active: true,
                      }, "Site cadastrado e ligado ao monitoramento.");
                      if (ok) { setSiteName(""); setSiteUrl(""); }
                      return ok;
                    }}>
                <div className="form-grid">
                  <Field label="Nome" hint="Ex.: Site institucional">
                    <TextInput value={siteName}
                      onChange={(e) => setSiteName(e.target.value)} />
                  </Field>
                  <Field label="URL https" hint="Endereço público monitorado">
                    <TextInput value={siteUrl} inputMode="url"
                      placeholder="https://empresa.com.br"
                      onChange={(e) => setSiteUrl(e.target.value)} />
                  </Field>
                  <Field label="Cliente" hint="Dono do site">
                    <Select value={siteClient}
                      onChange={(e) => setSiteClient(e.target.value)}>
                      <option value="">Sem cliente</option>
                      {data.clients.map((c) => (
                        <option key={String(c.id)} value={String(c.id)}>
                          {String(c.company_name)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Projeto" hint="Vínculo opcional">
                    <Select value={siteProject}
                      onChange={(e) => setSiteProject(e.target.value)}>
                      <option value="">Sem projeto</option>
                      {data.projects
                        .filter((p) => !siteClient
                          || String(p.client_id ?? "") === siteClient)
                        .map((p) => (
                          <option key={String(p.id)} value={String(p.id)}>
                            {String(p.name)}
                          </option>
                        ))}
                    </Select>
                  </Field>
                  <Field label="Domínio" hint="Liga vencimento e monitoramento">
                    <Select value={siteDomain}
                      onChange={(e) => setSiteDomain(e.target.value)}>
                      <option value="">Sem domínio</option>
                      {data.domains.map((d) => (
                        <option key={String(d.id)} value={String(d.id)}>
                          {String(d.domain)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Plataforma" hint="Ex.: Next.js, WordPress">
                    <TextInput value={platform}
                      onChange={(e) => setPlatform(e.target.value)} />
                  </Field>
                  <Field label="Hospedagem" hint="Ex.: Vercel">
                    <TextInput value={hosting}
                      onChange={(e) => setHosting(e.target.value)} />
                  </Field>
                  <Field label="Modelo/base" hint="Template usado, se houver">
                    <TextInput value={template}
                      onChange={(e) => setTemplate(e.target.value)} />
                  </Field>
                  <Field label="Publicação" hint="Estado real do site">
                    <Select value={publication}
                      onChange={(e) => setPublication(e.target.value)}>
                      <option value="rascunho">Rascunho</option>
                      <option value="preview">Preview</option>
                      <option value="publicado">Publicado</option>
                      <option value="pausado">Pausado</option>
                    </Select>
                  </Field>
                </div>
                <label className="check-inline">
                  <input type="checkbox" checked={sitePortal}
                    onChange={(e) => setSitePortal(e.target.checked)} />
                  Mostrar no Portal do Cliente
                </label>
                <p className="note">
                  Website Builder não é simulado: esta tela cadastra o site,
                  o estado de publicação e o monitoramento real.
                </p>
                  </AddBox>
                </div>
              </section>

              <section className="card">
                <h2>Sites</h2>
                {data.sites.length === 0 ? (
                  <EmptyState title="Nenhum site monitorado"
                    text="Cadastre um site para acompanhar disponibilidade e SSL." />
                ) : (
                  <DataTable caption="Sites monitorados"
                    columns={["Site", "Cliente", "Status", "SSL", "Última verificação", "Ações"]}>
                    {data.sites.map((site) => (
                      <tr key={String(site.id)}>
                        <td><strong>{String(site.name)}</strong>
                          <br /><small>{String(site.url)} · {{ rascunho: "Rascunho", preview: "Prévia", publicado: "Publicado", pausado: "Pausado" }[String(site.publication_status)] ?? String(site.publication_status)}</small></td>
                        <td>{clientName(site.client_id)}</td>
                        <td><StatusBadge tone={site.last_status === "ok" ? "ok"
                          : site.last_status === "falha" ? "danger" : "neutral"}>
                          {site.last_status === "ok" ? "No ar"
                            : site.last_status === "falha" ? "Falha" : "Não verificado"}
                          {site.last_http_status ? ` · HTTP ${site.last_http_status}` : ""}
                        </StatusBadge></td>
                        <td>{site.ssl_expires_at
                          ? formatDateBR(String(site.ssl_expires_at)) : "—"}</td>
                        <td>{site.last_checked_at
                          ? formatDateTimeBR(String(site.last_checked_at)) : "—"}</td>
                        <td><div className="actions">
                          <Button size="sm" loading={fb.busy}
                            onClick={() => void act(
                              { action: "check_now", id: site.id },
                              "Verificação real concluída e registrada no histórico.")}>
                            Verificar agora
                          </Button>
                          <Button size="sm" variant="danger" loading={fb.busy}
                            onClick={() => {
                              if (confirmTwice("Remover este site do monitoramento?")) {
                                void act({ action: "delete_site", id: site.id },
                                  "Site removido do monitoramento.");
                              }
                            }}>
                            Remover
                          </Button>
                        </div></td>
                      </tr>
                    ))}
                  </DataTable>
                )}
              </section>
            </>
          )}

          {tab === "historico" && (
            <section className="card">
              <h2>Histórico de verificações</h2>
              {data.checks.length === 0
                ? <p className="note">Nenhuma verificação registrada ainda.</p>
                : (
                  <DataTable caption="Histórico de monitoramento"
                    columns={["Quando", "Site", "Resultado", "HTTP", "Tempo", "SSL"]}>
                    {data.checks.map((check) => (
                      <tr key={String(check.id)}>
                        <td>{formatDateTimeBR(String(check.checked_at ?? ""))}</td>
                        <td>{siteNameById(check.monitored_site_id)}</td>
                        <td>{check.ok ? "No ar" : `Falha${check.error_message ? `: ${check.error_message}` : ""}`}</td>
                        <td>{String(check.http_status ?? "—")}</td>
                        <td>{check.response_ms ? `${check.response_ms} ms` : "—"}</td>
                        <td>{check.ssl_expires_at
                          ? formatDateBR(String(check.ssl_expires_at)) : "—"}</td>
                      </tr>
                    ))}
                  </DataTable>
                )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
