"use client";
import { useState } from "react";
import { availableStock, isLowStock, stockBalance, validateMovement, type Movement, type MovementKind } from "@/lib/domain/inventory";
import { LocalModeBanner } from "./shared";

const SKU = "NFC-EXEMPLO";
const KIND_LABELS: Record<MovementKind, string> = {
  entrada: "Entrada", reserva: "Reserva", venda: "Venda", instalacao: "Instalação",
  devolucao: "Devolução", perda: "Perda", ajuste: "Ajuste",
};

export function InventoryModule() {
  const [movements, setMovements] = useState<Movement[]>([
    { id: "demo-m1", productSku: SKU, kind: "entrada", quantity: 10, createdAt: new Date().toISOString(), note: "Lote fictício de demonstração" },
  ]);
  const [kind, setKind] = useState<MovementKind>("reserva");
  const [quantity, setQuantity] = useState(1);
  const [minStock, setMinStock] = useState(5);
  const [error, setError] = useState<string | null>(null);

  function addMovement() {
    const movement: Movement = {
      id: `local-${Date.now()}`, productSku: SKU, kind, quantity,
      createdAt: new Date().toISOString(),
    };
    const valid = validateMovement(movements, movement);
    if (!valid.ok) { setError(valid.error); return; }
    setError(null);
    setMovements((current) => [...current, movement]);
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Placas NFC e produtos físicos</p>
        <h1>Estoque</h1>
        <p className="lead">Entrada, reserva, venda, instalação, devolução, perda e ajuste — sem baixa dupla.</p>
      </header>
      <LocalModeBanner />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      <section className="grid" aria-label="Saldo de demonstração">
        <article className="card"><p className="metric-label">Saldo físico (fictício)</p>
          <p className="metric-value">{stockBalance(movements, SKU)}</p></article>
        <article className="card"><p className="metric-label">Disponível</p>
          <p className="metric-value">{availableStock(movements, SKU)}</p>
          {isLowStock(movements, SKU, minStock) && <span className="badge badge-warn">Estoque baixo</span>}</article>
      </section>
      <section className="card">
        <h2>Novo movimento</h2>
        <div className="form-grid">
          <label className="field">Tipo
            <select value={kind} onChange={(e) => setKind(e.target.value as MovementKind)}>
              {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
          <label className="field">Quantidade
            <input type="number" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} /></label>
          <label className="field">Estoque mínimo (alerta)
            <input type="number" min={0} value={minStock} onChange={(e) => setMinStock(Number(e.target.value))} /></label>
        </div>
        <button type="button" className="btn btn-secondary" onClick={addMovement}>Registrar movimento local</button>
        <p className="note">Placa pode ser controlada por lote e, quando necessário, por série/QR/UID vinculada a cliente, contrato e projeto. Custo da placa entra na margem do projeto.</p>
      </section>
      <section className="card">
        <h2>Movimentos</h2>
        <ul className="rows">
          {movements.map((m) => (
            <li key={m.id} className="row"><span>{KIND_LABELS[m.kind]} · {m.quantity}
              <small> · {new Date(m.createdAt).toLocaleString("pt-BR")}{m.note ? ` · ${m.note}` : ""}</small></span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
