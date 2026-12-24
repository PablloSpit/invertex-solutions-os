import { redirect } from "next/navigation";
import { createClient as createPublicClient } from "@supabase/supabase-js";
import { supabasePublicKey, supabaseUrl } from "@/lib/supabase/config";
import { Logo } from "@/components/Logo";
import { validateDestinationUrl } from "@/lib/domain/products";

export const metadata = { title: "Redirecionamento" };
export const dynamic = "force-dynamic";

/**
 * URL curta gravada na placa NFC/QR. Destino vem do banco e pode mudar
 * sem trocar o código físico. Acesso contado de forma agregada, sem IP.
 */
export default async function Page({
  params,
}: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let status = "not_found";
  let label = "";
  if (supabaseUrl && supabasePublicKey) {
    const supabase = createPublicClient(supabaseUrl, supabasePublicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data } = await supabase.rpc("resolve_dynamic_link", {
      p_code: code,
    });
    const row = Array.isArray(data) ? data[0] : data;
    if (row?.status === "active"
      && validateDestinationUrl(String(row.destination_url)).ok) {
      redirect(String(row.destination_url));
    }
    status = row?.status ?? "not_found";
    label = row?.label ?? "";
  }

  return (
    <main className="public-center">
      <Logo />
      <section className="card">
        <p className="eyebrow">InVertex Solutions</p>
        <h1>{status === "paused" ? "Link pausado" : "Link indisponível"}</h1>
        <p className="lead">
          {status === "paused"
            ? `O destino de ${label || "esta placa"} está pausado no momento. Tente de novo mais tarde ou fale com a empresa.`
            : "Este código não está ativo. Confira a placa/QR ou fale com a empresa."}
        </p>
      </section>
    </main>
  );
}
