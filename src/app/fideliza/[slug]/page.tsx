import { FidelizaPublicPage } from "@/components/modules/FidelizaPublicPage";

export const metadata = { title: "Programa de fidelidade" };

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <FidelizaPublicPage slug={slug} />;
}
