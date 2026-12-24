import type { SupabaseClient } from "@supabase/supabase-js";
import {
  decryptSecret, encryptSecret, type GoogleBusinessConfig,
} from "@/lib/server/products";
import {
  GOOGLE_BUSINESS_SCOPE, GOOGLE_REVIEWS_API,
} from "@/lib/domain/products";

/**
 * Business Profile Reviews API oficial (v1alpha).
 * OAuth do cliente com escopo business.manage; senha nunca é pedida.
 * Avaliações/respostas só para local verificado. Sem credencial,
 * autorização ou location_id, nada é simulado.
 */

const STAR: Record<string, number> = {
  ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5,
};

export function googleAuthUrl(
  config: GoogleBusinessConfig, state: string,
): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: GOOGLE_BUSINESS_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

async function tokenRequest(
  config: GoogleBusinessConfig, body: Record<string, string>,
): Promise<TokenResponse> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      ...body,
    }),
  });
  const payload = await response.json().catch(() => ({})) as TokenResponse;
  if (!response.ok || !payload.access_token) {
    throw new Error(
      payload.error_description || payload.error
      || "Google recusou a autorização. Confira credencial, redirect e consentimento.");
  }
  return payload;
}

export async function exchangeGoogleCode(
  config: GoogleBusinessConfig, code: string,
): Promise<TokenResponse> {
  return tokenRequest(config, {
    code, grant_type: "authorization_code",
    redirect_uri: config.redirectUri,
  });
}

export async function storeGoogleTokens(
  admin: SupabaseClient, connectionId: string, tokens: TokenResponse,
): Promise<void> {
  const access = tokens.access_token
    ? encryptSecret(tokens.access_token) : null;
  const refresh = tokens.refresh_token
    ? encryptSecret(tokens.refresh_token) : null;
  const { data: existing } = await admin.from("google_business_tokens")
    .select("connection_id").eq("connection_id", connectionId).maybeSingle();
  const row: Record<string, unknown> = {
    connection_id: connectionId,
    access_ciphertext: access?.ciphertext ?? null,
    access_iv: access?.iv ?? null,
    access_auth_tag: access?.authTag ?? null,
    access_expires_at: tokens.expires_in
      ? new Date(Date.now() + tokens.expires_in * 1000).toISOString() : null,
    key_version: 1,
  };
  if (refresh) {
    row.refresh_ciphertext = refresh.ciphertext;
    row.refresh_iv = refresh.iv;
    row.refresh_auth_tag = refresh.authTag;
  } else if (!existing) {
    throw new Error(
      "Google não devolveu refresh token. Autorize de novo aceitando o consentimento completo.");
  }
  const { error } = await admin.from("google_business_tokens")
    .upsert(row, { onConflict: "connection_id" });
  if (error) throw new Error("Não foi possível guardar a autorização cifrada.");
}

export async function validGoogleAccessToken(
  admin: SupabaseClient, connectionId: string,
  config: GoogleBusinessConfig,
): Promise<string> {
  const { data: row } = await admin.from("google_business_tokens")
    .select("*").eq("connection_id", connectionId).maybeSingle();
  if (!row) {
    throw new Error("Cliente ainda não autorizou o Google Business Profile.");
  }
  if (row.access_ciphertext && row.access_expires_at
    && new Date(row.access_expires_at).getTime() > Date.now() + 60_000) {
    return decryptSecret({
      ciphertext: row.access_ciphertext, iv: row.access_iv,
      authTag: row.access_auth_tag,
    });
  }
  if (!row.refresh_ciphertext) {
    throw new Error("Autorização Google expirada sem refresh token. Autorize de novo.");
  }
  const refreshToken = decryptSecret({
    ciphertext: row.refresh_ciphertext, iv: row.refresh_iv,
    authTag: row.refresh_auth_tag,
  });
  const tokens = await tokenRequest(config, {
    refresh_token: refreshToken, grant_type: "refresh_token",
  });
  await storeGoogleTokens(admin, connectionId, tokens);
  return tokens.access_token as string;
}

interface GoogleReview {
  name?: string;
  reviewId?: string;
  reviewer?: { displayName?: string; profilePhotoUrl?: string };
  starRating?: string;
  comment?: string;
  createTime?: string;
  updateTime?: string;
  reviewReply?: { comment?: string; updateTime?: string };
}

export async function syncGoogleReviews(
  admin: SupabaseClient,
  connection: { id: string; location_id: string | null },
  config: GoogleBusinessConfig,
): Promise<{ count: number; averageRating: number | null }> {
  if (!connection.location_id || !/^\d+$/.test(connection.location_id)) {
    throw new Error(
      "Informe o location_id numérico do perfil verificado antes de sincronizar.");
  }
  const accessToken = await validGoogleAccessToken(
    admin, connection.id, config);
  let pageToken: string | undefined;
  let total = 0;
  let averageRating: number | null = null;
  let reviewCount: number | null = null;

  do {
    const params = new URLSearchParams({
      pageSize: "50", orderBy: "updateTime desc",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await fetch(
      `${GOOGLE_REVIEWS_API}/locations/${connection.location_id}/reviews?${params}`,
      { headers: { authorization: `Bearer ${accessToken}` } },
    );
    const payload = await response.json().catch(() => ({})) as {
      reviews?: GoogleReview[]; averageRating?: number;
      totalReviewCount?: number; nextPageToken?: string;
      error?: { message?: string; status?: string };
    };
    if (!response.ok) {
      throw new Error(
        payload.error?.message
        || "Google recusou a leitura das avaliações. Confira perfil verificado, location_id e autorização.");
    }
    averageRating = payload.averageRating ?? averageRating;
    reviewCount = payload.totalReviewCount ?? reviewCount;
    const rows = (payload.reviews ?? [])
      .filter((review) => review.name && review.reviewId)
      .map((review) => ({
        connection_id: connection.id,
        external_name: review.name as string,
        external_review_id: review.reviewId as string,
        reviewer_name: review.reviewer?.displayName ?? null,
        reviewer_photo_url: review.reviewer?.profilePhotoUrl ?? null,
        star_rating: STAR[review.starRating ?? ""] ?? null,
        comment: review.comment ?? null,
        review_created_at: review.createTime ?? null,
        review_updated_at: review.updateTime ?? null,
        reply_comment: review.reviewReply?.comment ?? null,
        reply_updated_at: review.reviewReply?.updateTime ?? null,
        synced_at: new Date().toISOString(),
      }));
    if (rows.length) {
      const { error } = await admin.from("google_reviews")
        .upsert(rows, { onConflict: "connection_id,external_review_id" });
      if (error) throw new Error("Não foi possível gravar as avaliações sincronizadas.");
      total += rows.length;
    }
    pageToken = payload.nextPageToken;
  } while (pageToken);

  await admin.from("google_business_connections").update({
    status: "conectado", last_sync_at: new Date().toISOString(),
    last_error: null, average_rating: averageRating,
    review_count: reviewCount ?? total,
  }).eq("id", connection.id);
  return { count: total, averageRating };
}

export async function replyGoogleReview(
  admin: SupabaseClient,
  connection: { id: string; location_id: string | null },
  review: { external_review_id: string },
  comment: string,
  config: GoogleBusinessConfig,
): Promise<{ comment: string; updateTime: string | null }> {
  if (!connection.location_id || !/^\d+$/.test(connection.location_id)) {
    throw new Error("Conexão sem location_id válido.");
  }
  const accessToken = await validGoogleAccessToken(
    admin, connection.id, config);
  const response = await fetch(
    `${GOOGLE_REVIEWS_API}/locations/${connection.location_id}`
    + `/reviews/${encodeURIComponent(review.external_review_id)}/reply`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ comment }),
    },
  );
  const payload = await response.json().catch(() => ({})) as {
    comment?: string; updateTime?: string;
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(
      payload.error?.message
      || "Google recusou a resposta. Nada foi publicado.");
  }
  return {
    comment: payload.comment ?? comment,
    updateTime: payload.updateTime ?? new Date().toISOString(),
  };
}
