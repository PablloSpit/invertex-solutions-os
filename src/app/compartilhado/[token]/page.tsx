import { SharedDocument } from "@/components/modules/PortalClientModule";
export const metadata = { title: "Documento compartilhado" };
export default async function Page({
  params,
}: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SharedDocument token={token} />;
}
