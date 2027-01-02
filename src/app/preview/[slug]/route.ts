import { agentServiceClient } from "@/lib/server/agentAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * O HTML vem da IA/cliente e roda no mesmo endereço do sistema. Sem
 * allow-same-origin o navegador trata a página como origem isolada: o
 * script da prévia funciona, mas não lê cookie nem sessão dos sócios.
 */
const PREVIEW_SANDBOX = "sandbox allow-scripts allow-forms allow-popups "
  + "allow-popups-to-escape-sandbox allow-modals allow-downloads";

/**
 * Página isolada não tem armazenamento próprio: um substituto em memória
 * evita que site que guarda preferência pare de funcionar na prévia.
 */
const STORAGE_FALLBACK = "<script>(function(){function m(){var d={};return{"
  + "getItem:function(k){return k in d?d[k]:null},"
  + "setItem:function(k,v){d[k]=String(v)},"
  + "removeItem:function(k){delete d[k]},clear:function(){d={}},"
  + "key:function(i){return Object.keys(d)[i]||null},"
  + "get length(){return Object.keys(d).length}}}"
  + "['localStorage','sessionStorage'].forEach(function(n){"
  + "try{window[n]}catch(e){Object.defineProperty(window,n,{value:m()})}})"
  + "})()</script>";

/** Entra logo após <head>; sem <head>, depois do doctype. */
function withStorageFallback(html: string): string {
  const head = /<head(\s[^>]*)?>/i;
  if (head.test(html)) return html.replace(head, (tag) => tag + STORAGE_FALLBACK);
  const doctype = /^\s*<!doctype[^>]*>/i;
  return doctype.test(html)
    ? html.replace(doctype, (tag) => tag + STORAGE_FALLBACK)
    : STORAGE_FALLBACK + html;
}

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
  return new Response(withStorageFallback(version.html), {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, max-age=60",
      ...(generation.mode === "demonstrativo"
        ? { "x-robots-tag": "noindex, nofollow" } : {}),
      "content-security-policy": PREVIEW_SANDBOX,
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
    },
  });
}
