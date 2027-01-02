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
    name: "get_master_brain",
    title: "Consultar o Cérebro Mestre",
    description:
      "Consulte antes de qualquer tarefa: oferta e preços oficiais, tom, regras, objeções e o "
      + "que nunca fazer. Com clientId, traz também o contexto daquele cliente. Só leitura.",
    scope: "tasks:read",
    inputSchema: {
      type: "object",
      properties: { clientId: { type: "string", description: "Opcional: ID do cliente da tarefa." } },
      additionalProperties: false,
    },
  },
  {
    name: "report_status",
    title: "Informar o que está fazendo",
    description:
      "Mostra esta sessão na City do dono da chave. Envie só um título curto, sem código, "
      + "conversa, chave ou dado de cliente. Repita a cada mudança; sem notícia por 10 minutos "
      + "a sessão aparece sem sinal.",
    scope: "tasks:read",
    inputSchema: {
      type: "object",
      properties: {
        session: { type: "string", description: "Nome fixo desta sessão." },
        title: { type: "string", description: "Tarefa atual em até 60 letras." },
        state: {
          type: "string",
          enum: ["construindo", "pesquisando", "processando", "pensando", "precisa", "concluido"],
        },
      },
      required: ["session", "title", "state"], additionalProperties: false,
    },
  },
  {
    name: "list_pending_tasks",
    title: "Listar tarefas pendentes",
    description:
      "Lista as tarefas aguardando na fila do dono da chave. Sem taskType, só busca. "
      + "taskType site_generation lista os sites do Studio: demonstrativo é da Muse, "
      + "final de cliente é do Claude Code — cada chave só enxerga os sites do seu executor, "
      + "com briefing, especificações, plano de skills e comando oficial em filters.brief.",
    scope: "tasks:read",
    inputSchema: {
      type: "object",
      properties: {
        taskType: {
          type: "string", enum: ["search", "site_generation", "all"],
          description: "Tipo de tarefa: search (padrão), site_generation ou all.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "claim_task",
    title: "Assumir tarefa",
    description:
      "Assume uma tarefa da sua fila para executar. Site do Studio só pode ser assumido "
      + "pelo executor dele (demonstrativo: Muse; final de cliente: Claude Code).",
    scope: "tasks:work",
    inputSchema: {
      type: "object", properties: { taskId },
      required: ["taskId"], additionalProperties: false,
    },
  },
  {
    name: "submit_site",
    title: "Devolver site do Studio",
    description:
      "Devolve o site construído de uma tarefa site_generation assumida (HTML único e "
      + "autocontido). Entra aguardando aprovação do dono no Studio; nada publica sozinho. "
      + "summary curto com as skills usadas e a evidência de verificação.",
    scope: "tasks:work",
    inputSchema: {
      type: "object",
      properties: {
        taskId,
        html: {
          type: "string",
          description: "HTML completo e autocontido do site (CSS/JS embutidos, até 1,5 MB).",
        },
        summary: {
          type: "string",
          description: "Resumo curto: skills usadas, verificação feita e pendências reais.",
        },
      },
      required: ["taskId", "html"], additionalProperties: false,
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
    description:
      "Conclui a tarefa de busca assumida; o lote vai para aprovação manual do dono. "
      + "Site do Studio não conclui por aqui: devolva com submit_site.",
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
    case "get_master_brain": {
      const client = typeof args.clientId === "string" ? args.clientId.trim() : "";
      return { method: "GET", path: client
        ? `/api/agent/cerebro?cliente=${encodeURIComponent(client)}` : "/api/agent/cerebro" };
    }
    case "report_status":
      return typeof args.session === "string" && typeof args.title === "string"
        && typeof args.state === "string"
        ? { method: "POST", path: "/api/agent/estado",
          body: { session: args.session, title: args.title, state: args.state } }
        : null;
    case "list_pending_tasks": {
      const type = typeof args.taskType === "string" ? args.taskType : "";
      return {
        method: "GET",
        path: ["site_generation", "all"].includes(type)
          ? `/api/agent/tasks?type=${type}` : "/api/agent/tasks",
      };
    }
    case "claim_task":
      return id ? { method: "POST", path: `/api/agent/tasks/${encoded}/claim`, body: {} } : null;
    case "submit_site":
      return id && typeof args.html === "string" && args.html.trim()
        ? {
          method: "POST", path: `/api/agent/tasks/${encoded}/site`,
          body: {
            html: args.html,
            ...(typeof args.summary === "string" && args.summary.trim()
              ? { summary: args.summary } : {}),
          },
        }
        : null;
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
