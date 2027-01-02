import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { authenticateAgent, requireAgentScope } from "@/lib/server/agentAuth";
import { fetchExistingLeadIdentities } from "@/lib/data/search";
import {
  buildLeadKeyIndex, duplicateKeyTypes, leadIdentityKeys, type LeadIdentity,
} from "@/lib/domain/leads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Anti-repetição para a ponte das Muses: antes de devolver leads de uma
 * busca, a Muse envia os candidatos e recebe quem já existe no sistema
 * (qualquer status, inclusive bloqueado/nunca abordar/arquivado).
 * Autenticado pela chave de agente (Bearer, ponte das Muses) ou pela
 * sessão Supabase; a resposta não expõe dados de leads
 * existentes — só se o candidato é repetido, por qual tipo de chave
 * (telefone/e-mail/Instagram/domínio/empresa+cidade/ID) e se o existente
 * está bloqueado. Repetido nunca é devolvido para o lote.
 *
 * POST { candidates: [{ companyName, city, phone, email, instagramUrl,
 *        website, externalLeadId }] }  (máx. 200)
 * -> { results: [{ index, duplicate, matchedKeyTypes, existingBlocked }] }
 */
const MAX_CANDIDATES = 200;

function asIdentity(value: unknown): LeadIdentity {
  const row = (value ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof row[key] === "string" ? (row[key] as string) : null);
  return {
    companyName: text("companyName") ?? text("company_name"),
    city: text("city"),
    phone: text("phone"),
    email: text("email"),
    instagramUrl: text("instagramUrl") ?? text("instagram_url"),
    website: text("website"),
    externalLeadId: text("externalLeadId") ?? text("external_lead_id"),
    // Perfil/direct da rede também é chave anti-repetição.
    otherLinks: (row.otherLinks ?? row.other_links ?? null) as
      Record<string, unknown> | null,
  };
}

export async function POST(request: Request) {
  // Ponte das Muses: Bearer <chave de agente>. Sem header, sessão do dono.
  let supabase;
  if (request.headers.get("authorization")) {
    const agentAuth = await authenticateAgent(request);
    if (!agentAuth.ok) {
      return NextResponse.json(
        { ok: false, error: agentAuth.error }, { status: agentAuth.status },
      );
    }
    const scopeError = requireAgentScope(agentAuth.agent, "tasks:read");
    if (scopeError) {
      return NextResponse.json(
        { ok: false, error: scopeError.error }, { status: scopeError.status });
    }
    supabase = agentAuth.client;
  } else {
    supabase = await createClient();
    if (!supabase) {
      return NextResponse.json(
        { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." }, { status: 503 },
      );
    }
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }
  const candidates = (body as { candidates?: unknown })?.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Envie candidates com pelo menos um lead." }, { status: 400 },
    );
  }
  if (candidates.length > MAX_CANDIDATES) {
    return NextResponse.json(
      { ok: false, error: `Máximo de ${MAX_CANDIDATES} candidatos por consulta.` },
      { status: 400 },
    );
  }

  const existing = await fetchExistingLeadIdentities(supabase);
  if (existing.error) {
    return NextResponse.json({ ok: false, error: existing.error }, { status: 500 });
  }
  const index = buildLeadKeyIndex(existing.identities);
  const blockedKeys = buildLeadKeyIndex(
    existing.identities.filter((lead) =>
      ["bloqueado", "nunca_abordar"].includes(lead.status)),
  );

  // Repetido também contra candidato anterior da mesma consulta.
  const seenInRequest = new Set<string>();
  const results = candidates.map((candidate, i) => {
    const identity = asIdentity(candidate);
    const matched = duplicateKeyTypes(identity, index);
    const matchedInRequest = duplicateKeyTypes(identity, seenInRequest);
    leadIdentityKeys(identity).forEach((k) => seenInRequest.add(k));
    return {
      index: i,
      duplicate: matched.length > 0 || matchedInRequest.length > 0,
      matchedKeyTypes: [...new Set([...matched, ...matchedInRequest])],
      existingBlocked: duplicateKeyTypes(identity, blockedKeys).length > 0,
    };
  });

  return NextResponse.json({
    ok: true,
    checked: results.length,
    duplicates: results.filter((r) => r.duplicate).length,
    results,
  });
}
