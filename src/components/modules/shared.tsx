"use client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export function LocalModeBanner() {
  if (isSupabaseConfigured) return null;
  return (
    <p className="alert alert-warn" role="status">
      <strong>Modo local sem Supabase.</strong>
      <span>
        As interações abaixo funcionam nesta tela para validar regras e fluxo, mas
        nada é salvo, enviado ou sincronizado. Empresas e valores exibidos são
        fictícios de demonstração.
      </span>
    </p>
  );
}

export function downloadText(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const STATUS_LABELS: Record<string, string> = {
  aguardando_aprovacao: "Aguardando aprovação",
  frio: "Frio", morno: "Morno", quente: "Quente", enviado: "Mensagem enviada",
  respondeu: "Respondeu", interessado: "Interessado", fechado: "Fechado",
  nunca_abordar: "Nunca abordar", bloqueado: "Bloqueado",
  queued: "Na fila", claimed: "Assumida", running: "Executando",
  done: "Concluída", partial: "Parcial/sem resultado", error: "Erro", cancelled: "Cancelada",
  pending: "Pendente", syncing: "Sincronizando", synced: "Sincronizado", conflict: "Conflito",
  aprovado: "Aprovado", em_execucao: "Em execução", descartado: "Descartado",
};

export const SOURCE_LABELS: Record<string, string> = {
  google_maps: "Google Maps", instagram: "Instagram", threads: "Threads",
  facebook: "Facebook", google: "Google", manual: "Manual", planilha: "Planilha",
};
