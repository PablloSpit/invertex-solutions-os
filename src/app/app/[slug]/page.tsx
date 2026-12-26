import { MiniAppPublicPage } from "@/components/modules/MiniAppPublicPage";

export const metadata = { title: "Mini app" };

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <MiniAppPublicPage slug={slug} />;
}
