"use client";
import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/ui";

/**
 * Confirmação na janela do sistema, no lugar da caixa do navegador.
 * `await confirmar("...")` devolve true só quando a pessoa confirma;
 * fechar, Cancelar e Esc devolvem false.
 */
type Pending = { text: string; resolve: (ok: boolean) => void };
let show: ((pending: Pending) => void) | null = null;

const DANGER = /^(Excluir|Remover|Revogar|Arquivar|Ativar a parada)/;

export function confirmar(text: string): Promise<boolean> {
  const open = show;
  if (!open) return Promise.resolve(window.confirm(text));
  return new Promise((resolve) => open({ text, resolve }));
}

export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  useEffect(() => {
    show = (next) => setPending((current) => {
      current?.resolve(false);
      return next;
    });
    return () => { show = null; };
  }, []);
  const answer = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
  };
  return (
    <ConfirmDialog open={pending !== null} title="Confirmar"
      text={pending?.text ?? ""} danger={DANGER.test(pending?.text ?? "")}
      onConfirm={() => answer(true)} onCancel={() => answer(false)} />
  );
}
