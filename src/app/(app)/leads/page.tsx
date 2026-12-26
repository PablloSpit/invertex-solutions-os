import { redirect } from "next/navigation";
import { LeadsModule } from "@/components/modules/LeadsModule";

export const metadata = { title: "Leads e CRM" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Link antigo do menu: Hoje virou tela própria em /hoje (não é mais
  // uma aba interna do Leads).
  const params = await searchParams;
  if (params.aba === "hoje") redirect("/hoje");
  return <LeadsModule />;
}
