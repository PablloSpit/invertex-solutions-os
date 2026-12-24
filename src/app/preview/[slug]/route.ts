import { agentServiceClient } from "@/lib/server/agentAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /preview/<nome-do-comercio> — endereço único do preview aprovado.
 * Servido pelo próprio sistema (já publicado na Vercel): nenhum projeto
 * por comércio, nenhuma credencial nova. Só sai do ar o que Pabllo
 * aprovou; em revisão/rejeitado/apagado/bloqueado responde 404.
 * Demonstrativo leva noindex: é prévia de prospecção, não site oficial.
 */
export async function GET(
  _request: Request, { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const notFound = () => new Response("Preview não encontrado.", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
  const client = agentServiceClient();
  if (!client) return notFound();
  const { data: generation } = await client
    .from("studio_site_generations")
    .select("id,mode,status,current_version,deleted_at")
    .eq("slug", slug)
    .eq("status", "aprovado_publicado")
    .is("deleted_at", null)
    .maybeSingle();
  if (!generation) return notFound();
  const { data: version } = await client
    .from("studio_site_versions")
    .select("html")
    .eq("generation_id", generation.id)
    .eq("version", generation.current_version)
    .eq("status", "aprovado")
    .is("deleted_at", null)
    .maybeSingle();
  if (!version?.html) return notFound();
  return new Response(version.html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, max-age=60",
      ...(generation.mode === "demonstrativo"
        ? { "x-robots-tag": "noindex, nofollow" } : {}),
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
    },
  });
}
