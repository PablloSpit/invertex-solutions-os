"use client";
import { useState } from "react";
import { Logo } from "@/components/Logo";
import { createClient } from "@/lib/supabase/client";
import { appOrigin, isSupabaseConfigured } from "@/lib/supabase/config";

export function LoginForm({ next, hasError }: { next: string; hasError: boolean }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
  const [message, setMessage] = useState<string | null>(
    hasError
      ? "Não foi possível concluir o acesso. Confira se seu e-mail foi convidado e tente de novo."
      : null,
  );
  const [isError, setIsError] = useState(hasError);

  async function withGoogle() {
    const supabase = createClient();
    if (!supabase) return;
    setBusy("google"); setMessage(null); setIsError(false);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${appOrigin()}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) {
      setBusy(null); setIsError(true);
      setMessage("Não foi possível abrir o login com Google agora. Tente novamente em instantes.");
    }
  }

  async function withEmail(event: React.FormEvent) {
    event.preventDefault();
    const supabase = createClient();
    if (!supabase || !email.trim()) return;
    setBusy("email"); setMessage(null); setIsError(false);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: `${appOrigin()}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    setBusy(null);
    if (error) {
      setIsError(true);
      setMessage("Não enviamos o link. O acesso é somente para e-mails convidados; confira o endereço ou peça um convite ao administrador.");
    } else {
      setMessage("Se este e-mail estiver autorizado, o link de acesso chega em instantes. Confira também a caixa de spam.");
    }
  }

  return (
    <main className="login-shell">
      <section className="login-brand" aria-hidden="true">
        <Logo />
        <div className="brand-line" />
        <p className="brand-title">Prospecção, Studio, financeiro e estoque em um só sistema.</p>
        <p className="brand-sub">Dashboard primeiro. Buscar em segundo. Aprovação sempre manual.</p>
      </section>
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-logo-mobile"><Logo /></div>
        <h1 id="login-title">Entrar</h1>
        <p className="login-sub">Acesso restrito a usuários convidados.</p>

        {!isSupabaseConfigured && (
          <div className="alert alert-warn" role="status">
            <strong>Ambiente ainda não conectado.</strong>
            <span>
              O login só funciona depois de configurar o Supabase
              (NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).
              Nenhum acesso é simulado nesta tela.
            </span>
          </div>
        )}

        <button className="btn btn-google" type="button" onClick={withGoogle}
          disabled={!isSupabaseConfigured || busy !== null}>
          <span className="google-g" aria-hidden="true">G</span>
          {busy === "google" ? "Abrindo o Google…" : "Continuar com Google"}
        </button>

        <div className="divider" role="separator"><span>ou entrar com e-mail</span></div>

        <form onSubmit={withEmail} noValidate>
          <label htmlFor="email">E-mail autorizado</label>
          <input id="email" name="email" type="email" autoComplete="email" inputMode="email"
            placeholder="voce@empresa.com.br" value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={!isSupabaseConfigured || busy !== null} required />
          <button className="btn btn-secondary" type="submit"
            disabled={!isSupabaseConfigured || busy !== null || !email.trim()}>
            {busy === "email" ? "Enviando…" : "Receber link de acesso"}
          </button>
        </form>

        {message && (
          <p className={isError ? "alert alert-error" : "alert alert-ok"} role={isError ? "alert" : "status"}>
            {message}
          </p>
        )}

        <p className="login-note">
          Não há cadastro público. Uma conta Google ou e-mail desconhecido não ganha
          acesso automaticamente: é preciso convite de um ADM Master.
        </p>
      </section>
    </main>
  );
}

