import { FidelizaCardPage } from "@/components/modules/FidelizaCardPage";

export const metadata = { title: "Cartão de fidelidade" };

export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <FidelizaCardPage token={token} />;
}
