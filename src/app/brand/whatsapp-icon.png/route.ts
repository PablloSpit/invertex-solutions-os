import { readFile } from "node:fs/promises";
import path from "node:path";
/** PNG real do WhatsApp servido em bytes (o arquivo estático antigo foi
    gravado como texto base64 no repositório e quebrava na tela). */
export async function GET() {
  const b64 = await readFile(path.join(process.cwd(), "src/lib/brand/whatsapp.png.b64"), "utf8");
  return new Response(Buffer.from(b64.trim(), "base64"), { headers: {
    "Content-Type": "image/png",
    "Cache-Control": "public, max-age=86400, immutable" } });
}
