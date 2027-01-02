/** Erro de servidor que ninguém tratou vira ocorrência agrupada no Monitor. */
export async function onRequestError(_error: unknown, request: { path: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const [{ adminClient }, { recordError }] = await Promise.all([
      import("@/lib/server/accessGuard"), import("@/lib/server/health"),
    ]);
    const db = adminClient();
    if (db) await recordError(db, request.path);
  } catch { /* o aviso nunca pode derrubar a resposta */ }
}
