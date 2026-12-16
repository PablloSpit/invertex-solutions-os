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

import { useCallback, useEffect, useState } from "react";

/** Carregamento real com estado honesto: carregando / não configurado / erro / vazio. */
export function useModuleLoad<T>(loader: () => Promise<{ data: T; configured: boolean; error?: string }>, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const result = await loader();
        if (cancelled) return;
        setData(result.data);
        setConfigured(result.configured);
        setError(result.error ?? null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Falha ao carregar.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // loader é recriado a cada render; recarrega só por nonce (reload manual).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, setData, loading, configured, error, reload };
}

export function ModuleState({ loading, configured, error, reload, empty, emptyTitle, emptyText }: {
  loading: boolean; configured: boolean; error: string | null; reload: () => void;
  empty?: boolean; emptyTitle?: string; emptyText?: string;
}) {
  if (loading) return <p className="note" role="status">Carregando dados reais…</p>;
  if (!configured) {
    return (
      <section className="empty-state">
        <div className="empty-line" aria-hidden="true" />
        <h2>Supabase não conectado neste ambiente</h2>
        <p>Nada é exibido nem salvo sem a conexão real. Configure as variáveis NEXT_PUBLIC_SUPABASE_* e recarregue.</p>
      </section>
    );
  }
  if (error) {
    return (
      <section className="empty-state" role="alert">
        <div className="empty-line" aria-hidden="true" />
        <h2>Não foi possível carregar</h2>
        <p>{error}</p>
        <button type="button" className="btn btn-secondary" onClick={reload}>Tentar de novo</button>
      </section>
    );
  }
  if (empty) {
    return (
      <section className="empty-state">
        <div className="empty-line" aria-hidden="true" />
        <h2>{emptyTitle ?? "Nada por aqui ainda"}</h2>
        <p>{emptyText ?? "Assim que houver registro real, ele aparece aqui. Nenhum dado é inventado."}</p>
      </section>
    );
  }
  return null;
}
