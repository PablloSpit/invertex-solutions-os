import Link from "next/link";
import { Logo } from "@/components/Logo";

export const metadata = { title: "Acesso negado" };

/** Tela limpa de acesso negado: sem cadastro público, só convite. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ motivo?: string }>;
}) {
  const { motivo } = await searchParams;
  const blocked = motivo === "ip-bloqueado";
  return (
    <main className="login-shell">
      <section className="login-brand" aria-hidden="true">
        <Logo />
        <div className="brand-line" />
        <p className="brand-title">Prospecção, Studio, financeiro e estoque em um só sistema.</p>
        <p className="brand-sub">Dashboard primeiro. Buscar em segundo. Aprovação sempre manual.</p>
      </section>
      <section className="login-card" aria-labelledby="denied-title">
        <div className="login-logo-mobile"><Logo /></div>
        <h1 id="denied-title">Acesso negado</h1>
        <p className="login-sub">
          {blocked
            ? "Este acesso foi bloqueado após tentativas repetidas sem autorização."
            : "Esta conta não está autorizada a entrar neste sistema."}
        </p>
        <p className="login-note">
          Não há cadastro público. O acesso é somente para pessoas convidadas
          por um administrador. Se você deveria ter acesso, peça um convite
          para o e-mail correto e tente de novo
          {blocked ? " depois do desbloqueio" : ""}.
        </p>
        <Link className="btn btn-secondary" href="/login">Voltar para entrar</Link>
      </section>
    </main>
  );
}
