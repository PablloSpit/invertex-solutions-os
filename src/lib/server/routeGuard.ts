import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type {
  PermissionAction, PermissionModule,
} from "@/lib/domain/permissions";
import {
  hasModulePermission, loadSessionProfile, type SessionProfile,
} from "@/lib/server/permissions";

export type RouteGuardResult =
  | { ok: true; supabase: SupabaseClient; profile: SessionProfile }
  | { ok: false; response: NextResponse };

/** Sessão interna ativa + permissão granular, sempre no servidor. */
export async function requireModule(
  module: PermissionModule,
  action: PermissionAction,
  label: string,
): Promise<RouteGuardResult> {
  const supabase = await createClient();
  if (!supabase) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." },
        { status: 503 }),
    };
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Sessão expirada." }, { status: 401 }),
    };
  }
  if (!await hasModulePermission(supabase, profile, module, action)) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: `Sem permissão para ${label}.` },
        { status: 403 }),
    };
  }
  return { ok: true, supabase, profile };
}

export function jsonError(error: unknown, fallback: string, status = 400) {
  const message = error instanceof Error && error.message
    ? error.message : fallback;
  return NextResponse.json({ ok: false, error: friendlyError(message) }, { status });
}
