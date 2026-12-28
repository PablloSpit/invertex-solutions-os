import { readFile } from "node:fs/promises";
import path from "node:path";
export async function GET() {
  const parts = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map((i) =>
    readFile(path.join(process.cwd(), `src/lib/downloads/invertex-windows.exe.b64.part${i}`), "utf8")));
  return new Response(Buffer.from(parts.join(""), "base64"), { headers: {
    "Content-Type": "application/vnd.microsoft.portable-executable",
    "Content-Disposition": 'attachment; filename="InVertex-Windows.exe"' } });
}
