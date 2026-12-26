import { randomBytes } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient as createPublicClient } from "@supabase/supabase-js";
import { supabasePublicKey, supabaseUrl } from "@/lib/supabase/config";
import { appBaseUrl, randomToken, sha256Hex } from "@/lib/server/products";
import { PORTAL_INVITE_DAYS } from "@/lib/domain/products";
import {
  PORTAL_PROVISIONAL_PASSWORD_EMAIL_NOTE, buildPortalAccessMessage,
  decidePortalProvision, normalizePortalEmail,
  type PortalAccessOrigin,
} from "@/lib/domain/portal-access";

/**
 * Provisionamento do acesso ao Portal do Cliente (26/12/2026).
 *
 * Fluxo definido pelo Pabllo: venda finalizada/contrato gerado/
 * pagamento Cakto identificado gera o acesso com o e-mail da compra;
 * link único de convite (uso único, 7 dias, hash SHA-256 no banco);
 * senha provisória no Supabase Auth; primeiro acesso obriga criar a
 * senha definitiva (flag no user_metadata + coluna da migration 051).
 *
 * E-mail: o que sai de verdade é o convite/link do Supabase Auth
 * (inviteUserByEmail ou link mágico). A senha provisória NÃO vai por
 * e-mail — não há provedor próprio configurado; ela volta uma única
 * vez para a equipe enviar pelo canal combinado (mensagem pronta).
 * Nada é simulado: emailSent só é true quando o Supabase aceita.
 *
 * Idempotente: acesso ativo ou convite pendente válido não são
 * resetados por renovação/mensalidade; reenvio manual usa force.
 * E-mail de usuário interno ativo nunca tem a senha tocada.
 */

export interface PortalProvisionResult {
  status: "criado" | "ja_ativo" | "convite_pendente" | "recusado";
  reason: string;
  email: string;
  inviteUrl: string | null;
  /** Só na criação/reenvio; nunca gravada em banco/log. */
  provisionalPassword: string | null;
  message: string | null;
  emailSent: boolean;
  warning: string | null;
}

function provisionalPassword(): string {
  // Legível para ditar/copiar, sem caracteres ambíguos (0/O, 1/l/I).
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(12);
  let out = "";
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  return `Inv-${out.slice(0, 6)}-${out.slice(6)}`;
}

async function findAuthUserByEmail(
  admin: SupabaseClient, email: string,
): Promise<User | null> {
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page, perPage: 1000,
    });
    if (error || !data) return null;
    const found = data.users.find(
      (user) => normalizePortalEmail(user.email) === email);
    if (found) return found;
    if (data.users.length < 1000) return null;
  }
  return null;
}

export async function provisionPortalAccess(
  admin: SupabaseClient,
  input: {
    clientId: string;
    email: string | null | undefined;
    displayName?: string | null;
    invitedBy?: string | null;
    origin: PortalAccessOrigin;
    contractId?: string | null;
    /** Reenvio manual explícito: novo link + nova senha provisória. */
    force?: boolean;
    request?: Request;
  },
): Promise<PortalProvisionResult> {
  const email = normalizePortalEmail(input.email);
  const base: PortalProvisionResult = {
    status: "recusado", reason: "", email, inviteUrl: null,
    provisionalPassword: null, message: null, emailSent: false,
    warning: null,
  };

  const { data: client } = await admin.from("clients")
    .select("id,company_name,contact_name,email")
    .eq("id", input.clientId).is("deleted_at", null).maybeSingle();
  if (!client) {
    return { ...base, reason: "Cliente não encontrado." };
  }

  const [{ data: existingUser }, { data: pendingInvite },
    { data: internalProfile }] = await Promise.all([
    admin.from("client_portal_users")
      .select("id,client_id,status").ilike("email", email).maybeSingle(),
    admin.from("client_portal_invites")
      .select("id,client_id,expires_at").ilike("email", email)
      .eq("status", "pending").maybeSingle(),
    admin.from("profiles")
      .select("id,status").ilike("email", email).maybeSingle(),
  ]);

  const { decision, reason } = decidePortalProvision({
    clientId: input.clientId,
    email,
    existingUser: existingUser
      ? {
        clientId: String(existingUser.client_id),
        status: String(existingUser.status),
      }
      : null,
    pendingInvite: pendingInvite
      ? {
        clientId: String(pendingInvite.client_id),
        expired: new Date(String(pendingInvite.expires_at)).getTime()
          <= Date.now(),
      }
      : null,
    internalActive: internalProfile?.status === "active",
    force: input.force,
  });
  if (decision === "ja_ativo") {
    return { ...base, status: "ja_ativo", reason };
  }
  if (decision === "convite_pendente") {
    return { ...base, status: "convite_pendente", reason };
  }
  if (decision !== "provisionar") {
    return { ...base, reason };
  }

  // Um token válido por vez: convite pendente anterior é revogado.
  await admin.from("client_portal_invites").update({
    status: "revoked", revoked_by: input.invitedBy ?? null,
    revoked_at: new Date().toISOString(),
  }).ilike("email", email).eq("status", "pending");

  const expiresAt = new Date(
    Date.now() + PORTAL_INVITE_DAYS * 86_400_000).toISOString();
  const displayName = input.displayName?.trim()
    || (client.contact_name as string | null) || null;
  const inviteInsert: Record<string, unknown> = {
    client_id: input.clientId, email, display_name: displayName,
    expires_at: expiresAt, invited_by: input.invitedBy ?? null,
  };
  let invite = (await admin.from("client_portal_invites")
    .insert({
      ...inviteInsert,
      origin: input.origin,
      contract_id: input.contractId ?? null,
      provisional_password_issued_at: new Date().toISOString(),
    })
    .select("id").maybeSingle()).data;
  if (!invite) {
    // Migration 051 ainda não aplicada: convite essencial sem as
    // colunas novas (origem/senha provisória ficam no retorno/log).
    invite = (await admin.from("client_portal_invites")
      .insert(inviteInsert).select("id").maybeSingle()).data;
  }
  if (!invite) {
    return { ...base, reason: "Não foi possível criar o convite do portal." };
  }
  const inviteId = String((invite as { id: string }).id);
  const token = randomToken();
  const { error: tokenError } = await admin
    .from("client_portal_invite_tokens")
    .insert({ invite_id: inviteId, token_hash: sha256Hex(token) });
  if (tokenError) {
    await admin.from("client_portal_invites")
      .update({ status: "revoked", revoked_at: new Date().toISOString() })
      .eq("id", inviteId);
    return { ...base, reason: "Não foi possível proteger o convite do portal." };
  }

  const inviteUrl = `${appBaseUrl(input.request)}/portal/convite/${token}`;
  const password = provisionalPassword();
  const metadata = {
    portal_client_id: input.clientId,
    portal_must_change_password: true,
  };

  // 1) Convite do Supabase Auth: cria a conta (se nova) e envia o
  // e-mail com o link único. 2) Conta já existente: localiza, define a
  // senha provisória e envia link mágico para o mesmo convite.
  let emailSent = false;
  let authUserId: string | null = null;
  const invited = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: inviteUrl,
    data: metadata,
  });
  if (!invited.error && invited.data?.user) {
    emailSent = true;
    authUserId = invited.data.user.id;
  } else {
    const existing = await findAuthUserByEmail(admin, email);
    authUserId = existing?.id ?? null;
    if (authUserId) {
      const publicClient = createPublicClient(supabaseUrl, supabasePublicKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const otp = await publicClient.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: inviteUrl },
      });
      emailSent = !otp.error;
    }
  }

  let passwordSet = false;
  if (authUserId) {
    const existing = await admin.auth.admin.getUserById(authUserId)
      .catch(() => null);
    const currentMetadata = existing?.data?.user?.user_metadata ?? {};
    const updated = await admin.auth.admin.updateUserById(authUserId, {
      password,
      email_confirm: true,
      user_metadata: { ...currentMetadata, ...metadata },
    });
    passwordSet = !updated.error;
  }

  // Reenvio para quem já tinha acesso ativo: volta a exigir troca de
  // senha no próximo acesso (coluna da 051; sem ela, vale o metadata).
  if (existingUser?.status === "active") {
    await admin.from("client_portal_users")
      .update({ must_change_password: true })
      .eq("id", String(existingUser.id))
      .then(() => undefined, () => undefined);
  }

  // Contrato da venda já nasce visível no portal (serviço/vencimentos),
  // com as parcelas dele; o resto continua liberação item a item.
  if (input.contractId) {
    await admin.from("contracts").update({ portal_visible: true })
      .eq("id", input.contractId).eq("client_id", input.clientId)
      .then(() => undefined, () => undefined);
    await admin.from("payments").update({ portal_visible: true })
      .eq("contract_id", input.contractId).eq("client_id", input.clientId)
      .then(() => undefined, () => undefined);
    await admin.from("projects").update({ portal_visible: true })
      .eq("contract_id", input.contractId).eq("client_id", input.clientId)
      .then(() => undefined, () => undefined);
  }

  await admin.from("client_portal_invites").update({
    email_sent_at: emailSent ? new Date().toISOString() : null,
    email_status: emailSent ? "enviado" : "falhou",
  }).eq("id", inviteId).then(() => undefined, () => undefined);

  await admin.from("portal_access_logs").insert({
    client_id: input.clientId,
    action: "access_provisioned",
    entity: "client_portal_invites",
    entity_id: inviteId,
    detail: {
      origem: input.origin, emailSent, senhaProvisoriaDefinida: passwordSet,
      contrato: input.contractId ?? null,
    },
  }).then(() => undefined, () => undefined);

  const warning = [
    emailSent
      ? null
      : "O e-mail com o link não saiu agora; envie a mensagem pronta abaixo.",
    passwordSet
      ? PORTAL_PROVISIONAL_PASSWORD_EMAIL_NOTE
      : "Não foi possível definir a senha provisória no Supabase Auth; "
        + "o cliente entra pelo link único e cria a senha no primeiro acesso.",
  ].filter(Boolean).join(" ");

  return {
    status: "criado",
    reason: "Acesso ao portal gerado.",
    email,
    inviteUrl,
    provisionalPassword: passwordSet ? password : null,
    message: buildPortalAccessMessage({
      companyName: client.company_name as string | null,
      email, inviteUrl, provisionalPassword: password,
    }),
    emailSent,
    warning,
  };
}
