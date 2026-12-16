"use client";
import Link from "next/link";
import { LocalModeBanner } from "./shared";

const STAGES = [
  ["Aguardando criação", "Contrato fechado cria cliente e projeto sem duplicar pelo ID do lead."],
  ["Em produção", "Briefing e Markdown do Studio guiam a execução fora do botão."],
  ["Em revisão", "Preview conferido desktop/celular antes de qualquer publicação."],
  ["Entregue", "Links reais, domínio e financeiro voltam ao projeto e ao Dashboard."],
] as const;

export function ProjectsModule() {
  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Entregas ligadas a contrato, Studio e financeiro</p>
        <h1>Projetos</h1>
        <p className="lead">Nenhum projeto real conectado nesta tela.</p>
      </header>
      <LocalModeBanner />
      <section className="grid" aria-label="Etapas dos projetos">
        {STAGES.map(([title, text]) => (
          <article key={title} className="card"><h2>{title}</h2><p>{text}</p>
            <p className="metric-value">0</p></article>
        ))}
      </section>
      <section className="card">
        <h2>Como um projeto nasce</h2>
        <ol className="steps">
          <li>Lead fecha e o <Link href="/contratos">contrato em Markdown</Link> é gerado.</li>
          <li>Cliente e projeto são criados/atualizados sem duplicar.</li>
          <li>No <Link href="/studio">Studio</Link>, somente “Gerar texto Markdown”.</li>
          <li>Preview aprovado → dados reais → publicação com nome/domínio confirmado.</li>
        </ol>
      </section>
    </div>
  );
}
