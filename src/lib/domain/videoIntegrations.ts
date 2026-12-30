/**
 * Base das integrações dos vídeos (30/12/2026) + OpenCode.
 * Estado honesto: nada aqui finge conexão. "conectado" só quando a
 * credencial existe no servidor E o teste real foi registrado; sem
 * chave, o estado é "não conectado" com o passo que falta.
 * Segredo nunca sai daqui: só booleanos de presença.
 */
export type VideoIntegrationId =
  | "opencode" | "paperclip" | "codex-review" | "whatsapp-api";

export interface VideoIntegration {
  id: VideoIntegrationId;
  name: string;
  role: string;
  /** Variável de ambiente que liga a integração, quando houver. */
  envKey?: string;
  /** O que falta para conectar de verdade. */
  missing: string;
  rule: string;
}

export const VIDEO_INTEGRATIONS: VideoIntegration[] = [
  { id: "opencode", name: "OpenCode (IAs free)", role: "Orquestrador/executor de tarefas simples e de baixo risco, para não gastar Claude Code/Codex em coisa pequena.", envKey: "OPENCODE_API_KEY", missing: "Pabllo criar a conta OpenCode, gerar a chave e colar na Vercel (Production) como OPENCODE_API_KEY, sem mandar no chat.", rule: "Tarefa simples vai para o OpenCode; se falhar ou crescer, sobe para o Claude Code. Entrega sempre revisada. Não publica, não faz deploy, não envia mensagem a cliente sozinho." },
  { id: "paperclip", name: "Paperclip", role: "Referência de orquestração da AI City: organograma, metas, fila, orçamento, aprovações e custo por agente.", missing: "Revisão de segurança antes de qualquer teste real; projeto novo e instável.", rule: "Só referência de desenho. Não substitui o sistema nem roda em produção sem aprovação." },
  { id: "codex-review", name: "Codex revisando o Claude Code", role: "Plugin oficial openai/codex-plugin-cc: /codex:review, /codex:adversarial-review, /codex:rescue.", missing: "Instalar o plugin no notebook e fazer 1 revisão manual registrada.", rule: "Revisão manual em ponto crítico. Loop automático Claude↔Codex proibido (drena limite)." },
  { id: "whatsapp-api", name: "WhatsApp API (projetos GitHub)", role: "Candidatos avaliados: Evolution API, WAHA, WPPConnect, Baileys, whatsapp-web.js, Venom, GOWA.", missing: "Teste real lado a lado em número secundário antes de qualquer troca do worker atual.", rule: "Não trocar o worker sem prova. Maioria é WhatsApp Web não oficial: risco de bloqueio continua. Número oficial futuro: API oficial da Meta." },
];

/** Presença de credencial no servidor (só booleano, nunca o valor). */
export function videoIntegrationStatus(env: Record<string, string | undefined>) {
  return VIDEO_INTEGRATIONS.map((i) => ({
    id: i.id, name: i.name, role: i.role, rule: i.rule,
    connected: i.envKey ? Boolean(env[i.envKey]) : false,
    state: i.envKey
      ? (env[i.envKey] ? "chave presente, aguardando teste real" : "não conectado")
      : "referência/base pronta, sem conexão automática",
    missing: i.envKey && env[i.envKey] ? "Executar 1 tarefa simples real de ponta a ponta e registrar." : i.missing,
  }));
}

export type TaskRoute = "opencode" | "claude-code";
/** Roteamento: simples+baixo risco → OpenCode free; resto → Claude Code. */
export function routeAgentTask(t: { complexity: "simples" | "complexa"; risk: "baixo" | "alto"; touchesCredential?: boolean; publishes?: boolean; sendsToClient?: boolean }): { route: TaskRoute; review: "codex-ou-claude"; reason: string } {
  if (t.touchesCredential || t.publishes || t.sendsToClient)
    return { route: "claude-code", review: "codex-ou-claude", reason: "Credencial, publicação ou envio a cliente nunca vai para IA free." };
  if (t.complexity === "simples" && t.risk === "baixo")
    return { route: "opencode", review: "codex-ou-claude", reason: "Tarefa simples de baixo risco: OpenCode free executa, revisão obrigatória." };
  return { route: "claude-code", review: "codex-ou-claude", reason: "Tarefa complexa ou de risco: Claude Code implementa, Codex revisa." };
}
