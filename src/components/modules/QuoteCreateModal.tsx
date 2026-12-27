"use client";
import Link from "next/link";
import { useCallback, useState } from "react";
import { formatCentsBRL } from "@/lib/domain/expansion";
import {
  emptyQuoteDraft, quoteDraftSubtotal, quoteDraftToBody,
  type QuoteDraft, type QuoteDraftItem, type QuoteService,
} from "@/lib/domain/quote-draft";
import {
  Button, DateInputBR, Field, Modal, Select, TextInput, Textarea,
} from "@/components/ui";

type Row = Record<string, unknown>;

function contractLabel(contract: Row): string {
  const created = contract.created_at
    ? new Date(String(contract.created_at)).toLocaleDateString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    }) : "sem data";
  const amount = Number(contract.total_amount);
  if (contract.total_amount === null || !Number.isFinite(amount)) {
    return `Contrato de ${created}`;
  }
  return `Contrato de ${created} · ${amount.toLocaleString("pt-BR", {
    style: "currency", currency: String(contract.currency ?? "BRL"),
  })}`;
}

/**
 * "Adicionar orçamento": monta a partir do catálogo e grava vinculado ao
 * cliente (e ao contrato, se houver). Fechar pelo X ou por fora guarda o
 * preenchido; só Cancelar e salvar limpam.
 */
export function QuoteCreateModal({
  open, onClose, clients, contracts, services, onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  clients: Row[];
  contracts: Row[];
  services: QuoteService[];
  /** Grava e atualiza a lista; lança erro com a mensagem para a pessoa. */
  onSubmit: (body: Row) => Promise<void>;
}) {
  const [draft, setDraft] = useState<QuoteDraft>(emptyQuoteDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Estável entre digitações: o Modal refoca a caixa quando onClose muda.
  const close = useCallback(() => {
    if (!saving) onClose();
  }, [saving, onClose]);

  const patch = (values: Partial<QuoteDraft>) =>
    setDraft((current) => ({ ...current, ...values }));
  const patchItem = (index: number, values: Partial<QuoteDraftItem>) =>
    setDraft((current) => ({
      ...current,
      items: current.items.map((item, i) => (
        i === index ? { ...item, ...values } : item)),
    }));

  const cancel = () => {
    setDraft(emptyQuoteDraft());
    setError(null);
    onClose();
  };
  const save = async () => {
    const result = quoteDraftToBody(draft, services);
    if (!result.ok) { setError(result.error); return; }
    setSaving(true);
    setError(null);
    try {
      await onSubmit(result.body);
      setDraft(emptyQuoteDraft());
      onClose();
    } catch (err) {
      setError(err instanceof Error
        ? err.message : "Não foi possível salvar o orçamento.");
    } finally {
      setSaving(false);
    }
  };

  const subtotal = quoteDraftSubtotal(draft.items, services);
  const clientContracts = contracts.filter(
    (contract) => String(contract.client_id) === draft.clientId);
  const ready = clients.length > 0 && services.length > 0;

  return (
    <Modal open={open} title="Adicionar orçamento" onClose={close} footer={(
      <>
        <Button variant="ghost" onClick={cancel} disabled={saving}>Cancelar</Button>
        <Button loading={saving} disabled={!ready} onClick={() => void save()}>
          Salvar orçamento
        </Button>
      </>
    )}>
      {error && <p className="alert alert-warn" role="alert">{error}</p>}
      {clients.length === 0 && (
        <p className="note">
          Nenhum cliente cadastrado ainda.{" "}
          <Link href="/clientes">Cadastre o cliente</Link> para criar o orçamento.
        </p>
      )}
      {services.length === 0 && (
        <p className="note">
          O catálogo está vazio. Cadastre um serviço com preço antes do orçamento.
        </p>
      )}
      {ready && (
        <>
          <Field label="Cliente">
            <Select value={draft.clientId} disabled={saving}
              onChange={(event) => patch({
                clientId: event.target.value, contractId: "",
              })}>
              <option value="">Selecione o cliente</option>
              {clients.map((client) => (
                <option key={String(client.id)} value={String(client.id)}>
                  {String(client.company_name ?? "Cliente sem nome")}
                </option>
              ))}
            </Select>
          </Field>
          {clientContracts.length > 0 && (
            <Field label="Contrato (opcional)">
              <Select value={draft.contractId} disabled={saving}
                onChange={(event) => patch({ contractId: event.target.value })}>
                <option value="">Sem contrato vinculado</option>
                {clientContracts.map((contract) => (
                  <option key={String(contract.id)} value={String(contract.id)}>
                    {contractLabel(contract)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {draft.items.map((item, index) => (
            <div key={index} role="group" aria-label={`Item ${index + 1}`}
              style={{
                display: "grid", columnGap: 12, alignItems: "start",
                gridTemplateColumns: "minmax(0,1fr) 92px",
              }}>
              <Field label="Serviço">
                <Select value={item.serviceId} disabled={saving}
                  onChange={(event) => patchItem(index, {
                    serviceId: event.target.value,
                  })}>
                  <option value="">Selecione o serviço</option>
                  {services.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.name} · {service.priceCents === null
                        ? "sem preço"
                        : `${formatCentsBRL(service.priceCents)}${service.recurring ? " por mês" : ""}`}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Qtd.">
                <TextInput inputMode="decimal" value={item.quantity}
                  disabled={saving}
                  onChange={(event) => patchItem(index, {
                    quantity: event.target.value,
                  })} />
              </Field>
              {draft.items.length > 1 && (
                <Button variant="ghost" size="sm" disabled={saving}
                  aria-label={`Remover item ${index + 1}`}
                  style={{ justifySelf: "start", marginBottom: 14 }}
                  onClick={() => patch({
                    items: draft.items.filter((_, i) => i !== index),
                  })}>
                  Remover
                </Button>
              )}
            </div>
          ))}
          <Button variant="secondary" size="sm" disabled={saving}
            style={{ marginBottom: 14 }}
            onClick={() => patch({
              items: [...draft.items, { serviceId: "", quantity: "1" }],
            })}>
            Adicionar serviço
          </Button>
          <div className="grid">
            <Field label="Desconto em % (opcional)">
              <TextInput inputMode="decimal" value={draft.discountPercent}
                disabled={saving}
                onChange={(event) => patch({ discountPercent: event.target.value })} />
            </Field>
            <Field label="Válido até (opcional)">
              <DateInputBR value={draft.validUntil} disabled={saving}
                onValueChange={(validUntil) => patch({ validUntil })} />
            </Field>
          </div>
          <Field label="Prazo de entrega (opcional)">
            <TextInput value={draft.deadline} disabled={saving}
              onChange={(event) => patch({ deadline: event.target.value })} />
          </Field>
          <Field label="Condições (opcional)">
            <Textarea value={draft.conditions} disabled={saving}
              onChange={(event) => patch({ conditions: event.target.value })} />
          </Field>
          <p role="status">
            Soma dos itens: <strong>{formatCentsBRL(subtotal.oneTimeCents)}</strong>
            {subtotal.recurringCents > 0 && (
              <> + <strong>{formatCentsBRL(subtotal.recurringCents)}</strong> por mês</>
            )}. O desconto entra ao salvar.
          </p>
        </>
      )}
    </Modal>
  );
}
