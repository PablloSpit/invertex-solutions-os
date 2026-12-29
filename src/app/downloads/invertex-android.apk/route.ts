import { readFile } from "node:fs/promises";
import path from "node:path";
export async function GET() {
  // APK em partes b64 (o arquivo inteiro estoura o limite de push).
  const dir = path.join(process.cwd(), "src/lib/downloads");
  const parts = await Promise.all([0, 1, 2].map((i) =>
    readFile(path.join(dir, `invertex-android.apk.b64.part0${i}`), "utf8")));
  return new Response(Buffer.from(parts.join(""), "base64"), { headers: {
    "Content-Type": "application/vnd.android.package-archive",
    "Content-Disposition": 'attachment; filename="invertex-android.apk"' } });
}
