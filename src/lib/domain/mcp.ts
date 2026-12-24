import type { AgentScope } from "./agentBridge.ts";

/**
 * MCP remoto (Streamable HTTP, sem sessão) da ponte de agentes.
 * Só traduz JSON-RPC -> rotas internas /api/agent/* já existentes;
 * autenticação, escopos e isolamento por dono continuam nas rotas.
 */

export const MCP_PROTOCOL_VERSION = "2025-03-26";

export interface McpTool {
  name: string;
  title: string;
  description: string;
  scope: AgentScope;
  inputSchema: Record<string, unknown>;
}

const taskId = { type: "string", description: "ID da tarefa da sua fila." };

export const MCP_TOOLS: McpTool[] = [
  {
    name: "list_pending_tasks",
    title: "Listar tarefas pendentes",
    description: "Lista as tarefas de busca aguardando na fila do dono da chave.",
    scope: "tasks:read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "claim_task",
    title: "Assumir tarefa",
    description: "Assume uma tarefa da sua fila para executar.",
    scope: "tasks:work",
    inputSchema: {
      type: "object", properties: { taskId },
      required: ["taskId"], additionalProperties: false,
    },
  },
  {
    name: "submit_leads",
    title: "Devolver leads",
    description:
      "Devolve os leads encontrados de uma tarefa assumida. Entram aguardando aprovação manual do dono; repetidos e inválidos são descartados e reportados.",
    scope: "tasks:work",
    inputSchema: {
      type: "object",
      properties: {
        taskId,
        leads: {
          type: "array", minItems: 1,
          items: { type: "object", additionalProperties: true },
          description: "Leads com companyName, cidade, contato e lastActivityAt (ver docs/CONEXOES-IA.md).",
        },
      },
      required: ["taskId", "leads"], additionalProperties: false,
    },
  },
  {
    name: "complete_task",
    title: "Concluir tarefa",
    description: "Conclui a tarefa assumida; o lote vai para aprovação manual do dono.",
    scope: "tasks:work",
    inputSchema: {
      type: "object",
      properties: {
        taskId,
        resultCount: { type: "number", description: "Opcional: leads devolvidos." },
      },
      required: ["taskId"], additionalProperties: false,
    },
  },
  {
    name: "fail_task",
    title: "Registrar falha",
    description: "Marca a tarefa assumida como erro, com o motivo visível para o dono.",
    scope: "tasks:work",
    inputSchema: {
      type: "object",
      properties: {
        taskId,
        error: { type: "string", description: "Motivo da falha." },
      },
      required: ["taskId"], additionalProperties: false,
    },
  },
];

export function mcpTool(name: unknown): McpTool | null {
  return MCP_TOOLS.find((t) => t.name === name) ?? null;
}

/** Rota interna equivalente à ferramenta (mesma regra da ponte REST). */
export function mcpToolRoute(
  name: string, args: Record<string, unknown>,
): { method: "GET" | "POST"; path: string; body?: Record<string, unknown> } | null {
  const id = typeof args.taskId === "string" ? args.taskId.trim() : "";
  const encoded = encodeURIComponent(id);
  switch (name) {
    case "list_pending_tasks":
      return { method: "GET", path: "/api/agent/tasks" };
    case "claim_task":
      return id ? { method: "POST", path: `/api/agent/tasks/${encoded}/claim`, body: {} } : null;
    case "submit_leads":
      return id && Array.isArray(args.leads)
        ? { method: "POST", path: `/api/agent/tasks/${encoded}/leads`, body: { leads: args.leads } }
        : null;
    case "complete_task":
      return id ? {
        method: "POST", path: `/api/agent/tasks/${encoded}/complete`,
        body: typeof args.resultCount === "number" ? { resultCount: args.resultCount } : {},
      } : null;
    case "fail_task":
      return id ? {
        method: "POST", path: `/api/agent/tasks/${encoded}/fail`,
        body: { error: typeof args.error === "string" ? args.error : "" },
      } : null;
    default:
      return null;
  }
}

export interface JsonRpcRequest {
  jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown;
}

export function rpcResult(id: unknown, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}
export function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}
