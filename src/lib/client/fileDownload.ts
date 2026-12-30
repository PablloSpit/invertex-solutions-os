"use client";
import { useSyncExternalStore } from "react";

/**
 * Baixar/compartilhar arquivo de verdade em qualquer aparelho.
 * No APK (WebView) blob: e navigator.share nao funcionam: quem salva
 * e compartilha e a ponte nativa InVertexNative (Downloads do
 * aparelho + folha de compartilhamento do Android).
 * No navegador: anchor com download / Web Share, como sempre.
 */
interface NativeFileBridge {
  saveFileBase64?: (name: string, mime: string, base64: string) => boolean;
  shareFileBase64?: (name: string, mime: string, base64: string, title: string) => boolean;
}

function nativeBridge(): NativeFileBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as unknown as { InVertexNative?: NativeFileBridge }).InVertexNative;
  return bridge && (bridge.saveFileBase64 || bridge.shareFileBase64) ? bridge : null;
}

export function isNativeApp(): boolean {
  return nativeBridge() !== null;
}

// A ponte nativa não muda enquanto a tela está aberta.
const noSubscription = () => () => {};

/** Compartilhar só existe no APK (folha nativa). Link/computador: só baixar. */
export function useIsNativeApp(): boolean {
  return useSyncExternalStore(noSubscription, isNativeApp, () => false);
}

const EXT_BY_MIME: Record<string,string> = {
  "application/pdf":".pdf","text/csv":".csv","text/plain":".txt",
  "text/markdown":".md","application/vnd.ms-excel":".xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":".xlsx",
  "image/png":".png","image/jpeg":".jpg",
};
export function normalizeFile(filename:string, blob:Blob):{name:string;mime:string}{
  const mime=(blob.type||"application/octet-stream").split(";")[0].trim().toLowerCase();
  let name=filename.trim()||"documento";
  const ext=EXT_BY_MIME[mime];
  if(ext && !name.toLowerCase().endsWith(ext)) name+=ext;
  return {name,mime};
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function browserDownload(filename: string, blob: Blob): boolean {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
  return true;
}

/** Salva o arquivo no aparelho (Downloads no APK, download no navegador). */
export async function saveBlob(filename: string, blob: Blob): Promise<boolean> {
  const bridge = nativeBridge();
  const file = normalizeFile(filename, blob);
  if (bridge?.saveFileBase64) {
    try {
      return bridge.saveFileBase64(file.name, file.mime, await toBase64(blob));
    } catch {
      return false;
    }
  }
  return browserDownload(file.name, blob);
}

/** Compartilha o arquivo; sem suporte, salva. Cancelar nao e erro. */
export async function shareBlob(
  filename: string, blob: Blob, title: string,
): Promise<"shared" | "saved" | "cancelled"> {
  const bridge = nativeBridge();
  const file = normalizeFile(filename, blob);
  if (bridge?.shareFileBase64) {
    try {
      const ok = bridge.shareFileBase64(file.name, file.mime, await toBase64(blob), title);
      if (ok) return "shared";
    } catch { /* cai para salvar abaixo */ }
    return (await saveBlob(filename, blob)) ? "saved" : "cancelled";
  }
  return (await saveBlob(filename, blob)) ? "saved" : "cancelled";
}
