"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgentStatus, Order, Routine, SessionStatus, WaitingItem, WorkEvent,
} from "@/lib/domain/director";
import { friendlyError } from "@/lib/domain/display-text";

export interface RoleInfo {
  id: string; name: string; sector: string; does: string;
  output: string; never: string; href: string;
}
export interface DeskView {
  partner?: string; orders: Order[]; routines: Routine[]; events: WorkEvent[];
  seenAt: string; agents: AgentStatus[]; sessions: SessionStatus[]; waiting: WaitingItem[];
  summary: { done: number; errors: number; waiting: number };
  roles: RoleInfo[]; clients: { id: string; name: string }[];
  payments: { id: string; at: string; amount: number; currency: string }[];
}
type Reply = Partial<DeskView> & {
  ok?: boolean; error?: string; warning?: string | null; steps?: number; id?: string;
};

async function request(body?: Record<string, unknown>): Promise<Reply> {
  const response = await fetch("/api/diretor", body ? {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  } : { cache: "no-store" });
  const json = await response.json().catch(() => null) as Reply | null;
  if (!json?.ok) throw new Error(json?.error || "Não foi possível concluir. Tente de novo.");
  return json;
}
export const errorText = (error: unknown) =>
  friendlyError(error instanceof Error ? error.message : "Não foi possível concluir.");

/** Tem passo para rodar agora, sem depender de decisão do sócio. */
export const hasWork = (orders: Order[]) => orders.some((order) =>
  order.state === "planejar" || (order.state === "andamento" && ["fila", "conferencia"]
    .includes(order.tasks.find((task) => task.state !== "pronta")?.state ?? "")));

/** Mesa do sócio. Com a tela aberta, a fila anda sozinha. */
export function useDirector(enabled = true) {
  const [desk, setDesk] = useState<DeskView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const alive = useRef(true);

  const apply = useCallback((reply: Reply) => {
    if (!alive.current) return;
    setDesk((current) => ({ ...(current ?? {}), ...reply } as DeskView));
  }, []);

  const load = useCallback(async () => {
    try { apply(await request()); if (alive.current) setError(null); }
    catch (e) { if (alive.current) setError(errorText(e)); }
  }, [apply]);

  useEffect(() => {
    alive.current = true;
    if (!enabled) return;
    const first = setTimeout(() => void load(), 0);
    return () => { alive.current = false; clearTimeout(first); };
  }, [enabled, load]);

  const pending = Boolean(desk && hasWork(desk.orders));
  useEffect(() => {
    if (!enabled || !pending || running.current) return;
    running.current = true;
    // Enquanto o servidor executa, a tela acompanha o estado gravado.
    const watch = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 5000);
    void (async () => {
      try {
        for (let round = 0; round < 20 && alive.current; round += 1) {
          const reply = await request({ action: "executar" });
          apply(reply);
          if (!reply.steps || !hasWork(reply.orders ?? [])) break;
        }
      } catch (e) { if (alive.current) setError(errorText(e)); }
      finally { clearInterval(watch); running.current = false; }
    })();
  }, [enabled, pending, apply, load]);

  const act = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const reply = await request(body);
      apply(reply);
      return reply;
    } finally { if (alive.current) setBusy(false); }
  }, [apply]);

  return { desk, error, busy, load, act };
}

export const waited = (iso: string) => {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} dias`;
};
export const moment = (iso: string) => iso ? new Date(iso).toLocaleString("pt-BR", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  timeZone: "America/Sao_Paulo" }) : "";
