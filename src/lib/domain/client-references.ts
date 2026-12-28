export const REFERENCE_SOURCES = [
  { id: "pinterest", label: "Pinterest", search: (q: string) => `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(q)}` },
  { id: "awwwards", label: "Awwwards", search: (q: string) => `https://www.awwwards.com/websites/?search=${encodeURIComponent(q)}` },
  { id: "dribbble", label: "Dribbble", search: (q: string) => `https://dribbble.com/search/${encodeURIComponent(q)}` },
  { id: "behance", label: "Behance", search: (q: string) => `https://www.behance.net/search/projects?search=${encodeURIComponent(q)}` },
  { id: "templates", label: "Templates gratuitos", search: (q: string) => `https://html5up.net/search?q=${encodeURIComponent(q)}` },
  { id: "animacao-3d", label: "Animação 3D", search: (q: string) => `https://www.awwwards.com/websites/3d/?search=${encodeURIComponent(q)}` },
] as const;
export type ReferenceStatus = "pendente" | "aprovada" | "reprovada";
export interface ClientReference { id: string; client_id: string | null; client_name: string; source: string; title: string; url: string; query: string; status: ReferenceStatus; created_at?: string }
export function buildReferenceSearches(niche: string, wish = "") {
  const base = [niche, wish, "website design"].filter(Boolean).join(" ").trim() || "website design";
  return REFERENCE_SOURCES.map(s => ({ source: s.id, label: s.label, title: `${s.label}: ${base}`, url: s.search(base), query: base }));
}
export const REFERENCE_QUESTION = "Você tem alguma referência de site que gosta, ou pode me explicar mais ou menos o que gostaria? Pode mandar link, print ou descrever cores, estilo e animações. O site será responsivo para celular, tablet e computador.";
export function approvalSummary(refs: Pick<ClientReference,"status">[]) {
  const approved = refs.filter(r => r.status === "aprovada").length;
  return { total: refs.length, approved, rejected: refs.filter(r => r.status === "reprovada").length, pending: refs.filter(r => r.status === "pendente").length, ready: approved > 0 && refs.every(r => r.status !== "pendente") };
}
