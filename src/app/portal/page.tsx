import { PortalClientModule } from "@/components/modules/PortalClientModule";
export const metadata = { title: "Portal do Cliente" };
export default async function Page({ searchParams }: {
  searchParams: Promise<{ ver?: string }>;
}) {
  const { ver } = await searchParams;
  return <PortalClientModule previewClientId={typeof ver === "string" ? ver : null} />;
}
