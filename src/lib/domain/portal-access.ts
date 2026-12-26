/**
 * Regras puras do acesso automático ao Portal do Cliente (26/12/2026,
 * pedido do Pabllo): venda finalizada/contrato gerado/pagamento Cakto
 * identificado gera o acesso com o e-mail da compra, link único de
 * convite, senha provisória e troca obrigatória no primeiro acesso.
 * Sem banco/rede aqui: o servidor repete as travas que importam.
 */

export type PortalAccessOrigin = "manual" | "cakto" | "contrato";

export const PORTAL_ACCESS_ORIGIN_LABEL: Record<PortalAccessOrigin, string> = {
  manual: "Envio manual",
  cakto: "Automático · venda Cakto",
  contrato: "Automático · contrato gerado",
};

/**
 * A senha provisória NÃO vai por e-mail: o projeto não tem provedor de
 * e-mail próprio (só o e-mail de convite/link do Supabase Auth). Ela é
 * exibida uma única vez para a equipe enviar pelo canal combinado.
 */
export const PORTAL_PROVISIONAL_PASSWORD_EMAIL_NOTE =
  "A senha provisória não é enviada por e-mail (sem provedor de e-mail "
  + "configurado para isso): copie a mensagem pronta e envie ao cliente "
  + "pelo canal combinado. O e-mail que sai é o do Supabase Auth, com o "
  + "link único de acesso.";

export function normalizePortalEmail(
  value: string | null | undefined,
): string {
  return (value ?? "").trim().toLowerCase();
}

export function isValidPortalEmail(
  value: string | null | undefined,
): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizePortalEmail(value));
}

export type PortalProvisionDecision =
  | "provisionar"
  | "ja_ativo"
  | "convite_pendente"
  | "outro_cliente"
  | "usuario_interno"
  | "sem_cliente"
  | "sem_email";

/**
 * Decide se o acesso automático pode ser gerado. Renovação/mensalidade
 * confirmada de novo NÃO reseta senha de quem já entrou nem gera outro
 * convite enquanto um pendente válido existe; reenvio é ação manual
 * explícita (force).
 */
export function decidePortalProvision(input: {
  clientId: string | null | undefined;
  email: string | null | undefined;
  existingUser?: { clientId: string; status: string } | null;
  pendingInvite?: { clientId: string; expired: boolean } | null;
  internalActive?: boolean;
  force?: boolean;
}): { decision: PortalProvisionDecision; reason: string } {
  if (!input.clientId) {
    return {
      decision: "sem_cliente",
      reason: "Pagamento sem cliente identificado: acesso não gerado "
        + "(fila de não identificados, sem criar cliente automático).",
    };
  }
  if (!isValidPortalEmail(input.email)) {
    return {
      decision: "sem_email",
      reason: "Compra sem e-mail válido: acesso não gerado.",
    };
  }
  if (input.internalActive) {
    return {
      decision: "usuario_interno",
      reason: "Este e-mail é de usuário interno ativo; senha dele nunca "
        + "é alterada pelo portal.",
    };
  }
  const existing = input.existingUser;
  if (existing && existing.status === "active"
    && existing.clientId !== input.clientId) {
    return {
      decision: "outro_cliente",
      reason: "Este e-mail já está vinculado a outro cliente no portal.",
    };
  }
  if (existing && existing.status === "active" && !input.force) {
    return {
      decision: "ja_ativo",
      reason: "Cliente já tem acesso ativo ao portal; nada foi alterado.",
    };
  }
  const pending = input.pendingInvite;
  if (pending && !pending.expired && !input.force) {
    if (pending.clientId !== input.clientId) {
      return {
        decision: "outro_cliente",
        reason: "Já existe convite pendente deste e-mail para outro cliente.",
      };
    }
    return {
      decision: "convite_pendente",
      reason: "Convite de acesso já enviado e ainda válido; "
        + "não foi gerado outro.",
    };
  }
  return { decision: "provisionar", reason: "Gerar acesso ao portal." };
}

/** Senha definitiva do cliente: mínima, com letra e número. */
export function validatePortalPassword(
  password: string,
  provisionalPassword?: string | null,
): { ok: boolean; error: string | null } {
  if (password.length < 8) {
    return { ok: false, error: "A senha precisa de pelo menos 8 caracteres." };
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return {
      ok: false,
      error: "Use letras e números na senha (ex.: empresa2026).",
    };
  }
  if (provisionalPassword && password === provisionalPassword) {
    return {
      ok: false,
      error: "A nova senha não pode ser a senha provisória.",
    };
  }
  return { ok: true, error: null };
}

/** Flag de troca obrigatória guardada no user_metadata do Supabase Auth. */
export function portalMustChangePassword(
  metadata: Record<string, unknown> | null | undefined,
): boolean {
  return metadata?.portal_must_change_password === true;
}

/** Mensagem pronta para enviar ao cliente (WhatsApp/e-mail manual). */
export function buildPortalAccessMessage(input: {
  companyName?: string | null;
  email: string;
  inviteUrl: string;
  provisionalPassword: string;
}): string {
  const empresa = input.companyName?.trim();
  return [
    `Olá${empresa ? `, ${empresa}` : ""}! Seu acesso ao Portal do Cliente `
      + "da InVertex Solutions já está pronto.",
    "",
    `Link de acesso (uso único, válido por 7 dias): ${input.inviteUrl}`,
    `E-mail: ${normalizePortalEmail(input.email)}`,
    `Senha provisória: ${input.provisionalPassword}`,
    "",
    "No primeiro acesso você cria a sua senha definitiva. No portal você "
      + "acompanha seu serviço, contrato, vencimentos, documentos e chamados.",
  ].join("\n");
}
