"use client";

import { useRef, useState } from "react";
import { maskWhatsappPhone } from "@/lib/domain/whatsapp-hub";

export interface SlotSessionInfo {
  slot: number; status: string; phone: string | null;
}

export function normalizeSlotOrder(raw: unknown): number[] {
  const base = Array.from({ length: 10 }, (_, i) => i + 1);
  if (!Array.isArray(raw)) return base;
  const seen = new Set<number>();
  const out: number[] = [];
  for (const v of raw) {
    const n = Number(v);
    if (n >= 1 && n <= 10 && !seen.has(n)) { seen.add(n); out.push(n); }
  }
  for (const n of base) if (!seen.has(n)) out.push(n);
  return out;
}

/** Faixa lateral das telinhas 1-10: ícone WhatsApp real, estado claro,
 * "+ Painel" para conectar nova e arrastar para ordenar (ex.: 4 no
 * lugar do 1). Ordem é só visual: sessões/conversas não se misturam. */
export function WhatsappSlotStrip({ order, slot, sessions, onSelect,
  onOrder, module = false, receivedBySlot, hideNumbers = false }: {
  order: number[];
  slot: number;
  sessions: SlotSessionInfo[];
  onSelect: (slot: number) => void;
  onOrder: (order: number[]) => void;
  module?: boolean;
  /** Recebidas registradas por telinha (contagem real). */
  receivedBySlot?: Record<number, number>;
  /** Olhinho: esconde o número no título da telinha. */
  hideNumbers?: boolean;
}) {
  const [dragSlot, setDragSlot] = useState<number | null>(null);
  const [overSlot, setOverSlot] = useState<number | null>(null);
  const dragRef = useRef<{ slot: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  const freeSlot = order.find((n) =>
    sessions.find((x) => x.slot === n)?.status !== "conectado");

  function reorder(from: number, to: number) {
    if (from === to) return;
    const next = order.filter((n) => n !== from);
    next.splice(next.indexOf(to), 0, from);
    onOrder(next);
  }

  return (
    <nav className={`wa-slot-strip${module ? " wa-slot-strip-module" : ""}`}
      aria-label="Telinhas do WhatsApp, arraste para ordenar">
      <span className="wa-slot-strip-label">Painéis</span>
      {order.map((n) => {
        const sess = sessions.find((x) => x.slot === n);
        const on = sess?.status === "conectado";
        return (
          <button key={n} type="button" draggable
            className={`wa-slot-btn${n === slot ? " wa-slot-btn-active" : ""}`
              + `${on ? " wa-slot-btn-on" : " wa-slot-btn-off"}`
              + `${dragSlot === n ? " wa-slot-btn-dragging" : ""}`
              + `${overSlot === n && dragSlot !== n ? " wa-slot-btn-over" : ""}`}
            aria-pressed={n === slot}
            aria-label={`Painel ${n}${on ? ", conectado" : ", conectar"}. Arraste para ordenar.`}
            title={(on ? `WhatsApp ${n} conectado${sess?.phone ? ` · ${hideNumbers ? maskWhatsappPhone(sess.phone) : sess.phone}` : ""}`
              : `Conectar WhatsApp ${n}`)
              + ` · ${receivedBySlot?.[n] ?? 0} recebida(s) registrada(s) — arraste para ordenar`}
            onDragStart={(e) => { setDragSlot(n);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", String(n)); }}
            onDragOver={(e) => { e.preventDefault(); setOverSlot(n); }}
            onDragLeave={() => setOverSlot((v) => v === n ? null : v)}
            onDrop={(e) => { e.preventDefault();
              const from = Number(e.dataTransfer.getData("text/plain"));
              if (from) reorder(from, n);
              setDragSlot(null); setOverSlot(null); }}
            onDragEnd={() => { setDragSlot(null); setOverSlot(null); }}
            onPointerDown={(e) => {
              dragRef.current = { slot: n, moved: false };
              (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = dragRef.current;
              if (!d || d.slot !== n || e.pointerType === "mouse") return;
              const el = document.elementFromPoint(e.clientX, e.clientY)
                ?.closest<HTMLElement>("[data-wa-slot]");
              const target = Number(el?.dataset.waSlot);
              if (target && target !== n) {
                d.moved = true; suppressClick.current = true;
                reorder(n, target);
              }
            }}
            onPointerUp={() => { dragRef.current = null; }}
            data-wa-slot={n}
            onClick={() => {
              if (suppressClick.current) { suppressClick.current = false; return; }
              onSelect(n);
            }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/whatsapp-icon.png?v=4" alt="" width={26} height={26}
              draggable={false} />
            <span className="wa-slot-num">{n}</span>
            {on
              ? <i className="wa-slot-dot" aria-hidden="true" />
              : <span className="wa-slot-plus" aria-hidden="true">+</span>}
          </button>
        );
      })}
      <button type="button" className="wa-slot-add"
        disabled={!freeSlot}
        title={freeSlot ? `Conectar novo painel ${freeSlot}` : "Todos os 10 painéis conectados"}
        onClick={() => freeSlot && onSelect(freeSlot)}>
        + Painel
      </button>
    </nav>
  );
}
