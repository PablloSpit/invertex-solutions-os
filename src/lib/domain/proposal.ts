import { buildLeadProfile } from "./lead-profile.ts";
import type { Lead } from "./types.ts";

/**
 * Proposta imprimível a partir da ficha: só dado real registrado,
 * sem preço inventado (valor fica para preencher) e sem promessa de
 * resultado. Imprimir pelo navegador salva em PDF.
 */
export function buildProposalHtml(lead: Lead, senderName: string): string {
  const profile = buildLeadProfile(lead);
  const esc = (value: string) => value.replace(/&/g, "&amp;")
    .replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const pains = profile.whyProspect.slice(0, 4)
    .map((item) => `<li>${esc(item)}</li>`).join("");
  const services = profile.score >= 0
    ? ["Site profissional com botão de WhatsApp",
       "Otimização do Perfil da Empresa no Google",
       "Plaquinha NFC de avaliações"]
    : [];
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Proposta — ${esc(lead.companyName)}</title>
<style>
body{font-family:Arial,sans-serif;color:#0A1628;margin:48px;line-height:1.55}
h1{font-size:28px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px;color:#0057FF}
.meta{color:#5B6B82}.box{border:1px solid #dbe3ef;border-radius:14px;padding:18px}
li{margin:6px 0}.valor{font-size:20px;font-weight:bold}
@media print{button{display:none}}
</style></head><body>
<p class="meta">Proposta comercial</p>
<h1>${esc(lead.companyName)}</h1>
<p class="meta">${esc([lead.niche, lead.city, lead.state].filter(Boolean).join(" · "))}</p>
${profile.decisionMaker ? `<p>Para: <strong>${esc(profile.decisionMaker.name)}</strong>${profile.decisionMaker.role ? ` (${esc(profile.decisionMaker.role)})` : ""}</p>` : ""}
<h2>O que vimos no perfil de vocês</h2>
<div class="box"><ul>${pains || "<li>Presença online com espaço para captar mais clientes.</li>"}</ul></div>
<h2>O que propomos</h2>
<div class="box"><ul>${services.map((s) => `<li>${esc(s)}</li>`).join("")}</ul></div>
<h2>Investimento</h2>
<p class="valor">R$ __________</p>
<p class="meta">Condições e prazo combinados na conversa. Sem promessa de posição no Google ou de vendas: o trabalho é deixar o perfil completo, profissional e fácil de chamar.</p>
<p>Atenciosamente,<br><strong>${esc(senderName)}</strong></p>
<button onclick="window.print()">Imprimir / salvar PDF</button>
</body></html>`;
}
