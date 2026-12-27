"use client";
import { useState } from "react";
import { Logo } from "@/components/Logo";
import { createClient } from "@/lib/supabase/client";
import { appOrigin, isSupabaseConfigured } from "@/lib/supabase/config";

function GoogleG() {
  return (
    <svg className="login-google-g" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  );
}

export function LoginForm({ next, hasError, variant = "interno" }: {
  next: string; hasError: boolean; variant?: "interno" | "portal";
}) {
  const portal = variant === "portal";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"google" | "email" | "senha" | null>(null);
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
      // Tentativa sem autorização fica registrada no servidor (IP/e-mail);
      // repetição bloqueia o IP. Resposta continua genérica.
      let blocked = false;
      try {
        const response = await fetch("/api/auth/attempt", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: email.trim() }),
        });
        const payload = await response.json().catch(() => ({})) as { blocked?: boolean };
        blocked = payload.blocked === true;
      } catch { /* registro é complementar; a recusa já vale */ }
      setIsError(true);
      setMessage(blocked
        ? "Acesso bloqueado após tentativas repetidas sem autorização. Peça um convite ao administrador."
        : "Não enviamos o link. O acesso é somente para e-mails convidados; confira o endereço ou peça um convite ao administrador.");
    } else {
      setMessage("Se este e-mail estiver autorizado, o link de acesso chega em instantes. Confira também a caixa de spam.");
    }
  }

  async function withPassword(event: React.FormEvent) {
    event.preventDefault();
    const supabase = createClient();
    if (!supabase || !email.trim() || !password) return;
    setBusy("senha"); setMessage(null); setIsError(false);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(), password,
    });
    if (error) {
      setBusy(null); setIsError(true);
      setMessage("E-mail ou senha não conferem. Use a senha provisória enviada pela InVertex ou peça o link de acesso.");
      return;
    }
    // Sessão criada; o portal confere o vínculo e, no primeiro acesso,
    // obriga criar a senha definitiva antes de abrir.
    window.location.assign(next);
  }

  return (
    <main className="login-shell">
      <section className="login-brand" aria-hidden="true">
        <Logo />
        <div className="brand-line" />
        <p className="brand-title">{portal ? "Seus projetos, entregas, documentos e chamados em um só lugar." : "Prospecção, projetos e financeiro em um só lugar."}</p>
        <p className="brand-sub">{portal ? "Acesso somente por convite da InVertex Solutions." : "O sistema interno da InVertex Solutions."}</p>
      </section>
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-logo-mobile"><Logo /></div>
        <h1 id="login-title">{portal ? "Portal do Cliente" : "Entrar"}</h1>
        <p className="login-sub">{portal ? "Entre com o e-mail que recebeu o convite." : "Use a conta que recebeu o convite."}</p>

        {!isSupabaseConfigured && (
          <div className="alert alert-warn" role="status">
            <strong>Acesso indisponível no momento.</strong>
            <span>O sistema não está conectado. Fale com o administrador.</span>
          </div>
        )}

        <button className="login-google-btn" type="button" onClick={withGoogle}
          disabled={!isSupabaseConfigured || busy !== null}>
          <GoogleG />
          <span>{busy === "google" ? "Abrindo o Google…" : "Continuar com Google"}</span>
        </button>

        <div className="login-divider" role="separator"><span>ou</span></div>

        {portal && (
          <form onSubmit={withPassword} noValidate>
            <label htmlFor="portal-email">E-mail da compra</label>
            <input id="portal-email" name="portal-email" type="email"
              autoComplete="email" inputMode="email"
              placeholder="voce@empresa.com.br" value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!isSupabaseConfigured || busy !== null} required />
            <label htmlFor="portal-password">Senha provisória ou sua senha</label>
            <input id="portal-password" name="portal-password" type="password"
              autoComplete="current-password" value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={!isSupabaseConfigured || busy !== null} required />
            <button className="btn btn-primary" type="submit"
              disabled={!isSupabaseConfigured || busy !== null
                || !email.trim() || !password}>
              {busy === "senha" ? "Entrando…" : "Entrar no portal"}
            </button>
          </form>
        )}

        <form onSubmit={withEmail} noValidate>
          {/* No portal, o e-mail é o mesmo campo do formulário de senha. */}
          {!portal && (
            <>
              <label htmlFor="email">E-mail convidado</label>
              <input id="email" name="email" type="email" autoComplete="email" inputMode="email"
                placeholder="voce@empresa.com.br" value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!isSupabaseConfigured || busy !== null} required />
            </>
          )}
          <button className="btn btn-secondary" type="submit"
            disabled={!isSupabaseConfigured || busy !== null || !email.trim()}>
            {busy === "email" ? "Enviando…"
              : portal ? "Receber link por e-mail" : "Receber link de acesso"}
          </button>
        </form>

        {message && (
          <p className={isError ? "alert alert-error" : "alert alert-ok"} role={isError ? "alert" : "status"}>
            {message}
          </p>
        )}

        <p className="login-note">
          {portal
            ? "Não há cadastro público. O portal mostra só o que a InVertex Solutions liberou para a sua empresa."
            : "Não há cadastro público. O acesso é por convite."}
        </p>
        <details className="login-help">
          <summary>{portal ? "Primeiro acesso ou senha perdida" : "Não consegue entrar?"}</summary>
          {portal ? (
            <>
              <p>No primeiro acesso, use a senha provisória que a InVertex enviou. Você cria a sua ao entrar.</p>
              <p>Perdeu a senha? Digite seu e-mail e peça o link de acesso, ou fale com a InVertex.</p>
            </>
          ) : (
            <>
              <p>Não há senha para recuperar: entre com o Google ou peça o link no e-mail convidado.</p>
              <p>Trocou de e-mail? Um ADM Master precisa convidar o novo endereço.</p>
            </>
          )}
        </details>
      </section>
    </main>
  );
}

