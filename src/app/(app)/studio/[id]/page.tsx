import { StudioProjectModule } from "@/components/modules/StudioProjectModule";

export const metadata = { title: "Studio — Projeto" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudioProjectModule projectId={id} />;
}
