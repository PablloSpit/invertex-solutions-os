// Múltiplas telinhas: um processo por número (slot 1 a 10), sessão
// separada por slot. WHATSAPP_SLOTS="1,2,3" escolhe quais subir;
// padrão só o 1. Número novo só conecta ao escanear QR/digitar código.
// Vigia: telinha que sair do ar religa sozinha em 10s (com teto de
// tentativas seguidas para não virar loop de erro).
import { spawn } from "node:child_process";
const slots = (process.env.WHATSAPP_SLOTS || "1").split(",")
  .map((v) => Math.round(Number(v))).filter((n) => n >= 1 && n <= 10);

function startSlot(slot, attempt = 0) {
  const startedAt = Date.now();
  const child = spawn(process.execPath, ["src/index.mjs"], {
    stdio: "inherit",
    env: { ...process.env, WHATSAPP_SLOT: String(slot) },
  });
  child.on("exit", (code) => {
    const ranMs = Date.now() - startedAt;
    const nextAttempt = ranMs > 5 * 60 * 1000 ? 0 : attempt + 1;
    console.log(`slot ${slot} saiu (${code})`);
    if (nextAttempt > 10) {
      console.log(`slot ${slot}: muitas quedas seguidas, vigia para `
        + "de religar. Confira o log e suba de novo.");
      return;
    }
    console.log(`slot ${slot}: vigia religa em 10s `
      + `(tentativa ${nextAttempt + 1})`);
    setTimeout(() => startSlot(slot, nextAttempt), 10_000);
  });
}

for (const slot of [...new Set(slots)].slice(0, 10)) {
  startSlot(slot);
}
