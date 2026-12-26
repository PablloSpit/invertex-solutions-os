import { SmartLinkPublicPage } from "@/components/modules/SmartLinkPublicPage";

export const metadata = { title: "Oferta" };

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string; offerId: string }>;
}) {
  const { slug, offerId } = await params;
  return <SmartLinkPublicPage slug={slug} offerId={offerId} />;
}
