import { PortalInvite } from "@/components/modules/PortalClientModule";
export const metadata = { title: "Convite do Portal" };
export default async function Page({
  params,
}: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PortalInvite token={token} />;
}
