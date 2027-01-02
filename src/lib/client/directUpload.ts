"use client";
import { createClient } from "@/lib/supabase/client";
import { uploadErrorMessage, type PreparedUpload } from "@/lib/domain/upload-direct";

/** Manda o arquivo do aparelho direto ao armazenamento privado. */
export async function sendDirectUpload(
  bucket: string, prepared: PreparedUpload, file: File,
): Promise<void> {
  const client = createClient();
  if (!client) throw new Error("Sistema sem conexão agora. Tente de novo em instantes.");
  const { error } = await client.storage.from(bucket).uploadToSignedUrl(
    prepared.path, prepared.token, file,
    { contentType: file.type || "application/octet-stream" });
  if (error) throw new Error(uploadErrorMessage(error.message, file.name));
}
