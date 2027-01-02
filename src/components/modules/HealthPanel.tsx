"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, StatusBadge, Toast, useToast } from "@/components/ui";
import { errorText, moment } from "@/lib/client/director";
import type { BackupRun, Incident } from "@/lib/domain/health";

interface Health {
  checkedAt: string; lastGood: BackupRun | null; backups: BackupRun[];
  incidents: Incident[]; connections: { name: string; ready: boolean; href: string }[];
}
async function call(action?: string): Promise<Partial<Health>> {
  const response = await fetch("/api/saude", action ? {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ action }),
  } : { cache: "no-store" });
  const json = await response.json().catch(() => null);
  if (!json?.ok) throw new Error(json?.error || "Não foi possível concluir.");
  return json;
}
const size = (bytes: number) => bytes >= 1_048_576
  ? `${(bytes / 1_048_576).toFixed(1).replace(".", ",")} MB`
  : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Saúde do sistema, só para os sócios; outro papel não vê nada aqui. */
export function HealthPanel() {
  const [health, setHealth] = useState<Health | null>(null);
  const [busy, setBusy] = useState("");
  const { toast, showToast } = useToast();
  const load = useCallback(async () => {
    try { setHealth(await call() as Health); } catch { /* sem acesso: segue o Monitor de sites */ }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);
  if (!health) return null;

  async function run(action: string, done: string) {
    setBusy(action);
    try {
      const reply = await call(action);
      setHealth((current) => current && { ...current, ...reply });
      showToast(done);
    } catch (e) { showToast(errorText(e), "error"); void load(); } finally { setBusy(""); }
  }
  const open = health.incidents.filter((incident) => !incident.resolvedAt);
  const waiting = health.connections.filter((entry) => !entry.ready);
  return (
    <section className="card" aria-label="Saúde do sistema">
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      <div className="card-head">
        <h2>Saúde do sistema</h2>
        <StatusBadge tone={open.length ? "warn" : health.checkedAt ? "ok" : "neutral"}>
          {open.length ? `${open.length} para ver` : health.checkedAt ? "Tudo certo" : "Ainda não verificado"}
        </StatusBadge>
      </div>
      <ul className="rows">
        <li className="row"><span>Última verificação</span>
          <strong>{health.checkedAt ? moment(health.checkedAt) : "—"}</strong></li>
        <li className="row"><span>Última cópia boa</span>
          <strong>{health.lastGood
            ? `${moment(health.lastGood.at)}, ${size(health.lastGood.bytes)}` : "—"}</strong></li>
        <li className="row"><span>Próxima cópia</span><strong>todo dia às 6h</strong></li>
        {waiting.map((entry) => (
          <li className="row" key={entry.name}>
            <span>{entry.name}</span>
            <Link href={entry.href}>Aguardando conexão</Link>
          </li>
        ))}
        {open.map((incident) => (
          <li className="row" key={incident.key}>
            <span><strong>{incident.title}</strong><br />
              <small>{incident.detail} Desde {moment(incident.since)}
                {incident.count > 1 && `, ${incident.count} vezes`}.</small></span>
            {incident.href !== "/monitor" && <Link href={incident.href}>Abrir</Link>}
          </li>
        ))}
      </ul>
      <div className="actions">
        <Button loading={busy === "verificar"} disabled={Boolean(busy)} variant="secondary"
          onClick={() => void run("verificar", "Verificação concluída.")}>Verificar agora</Button>
        <Button loading={busy === "copiar"} disabled={Boolean(busy)}
          onClick={() => void run("copiar", "Cópia feita e conferida.")}>Fazer cópia agora</Button>
        {health.lastGood && (
          <a className="btn btn-ghost" href="/api/saude/copia" download>Baixar última cópia</a>
        )}
      </div>
      {health.backups.length > 0 && (
        <details className="acc-card acc-inline">
          <summary className="acc-summary"><span className="acc-title">Cópias recentes</span></summary>
          <div className="acc-body"><ul className="rows">
            {health.backups.map((run) => (
              <li className="row" key={run.at}>
                <span>{moment(run.at)}{run.note && <><br /><small>{run.note}</small></>}</span>
                <StatusBadge tone={run.ok ? "ok" : "danger"}>
                  {run.ok ? "Aberta e conferida" : "Falhou"}</StatusBadge>
              </li>
            ))}
          </ul></div>
        </details>
      )}
    </section>
  );
}
