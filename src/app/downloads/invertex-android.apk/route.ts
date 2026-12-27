import { readFile } from "node:fs/promises";
import path from "node:path";
export async function GET() {
  const b64 = await readFile(path.join(process.cwd(), "src/lib/downloads/invertex-android.apk.b64"), "utf8");
  return new Response(Buffer.from(b64, "base64"), { headers: {
    "Content-Type": "application/vnd.android.package-archive",
    "Content-Disposition": 'attachment; filename="invertex-android.apk"' } });
}
