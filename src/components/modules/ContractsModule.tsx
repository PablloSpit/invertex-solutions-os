"use client";
import { useState } from "react";
import { contractTotal, generateContractMarkdown } from "@/lib/domain/contracts";
import { brl, downloadText, LocalModeBanner } from "./shared";

export function ContractsModule() {
  const [company, setCompany] = useState("");
  const [city, setCity] = useState("");
  const [service, setService] = useState("Criação de site");
  const [amount, setAmount] = useState(0);
  const [domainYears, setDomainYears] = useState(1);
  const [payment, setPayment] = useState("Pix");
  const [installments, setInstallments] = useState(1);
  const [seller, setSeller] = useState("Pablo");
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const input = {
    companyName: company, city,
    services: [{ name: service, amount }],
    domainYears, paymentMethod: payment,
    installments: payment === "Pix" ? undefined : installments,
    sellerName: seller,
  };

  function generate() {
    const result = generateContractMarkdown(input);
    if (!result.ok) { setError(result.error); setMarkdown(null); return; }
    setError(null); setCopied(false); setMarkdown(result.value);
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Lead fechado → contrato → Studio + Financeiro</p>
        <h1>Contratos</h1>
        <p className="lead">Gera o contrato em Markdown para revisão, sem duplicar cliente, projeto ou pagamento.</p>
      </header>
      <LocalModeBanner />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      <section className="card">
        <div className="form-grid">
          <label className="field">Empresa fechada
            <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Nome da empresa" /></label>
          <label className="field">Cidade
            <input value={city} onChange={(e) => setCity(e.target.value)} /></label>
          <label className="field">Serviço
            <select value={service} onChange={(e) => setService(e.target.value)}>
              <option>Criação de site</option>
              <option>Otimização do Google Maps (São José dos Campos e Jacareí)</option>
              <option>Placa NFC (São José dos Campos e Jacareí)</option>
              <option>Mini app / solução para empresa</option>
            </select></label>
          <label className="field">Valor do serviço (R$)
            <input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></label>
          <label className="field">Domínio (anos; 1º incluso, extras R$ 40/ano)
            <input type="number" min={1} value={domainYears} onChange={(e) => setDomainYears(Number(e.target.value))} /></label>
          <label className="field">Pagamento
            <select value={payment} onChange={(e) => setPayment(e.target.value)}>
              <option>Pix</option><option>Cartão via link</option>
              <option>Cartão presencial</option><option>Boleto</option>
            </select></label>
          {payment !== "Pix" && (
            <label className="field">Parcelas (1–12)
              <input type="number" min={1} max={12} value={installments} onChange={(e) => setInstallments(Number(e.target.value))} /></label>
          )}
          <label className="field">Quem vendeu
            <select value={seller} onChange={(e) => setSeller(e.target.value)}>
              <option>Pablo</option><option>Matheus</option>
            </select></label>
        </div>
        <p className="metric-label">Total calculado: <strong>{brl(contractTotal(input))}</strong></p>
        <button type="button" className="btn btn-secondary" onClick={generate}>Gerar contrato em Markdown</button>
      </section>
      {markdown && (
        <section className="card">
          <h2>Markdown do contrato</h2>
          <div className="actions">
            <button type="button" className="btn btn-ghost" onClick={async () => {
              await navigator.clipboard.writeText(markdown); setCopied(true);
            }}>{copied ? "Copiado" : "Copiar"}</button>
            <button type="button" className="btn btn-ghost" onClick={() => downloadText("contrato.md", markdown)}>Baixar .md</button>
          </div>
          <pre className="markdown-preview">{markdown}</pre>
        </section>
      )}
    </div>
  );
}
