// Dentro do sistema a cidade lê os dados reais, só para consulta. No modo de teste, tudo é fictício.
export const NO_SISTEMA = location.pathname.startsWith('/cidade-3d/');
export const REAL = NO_SISTEMA ? localStorage.getItem('aicity-modo') !== 'teste' : new URLSearchParams(location.search).has('real');
export const dados = { socio: null, salas: null, decidir: [], faturamentoDia: null, resumoDia: null, resumoMes: null, configuracao: null, erro: '', lido: '' };
export function receber(j) { dados.socio = j.socio; dados.salas = j.salas; dados.decidir = j.decidir; dados.faturamentoDia = j.faturamentoDia; dados.resumoDia = j.resumoDia; dados.resumoMes = j.resumoMes; dados.configuracao = j.configuracao; window.aicityFaturamento?.(j); dados.erro = ''; dados.lido = new Date(j.lidoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
export async function ler() {
  try {
    const r = await fetch('/api/ai-city', { cache: 'no-store', signal: AbortSignal.timeout(15000) }), j = await r.json().catch(() => null);
    if (r.status === 401) dados.erro = 'Sua sessão terminou. Entre de novo no sistema.'; else if (!r.ok || !j?.ok) dados.erro = 'Não consegui ler os dados agora.'; else receber(j);
  } catch { dados.erro = 'Não consegui ler os dados agora.'; }
}
