import { NextResponse } from "next/server";
import { hasAgentScope } from "@/lib/domain/agentBridge";
import {
  MCP_PROTOCOL_VERSION, MCP_TOOLS, mcpTool, mcpToolRoute,
  rpcError, rpcResult, type JsonRpcRequest,
} from "@/lib/domain/mcp";
import { authenticateAgent } from "@/lib/server/agentAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * MCP remoto (Streamable HTTP, sem sessão) para Codex, Claude Code e
 * outras IAs — preparado, nenhuma conexão é feita pelo sistema.
 * Autenticação: a mesma chave de agente por pessoa (Bearer), com
 * provedor/escopos/validade. Cada ferramenta chama a rota interna
 * equivalente de /api/agent/* com a mesma chave, então isolamento por
 * dono e aprovação manual valem igual. Sem chave válida: 401.
 */
export async function POST(request: Request) {
  const auth = await authenticateAgent(request);
  if (!auth.ok) {
    return NextResponse.json(
      rpcError(null, -32001, auth.error), { status: auth.status });
  }
  let rpc: JsonRpcRequest;
  try {
    rpc = (await request.json()) as JsonRpcRequest;
  } catch {
    return NextResponse.json(rpcError(null, -32700, "JSON inválido."), { status: 400 });
  }
  const id = rpc.id ?? null;
  const method = typeof rpc.method === "string" ? rpc.method : "";
  const params = (rpc.params ?? {}) as Record<string, unknown>;

  if (method === "initialize") {
    return NextResponse.json(rpcResult(id, {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: { name: "invertex-solutions", version: "1.0.0" },
      instructions:
        "Consulte get_master_brain antes de qualquer tarefa. Fila de buscas do dono da chave. Leads devolvidos aguardam aprovação manual; nada é enviado automaticamente.",
    }));
  }
  if (method.startsWith("notifications/")) {
    return new NextResponse(null, { status: 202 });
  }
  if (method === "ping") return NextResponse.json(rpcResult(id, {}));
  if (method === "tools/list") {
    return NextResponse.json(rpcResult(id, {
      tools: MCP_TOOLS
        .filter((tool) => hasAgentScope(auth.agent.scopes, tool.scope))
        .map(({ name, title, description, inputSchema }) =>
          ({ name, title, description, inputSchema })),
    }));
  }
  if (method === "tools/call") {
    const tool = mcpTool(params.name);
    if (!tool) {
      return NextResponse.json(rpcError(id, -32602, "Ferramenta desconhecida."));
    }
    if (!hasAgentScope(auth.agent.scopes, tool.scope)) {
      return NextResponse.json(rpcResult(id, {
        isError: true,
        content: [{ type: "text", text: "Esta chave não tem permissão para esta ferramenta." }],
      }));
    }
    const args = (params.arguments ?? {}) as Record<string, unknown>;
    const route = mcpToolRoute(tool.name, args);
    if (!route) {
      return NextResponse.json(rpcResult(id, {
        isError: true,
        content: [{ type: "text", text: "Argumentos inválidos para esta ferramenta." }],
      }));
    }
    const authorization = request.headers.get("authorization") ?? "";
    const response = await fetch(new URL(route.path, request.url), {
      method: route.method,
      headers: {
        authorization,
        ...(route.body ? { "content-type": "application/json" } : {}),
      },
      body: route.body ? JSON.stringify(route.body) : undefined,
    }).catch(() => null);
    if (!response) {
      return NextResponse.json(rpcResult(id, {
        isError: true,
        content: [{ type: "text", text: "Falha interna ao executar a ferramenta." }],
      }));
    }
    const payload = await response.json().catch(() => null) as
      { ok?: boolean; error?: string } | null;
    return NextResponse.json(rpcResult(id, {
      isError: !response.ok || payload?.ok === false,
      content: [{
        type: "text",
        text: JSON.stringify(payload ?? { ok: false, error: "Resposta vazia." }),
      }],
      structuredContent: payload ?? undefined,
    }));
  }
  return NextResponse.json(rpcError(id, -32601, "Método não suportado."));
}

export async function GET() {
  return NextResponse.json(
    rpcError(null, -32000, "Use POST (Streamable HTTP sem sessão)."),
    { status: 405 });
}
