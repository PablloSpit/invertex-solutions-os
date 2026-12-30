export const metadata = { title: "AI City" };

/**
 * A cidade roda isolada em /cidade-3d (sem dado próprio) e lê os números
 * em /api/ai-city com a sessão de quem abriu. O menu do sistema continua
 * na tela, por isso ela entra em moldura e não em página separada.
 */
export default function Page() {
  return (
    <div className="ai-city">
      <iframe src="/cidade-3d/index.html" title="AI City, a cidade da InVertex Solutions"
        allow="fullscreen" />
    </div>
  );
}
