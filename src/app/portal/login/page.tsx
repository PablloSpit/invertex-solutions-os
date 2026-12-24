import { LoginForm } from "@/components/LoginForm";
export const metadata = { title: "Portal do Cliente" };
export default async function Page({
  searchParams,
}: { searchParams: Promise<{ next?: string; erro?: string }> }) {
  const params = await searchParams;
  const rawNext = params.next || "/portal";
  const next = rawNext.startsWith("/portal") && !rawNext.startsWith("//")
    ? rawNext : "/portal";
  return <LoginForm next={next} hasError={Boolean(params.erro)} variant="portal" />;
}
