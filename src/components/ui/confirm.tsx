"use client";
import { useEffect, useState } from "react";
import { Button, ConfirmDialog, Field, Modal, Textarea, TextInput } from "@/components/ui";

/**
 * Confirmação e pergunta na janela do sistema, no lugar das caixas do
 * navegador. `await confirmar("...")` devolve true só quando a pessoa
 * confirma. `await perguntar({...})` devolve o texto digitado, ou null
 * quando a pessoa cancela. Fechar, Cancelar e Esc nunca confirmam.
 */
type Pending = { text: string; resolve: (ok: boolean) => void };
export interface Pergunta {
  title: string;
  label: string;
  text?: string;
  confirmLabel?: string;
  danger?: boolean;
  /** Só libera o botão quando o texto digitado é igual a este. */
  exact?: string;
  /** Uma linha só; sem isto o campo aceita um texto maior. */
  short?: boolean;
}
type PendingQuestion = Pergunta & { resolve: (value: string | null) => void };

let show: ((pending: Pending) => void) | null = null;
let ask: ((pending: PendingQuestion) => void) | null = null;

const DANGER = /^(Excluir|Remover|Revogar|Arquivar|Ativar a parada)/;

export function confirmar(text: string): Promise<boolean> {
  const open = show;
  // Sem a janela do sistema montada, nada é confirmado por engano.
  if (!open) return Promise.resolve(false);
  return new Promise((resolve) => open({ text, resolve }));
}

export function perguntar(question: Pergunta): Promise<string | null> {
  const open = ask;
  if (!open) return Promise.resolve(null);
  return new Promise((resolve) => open({ ...question, resolve }));
}

function QuestionDialog({ question, onAnswer }: {
  question: PendingQuestion; onAnswer: (value: string | null) => void;
}) {
  const [value, setValue] = useState("");
  const typed = value.trim();
  const ready = question.exact ? typed === question.exact.trim() : typed.length > 0;
  const submit = () => { if (ready) onAnswer(typed); };
  return (
    <Modal open title={question.title} onClose={() => onAnswer(null)} footer={(
      <>
        <Button variant="ghost" onClick={() => onAnswer(null)}>Cancelar</Button>
        <Button variant={question.danger ? "danger" : "primary"}
          disabled={!ready} onClick={submit}>
          {question.confirmLabel ?? "Confirmar"}
        </Button>
      </>
    )}>
      {question.text && <p>{question.text}</p>}
      {question.exact && <p className="exact-title"><strong>{question.exact}</strong></p>}
      <Field label={question.label}>
        {question.short || question.exact
          ? (
            <TextInput value={value} autoComplete="off"
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") submit(); }} />
          )
          : (
            <Textarea rows={3} value={value}
              onChange={(event) => setValue(event.target.value)} />
          )}
      </Field>
    </Modal>
  );
}

export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const [question, setQuestion] = useState<PendingQuestion | null>(null);
  useEffect(() => {
    show = (next) => setPending((current) => {
      current?.resolve(false);
      return next;
    });
    ask = (next) => setQuestion((current) => {
      current?.resolve(null);
      return next;
    });
    return () => { show = null; ask = null; };
  }, []);
  const answer = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
  };
  return (
    <>
      <ConfirmDialog open={pending !== null} title="Confirmar"
        text={pending?.text ?? ""} danger={DANGER.test(pending?.text ?? "")}
        onConfirm={() => answer(true)} onCancel={() => answer(false)} />
      {question && (
        <QuestionDialog question={question} onAnswer={(value) => {
          question.resolve(value);
          setQuestion(null);
        }} />
      )}
    </>
  );
}
