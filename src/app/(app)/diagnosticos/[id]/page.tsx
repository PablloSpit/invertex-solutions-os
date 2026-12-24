import { DiagnosticoDetalheModule } from "@/components/modules/DiagnosticoDetalheModule";

export const metadata = { title: "Diagnóstico Digital" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DiagnosticoDetalheModule diagnosticoId={id} />;
}
