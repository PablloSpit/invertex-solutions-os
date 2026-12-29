import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
export async function GET() {
  // APK em partes b64 (o arquivo inteiro estoura o limite de push).
  // Le todas as partes presentes, em ordem: nunca servir binario
  // truncado quando o APK cresce e ganha uma parte nova.
  const dir = path.join(process.cwd(), "src/lib/downloads");
  const names = (await readdir(dir))
    .filter((f) => f.startsWith("invertex-android.apk.b64.part"))
    .sort();
  const parts = await Promise.all(names.map((f) =>
    readFile(path.join(dir, f), "utf8")));
  return new Response(Buffer.from(parts.join(""), "base64"), { headers: {
    "Content-Type": "application/vnd.android.package-archive",
    "Content-Disposition": 'attachment; filename="invertex-android.apk"' } });
}
