import { SmartLinkPublicPage } from "@/components/modules/SmartLinkPublicPage";

export const metadata = { title: "Atendimento" };

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <SmartLinkPublicPage slug={slug} />;
}
