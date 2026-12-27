"use client";
import { displayLabel } from "@/lib/domain/display-text";
import { useMemo, useState } from "react";
import {
  Button, DataTable, EmptyState, Field, PageHeader, Select, StatCard,
  StatusBadge, Tabs, TextInput, Textarea,
} from "@/components/ui";
import {
  Feedback, LoadState, apiPost, copyText, useApiData, useFeedback,
} from "./productsShared";
import { qrSvg } from "@/lib/domain/qr-code";
import { formatDateTimeBR, normalizeDynamicCode } from "@/lib/domain/products";

/** NFC/QR dinâmico: destino editável sem trocar o código físico. */

type Row = Record<string, unknown>;
interface NfcData {
  baseUrl: string; links: Row[]; history: Row[]; daily: Row[];
  clients: Row[]; merchants: Row[]; units: Row[]; products: Row[];
}
const EMPTY: NfcData = {
  baseUrl: "", links: [], history: [], daily: [], clients: [],
  merchants: [], units: [], products: [],
};
const STATUS_LABEL: Record<string, string> = {
  active: "Ativo", paused: "Pausado", archived: "Arquivado",
};
const KIND_LABEL: Record<string, string> = {
  nfc: "NFC", qr: "QR Code", ambos: "NFC + QR",
};

export function NfcQrModule() {
  const state = useApiData<NfcData>("/api/nfc-qr", EMPTY);
  const fb = useFeedback();
  const [tab, setTab] = useState<"placas" | "historico">("placas");
  const [selectedId, setSelectedId] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState("ambos");
  const [label, setLabel] = useState("");
  const [destination, setDestination] = useState("");
  const [clientId, setClientId] = useState("");
  const [merchantId, setMerchantId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [delivered, setDelivered] = useState(false);
  const [notes, setNotes] = useState("");
  const [editDestination, setEditDestination] = useState("");
  const [editLabel, setEditLabel] = useState("");

  const data = state.data;
  const clientName = useMemo(() => {
    const map = new Map(data.clients.map((c) => [String(c.id), String(c.company_name)]));
    return (id: unknown) => id ? map.get(String(id)) ?? "Cliente" : "Sem cliente";
  }, [data.clients]);
  const merchantName = useMemo(() => {
    const map = new Map(data.merchants.map((m) => [String(m.id), String(m.display_name)]));
    return (id: unknown) => id ? map.get(String(id)) ?? "Comércio" : "";
  }, [data.merchants]);
  const productName = useMemo(() => {
    const map = new Map(data.products.map((p) => [String(p.id), String(p.name)]));
    return (id: unknown) => map.get(String(id)) ?? "Produto";
  }, [data.products]);
  const selected = data.links.find((link) => String(link.id) === selectedId);
  const shortUrl = (link: Row) => `${data.baseUrl}/r/${link.code}`;
  const previewCode = normalizeDynamicCode(code || "exemplo-placa");
  const previewUrl = `${data.baseUrl || "https://invertex-solutions-os.vercel.app"}/r/${previewCode}`;

  async function create() {
    await fb.run(async () => {
      const result = await apiPost("/api/nfc-qr", {
        action: "create", code, kind, label, destinationUrl: destination,
        clientId: clientId || undefined, merchantId: merchantId || undefined,
        inventoryUnitId: unitId || undefined, delivered, notes,
      });
      const link = result.link as Row;
      setSelectedId(String(link.id));
      setCode(""); setLabel(""); setDestination(""); setUnitId("");
      await state.reload();
      return unitId
        ? "Placa/QR criado e unidade baixada do estoque uma única vez."
        : "Placa/QR criado. Grave/imprima a URL curta, não o destino final.";
    });
  }

  async function update(body: Record<string, unknown>, success: string) {
    await fb.run(async () => {
      await apiPost("/api/nfc-qr", { action: "update", ...body });
      await state.reload();
      return success;
    });
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Produtos" title="NFC e QR Dinâmico"
        help="Destino muda sem trocar a placa nem o QR físico." />
      <LoadState {...state} text="Carregando placas e QR Codes…" />
      <Feedback fb={fb} />
      {!state.loading && !state.error && (
        <>
          <div className="grid stats-grid">
            <StatCard label="Ativos"
              value={data.links.filter((l) => l.status === "active").length} />
            <StatCard label="Pausados"
              value={data.links.filter((l) => l.status === "paused").length} />
            <StatCard label="Acessos registrados"
              value={data.links.reduce(
                (sum, l) => sum + Number(l.access_count ?? 0), 0)} />
          </div>
          <Tabs label="NFC e QR" value={tab} onChange={setTab} tabs={[
            { id: "placas", label: "Placas e QR", count: data.links.length },
            { id: "historico", label: "Histórico" },
          ]} />

          {tab === "placas" && (
            <>
              <section className="card">
                <h2>Nova placa / QR</h2>
                <div className="form-grid">
                  <Field label="Código curto" hint="Letras minúsculas, números e hífen">
                    <TextInput value={code} placeholder="padaria-centro"
                      onChange={(e) => setCode(e.target.value)} />
                  </Field>
                  <Field label="Tipo" hint="O que será entregue ao cliente">
                    <Select value={kind} onChange={(e) => setKind(e.target.value)}>
                      <option value="ambos">NFC + QR</option>
                      <option value="nfc">Somente NFC</option>
                      <option value="qr">Somente QR Code</option>
                    </Select>
                  </Field>
                  <Field label="Nome" hint="Ex.: Placa do balcão">
                    <TextInput value={label} onChange={(e) => setLabel(e.target.value)} />
                  </Field>
                  <Field label="Destino atual (https)" hint="Pode trocar depois sem trocar a placa">
                    <TextInput value={destination} inputMode="url"
                      placeholder="https://…"
                      onChange={(e) => setDestination(e.target.value)} />
                  </Field>
                  <Field label="Cliente" hint="Dono da placa">
                    <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                      <option value="">Sem cliente</option>
                      {data.clients.map((c) => (
                        <option key={String(c.id)} value={String(c.id)}>
                          {String(c.company_name)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Comércio Fideliza" hint="Vínculo opcional">
                    <Select value={merchantId}
                      onChange={(e) => setMerchantId(e.target.value)}>
                      <option value="">Sem comércio</option>
                      {data.merchants.map((m) => (
                        <option key={String(m.id)} value={String(m.id)}>
                          {String(m.display_name)}{m.is_test ? " (teste)" : ""}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Unidade do estoque" hint="Vincular dá baixa uma única vez">
                    <Select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                      <option value="">Sem baixa de estoque</option>
                      {data.units.map((u) => (
                        <option key={String(u.id)} value={String(u.id)}>
                          {productName(u.product_id)} · {String(u.serial ?? u.qr_code ?? u.uid ?? u.id)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Field label="Notas" hint="Local de instalação, responsável…">
                  <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
                </Field>
                <label className="check-inline">
                  <input type="checkbox" checked={delivered}
                    onChange={(e) => setDelivered(e.target.checked)} />
                  Já entregue/instalado
                </label>
                <div className="copy-row">
                  <code>{previewUrl}</code>
                  <span className="note">Grave esta URL na placa NFC ou imprima o QR dela.</span>
                </div>
                <div className="actions">
                  <Button loading={fb.busy}
                    disabled={!code.trim() || !label.trim() || !destination.trim()}
                    onClick={() => void create()}>
                    Criar placa/QR
                  </Button>
                </div>
                <p className="note">
                  Limite real: NFC passivo já gravado com a URL final antiga
                  não muda daqui; ele precisa ter sido gravado com a URL curta.
                </p>
              </section>

              <section className="card">
                <h2>Cadastrados</h2>
                {data.links.length === 0 ? (
                  <EmptyState title="Nenhuma placa/QR ainda"
                    text="Crie o primeiro código curto acima." />
                ) : (
                  <DataTable caption="Placas e QR Codes dinâmicos"
                    columns={["Nome", "Código", "Destino", "Acessos", "Status", "Ações"]}>
                    {data.links.map((link) => (
                      <tr key={String(link.id)}>
                        <td><strong>{String(link.label)}</strong>
                          <br /><small>{KIND_LABEL[String(link.kind)]} · {clientName(link.client_id)}
                            {link.merchant_id ? ` · ${merchantName(link.merchant_id)}` : ""}</small></td>
                        <td><code>/r/{String(link.code)}</code></td>
                        <td><small>{String(link.destination_url)}</small></td>
                        <td>{String(link.access_count ?? 0)}
                          <br /><small>{link.last_access_at
                            ? formatDateTimeBR(String(link.last_access_at)) : "sem acesso"}</small></td>
                        <td><StatusBadge tone={link.status === "active" ? "ok"
                          : link.status === "paused" ? "warn" : "neutral"}>
                          {STATUS_LABEL[String(link.status)] ?? String(link.status)}
                        </StatusBadge></td>
                        <td><div className="actions">
                          <Button size="sm" variant="secondary"
                            onClick={() => {
                              setSelectedId(String(link.id));
                              setEditDestination(String(link.destination_url));
                              setEditLabel(String(link.label));
                            }}>
                            Detalhes
                          </Button>
                          <Button size="sm" variant="ghost"
                            onClick={() => void copyText(shortUrl(link))
                              .then(() => fb.setMessage("URL curta copiada."))}>
                            Copiar URL
                          </Button>
                        </div></td>
                      </tr>
                    ))}
                  </DataTable>
                )}
              </section>

              {selected && (
                <section className="card">
                  <h2>{String(selected.label)}</h2>
                  <div className="form-grid">
                    <div>
                      <div className="qr-preview"
                        dangerouslySetInnerHTML={{
                          __html: qrSvg(shortUrl(selected), `QR ${selected.code}`),
                        }} />
                      <div className="copy-row"><code>{shortUrl(selected)}</code></div>
                      <div className="actions">
                        <Button variant="secondary"
                          onClick={() => void copyText(shortUrl(selected))
                            .then(() => fb.setMessage("URL curta copiada."))}>
                          Copiar URL curta
                        </Button>
                        <a className="btn btn-ghost" href={shortUrl(selected)}
                          target="_blank" rel="noreferrer">
                          Testar redirecionamento
                        </a>
                      </div>
                      <p className="note">
                        Testar conta um acesso real no contador agregado.
                      </p>
                    </div>
                    <div>
                      <Field label="Nome" hint="Identificação interna">
                        <TextInput value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)} />
                      </Field>
                      <Field label="Destino (https)" hint="Trocar aqui não troca placa nem QR">
                        <TextInput value={editDestination} inputMode="url"
                          onChange={(e) => setEditDestination(e.target.value)} />
                      </Field>
                      <div className="actions">
                        <Button loading={fb.busy}
                          onClick={() => void update({
                            id: selected.id, label: editLabel,
                            destinationUrl: editDestination,
                          }, "Destino atualizado. O código físico continua o mesmo.")}>
                          Salvar destino
                        </Button>
                        {selected.status === "active" && (
                          <Button variant="secondary" loading={fb.busy}
                            onClick={() => void update({
                              id: selected.id, status: "paused",
                            }, "Placa/QR pausado: página pública mostra aviso seguro.")}>
                            Pausar
                          </Button>
                        )}
                        {selected.status !== "active" && (
                          <Button variant="secondary" loading={fb.busy}
                            onClick={() => void update({
                              id: selected.id, status: "active",
                            }, "Placa/QR reativado.")}>
                            Reativar
                          </Button>
                        )}
                        {selected.status !== "archived" && (
                          <Button variant="danger" loading={fb.busy}
                            onClick={() => {
                              if (window.confirm(
                                "Arquivar esta placa/QR? O estoque não volta automaticamente.")) {
                                void update({
                                  id: selected.id, status: "archived",
                                }, "Placa/QR arquivado. Estoque não foi devolvido.");
                              }
                            }}>
                            Arquivar
                          </Button>
                        )}
                      </div>
                      <h3>Acessos por dia</h3>
                      {data.daily.filter(
                        (d) => String(d.dynamic_link_id) === String(selected.id),
                      ).length === 0
                        ? <p className="note">Nenhum acesso registrado ainda.</p>
                        : (
                          <ul className="rows">
                            {data.daily
                              .filter((d) => String(d.dynamic_link_id) === String(selected.id))
                              .slice(0, 14)
                              .map((day) => (
                                <li className="row" key={String(day.access_day)}>
                                  <span>{String(day.access_day)}</span>
                                  <strong>{String(day.access_count)} acesso(s)</strong>
                                </li>
                              ))}
                          </ul>
                        )}
                    </div>
                  </div>
                </section>
              )}
            </>
          )}

          {tab === "historico" && (
            <section className="card">
              <h2>Histórico de destino e status</h2>
              {data.history.length === 0
                ? <p className="note">Nenhuma alteração registrada.</p>
                : (
                  <DataTable caption="Histórico NFC/QR"
                    columns={["Quando", "Placa/QR", "Ação", "Detalhe"]}>
                    {data.history.map((item) => {
                      const link = data.links.find(
                        (l) => String(l.id) === String(item.dynamic_link_id));
                      return (
                        <tr key={String(item.id)}>
                          <td>{formatDateTimeBR(String(item.created_at ?? ""))}</td>
                          <td>{String(link?.label ?? "Placa/QR")}</td>
                          <td>{displayLabel(item.action)}</td>
                          <td><small>
                            {item.previous_destination
                              ? `${item.previous_destination} → ${item.new_destination}`
                              : item.previous_status
                                ? `${displayLabel(item.previous_status)} → ${displayLabel(item.new_status)}`
                                : String(item.new_destination ?? "—")}
                          </small></td>
                        </tr>
                      );
                    })}
                  </DataTable>
                )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
