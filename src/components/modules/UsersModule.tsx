"use client";
import { useState } from "react";
import { can, ROLE_LABELS, validateInvite } from "@/lib/domain/roles";
import type { AppRole } from "@/lib/domain/types";
import { LocalModeBanner } from "./shared";

export function UsersModule() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AppRole>("comercial");
  const [invites, setInvites] = useState<{ email: string; role: AppRole }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function invite() {
    const valid = validateInvite(email, role, "admin_master");
    if (!valid.ok) { setError(valid.error); setMessage(null); return; }
    setError(null);
    setInvites((current) => [...current, valid.value]);
    setEmail("");
    setMessage("Convite validado localmente. Com o Supabase ligado, o convite é enviado pelo Auth e a pessoa entra somente com o acesso liberado.");
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Convites e papéis · cadastro somente por convite</p>
        <h1>Usuários</h1>
        <p className="lead">Pablo e Matheus serão ADM Master. Conta desconhecida não ganha acesso sozinha.</p>
      </header>
      <LocalModeBanner />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}
      <section className="card">
        <h2>Convidar pessoa</h2>
        <div className="form-grid">
          <label className="field">E-mail Google autorizado
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="pessoa@exemplo.com" /></label>
          <label className="field">Papel
            <select value={role} onChange={(e) => setRole(e.target.value as AppRole)}>
              {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
        </div>
        <button type="button" className="btn btn-secondary" onClick={invite}>Validar convite</button>
        {invites.length > 0 && (
          <ul className="rows">{invites.map((inviteItem, i) => (
            <li key={`${inviteItem.email}-${i}`} className="row">
              <span>{inviteItem.email}<small> · {ROLE_LABELS[inviteItem.role]} · pendente (local)</small></span>
            </li>
          ))}</ul>
        )}
      </section>
      <section className="card">
        <h2>Papéis e permissões</h2>
        <ul className="rows">
          {(Object.keys(ROLE_LABELS) as AppRole[]).map((r) => (
            <li key={r} className="row"><span><strong>{ROLE_LABELS[r]}</strong>
              <small> · financeiro {can(r, "finance.view") ? "sim" : "não"}
                {" · "}usuários {can(r, "users.manage") ? "sim" : "não"}
                {" · "}aprovar lote {can(r, "batch.approve") ? "sim" : "não"}</small></span></li>
          ))}
        </ul>
        <p className="note">Desativar usuário encerra o acesso sem apagar histórico. O último ADM Master ativo não pode ser removido nem desativado.</p>
      </section>
    </div>
  );
}
