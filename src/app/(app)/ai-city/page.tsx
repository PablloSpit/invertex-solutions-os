"use client";
import { useEffect } from "react";
/** AI City em moldura; no celular/APK gira para paisagem 16:9 só nesta aba. */
export default function Page() {
  useEffect(() => {
    const w = window as unknown as { InVertexNative?: { setLandscape?: (on: boolean) => void } };
    w.InVertexNative?.setLandscape?.(true);
    const lock = async () => { try { await document.documentElement.requestFullscreen?.(); await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.("landscape"); } catch { /* navegador sem trava: segue em retrato */ } };
    if (matchMedia("(pointer: coarse)").matches) { void lock(); addEventListener("pointerdown", () => void lock(), { once: true }); }
    return () => { w.InVertexNative?.setLandscape?.(false); try { screen.orientation.unlock(); } catch { /* ok */ } if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  }, []);
  return (
    <div className="ai-city">
      <iframe src="/cidade-3d/index.html?v=city19" title="AI City, a cidade da InVertex Solutions" allow="fullscreen" />
    </div>
  );
}
