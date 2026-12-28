// Múltiplas telinhas: um processo por número (slot 1 a 10), sessão
// separada por slot. WHATSAPP_SLOTS="1,2,3" escolhe quais subir;
// padrão só o 1. Número novo só conecta ao escanear QR/digitar código.
import { spawn } from "node:child_process";
const slots = (process.env.WHATSAPP_SLOTS || "1").split(",")
  .map((v) => Math.round(Number(v))).filter((n) => n >= 1 && n <= 10);
for (const slot of [...new Set(slots)].slice(0, 10)) {
  const child = spawn(process.execPath, ["src/index.mjs"], {
    stdio: "inherit",
    env: { ...process.env, WHATSAPP_SLOT: String(slot) },
  });
  child.on("exit", (code) => console.log(`slot ${slot} saiu (${code})`));
}
