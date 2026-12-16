"use client";
import { useCallback, useEffect, useState } from "react";
import type { Lead } from "@/lib/domain/types";
import { createClient } from "@/lib/supabase/client";
import { createRepositories } from "./repositories";

export interface LeadsState {
  leads: Lead[];
  loading: boolean;
  configured: boolean;
  error: string | null;
  reload: () => void;
  /** Substitui um lead na lista após escrita real, sem recarregar tudo. */
  applyLead: (updated: Lead) => void;
}

/** Lê os leads reais do Supabase (RLS: só usuário ativo autenticado). */
export function useLeads(): LeadsState {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const result = await createRepositories(createClient()).listLeads();
      if (cancelled) return;
      setLeads(result.data);
      setConfigured(result.configured);
      setError(result.error ?? null);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const applyLead = useCallback((updated: Lead) => {
    setLeads((current) => current.map((l) => (l.id === updated.id ? { ...l, ...updated } : l)));
  }, []);
  return { leads, loading, configured, error, reload, applyLead };
}
