import { AGENT_PROVIDERS, AGENT_SCOPES } from "./agentBridge.ts";
import { MCP_PROTOCOL_VERSION, MCP_TOOLS } from "./mcp.ts";

/** Manifesto/OpenAPI público da ponte de agentes — sem nenhum segredo. */
export function agentManifest(origin: string) {
  return {
    name: "InVertex Solutions — Ponte de Agentes",
    description:
      "Fila por pessoa para Muse, Codex, Claude Code e outras IAs: buscas (leads aguardam aprovação manual) e geração de sites do Studio (preview aguardando aprovação do dono).",
    auth: {
      type: "bearer",
      header: "Authorization: Bearer <chave de agente>",
      note: "Chave gerada em Usuários > Conexões IA, exibida uma única vez; no banco fica só o hash.",
    },
    providers: AGENT_PROVIDERS.map((p) => p.id),
    scopes: AGENT_SCOPES.map((s) => s.id),
    mcp: {
      transport: "streamable-http",
      url: `${origin}/api/mcp`,
      protocolVersion: MCP_PROTOCOL_VERSION,
      tools: MCP_TOOLS.map((t) => t.name),
    },
    rest: {
      tasks: `${origin}/api/agent/tasks`,
      openapi: `${origin}/api/agent/openapi.json`,
    },
  };
}

export function agentOpenApi(origin: string) {
  const bearer = [{ agentKey: [] }];
  const taskId = {
    name: "id", in: "path", required: true, schema: { type: "string" },
  };
  const json = (description: string) => ({
    description,
    content: { "application/json": { schema: { type: "object" } } },
  });
  return {
    openapi: "3.1.0",
    info: {
      title: "InVertex Solutions — Ponte de Agentes",
      version: "1.0.0",
      description:
        "Cada chave só acessa a fila do dono dela. Sem chave válida: 401. Leads entram aguardando aprovação manual.",
    },
    servers: [{ url: origin }],
    components: {
      securitySchemes: {
        agentKey: { type: "http", scheme: "bearer" },
      },
    },
    paths: {
      "/api/mcp": {
        post: {
          summary: "MCP remoto (Streamable HTTP) — initialize, tools/list, tools/call",
          security: bearer,
          responses: { "200": json("Resposta JSON-RPC"), "401": json("Chave inválida") },
        },
      },
      "/api/agent/tasks": {
        get: {
          summary: "Tarefas pendentes do dono da chave (escopo tasks:read)",
          security: bearer,
          responses: { "200": json("Fila"), "401": json("Chave inválida") },
        },
      },
      "/api/agent/tasks/{id}/claim": {
        post: {
          summary: "Assumir tarefa (escopo tasks:work)",
          security: bearer, parameters: [taskId],
          responses: { "200": json("Tarefa assumida"), "404": json("Fora da sua fila") },
        },
      },
      "/api/agent/tasks/{id}/leads": {
        post: {
          summary: "Devolver leads da tarefa assumida (aguardando aprovação)",
          security: bearer, parameters: [taskId],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object", required: ["leads"],
                  properties: {
                    leads: { type: "array", items: { type: "object" } },
                  },
                },
              },
            },
          },
          responses: { "200": json("Inseridos/descartados") },
        },
      },
      "/api/agent/tasks/{id}/site": {
        post: {
          summary: "Devolver site gerado (HTML autocontido) da tarefa site_generation assumida",
          security: bearer, parameters: [taskId],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object", required: ["html"],
                  properties: {
                    html: { type: "string" },
                    summary: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": json("Geração aguardando aprovação") },
        },
      },
      "/api/agent/tasks/{id}/complete": {
        post: {
          summary: "Concluir tarefa assumida",
          security: bearer, parameters: [taskId],
          responses: { "200": json("Concluída") },
        },
      },
      "/api/agent/tasks/{id}/fail": {
        post: {
          summary: "Registrar falha da tarefa assumida",
          security: bearer, parameters: [taskId],
          responses: { "200": json("Erro registrado") },
        },
      },
      "/api/agent/check-leads": {
        post: {
          summary: "Conferir candidatos repetidos antes de devolver (escopo tasks:read)",
          security: bearer,
          responses: { "200": json("Resultados por candidato") },
        },
      },
    },
  };
}
