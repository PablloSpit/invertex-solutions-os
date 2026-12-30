// Regras do teste. Tudo aqui é fictício e vive só neste navegador.
import { REAL } from './dados.js';
import { um, rnd, entre } from './base.js';
import { pessoa, SOCIOS, Andador, postos } from './gente.js';
import { CX, PLANTAS } from './predios.js';

export const MODELOS = { regras: ['Regras locais', 0], claude: ['Claude (exemplo)', .42], openai: ['OpenAI (exemplo)', .38] }; // R$ por minuto, fictício
const E = (nome, cargo, dep, dono, modelo, mulher, o = {}) => ({ nome, cargo, dep, dono, modelo, mulher, ...o });
const INICIAIS = [
  ...[['Pablo', ['Bruno Sato', 'Caio Mendes', 'Otávio Reis', 'Igor Nunes', 'Daniel Couto', 'Marina Dias', 'Nina Barros', 'Heitor Lima', 'Lívia Rocha']], ['Matheus', ['Renato Vaz', 'Diego Alves', 'Rafael Pinto', 'Tomás Freire', 'Vitor Assis', 'Bianca Teles', 'Júlia Campos', 'Samuel Reis', 'Aline Moura']]].flatMap(([d, n]) => [
    E(d, 'Dono do prédio', `Diretoria ${d}`, d, 'regras', false, { socio: true, ponte: true }), E(n[0], 'Coordenador', 'Coordenação', d, 'claude', false, { ponte: true }),
    E(n[1], 'Caçador de Leads', 'Prospecção', d, 'openai', false), E(n[2], 'Qualificador', 'Prospecção', d, 'openai', false), E(n[3], 'Vendedor', 'Comercial', d, 'claude', false), E(n[4], 'Fechador', 'Comercial', d, 'claude', false),
    E(n[5], 'Atendente WhatsApp', 'Atendimento', d, 'claude', true), E(n[6], 'Designer de Sites', 'Criação', d, 'claude', true), E(n[7], 'Cobrador', 'Financeiro', d, 'regras', false), E(n[8], 'Suporte Pós-venda', 'Suporte', d, 'claude', true)]),
];
export const CARGOS = ['Caçador de Leads', 'Qualificador', 'Vendedor', 'Fechador', 'Atendente WhatsApp', 'Designer de Sites', 'Cobrador', 'Suporte Pós-venda', 'Coordenador'];
// O caminho de um cliente pela cidade. envia = sai mensagem; roteiro = texto já aprovado.
export const FLUXO = [
  { fase: 'Buscando contato', dep: 'Prospecção', cargo: 'Caçador de Leads', t: 'Buscar contato' }, { fase: 'Qualificando', dep: 'Prospecção', cargo: 'Qualificador', t: 'Qualificar' }, { fase: 'Conversando', dep: 'Atendimento', cargo: 'Atendente WhatsApp', t: 'Responder no WhatsApp', envia: true, roteiro: true }, { fase: 'Proposta', dep: 'Comercial', cargo: 'Vendedor', t: 'Enviar proposta com preço', envia: true, roteiro: true },
  { fase: 'Contrato', dep: 'Comercial', cargo: 'Fechador', t: 'Enviar contrato', envia: true, roteiro: true }, { fase: 'Site em criação', dep: 'Criação', cargo: 'Designer de Sites', t: 'Criar o site' }, { fase: 'Cobrança', dep: 'Financeiro', cargo: 'Cobrador', t: 'Enviar cobrança', envia: true, roteiro: true }, { fase: 'Pós-venda', dep: 'Suporte', cargo: 'Suporte Pós-venda', t: 'Acompanhar a entrega', envia: true, roteiro: true },
];
// Quais abas do sistema cada sala representa
export const SISTEMA = [
  ['Coordenação', ['Dashboard', 'Hoje', 'Agenda e Tarefas', 'Aprovações', 'Relatórios']], ['Prospecção', ['Buscar', 'NFC Buscar', 'Otimização Buscar', 'Próximo Lead', 'Leads e CRM']], ['Atendimento', ['WhatsApp Auto', 'Notificações']], ['Comercial', ['Clientes', 'Orçamentos', 'Propostas', 'Contratos', 'Assinatura de contratos', 'Links de pagamento']],
  ['Criação', ['Onboarding', 'Studio', 'Projetos', 'Sites e Domínios', 'Marketing']], ['Financeiro', ['Financeiro', 'Cobranças', 'Cakto e Infinity']], ['Suporte', ['Atendimento', 'Portal do Cliente', 'Reviews Google', 'Otimização Google', 'Comércio Fideliza', 'NFC e QR Dinâmico']],
];
const EMPRESAS = ['Padaria Trigo Novo', 'Clínica Sorriso Leste', 'Barbearia Navalha 7', 'Pet Shop Quatro Patas', 'Oficina do Vale', 'Studio Bela Pele', 'Pizzaria Forno Alto', 'Academia Pulso', 'Ótica Boa Vista', 'Floricultura Jardim Sul', 'Escola Pequeno Passo', 'Marmoraria Pedra Fina'];
export const REGRAS = { de: 8, ate: 18, dia: 30 };
const SENSIVEL = [[/pre[çc]o|desconto|valor|or[çc]amento|proposta/i, 'preço ou desconto'], [/promess|promet|garant/i, 'promessa'], [/contrato/i, 'contrato'], [/cobr[aeo]|mensalidade|boleto/i, 'cobrança']];
const FALA_COM_CLIENTE = /mensagem|whats|enviar|envie|mandar|mande|responder|responda|avisar|cobrar|cobrança/i;
export function motivos({ titulo, envia, roteiro }) { if (!envia) return []; const m = SENSIVEL.filter(([r]) => r.test(titulo)).map((x) => x[1]); if (!roteiro) m.push('fora do roteiro aprovado'); return m; }
export const falaComCliente = (t) => FALA_COM_CLIENTE.test(t);
// Historinhas: quem fala (0, 1, 2) e o que diz
const HISTORIAS = [
  { lugar: 'cafe', nome: 'Café a dois', falas: [[0, 'Esse café tá forte hoje.'], [1, 'Do jeito que eu gosto.'], [0, 'Dormiu bem?'], [1, 'Agora acordei de vez.'], [0, 'Bora voltar? Tem fila.']] },
  { lugar: 'cafe', nome: 'Assunto de futebol', falas: [[0, 'Viu o jogo ontem?'], [1, 'Nem me fala.'], [0, 'Aquele gol no fim...'], [1, 'Perdi a aposta do almoço.'], [0, 'Então o almoço é seu!']] },
  { lugar: 'cafe', nome: 'Dica de trabalho', falas: [[0, 'Travei num atendimento.'], [1, 'O que o cliente pediu?'], [0, 'Quer tudo pra ontem.'], [1, 'Mostra o passo a passo pra ele.'], [0, 'Boa. Vou tentar assim.']] },
  { lugar: 'cafe', nome: 'Planos do fim de semana', falas: [[0, 'Vai fazer o quê no sábado?'], [1, 'Trilha na serra, se não chover.'], [0, 'Leva capa de chuva!'], [1, 'Sempre na mochila.']] },
  { lugar: 'sofa', nome: 'Pausa no sofá', falas: [[0, 'Cinco minutos de paz.'], [1, 'Merecidos.'], [0, 'Que música é essa?'], [1, 'Coloquei uma calma.'], [0, 'Deixa aí, tá boa.']] },
  { lugar: 'sofa', nome: 'Ideia no descanso', falas: [[0, 'Tive uma ideia pro site.'], [1, 'Conta.'], [0, 'Foto grande logo na entrada.'], [1, 'Gostei. Rabisca e me mostra.']] },
  { lugar: 'sofa', nome: 'Aniversário surpresa', falas: [[0, 'Amanhã tem bolo, viu?'], [1, 'Aniversário de quem?'], [0, 'Segredo. Não espalha!'], [1, 'Minha boca é um cofre.']] },
  { lugar: 'reuniao', nome: 'Reunião rápida', falas: [[0, 'Bom, o que temos hoje?'], [1, 'Dois clientes esperando resposta.'], [2, 'Eu pego o primeiro.'], [0, 'Fechado. E o segundo?'], [1, 'Deixa comigo.'], [0, 'Então é isso. Ao trabalho!']] },
  { lugar: 'reuniao', nome: 'Alinhamento da equipe', falas: [[0, 'Onde a gente está travando?'], [2, 'Na espera por aprovação.'], [1, 'Podemos avisar mais cedo.'], [0, 'Combinado, avisa na hora.'], [2, 'Anotado.']] },
  { lugar: 'reuniao', nome: 'Treino de atendimento', falas: [[0, 'Eu faço o cliente difícil.'], [1, 'Lá vem...'], [0, 'Achei caro!'], [2, 'Calma, primeiro ouvimos.'], [1, 'E só depois respondemos.'], [0, 'Passaram no teste.']] },
];
const NA_MESA = { Prospecção: ['Achei mais um.', 'Esse parece bom.'], Comercial: ['Revisando antes de mandar.', 'Quase no ponto.'], Atendimento: ['Lendo a conversa.', 'Seguindo o roteiro.'], Criação: ['Testando essa cor.', 'Agora alinhou.'], Financeiro: ['Conferindo os valores.', 'Bate certinho.'], Suporte: ['Vendo se ficou tudo certo.', 'Anotei o pedido.'], Coordenação: ['Organizando a fila.', 'Quem está livre?'] };
export const EXEMPLOS = {
  Prospecção: ['Listar dentistas do bairro'], Comercial: ['Montar proposta de site'], Atendimento: ['Retomar conversa parada'], Criação: ['Desenhar a página inicial'], Financeiro: ['Conferir recebimentos do dia'], Suporte: ['Resolver chamado de acesso'], Coordenação: ['Organizar a fila do dia', 'Dividir as tarefas da equipe'],
};
const ROTINA = ['Café novo saindo.', 'Viu o pôr do sol daqui?', 'Vou esticar as pernas.', 'Bom demais esse café.', 'Já volto pra mesa.', 'Que tempo bom hoje.'], CHUVA = ['Essa chuva não para.', 'Alguém tem guarda-chuva?'];
export const ETAPAS = { fila: 'Na fila', caminho: 'Indo para a mesa', executando: 'Executando', revisao: 'Em revisão', aprovacao: 'Aguardando aprovação', agendada: 'Pronta para sair', concluida: 'Concluída', pausada: 'Pausada pelo limite', cancelada: 'Cancelada' };
const GUARDA = REAL ? 'aicity-sistema-1' : 'aicity-teste-2';

export class Simulacao {
  constructor(elev, clima, agora) { this.elev = elev; this.clima = clima; this.agora = agora; this.clientes = []; this.nC = 1; this.cenas = []; this.nH = 1; this.relCena = 4; this.saida = 0; this.envio = { Pablo: 0, Matheus: 0 }; this.hAnt = null; this.func = []; this.tarefas = []; this.registro = []; this.nT = 1; this.nF = 1; this.auto = true; this.ritmo = 1; this.limite = { Pablo: 0, Matheus: 0 }; this.pausa = { Pablo: false, Matheus: false }; this.compart = { Pablo: false, Matheus: false }; this.relogio = 3; this.ouvintes = new Set(); this.baloes = []; let g = null; try { g = JSON.parse(localStorage.getItem(GUARDA)); } catch { g = null; }
    if (g?.func?.length) { for (const f of g.func) this.incluir(f, true); Object.assign(this.limite, g.limite); Object.assign(this.pausa, g.pausa); Object.assign(this.compart, g.compart); this.auto = g.auto ?? true; if (g.hoje === new Date().toDateString()) Object.assign(this.envio, g.envio); } else for (const f of INICIAIS) this.incluir(f, true); if (REAL) this.auto = false;
    this.anotar('Teste iniciado com dados fictícios'); if (this.auto) { for (const [d, p] of [['Pablo', 5], ['Matheus', 5], ['Pablo', 3], ['Matheus', 1], ['Pablo', 0], ['Matheus', 7]]) this.novoCliente(d, p); }
  }
  /* ---------- clientes fictícios andando pelo fluxo ---------- */
  novoCliente(dono, passo = 0) { const livres = EMPRESAS.filter((n) => !this.clientes.some((c) => c.nome === n && !c.fim)); if (!livres.length) return null; const c = { id: this.nC++, nome: um(livres), dono, passo, fim: '', hist: [] }; this.clientes.unshift(c); if (this.clientes.length > 30) { const i = this.clientes.findLastIndex((x) => x.fim); if (i >= 0) this.clientes.splice(i, 1); } this.tarefaDe(c); return c; }
  tarefaDe(c) { const p = FLUXO[c.passo]; return this.criar({ titulo: `${p.t}: ${c.nome}`, dep: p.dep, cargo: p.cargo, dono: c.dono, envia: p.envia, roteiro: p.roteiro, cliente: c }); }
  /* ---------- regras de envio ---------- */
  aberto() { const { h } = this.agora(); return h >= REGRAS.de && h < REGRAS.ate; }
  podeEnviar(dono) { return this.aberto() && this.envio[dono] < REGRAS.dia; }
  espera(t) { return this.envio[t.dono] >= REGRAS.dia ? 'Limite do dia, sai amanhã' : 'Sai no horário comercial'; }
  /* ---------- historinhas ---------- */
  lugares(b, tipo, n) { const g = new Map(); for (const p of postos) if (p.b === b && p.tipo === tipo && !p.dono && !p.dep.startsWith('Diretoria')) { const k = tipo === 'reuniao' ? `${p.f}${p.dep}` : `${p.f}${p.zona}${p.z}`; if (!g.has(k)) g.set(k, []); g.get(k).push(p); } const r = []; for (const l of g.values()) { if (tipo === 'reuniao' && l.some((p) => !p.livre)) continue; const v = l.filter((p) => p.livre); for (let i = 0; i + n <= v.length; i++) if (tipo === 'reuniao' || Math.abs(v[i + 1].x - v[i].x) < 1.8) { r.push(v.slice(i, i + n)); break; } } return r; }
  contar(dono, nome, ja) { const b = dono === 'Pablo' ? 0 : 1, gente = this.func.filter((f) => f.dono === dono && !f.suspenso && !f.saindo && !f.tarefa && !f.reuniao && !f.cena && !f.ordem && (ja || f.anda.chegou) && (ja ? f.anda.b < 0 || f.anda.b === b : f.anda.b === b)).sort(() => rnd() - .5); for (const h of HISTORIAS.filter((x) => (!nome || x.nome === nome) && !this.cenas.some((c) => c.nome === x.nome)).map((x) => [x, rnd() + (x.lugar === 'reuniao' && gente.length > 2 ? .5 : 0)]).sort((a, c) => c[1] - a[1]).map((x) => x[0])) { const n = 1 + Math.max(...h.falas.map((x) => x[0])); if (gente.length < n) continue; const l = this.lugares(b, h.lugar, n); if (!l.length) continue; const lug = um(l), c = { id: this.nH++, nome: h.nome, lugar: h.lugar, dono, falas: h.falas, gente: gente.slice(0, n), lug, i: 0, t: 0, idade: 0 }; c.gente.forEach((f, i) => { f.cena = c; f.ordem = lug[i]; }); this.cenas.push(c); this.avisar(); return c; } return null; }
  fimCena(c) { for (const f of c.gente) if (f.cena === c) { f.cena = null; if (f.ordem && c.lug.includes(f.ordem)) f.ordem = null; f.tempo = entre(5, 14); } const i = this.cenas.indexOf(c); if (i >= 0) this.cenas.splice(i, 1); }
  passoCenas(dt) { if ((this.relCena -= dt) <= 0) { this.relCena = entre(9, 18); const d = um(['Pablo', 'Matheus']); if (this.cenas.filter((c) => c.dono === d).length < 2) this.contar(d); }
    for (const c of [...this.cenas]) { c.idade += dt; if (c.idade > 110) { this.fimCena(c); this.avisar(); continue; } if (!c.gente.every((f, i) => f.anda.chegou && f.anda.posto === c.lug[i])) continue; c.pronta = true; if ((c.t -= dt) > 0) continue; if (c.i >= c.falas.length) { this.fimCena(c); this.avisar(); continue; } const [q, txt] = c.falas[c.i++]; for (const f of c.gente) f.fala = null; this.falar(c.gente[q], txt, 'rotina', 3.7); c.vez = c.gente[q]; c.t = 3.9; } }
  avisar() { for (const f of this.ouvintes) f(); }
  salvar() { try { localStorage.setItem(GUARDA, JSON.stringify({ func: this.func.map(({ nome, cargo, dep, dono, modelo, mulher, socio, ponte, suspenso, custo, feitas, instrucoes, persona }) => ({ nome, cargo, dep, dono, modelo, mulher, socio, ponte, suspenso, custo, feitas, instrucoes, persona })), limite: this.limite, pausa: this.pausa, compart: this.compart, auto: this.auto, envio: this.envio, hoje: new Date().toDateString() })); } catch { /* navegador sem armazenamento: o teste segue só nesta aba */ } }
  static limpar() { try { localStorage.removeItem(GUARDA); } catch { /* idem */ } }
  anotar(txt, dono = '') { const d = new Date(); this.registro.unshift({ h: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), txt, dono }); if (this.registro.length > 60) this.registro.pop(); }
  mesaDe(f) { const b = f.dono === 'Pablo' ? 0 : 1, l = postos.filter((p) => p.b === b && p.tipo === 'mesa' && !p.dono); return l.find((p) => (f.socio ? p.socio : !p.socio) && p.dep === f.dep) ?? l.find((p) => !p.socio && p.f > 0); }
  incluir(d, inicio) {
    const f = { custo: 0, feitas: 0, ponte: false, suspenso: false, instrucoes: '', ...d, id: this.nF++, corpo: pessoa({ mulher: d.mulher, fixo: d.socio ? SOCIOS[d.nome] : undefined }), tarefa: null, estado: 'rotina', tempo: entre(2, 14), hist: [] };
    f.mesa = this.mesaDe(f); if (!f.mesa) return null; f.mesa.dono = f; f.mesa.livre = false; f.anda = new Andador(f.corpo, this.elev); f.anda.lado = ((f.id % 5) - 2) * .26; if (f.suspenso) f.corpo.fora = true;
    if (inicio) { f.anda.por(f.mesa); f.corpo.gesto = 'ler'; } else { Object.assign(f.corpo, { x: CX[f.mesa.b] + entre(-3, 3), z: 31, y: .19, dentro: false }); f.anda.b = -1; f.ordem = f.mesa; } this.func.push(f); return f;
  }
  contratar(d) { const f = this.incluir(d, false); if (!f) return null; f.hist.push('Contratação aprovada'); this.anotar(`${f.nome} entrou em ${f.dep}`, f.dono); this.falar(f, 'Primeiro dia!', 'evento'); this.salvar(); this.avisar(); return f; }
  temMesa(dono) { const b = dono === 'Pablo' ? 0 : 1; return postos.some((p) => p.b === b && p.tipo === 'mesa' && !p.dono && !p.socio && p.f > 0); }
  liberar(f, motivo) { if (f.cena) this.fimCena(f.cena); const t = f.tarefa; if (!t) return; t.quem = null; t.etapa = 'fila'; t.prog = 0; f.tarefa = null; f.estado = 'rotina'; this.anotar(`"${t.titulo}" voltou para a fila: ${motivo}`, t.dono); }
  suspender(f) { this.liberar(f, `${f.nome} foi suspenso(a)`); f.suspenso = true; f.saindo = true; f.hist.push('Suspenso'); this.anotar(`${f.nome}: suspenso(a)`, f.dono); this.salvar(); this.avisar(); }
  reativar(f) { f.suspenso = false; f.saindo = false; f.corpo.fora = false; f.ordem = f.mesa; f.hist.push('Reativado'); this.anotar(`${f.nome}: reativado(a)`, f.dono); this.salvar(); this.avisar(); }
  demitir(f) { this.liberar(f, `${f.nome} saiu da equipe`); f.mesa.dono = null; f.mesa.livre = true; f.suspenso = true; f.saindo = true; f.demitido = true; this.anotar(`${f.nome} saiu da equipe`, f.dono); this.salvar(); this.avisar(); }
  transferir(f, dep, dono) { const v = { dep: f.dep, dono: f.dono, mesa: f.mesa }; f.mesa.dono = null; f.dep = dep; f.dono = dono; const m = this.mesaDe(f); if (!m) { Object.assign(f, v); v.mesa.dono = f; return false; } if (f.anda.posto !== v.mesa) v.mesa.livre = true; f.mesa = m; m.dono = f; m.livre = false; this.liberar(f, `${f.nome} mudou de área`); f.ordem = m; f.hist.push(`Transferido para ${dep}`); this.anotar(`${f.nome} foi para ${dep}`, dono); this.salvar(); this.avisar(); return true; }
  criar({ titulo, dep, dono, aprovar, cargo, envia, roteiro, cliente, manual }) { const porque = motivos({ titulo, envia, roteiro }), t = { id: this.nT++, titulo, dep, dono, cargo, envia: !!envia, cliente, manual, porque, aprovar: !!aprovar || porque.length > 0, etapa: 'fila', prog: 0, quem: null, dur: entre(24, 40), custo: 0, passos: ['Criada'] }; this.tarefas.unshift(t); if (this.tarefas.length > 40) { const i = this.tarefas.findLastIndex((x) => x.etapa === 'concluida' || x.etapa === 'cancelada'); if (i >= 0) this.tarefas.splice(i, 1); } this.anotar(`Nova tarefa: ${titulo}`, dono); this.avisar(); return t; }
  cancelar(t) { const f = t.quem; if (f) { f.tarefa = null; f.estado = 'rotina'; f.tempo = 1; } this.fimReuniao(t); t.etapa = 'cancelada'; if (t.cliente) t.cliente.fim = 'Cancelado'; this.anotar(`Cancelada: ${t.titulo}`, t.dono); this.avisar(); }
  decidir(t, ok) { this.fimReuniao(t); const f = t.quem; if (ok) this.concluir(t); else { t.etapa = 'caminho'; t.prog = 0; t.passos.push('Devolvida para ajuste'); f.estado = 'trabalho'; f.ordem = f.mesa; this.falar(f, 'Vou ajustar.', 'tarefa'); this.anotar(`Devolvida: ${t.titulo}`, t.dono); } this.avisar(); }
  fimReuniao(t) { for (const f of this.func) if (f.reuniao === t) { f.reuniao = null; f.estado = f.tarefa ? 'trabalho' : 'rotina'; f.tempo = entre(1, 4); if (!f.tarefa) f.ordem = null; } }
  concluir(t) { const f = t.quem, espera = t.envia && !this.podeEnviar(t.dono); t.prog = 1; if (f) { t.por = f.nome; t.quem = null; f.tarefa = null; f.estado = 'rotina'; f.tempo = entre(4, 9); f.feitas++; f.hist.push(`Concluiu: ${t.titulo}`); this.falar(f, espera ? 'Pronta. Sai no horário.' : t.envia ? 'Mensagem enviada.' : 'Pronto, entreguei.', 'tarefa'); }
    if (espera) { t.etapa = 'agendada'; t.passos.push('Pronta para sair'); this.anotar(`Pronta para sair: ${t.titulo}`, t.dono); this.salvar(); this.avisar(); } else this.finalizar(t); }
  finalizar(t) { t.etapa = 'concluida'; t.passos.push('Concluída'); if (t.envia) this.envio[t.dono]++; this.anotar(`${t.envia ? 'Envio simulado' : 'Concluída'}: ${t.titulo}`, t.dono); const c = t.cliente; if (c && !c.fim) { c.hist.push(`${FLUXO[c.passo].fase}, com ${t.por}`); if (++c.passo >= FLUXO.length) { c.fim = 'Atendido'; this.anotar(`${c.nome} passou por todas as salas`, t.dono); } else this.tarefaDe(c); } this.salvar(); this.avisar(); }
  falar(f, txt, tipo, t = 5.5) { f.fala = { txt, tipo, t }; }
  gasto(dono) { return this.func.filter((f) => f.dono === dono).reduce((s, f) => s + f.custo, 0); }
  estourou(dono) { return this.limite[dono] > 0 && this.gasto(dono) >= this.limite[dono]; }
  passo(dt) {
    const d = dt * this.ritmo; let mudou = false;
    if (this.auto) { this.relogio -= d; if (this.relogio <= 0) { this.relogio = entre(9, 17); const d = um(['Pablo', 'Matheus'].filter((x) => !this.pausa[x])); if (d) { if (this.clientes.filter((c) => c.dono === d && !c.fim).length < 5) this.novoCliente(d); else if (!this.tarefas.some((t) => t.dono === d && t.dep === 'Coordenação' && t.etapa !== 'concluida' && t.etapa !== 'cancelada')) this.criar({ titulo: um(EXEMPLOS.Coordenação), dep: 'Coordenação', dono: d }); } } }
    { const { h } = this.agora(); if (this.hAnt !== null && h < this.hAnt - 12) { this.envio.Pablo = this.envio.Matheus = 0; this.anotar('Novo dia: contagem de envios zerada'); mudou = true; } this.hAnt = h; }
    if ((this.saida -= dt) <= 0) { this.saida = 1.5; for (const d of ['Pablo', 'Matheus']) if (this.podeEnviar(d) && !this.pausa[d]) { const t = this.tarefas.findLast((x) => x.etapa === 'agendada' && x.dono === d); if (t) this.finalizar(t); } }
    this.passoCenas(dt);
    for (const t of [...this.tarefas]) {
      if (t.etapa === 'fila' && !this.pausa[t.dono] && !this.estourou(t.dono)) { const eq = this.func.filter((x) => x.dep === t.dep && x.dono === t.dono && !x.suspenso), do_ = eq.filter((x) => x.cargo === t.cargo), f = (do_.length ? do_ : eq).filter((x) => !x.tarefa && !x.reuniao && (!x.cena || t.manual)).sort((a, b) => a.custo - b.custo)[0]; if (f) { if (f.cena) this.fimCena(f.cena); t.quem = f; f.tarefa = t; f.estado = 'trabalho'; t.etapa = 'caminho'; t.passos.push(`Com ${f.nome}`); f.ordem = f.mesa; this.falar(f, 'Assumi essa.', 'tarefa'); mudou = true; } }
      else if (t.etapa === 'caminho' && t.quem.anda.chegou && t.quem.anda.posto === t.quem.mesa) { t.etapa = 'executando'; mudou = true; }
      else if (t.etapa === 'executando' || t.etapa === 'pausada') { const f = t.quem, par = this.estourou(t.dono) || this.pausa[t.dono]; if (par !== (t.etapa === 'pausada')) { t.etapa = par ? 'pausada' : 'executando'; mudou = true; } if (par) continue; t.prog = Math.min(1, t.prog + d / t.dur); const c = MODELOS[f.modelo][1] * d / 60; f.custo += c; t.custo += c; if (t.prog >= 1) { t.etapa = 'revisao'; t.rev = entre(6, 10); t.passos.push('Em revisão'); const q = this.func.find((x) => x.dep === 'Coordenação' && x.dono === t.dono && !x.suspenso && x !== f && !x.tarefa && !x.cena); if (q) this.falar(q, 'Revisando agora.', 'tarefa'); mudou = true; } }
      else if (t.etapa === 'revisao') { t.rev -= d; if (t.rev <= 0) { if (t.aprovar) this.reunir(t); else this.concluir(t); mudou = true; } }
    }
    for (const f of this.func) {
      const a = f.anda, c = f.corpo; if (f.fala && (f.fala.t -= dt) <= 0) f.fala = null; if (c.fora) continue;
      const chuva = this.clima().chuva; c.guarda = !c.dentro && chuva > .1; c.casaco = this.clima().temp < 18; c.verao = this.clima().temp > 25;
      a.passo(dt, c.guarda ? 1.7 : 1.45);
      if (!a.chegou) continue;
      if (f.saindo) { if (f.indoEmbora) { c.fora = true; f.saindo = f.indoEmbora = false; if (f.demitido) f.remover = true; } else { f.indoEmbora = true; a.ir({ fora: [CX[a.b < 0 ? 0 : a.b] * .6, 31.5], via: [] }, false); } continue; }
      if (f.ordem) { const o = f.ordem; f.ordem = null; if (a.posto !== o) { if (o !== f.mesa && !o.livre) continue; a.ir(o, f.ponte); if (o !== f.mesa) f.mesa.livre = false; } continue; }
      if (f.tarefa || f.reuniao) { c.gesto = f.reuniao ? 'falar' : f.tarefa.etapa === 'executando' ? 'digitar' : 'ler'; c.mao = ''; if (f.tarefa?.etapa === 'executando' && NA_MESA[f.dep] && rnd() < dt * .03) this.falar(f, um(NA_MESA[f.dep]), 'tarefa'); if (f.reuniao && rnd() < dt * .05) this.falar(f, um(['Pode aprovar?', 'Falta seu aval.', 'Está pronto para revisar.']), 'tarefa'); continue; }
      if (f.cena) { const s = f.cena, fala = s.vez === f; c.gesto = fala ? 'falar' : s.lugar === 'cafe' ? 'cafe' : 'descansar'; c.mao = s.lugar === 'cafe' ? 'xicara' : ''; continue; }
      // rotina: só visual, custo zero
      const pt = a.posto; c.mao = ''; if (!pt) c.gesto = 'falar'; else if (pt.tipo === 'mesa') c.gesto = 'ler'; else if (pt.tipo === 'balcao' || pt.tipo === 'cafe') { c.gesto = Math.sin(c.fasePose + performance.now() / 4000) > .2 ? 'falar' : 'cafe'; c.mao = 'xicara'; } else if (pt.tipo === 'sofa') { c.gesto = f.id % 2 ? 'ler' : 'descansar'; c.mao = f.id % 2 ? 'tablet' : ''; } else c.gesto = 'falar';
      if (pt && pt.tipo !== 'mesa' && rnd() < dt * .035) this.falar(f, chuva > .2 && rnd() > .4 ? um(CHUVA) : um(ROTINA), 'rotina');
      f.tempo -= dt; if (f.tempo > 0) continue; f.tempo = entre(16, 40); if (f.dep === 'Atendimento' && a.posto === f.mesa && rnd() > .15) continue;
      if (pt !== f.mesa && rnd() > .45) { a.ir(f.mesa, f.ponte); continue; } if (rnd() < .13 && !f.socio) { const x = um([-26, -11, 11, 26]) + entre(-1.5, 1.5), z = entre(19, 21); a.ir({ fora: [x, z], via: [[x * .9, 13.4]], r: entre(-.6, .6) }, f.ponte); continue; }
      const l = postos.filter((p) => p.livre && !p.dono && ['cafe', 'balcao', 'sofa'].includes(p.tipo) && (p.b === f.mesa.b || (f.ponte && rnd() > .5)) && !p.dep.startsWith('Diretoria')); if (l.length) a.ir(um(l), f.ponte);
    }
    if (this.func.some((f) => f.remover)) { this.func = this.func.filter((f) => !f.remover); this.salvar(); mudou = true; }
    if (mudou) this.avisar();
  }
  reunir(t) { t.etapa = 'aprovacao'; t.passos.push('Aguardando aprovação'); const b = t.dono === 'Pablo' ? 0 : 1, salas = postos.filter((p) => p.b === b && p.tipo === 'reuniao' && p.livre), dep = salas.find((s) => postos.filter((p) => p.b === b && p.dep === s.dep && p.f === s.f && p.tipo === 'reuniao' && !p.livre).length === 0)?.dep ?? salas[0]?.dep; const v = salas.filter((p) => p.dep === dep), g = [t.quem, this.func.find((f) => f.socio && f.nome === t.dono), this.func.find((f) => f.dono === t.dono && f.dep === 'Coordenação' && f !== t.quem)].filter((f) => f && !f.suspenso && !f.reuniao && (f === t.quem || !f.tarefa)); g.forEach((f, i) => { if (!v[i]) return; if (f.cena) this.fimCena(f.cena); f.reuniao = t; f.estado = 'reuniao'; f.ordem = v[i]; }); t.sala = dep; this.anotar(`Reunião de aprovação: ${t.titulo}`, t.dono); }
}
export function situacao(f) { if (f.suspenso) return ['Suspenso', 'cinza']; if (f.cena) return [f.cena.pronta ? 'Conversando' : 'Indo conversar', 'verde']; if (f.reuniao) return [f.anda.chegou ? 'Em reunião' : 'Indo para a reunião', 'ambar']; if (f.tarefa) return [f.tarefa.etapa === 'executando' ? 'Trabalhando' : ETAPAS[f.tarefa.etapa], f.tarefa.etapa === 'pausada' ? 'cinza' : 'azul']; return [f.anda.posto === f.mesa && f.anda.chegou ? 'Disponível' : 'Rotina', 'verde']; }
export function onde(f) { const a = f.anda; if (f.corpo.fora) return 'Fora do prédio'; if (a.ap) return 'Elevador'; if (a.b < 0) return 'Praça'; if (!a.chegou) return `${a.f + 1}º andar, andando`; return `${a.posto?.dep ?? 'Corredor'}, ${a.f + 1}º andar`; }
// Sugestão de vaga por palavras, sem IA
export function sugerir(txt, dono) { const t = txt.toLowerCase(); const R = [[/site|página|logo|arte|design|visual|cart/, 'Criação', 'Designer de Sites', 'claude'], [/cobr|mensalidade|atras|pagamento|financ|nota|caixa/, 'Financeiro', 'Cobrador', 'regras'], [/qualific|filtrar/, 'Prospecção', 'Qualificador', 'openai'], [/lead|prospec|buscar cliente|procurar/, 'Prospecção', 'Caçador de Leads', 'openai'], [/fechar|contrato/, 'Comercial', 'Fechador', 'claude'], [/vend|proposta|orçamento/, 'Comercial', 'Vendedor', 'claude'], [/suporte|chamado|problema|pós/, 'Suporte', 'Suporte Pós-venda', 'claude'], [/coorden|organiz|dividir/, 'Coordenação', 'Coordenador', 'claude'], [/whats|atend|responder|cliente/, 'Atendimento', 'Atendente WhatsApp', 'claude']]; const deps = departamentos(dono), h = R.find((r) => r[0].test(t) && deps.includes(r[1])); const [, dep, cargo, modelo] = h ?? [0, 'Atendimento', 'Atendente WhatsApp', 'claude']; return { dep, cargo, modelo, achou: !!h }; }
export function departamentos(dono) { const s = new Set(); for (const p of PLANTAS[dono === 'Pablo' ? 0 : 1]) for (const z of Object.values(p)) if (['aberto', 'equipe'].includes(z[0])) s.add(z[1]); return [...s]; }
