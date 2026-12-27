import { friendlyError } from "@/lib/domain/display-text";
"use client";
import { useCallback, useEffect, useState } from "react";
import {
  ACTION_LABELS, MODULE_LABELS, PERMISSION_ACTIONS, PERMISSION_MODULES,
  canModule, type PermissionAction, type PermissionModule,
  type RolePermissionRow,
} from "@/lib/domain/permissions";
import { ROLE_LABELS } from "@/lib/domain/roles";
import type { AppRole } from "@/lib/domain/types";
import { createClient } from "@/lib/supabase/client";

/**
 * Matriz de permissões por papel/módulo/ação (somente ADM Master edita).
 * Grava em public.role_permissions; a validação que vale é a do
 * servidor/banco (has_permission nas policies + checagem nas APIs).
 * ADM Master (sócios) sempre tem acesso total e não é editável aqui.
 */
export function PermissionsMatrix() {
  const [editRole, setEditRole] = useState<AppRole>("comercial");
  const [overrides, setOverrides] = useState<RolePermissionRow[]>([]);
  const [persisted, setPersisted] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const client = createClient();
    if (!client) return;
    const { data, error: loadError } = await client.from("role_permissions")
      .select("role,module,action,allowed");
    if (loadError) {
      // Migration 033 ainda não aplicada: mostra o padrão do código.
      setPersisted(false);
      setOverrides([]);
      return;
    }
    setPersisted(true);
    setOverrides((data ?? []) as RolePermissionRow[]);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function toggle(module: PermissionModule, action: PermissionAction) {
    const client = createClient();
    if (!client || !persisted) return;
    const allowed = !canModule(editRole, module, action, overrides);
    setBusy(true);
    setError(null);
    setMessage(null);
    const { data: auth } = await client.auth.getUser();
    const { error: saveError } = await client.from("role_permissions").upsert({
      role: editRole, module, action, allowed,
      updated_by: auth.user?.id ?? null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "role,module,action" });
    setBusy(false);
    if (saveError) {
      setError(`Salvar permissão falhou: ${saveError.message}`);
      return;
    }
    setOverrides((current) => [
      ...current.filter((row) =>
        !(row.role === editRole && row.module === module && row.action === action)),
      { role: editRole, module, action, allowed },
    ]);
    setMessage(
      `${ROLE_LABELS[editRole]}: ${ACTION_LABELS[action].toLowerCase()} em `
      + `${MODULE_LABELS[module]} ${allowed ? "liberado" : "bloqueado"}.`,
    );
  }

  const editableRoles = (Object.keys(ROLE_LABELS) as AppRole[])
    .filter((role) => role !== "admin_master");

  return (
    <div>
      <p className="note">
        ADM Master (sócios) sempre tem acesso total. Para os demais papéis,
        a permissão vale no servidor e no banco — não é só esconder botão.
      </p>
      {!persisted && (
        <p className="alert alert-warn" role="status">
          <strong>Pendente de configuração.</strong>
          <span>
            A tabela de permissões ainda não existe neste ambiente
            (migration 033). A matriz abaixo mostra o padrão vigente.
          </span>
        </p>
      )}
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}
      <label className="field">Papel
        <select value={editRole}
          onChange={(event) => setEditRole(event.target.value as AppRole)}>
          {editableRoles.map((role) => (
            <option key={role} value={role}>{ROLE_LABELS[role]}</option>
          ))}
        </select>
      </label>
      <div className="perm-matrix table-wrap">
        <table className="data-table">
          <caption className="sr-only">
            Permissões de {ROLE_LABELS[editRole]} por módulo e ação
          </caption>
          <thead>
            <tr>
              <th scope="col">Módulo</th>
              {PERMISSION_ACTIONS.map((action) => (
                <th key={action} scope="col">{ACTION_LABELS[action]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERMISSION_MODULES.map((module) => (
              <tr key={module}>
                <td>{MODULE_LABELS[module]}</td>
                {PERMISSION_ACTIONS.map((action) => (
                  <td key={action}>
                    <input type="checkbox"
                      aria-label={`${ACTION_LABELS[action]} em ${MODULE_LABELS[module]}`}
                      checked={canModule(editRole, module, action, overrides)}
                      disabled={busy || !persisted}
                      onChange={() => void toggle(module, action)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
