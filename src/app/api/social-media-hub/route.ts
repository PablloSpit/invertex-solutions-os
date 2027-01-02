import { NextResponse } from "next/server";
import { requireModule } from "@/lib/server/routeGuard";
import { aiAdmin, chatWithFallback, loadHub } from "@/lib/server/aiHub";
import { loadSocialHub, saveSocialHub, socialAdmin } from "@/lib/server/socialHub";
import {
  contentApprovalIssue, evaluateSocialAutomation, viralScore,
} from "@/lib/domain/socialHub";
import { AI_HUB_AGENTS, isAgentRef, modelRef } from "@/lib/domain/aiHub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function guard(action: "view" | "edit") {
  const g = await requireModule("marketing", action, "o Social Media Hub");
  if (!g.ok) return g;
  const db = socialAdmin();
  if (!db) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { ok: false, error: "Servidor do Social Media Hub não configurado." },
        { status: 503 }),
    };
  }
  return { ...g, db };
}

export async function GET() {
  const g = await guard("view");
  if (!g.ok) return g.response;
  try {
    const [config, ai] = await Promise.all([
      loadSocialHub(g.db, g.profile.id, g.profile.email),
      loadHub(aiAdmin() || g.db),
    ]);
    return NextResponse.json({
      ok: true,
      config,
      owner: { id: g.profile.id, email: g.profile.email },
      aiOptions: [
        ...AI_HUB_AGENTS.map((a) => ({ ref: a.id, label: `${a.name} — ${a.role}` })),
        ...ai.models.filter((m) => m.enabled).map((m) => ({
          ref: modelRef(m), label: `${m.provider} · ${m.name} (grátis)`,
        })),
      ],
      connection: {
        officialMetaConfigured: Boolean(
          process.env.META_APP_ID && process.env.META_APP_SECRET),
        note: "Publicação, Direct e boas-vindas só ligam com conexão oficial Meta aprovada para cada conta. Sem isso, nada é simulado nem enviado.",
      },
    });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : "Erro ao carregar o Social Media Hub.",
    }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const g = await guard("edit");
  if (!g.ok) return g.response;
  try {
    // Banco do cliente: arquivo vai para o armazenamento privado, na
    // pasta do dono; a configuração guarda só o caminho.
    if ((req.headers.get("content-type") || "").includes("multipart/form-data")) {
      const form = await req.formData();
      if (form.get("action") !== "upload-asset") throw new Error("Ação inválida.");
      const file = form.get("file");
      if (!(file instanceof File) || file.size === 0) throw new Error("Escolha um arquivo.");
      const allowed = /^(image\/|video\/|application\/pdf$|text\/plain$)/;
      if (!allowed.test(file.type)) {
        throw new Error("Formato não aceito. Envie imagem, vídeo, PDF ou texto.");
      }
      if (file.size > 200 * 1024 * 1024) throw new Error("Arquivo acima de 200 MB.");
      const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-80) || "arquivo";
      const path = `social-makers/${g.profile.id}/${Date.now()}-${safe}`;
      const { error } = await g.db.storage.from("whatsapp-media")
        .upload(path, Buffer.from(await file.arrayBuffer()),
          { contentType: file.type, upsert: false });
      if (error) throw error;
      return NextResponse.json({ ok: true, asset: {
        storagePath: path, title: file.name, mime: file.type,
      }, message: "Material guardado no banco do cliente." });
    }

    const body = await req.json() as Record<string, unknown>;
    const current = await loadSocialHub(g.db, g.profile.id, g.profile.email);

    if (body.action === "save") {
      const config = await saveSocialHub(
        g.db, g.profile.id, g.profile.email, body.config);
      return NextResponse.json({ ok: true, config, message: "Social Media Hub salvo." });
    }

    if (body.action === "approve-content") {
      const contentId = String(body.contentId || "");
      const content = current.contents.find((item) => item.id === contentId);
      if (!content) throw new Error("Conteúdo não encontrado.");
      const issue = contentApprovalIssue(content, current.settings.hashtagCount);
      if (issue) throw new Error(issue);
      content.status = "aprovado";
      content.approvedVersion = content.version;
      content.approvedAt = new Date().toISOString();
      content.updatedAt = content.approvedAt;
      current.events.unshift({
        id: `evento-${Date.now()}`, at: content.approvedAt, accountId: content.accountId,
        type: "aprovacao", detail: `Versão ${content.version} aprovada: ${content.title}`,
        status: "aprovado",
      });
      const config = await saveSocialHub(g.db, g.profile.id, g.profile.email, current);
      return NextResponse.json({ ok: true, config, message: "Versão exata aprovada." });
    }

    if (body.action === "test-automation") {
      const account = current.accounts.find((item) => item.id === body.accountId);
      const client = current.clients.find((item) => item.id === body.clientId);
      const clientPackage = client
        ? current.packages.find((item) => item.id === client.packageId) : null;
      const clientAssets = client ? current.clientAssets
        .filter((item) => item.clientId === client.id)
        .map((item) => `${item.kind}: ${item.title}${item.usageConfirmed ? "" : " (uso NÃO confirmado)"}`)
        .join("\n") : "";
      if (!account) throw new Error("Conta não encontrada.");
      const result = evaluateSocialAutomation(account, {
        type: String(body.eventType || "comentario"),
        text: String(body.text || ""),
      });
      const clientContext = client
        ? ` Cliente ${client.businessName}`
          + (clientPackage ? `, pacote ${clientPackage.name}` : ", sem pacote")
          + (clientAssets ? `, materiais: ${clientAssets}` : ", sem material no banco")
          + "."
        : "";
      current.events.unshift({
        id: `evento-${Date.now()}`, at: new Date().toISOString(), accountId: account.id,
        type: "teste_automacao",
        detail: `${result.action}: ${result.detail}${clientContext}`,
        status: account.connected ? "pronto_para_conexao_oficial" : "aguardando_conexao_oficial",
      });
      const config = await saveSocialHub(g.db, g.profile.id, g.profile.email, current);
      return NextResponse.json({
        ok: true, config, result,
        message: account.connected
          ? "Teste concluído. Envio real depende das permissões oficiais da conta."
          : "Teste concluído sem enviar nada: conta ainda aguardando conexão oficial Meta.",
      });
    }

    if (body.action === "signed-asset") {
      const path = String(body.storagePath || "");
      // Só abre arquivo da pasta do próprio dono.
      if (!path.startsWith(`social-makers/${g.profile.id}/`)) {
        throw new Error("Material não encontrado.");
      }
      const { data, error } = await g.db.storage.from("whatsapp-media")
        .createSignedUrl(path, 600);
      if (error || !data?.signedUrl) throw error || new Error("Não foi possível abrir.");
      return NextResponse.json({ ok: true, url: data.signedUrl });
    }

    if (body.action === "score-trend") {
      const trend = current.trends.find((item) => item.id === body.trendId);
      if (!trend) throw new Error("Tendência não encontrada.");
      return NextResponse.json({ ok: true, result: viralScore(trend) });
    }

    if (body.action === "generate") {
      const fn = String(body.function || "conteudo");
      const prompt = String(body.prompt || "").trim();
      if (!prompt) throw new Error("Descreva o que a IA deve criar.");
      const selected = current.aiAssignments[fn] || "agent:muse";
      if (isAgentRef(selected)) {
        current.events.unshift({
          id: `evento-${Date.now()}`, at: new Date().toISOString(), accountId: "",
          type: "tarefa_ia", detail: `${selected}: ${prompt}`,
          status: "aguardando_agente",
        });
        const config = await saveSocialHub(g.db, g.profile.id, g.profile.email, current);
        return NextResponse.json({
          ok: true, config,
          result: {
            queued: true,
            text: "Tarefa registrada para o agente selecionado. Ela não foi fingida como executada; o agente executa pela fila/conexão dele.",
          },
        });
      }
      const aiDb = aiAdmin() || g.db;
      const ai = await loadHub(aiDb);
      ai.purposeModels = { ...ai.purposeModels, social_media: [selected] };
      const account = current.accounts.find((item) => item.id === body.accountId);
      const client = current.clients.find((item) => item.id === body.clientId);
      const clientPackage = client
        ? current.packages.find((item) => item.id === client.packageId) : null;
      const clientAssets = client ? current.clientAssets
        .filter((item) => item.clientId === client.id)
        .map((item) => `${item.kind}: ${item.title}${item.usageConfirmed ? "" : " (uso NÃO confirmado)"}`)
        .join("\n") : "";
      const patterns = current.patterns
        .filter((p) => !account || p.accountId === account.id)
        .map((p) => `${p.name}: ${p.structure} Visual: ${p.visual} Edição: ${p.editing} CTA: ${p.cta}`)
        .join("\n");
      const result = await chatWithFallback(aiDb, ai, [
        { role: "system", content:
          "Você trabalha no Social Media Hub da InVertex Solutions. Responda em português brasileiro, direto e aplicável. Não invente métricas, prova social, resultados ou hashtags em alta. Modele ideias sem copiar concorrentes. Respeite aprovação humana antes de publicar ou prometer preço/desconto." },
        { role: "user", content:
          `Conta: ${account?.label || "não informada"} @${account?.handle || ""}\nTom: ${account?.tone || ""}\nPúblico: ${account?.audience || ""}\nObjetivo: ${account?.objective || ""}\nPadrões:\n${patterns}${client ? `\n\nCliente Makers: ${client.businessName} @${client.handle}\nPacote: ${clientPackage?.name || "a definir"} — ${clientPackage?.deliverables || ""}\nObjetivo: ${client.objective}\nOferta: ${client.offer}\nPalavra-chave: ${client.keyword}\nTom: ${client.tone}\nPúblico: ${client.audience}\nBanco do cliente:\n${clientAssets || "vazio"}` : ""}\n\nPedido: ${prompt}` },
      ], "social_media");
      current.events.unshift({
        id: `evento-${Date.now()}`, at: new Date().toISOString(),
        accountId: account?.id || "", type: "geracao_ia",
        detail: `${fn}: ${prompt}`, status: "concluido",
      });
      const config = await saveSocialHub(g.db, g.profile.id, g.profile.email, current);
      return NextResponse.json({ ok: true, config, result });
    }

    throw new Error("Ação inválida.");
  } catch (error) {
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : "Erro no Social Media Hub.",
    }, { status: 400 });
  }
}
