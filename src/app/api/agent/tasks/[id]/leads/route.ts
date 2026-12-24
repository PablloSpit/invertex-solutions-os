import { NextResponse } from "next/server";
import { fetchExistingLeadIdentities } from "@/lib/data/search";
import {
  canWorkTask, partitionAgentLeads, type AgentLeadInput,
} from "@/lib/domain/agentBridge";
import {
  authenticateAgent, requireAgentScope, fetchOwnedTask, resolveOwnerPerson,
} from "@/lib/server/agentAuth";
import { distanceKm, leadCoords } from "@/lib/domain/proximo-lead";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/agent/tasks/:id/leads — a Muse devolve os leads da busca.
 * Entram como aguardando_aprovacao no lote da tarefa, com
 * prospected_by = dono da chave. Anti-repetição na devolução: quem já
 * existe no sistema (qualquer status) ou repete outro da lista é
 * descartado e reportado; inválido (sem contato/atividade) também.
 * Nada entra aprovado nem vai para a planilha antes da aprovação manual.
 *
 * Body: { leads: [{ companyName, niche, city, state, country, address,
 *   phone, email, website, instagramUrl, otherLinks, lastActivityAt,
 *   score, pain, notes, externalLeadId }] }
 */
function asLeadInput(value: unknown): AgentLeadInput {
  const row = (value ?? {}) as Record<string, unknown>;
  const text = (...keys: string[]) => {
    for (const key of keys) {
      if (typeof row[key] === "string" && (row[key] as string).trim()) {
        return (row[key] as string).trim();
      }
    }
    return null;
  };
  return {
    companyName: text("companyName", "company_name"),
    niche: text("niche"),
    city: text("city"),
    state: text("state"),
    country: text("country"),
    address: text("address"),
    phone: text("phone"),
    email: text("email"),
    website: text("website"),
    instagramUrl: text("instagramUrl", "instagram_url"),
    otherLinks: (row.otherLinks ?? row.other_links ?? null) as
      Record<string, unknown> | null,
    lastActivityAt: text("lastActivityAt", "last_activity_at"),
    score: typeof row.score === "number" ? row.score : null,
    pain: text("pain"),
    notes: text("notes"),
    externalLeadId: text("externalLeadId", "external_lead_id"),
  };
}

export async function POST(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateAgent(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const scopeError = requireAgentScope(auth.agent, "tasks:work");
  if (scopeError) {
    return NextResponse.json(
      { ok: false, error: scopeError.error }, { status: scopeError.status });
  }
  const { id } = await params;
  const found = await fetchOwnedTask(auth.client, auth.agent, id);
  if (!found.task) {
    return NextResponse.json(
      { ok: false, error: found.error }, { status: found.status ?? 404 },
    );
  }
  const task = found.task;
  const scope = {
    requestedBy: task.requested_by, status: task.status, claimedBy: task.claimed_by,
  };
  if (!canWorkTask(auth.agent.profileId, auth.agent.keyId, scope)) {
    return NextResponse.json(
      { ok: false, error: "Assuma a tarefa (claim) antes de devolver leads." },
      { status: 409 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }
  const rawLeads = (body as { leads?: unknown })?.leads;
  if (!Array.isArray(rawLeads) || rawLeads.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Envie leads com pelo menos um lead." }, { status: 400 },
    );
  }
  const maxLeads = Math.min(task.quantity ?? 30, 30);
  if (rawLeads.length > maxLeads) {
    return NextResponse.json(
      { ok: false, error: `Esta tarefa pede no máximo ${maxLeads} leads.` },
      { status: 400 },
    );
  }

  const existing = await fetchExistingLeadIdentities(auth.client);
  if (existing.error) {
    return NextResponse.json({ ok: false, error: existing.error }, { status: 500 });
  }
  const candidates = rawLeads.map(asLeadInput);
  // NFC Buscar / Otimização Buscar: só entra dentro do filtro da tarefa.
  // Fora do filtro = recusado e reportado, nunca entra escondido.
  const nfc = task.filters?.nfc_placa === true;
  const otimizacao = task.filters?.otimizacao_google === true;
  const proximoLead = task.filters?.proximo_lead === true;
  const scopedInvalid: { index: number; errors: string[] }[] = [];
  const scoped = (nfc || otimizacao || proximoLead)
    ? candidates.filter((lead, index) => {
        const errors: string[] = [];
        const label = proximoLead ? "Próximo Lead" : otimizacao ? "Otimização" : "NFC";
        const reviews = lead.otherLinks?.avaliacoes;
        const maxReviews = task.filters?.max_avaliacoes;
        if (typeof maxReviews === "number") {
          if (typeof reviews !== "number") errors.push(`${label}: registrar quantidade de avaliações (otherLinks.avaliacoes)`);
          else if (reviews > maxReviews) errors.push(`${label}: ${reviews} avaliações acima do máximo ${maxReviews}`);
        }
        if (task.filters?.somente_com_whatsapp === true && !lead.phone?.trim()) {
          errors.push(`${label}: telefone/WhatsApp visível obrigatório`);
        }
        if (proximoLead) {
          const coords = leadCoords(lead);
          const originLat = task.filters?.latitude;
          const originLng = task.filters?.longitude;
          const radiusKm = task.filters?.raio_km;
          if (!coords) {
            errors.push("Próximo Lead: registrar coordenadas (otherLinks.lat, otherLinks.lng)");
          } else if (typeof originLat === "number" && typeof originLng === "number" &&
              typeof radiusKm === "number" &&
              distanceKm({ lat: originLat, lng: originLng }, coords) > radiusKm) {
            errors.push(`Próximo Lead: estabelecimento fora do raio de ${radiusKm} km`);
          }
        }
        if (otimizacao) {
          const photos = lead.otherLinks?.fotos;
          if (task.filters?.fotos === "sem_foto") {
            if (typeof photos !== "number") errors.push("Otimização: registrar quantidade de fotos (otherLinks.fotos)");
            else if (photos !== 0) errors.push(`Otimização: perfil tem ${photos} foto(s), filtro pede sem foto`);
          }
          if (task.filters?.fotos === "poucas_fotos") {
            const maxPhotos = task.filters?.max_fotos;
            if (typeof photos !== "number") errors.push("Otimização: registrar quantidade de fotos (otherLinks.fotos)");
            else if (typeof maxPhotos === "number" && photos > maxPhotos) {
              errors.push(`Otimização: ${photos} fotos acima do máximo ${maxPhotos}`);
            }
          }
          if (task.filters?.somente_perfil_incompleto === true) {
            const problems = lead.otherLinks?.problemas;
            const incomplete = lead.otherLinks?.perfil_incompleto === true ||
              (Array.isArray(problems) && problems.length > 0);
            if (!incomplete) errors.push("Otimização: registrar perfil_incompleto/problemas do perfil");
          }
          if (task.filters?.somente_fotos_desatualizadas === true &&
              lead.otherLinks?.fotos_desatualizadas !== true) {
            errors.push("Otimização: confirmar fotos_desatualizadas no perfil");
          }
        }
        if (errors.length > 0) scopedInvalid.push({ index, errors });
        return errors.length === 0;
      })
    : candidates;
  const { accepted, duplicates, invalid } = partitionAgentLeads(
    scoped, existing.identities, task.source, new Date().toISOString(),
  );

  const person = await resolveOwnerPerson(auth.client, auth.agent);
  if (!person.personId) {
    return NextResponse.json(
      { ok: false, error: person.error ?? "Pessoa do dono não resolvida." },
      { status: 500 },
    );
  }

  let inserted: { id: string }[] = [];
  if (accepted.length > 0) {
    const rows = accepted.map((lead) => ({
      external_lead_id: lead.externalLeadId ?? null,
      company_name: lead.companyName,
      niche: lead.niche ?? task.niche,
      source: task.source,
      country: lead.country ?? task.country,
      state: lead.state ?? task.state,
      city: lead.city ?? task.city,
      address: lead.address ?? null,
      phone: lead.phone ?? null,
      email: lead.email ?? null,
      website: lead.website ?? null,
      instagram_url: lead.instagramUrl ?? null,
      other_links: proximoLead
        ? { ...(lead.otherLinks ?? {}), origem_proximo_lead: true, proximo_lead: true }
        : otimizacao
          ? { ...(lead.otherLinks ?? {}), origem_otimizacao: true, otimizacao_google: true }
          : nfc
            ? { ...(lead.otherLinks ?? {}), origem_nfc: true, nfc_placa: true }
            : lead.otherLinks ?? {},
      last_activity_at: lead.lastActivityAt,
      score: lead.score ?? null,
      pain: lead.pain ?? null,
      notes: proximoLead
        ? [lead.notes, "Origem: Próximo Lead (presencial por localização)"].filter(Boolean).join(" · ")
        : otimizacao
          ? [lead.notes, "Origem: Otimização Buscar (perfil do Google)"].filter(Boolean).join(" · ")
          : nfc
            ? [lead.notes, "Origem: NFC Buscar (plaquinha de avaliação)"].filter(Boolean).join(" · ")
            : lead.notes ?? null,
      status: "aguardando_aprovacao",
      search_batch_id: task.batch_id,
      prospected_by: person.personId,
    }));
    const { data, error } = await auth.client
      .from("leads").insert(rows).select("id");
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    inserted = (data ?? []) as { id: string }[];
    await auth.client.from("lead_events").insert(inserted.map((lead) => ({
      lead_id: lead.id,
      event_type: "search_returned",
      actor_profile: auth.agent.profileId,
      actor_person: person.personId,
      detail: { search_task_id: task.id, search_batch_id: task.batch_id, source: task.source },
    })));
  }

  return NextResponse.json({
    ok: true,
    inserted: inserted.length,
    leadIds: inserted.map((lead) => lead.id),
    duplicatesDiscarded: duplicates,
    invalidDiscarded: [...invalid, ...scopedInvalid],
  });
}
