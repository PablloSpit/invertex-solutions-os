import { videoIntegrationStatus } from "@/lib/domain/videoIntegrations";

export const metadata = { title: "Integrações IA" };
export const dynamic = "force-dynamic";

/**
 * Tela própria das integrações dos vídeos + OpenCode (30/12/2026).
 * Estado honesto vindo do servidor: sem chave, "não conectado" e o
 * passo que falta. Nenhum segredo sai daqui, só presença de chave.
 */
export default function Page() {
  const items = videoIntegrationStatus(process.env);
  return (
    <div>
      <span className="badge">Novo</span>
      <h1>Integrações IA</h1>
      <p>OpenCode, Paperclip, Codex, WhatsApp API e as referências dos
        vídeos, com o estado real de cada uma. Nada aqui finge conexão:
        sem chave ou sem teste, aparece o que falta.</p>
      <div className="grid">
        {items.map((item) => (
          <section className="card" key={item.id}>
            <h2>{item.name}</h2>
            <p><span className="badge">{item.state}</span></p>
            <p>{item.role}</p>
            <p><strong>O que falta:</strong> {item.missing}</p>
            <p><strong>Regra:</strong> {item.rule}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
