import { friendlyError } from "@/lib/domain/display-text";
"use client";
import { useCallback, useEffect, useState } from "react";
import { ErrorState, LoadingState } from "@/components/ui";

export interface ApiResult {
  ok?: boolean;
  error?: string;
  [key: string]: unknown;
}

export async function apiPost(
  url: string, body: Record<string, unknown>,
): Promise<ApiResult> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({})) as ApiResult;
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.error ?? "Não foi possível concluir a ação.");
  }
  return payload;
}

export function useApiData<T>(url: string, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(url);
      const payload = await response.json().catch(() => ({})) as ApiResult;
      if (!response.ok || payload.ok === false) {
        throw new Error(payload.error ?? "Falha ao carregar.");
      }
      setData(payload as T);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar.");
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await reload();
    })();
    return () => { cancelled = true; };
  }, [reload]);
  return { data, loading, error, reload, setData };
}

export function useFeedback() {
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (
    action: () => Promise<string | void>,
  ): Promise<boolean> => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const result = await action();
      if (result) setMessage(result);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na ação.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { error, message, busy, run, setError, setMessage };
}

export function Feedback({ fb }: { fb: ReturnType<typeof useFeedback> }) {
  return (
    <>
      {fb.error && <p className="alert alert-error" role="alert">{friendlyError(fb.error)}</p>}
      {fb.message && <p className="alert alert-ok" role="status">{fb.message}</p>}
    </>
  );
}

export function LoadState({
  loading, error, reload, text,
}: {
  loading: boolean; error: string | null;
  reload: () => Promise<void>; text: string;
}) {
  if (loading) return <LoadingState text={text} />;
  if (error) return <ErrorState text={error} onRetry={() => void reload()} />;
  return null;
}

export async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}
