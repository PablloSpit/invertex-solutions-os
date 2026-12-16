"use client";
import { useState } from "react";
import { LocalModeBanner, STATUS_LABELS } from "./shared";

export function SettingsModule() {
  const [dailyTime, setDailyTime] = useState("07:00");
  const [quantity, setQuantity] = useState(30);
  const [saved, setSaved] = useState(false);

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Integrações, sincronização e auditoria</p>
        <h1>Configurações</h1>
        <p className="lead">Estado honesto de cada integração e padrões editáveis do sistema.</p>
      </header>
      <LocalModeBanner />
      <div className="grid">
        <section className="card">
          <h2>Integrações</h2>
          <ul className="rows">
            <li className="row"><span>Supabase (banco/Auth)<small> · aguardando login seguro e criação do projeto de teste</small></span><span className="badge badge-warn">Não conectado</span></li>
            <li className="row"><span>GitHub<small> · repositório ainda não criado (bloqueio externo registrado)</small></span><span className="badge badge-warn">Pendente</span></li>
            <li className="row"><span>Vercel<small> · preview somente após repositório e Supabase de teste</small></span><span className="badge">Aguardando</span></li>
            <li className="row"><span>Planilhas Google<small> · sincronização imediata por evento preparada; credencial só no servidor</small></span><span className="badge">Estrutural</span></li>
            <li className="row"><span>Ponte Muse<small> · fila de tarefas com trava de claim único</small></span><span className="badge">Estrutural</span></li>
          </ul>
        </section>
        <section className="card">
          <h2>Padrões de busca</h2>
          <div className="form-grid">
            <label className="field">Horário da busca automática
              <input type="time" value={dailyTime} onChange={(e) => { setDailyTime(e.target.value); setSaved(false); }} /></label>
            <label className="field">Quantidade por fonte (1–30)
              <input type="number" min={1} max={30} value={quantity} onChange={(e) => { setQuantity(Number(e.target.value)); setSaved(false); }} /></label>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => setSaved(true)}>Salvar nesta tela</button>
          {saved && <p className="alert alert-ok" role="status">Padrões validados localmente ({dailyTime}, {quantity}/fonte). Persistência entra com o Supabase.</p>}
          <p className="note">Aprovação do lote sempre manual. Envio somente em horário comercial, individual, pelo canal de origem.</p>
        </section>
        <section className="card">
          <h2>Sincronização e auditoria</h2>
          <p>Eventos de busca, aprovação, envio, resposta, contrato, projeto e pagamento entram na fila idempotente e refletem na planilha em segundos em condições normais.</p>
          <p className="note">Estados exibidos: {["pending", "syncing", "synced", "error", "conflict"].map((s) => STATUS_LABELS[s]).join(" · ")}. Conflito nunca sobrescreve silenciosamente; auditoria registra quem fez cada alteração (pessoa, sistema, Muse ou planilha).</p>
        </section>
        <section className="card">
          <h2>Itens [DEFINIR]</h2>
          <ul className="scope-list">
            <li>Percentuais de lucro/comissão e reserva de caixa</li>
            <li>Preços e metas do Dashboard Financeiro</li>
            <li>Produtos/fornecedores/custos iniciais de placas NFC</li>
            <li>Domínio definitivo do sistema</li>
          </ul>
          <p className="note">Editáveis nas telas próprias; enquanto não forem definidos, cálculos que dependem deles não são inventados.</p>
        </section>
      </div>
    </div>
  );
}
