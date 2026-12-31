"use client";
import { displayLabel, friendlyError } from "@/lib/domain/display-text";
import { useMemo, useRef, useState } from "react";
import { Button, Modal } from "@/components/ui";
import { confirmar } from "@/components/ui/confirm";
import { summarizeStock } from "@/lib/domain/modules";
import {
  createModulesData, type MovementRow, type ProductRow, type UnitRow,
} from "@/lib/data/modules";
import { Accordion, AddBox, ModuleState, useModuleLoad } from "./shared";

interface InventoryData {
  products: ProductRow[]; units: UnitRow[]; movements: MovementRow[];
}

const KIND_LABELS: Record<string, string> = {
  entrada: "Entrada", reserva: "Reserva", venda: "Venda",
  instalacao: "Instalação", devolucao: "Devolução", perda: "Perda", ajuste: "Ajuste",
};
const UNIT_STATUS: Record<string, string> = {
  em_estoque: "Em estoque", reservado: "Reservado", vendido: "Vendido",
  instalado: "Instalado", devolvido: "Devolvido", perdido: "Perdido", ajustado: "Ajustado",
};

export function InventoryModule() {
  const db = useMemo(() => createModulesData(), []);
  const state = useModuleLoad<InventoryData>(async () => {
    const [products, units, movements] = await Promise.all([
      db.listProducts(), db.listUnits(), db.listMovements(),
    ]);
    return {
      data: { products: products.data, units: units.data, movements: movements.data },
      configured: products.configured, error: products.error ?? movements.error,
    };
  }, { products: [], units: [], movements: [] });

  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [newName, setNewName] = useState("");
  const [newSku, setNewSku] = useState("");
  const [newMinStock, setNewMinStock] = useState(5);
  const [unitSerial, setUnitSerial] = useState("");
  const [unitBatch, setUnitBatch] = useState("");
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [entryFor, setEntryFor] = useState<ProductRow | null>(null);
  const [draft, setDraft] = useState({ name: "", sku: "", minStock: 0 });
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Uma chave por intenção de movimento: clique duplo não baixa duas vezes.
  const movementKey = useRef<string>(crypto.randomUUID());

  // Produto excluído sai da tela; o histórico dele continua nos movimentos.
  const products = state.data.products.filter((p) => p.status !== "archived");
  const product = products.find((p) => p.id === productId) ?? products[0];
  const summary = product
    ? summarizeStock(product, state.data.movements, state.data.units)
    : null;
  const productUnits = product
    ? state.data.units.filter((u) => u.product_id === product.id)
    : [];

  async function createProduct() {
    if (!newName.trim()) { setError("Informe o nome do produto."); return false; }
    setBusy(true); setError(null);
    const result = await db.createProduct({
      name: newName.trim(), sku: newSku || undefined, kind: "nfc",
      minStock: newMinStock,
    });
    setBusy(false);
    if (result.error || !result.data) { setError(result.error ?? "Falha ao criar produto."); return false; }
    setMessage(`Produto ${result.data.name} criado.`);
    setNewName(""); setNewSku("");
    setProductId(result.data.id);
    state.reload();
    return true;
  }

  function openEdit(target: ProductRow) {
    setError(null); setMessage(null);
    setDraft({ name: target.name, sku: target.sku ?? "", minStock: target.min_stock });
    setEditing(target);
  }

  async function saveEdit() {
    if (!editing) return;
    if (!draft.name.trim()) { setError("Informe o nome do produto."); return; }
    setBusy(true); setError(null);
    const result = await db.updateProduct(editing.id, {
      name: draft.name.trim(), sku: draft.sku.trim() || null,
      min_stock: Math.max(0, Math.trunc(draft.minStock) || 0),
    });
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setEditing(null);
    setMessage(`${draft.name.trim()} atualizado.`);
    state.reload();
  }

  async function removeProduct(target: ProductRow) {
    const stock = summarizeStock(target, state.data.movements, state.data.units);
    const left = stock.balance > 0
      ? ` Ainda há ${stock.balance} em saldo.` : "";
    if (!await confirmar(
      `Excluir ${target.name} do estoque?${left} Os movimentos já feitos continuam no histórico.`)) return;
    setBusy(true); setError(null); setMessage(null);
    const result = await db.updateProduct(target.id, { status: "archived" });
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setMessage(`${target.name} excluído do estoque.`);
    state.reload();
  }

  async function addMovement() {
    const target = entryFor ?? product;
    if (!target) { setError("Cadastre um produto antes de adicionar entrada."); return false; }
    if (!(quantity > 0)) { setError("Informe uma quantidade maior que zero."); return false; }
    setBusy(true); setError(null); setMessage(null);
    const result = await db.createMovement({
      product: target, movementType: "entrada", quantity, note: note || undefined,
      idempotencyKey: `movement:${movementKey.current}`,
    });
    setBusy(false);
    if (result.error) { setError(result.error); return false; }
    movementKey.current = crypto.randomUUID();
    setMessage(`Entrada de ${quantity} gravada em ${target.name}.`);
    setEntryFor(null);
    setNote("");
    state.reload();
    return true;
  }

  async function addUnit() {
    if (!product) return false;
    setBusy(true); setError(null);
    const result = await db.createUnit({
      productId: product.id, serial: unitSerial || undefined,
      batch: unitBatch || undefined,
    });
    setBusy(false);
    if (result.error) { setError(result.error); return false; }
    setMessage("Unidade cadastrada em estoque.");
    setUnitSerial("");
    state.reload();
    return true;
  }

  async function transition(unit: UnitRow, toStatus: string) {
    setBusy(true);
    const result = await db.transitionUnit(unit, toStatus);
    setBusy(false);
    if (result.error) setError(result.error);
    else { setMessage(`Unidade: ${UNIT_STATUS[toStatus] ?? displayLabel(toStatus)}.`); state.reload(); }
  }

  return (
    <div className="page">
      <header className="page-head page-head-row">
        <h1>Estoque</h1>
        {state.configured && !state.error && (<div className="actions">
          <AddBox label="Adicionar produto" submitLabel="Salvar produto"
            onSubmit={createProduct} error={error}
            onToggle={() => { setError(null); setMessage(null); }}>
            <div className="form-grid">
              <label className="field">Nome
                <input value={newName} onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex.: Placa NFC Google" /></label>
              <label className="field">SKU
                <input value={newSku} onChange={(e) => setNewSku(e.target.value)} /></label>
              <label className="field">Estoque mínimo (alerta)
                <input type="number" min={0} value={newMinStock}
                  onChange={(e) => setNewMinStock(Number(e.target.value))} /></label>
            </div>
          </AddBox>
        </div>)}
      </header>

      <Modal open={entryFor !== null} title={`Adicionar entrada${entryFor ? ` — ${entryFor.name}` : ""}`}
        busy={busy} error={entryFor && error ? friendlyError(error) : null}
        onClose={() => { setEntryFor(null); setError(null); }}
        footer={(<>
          <Button variant="ghost" disabled={busy} onClick={() => { setEntryFor(null); setError(null); }}>Cancelar</Button>
          <Button loading={busy} onClick={() => void addMovement()}>Salvar entrada</Button>
        </>)}>
        <div className="form-grid">
          <label className="field">Quantidade que chegou
            <input type="number" min={1} value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))} /></label>
          <label className="field">Observação (opcional)
            <input value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="Ex.: compra do fornecedor" /></label>
        </div>
        {entryFor && <p className="note">Saldo atual: {summarizeStock(entryFor, state.data.movements, state.data.units).balance}. Depois da entrada: {summarizeStock(entryFor, state.data.movements, state.data.units).balance + Math.max(0, quantity || 0)}.</p>}
      </Modal>

      <Modal open={editing !== null} title="Editar produto" busy={busy}
        error={editing && error ? friendlyError(error) : null}
        onClose={() => { setEditing(null); setError(null); }}
        footer={(
          <>
            <Button variant="ghost" disabled={busy}
              onClick={() => { setEditing(null); setError(null); }}>Cancelar</Button>
            <Button loading={busy} onClick={() => void saveEdit()}>Salvar produto</Button>
          </>
        )}>
        <div className="form-grid">
          <label className="field">Nome
            <input value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <label className="field">SKU
            <input value={draft.sku}
              onChange={(e) => setDraft({ ...draft, sku: e.target.value })} /></label>
          <label className="field">Estoque mínimo (alerta)
            <input type="number" min={0} value={draft.minStock}
              onChange={(e) => setDraft({ ...draft, minStock: Number(e.target.value) })} /></label>
        </div>
      </Modal>

      <ModuleState {...state} />
      {error && !editing && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
          {products.length === 0 ? (
            <section className="empty-state">
              <div className="empty-line" aria-hidden="true" />
              <h2>Nenhum produto em estoque ainda</h2>
              <p>Adicione um produto para registrar a primeira entrada.</p>
            </section>
          ) : (
            <>
              <section className="grid" aria-label="Saldo por produto">
                {products.map((p) => {
                  const s = summarizeStock(p, state.data.movements, state.data.units);
                  return (
                    <article key={p.id} className="card">
                      <p className="metric-label">{p.name}{p.sku ? ` · ${p.sku}` : ""}</p>
                      <p className="metric-value">{s.available} disponível</p>
                      <small>
                        saldo físico {s.balance} · reservado {s.reserved}
                        {" · "}unidades cadastradas em estoque {s.unitsInStock}
                      </small>
                      {s.shortfall > 0
                        ? <span className="badge badge-danger">
                            Saldo negativo: faltam {s.shortfall} para repor
                          </span>
                        : s.lowStock && <span className="badge badge-warn">Estoque baixo</span>}
                      <div className="actions-inline">
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy}
                          aria-label={`Adicionar entrada em ${p.name}`}
                          onClick={() => { setError(null); setMessage(null); setQuantity(1); setNote(""); setEntryFor(p); }}>Adicionar entrada</button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                          aria-label={`Editar ${p.name}`}
                          onClick={() => openEdit(p)}>Editar</button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                          aria-label={`Excluir ${p.name}`}
                          onClick={() => void removeProduct(p)}>Excluir</button>
                      </div>
                    </article>
                  );
                })}
              </section>

              <Accordion title={`Unidades cadastradas uma a uma — ${product?.name ?? ""} (${productUnits.length})`}>
              <p className="note">Opcional: cadastre cada placa pelo número de série/QR para saber exatamente qual foi vendida ou instalada. O saldo de quantidade não depende disso — ele vem das entradas e das vendas.</p>
              <AddBox label="Adicionar unidade" submitLabel="Salvar unidade"
                onSubmit={addUnit} error={error}
                onToggle={() => { setError(null); setMessage(null); }}
                variant="secondary">
                <div className="form-grid">
                  <label className="field">Série/QR da placa
                    <input value={unitSerial} onChange={(e) => setUnitSerial(e.target.value)} /></label>
                  <label className="field">Lote
                    <input value={unitBatch} onChange={(e) => setUnitBatch(e.target.value)} /></label>
                </div>
              </AddBox>
                {productUnits.length > 0 && (
                  <ul className="rows">
                    {productUnits.map((unit) => (
                      <li key={unit.id} className="row">
                        <span>
                          <strong>{unit.serial ?? unit.uid ?? "sem série"}</strong>
                          <small>
                            {unit.batch ? ` · lote ${unit.batch}` : ""}
                            {" · "}{UNIT_STATUS[unit.status] ?? displayLabel(unit.status)}
                          </small>
                        </span>
                        <span className="actions">
                          {unit.status === "em_estoque" && (
                            <>
                              <button type="button" className="btn btn-ghost" disabled={busy}
                                onClick={() => void transition(unit, "reservado")}>Reservar</button>
                              <button type="button" className="btn btn-ghost" disabled={busy}
                                onClick={() => void transition(unit, "vendido")}>Vendido</button>
                            </>
                          )}
                          {(unit.status === "reservado" || unit.status === "vendido") && (
                            <button type="button" className="btn btn-ghost" disabled={busy}
                              onClick={() => void transition(unit, "instalado")}>Instalado</button>
                          )}
                          {unit.status === "instalado" && (
                            <button type="button" className="btn btn-ghost" disabled={busy}
                              onClick={() => void transition(unit, "devolvido")}>Devolvido</button>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Accordion>

              <Accordion title="Movimentos recentes">
                {state.data.movements.length === 0
                  ? <p className="note">Nenhum movimento real ainda.</p>
                  : (
                    <ul className="rows">
                      {state.data.movements.slice(0, 50).map((m) => (
                        <li key={m.id} className="row">
                          <span>
                            {KIND_LABELS[m.movement_type] ?? displayLabel(m.movement_type)} · {m.quantity}
                            {" · "}{state.data.products.find((p) => p.id === m.product_id)?.name ?? "produto"}
                            <small>
                              {" · "}{new Date(m.created_at).toLocaleString("pt-BR")}
                              {m.note ? ` · ${m.note}` : ""}
                            </small>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
              </Accordion>
            </>
          )}
        </>
      )}
    </div>
  );
}
