import { EmptyState } from "./EmptyState";

export function ModulePlaceholder({
  eyebrow,
  title,
  intro,
  scope,
  note,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  scope: string[];
  note?: string;
}) {
  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="lead">{intro}</p>
        <span className="phase-badge">Em construção nesta fase — fundação</span>
      </header>
      <EmptyState title="Nada para mostrar ainda, e isso é o estado real">
        <p>
          Este módulo ainda não lê nem grava dados. Nenhum número, cliente ou registro
          fictício é exibido como se fosse real.
        </p>
      </EmptyState>
      <section className="card">
        <h2>Escopo previsto</h2>
        <ul className="scope-list">
          {scope.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        {note ? <p className="note">{note}</p> : null}
      </section>
    </div>
  );
}
