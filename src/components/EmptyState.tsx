export function EmptyState({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="empty-state" aria-label={title}>
      <div className="empty-line" aria-hidden="true" />
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  );
}
