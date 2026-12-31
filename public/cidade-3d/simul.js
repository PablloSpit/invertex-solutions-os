// Regras do teste. Tudo aqui é fictício e vive só neste navegador.
import { REAL, dados } from './dados.js';
import { um, rnd, entre } from './base.js';
import { pessoa, SOCIOS, Andador, postos, visualDe, vestirPessoa } from './gente.js';
import { CX, PLANTAS } from './predios.js';

export const MODELOS = { regras: ['Regras locais', 0], muse: ['Muse', .3], claude: ['Claude Code', .42], codex: ['Codex', .35], openai: ['OpenAI', .38], openrouter: ['OpenRouter (AI Hub)', .2], requesty: ['Requesty (AI Hub)', .2], groq: ['Groq (AI Hub)', .15], gemini: ['Gemini (AI Hub)', .2], manual: ['Manual, sem IA', 0] }; // custo só no modo teste
export const IA_CUIDA = Object.entries(MODELOS).map(([k, m]) => [k, m[0]]);
const E = (nome, cargo, dep, dono, modelo, mulher, o = {}) => ({ nome, cargo, dep, dono, modelo, mulher, ...o });
// Forma de trabalho e características: editáveis na ficha de cada funcionário
export const FORMAS = ['Profissional e focado', 'Criativo', 'Analítico', 'Ágil', 'Acolhedor', 'Detalhista', 'Estratégico', 'Colaborativo'];
export const TRACOS = ['divertido', 'espontâneo', 'profissional', 'calmo', 'direto', 'criativo', 'focado', 'acolhedor', 'detalhista', 'rápido', 'paciente', 'curioso'];
// Todo o sistema em equipes por função: 3 a 5 funcionários por equipe, por sócio.
// [equipe, sala, [[cargo, conexão], ...]]
export const EQUIPES = [
  ['Coordenação', 'Coordenação', [['Coordenador', 'claude'], ['Organizador', 'muse'], ['Analista do Dia', 'muse']]],
  ['Automação e IA', 'Coordenação', [['Guardião de Automações', 'claude'], ['Curador do AI Hub', 'muse'], ['Testador de Fluxos', 'codex']]],
  ['Prospecção', 'Prospecção', [['Caçador de Leads', 'openai'], ['Qualificador', 'openai'], ['Captador Social', 'muse']]],
  ['Diagnóstico e Radar', 'Prospecção', [['Analista Google Maps', 'openai'], ['Analista Instagram', 'muse'], ['Montador de Diagnóstico', 'claude']]],
  ['Vendas', 'Comercial', [['Vendedor', 'claude'], ['Fechador', 'claude'], ['Consultor de Propostas', 'muse']]],
  ['Orçamentos e Contratos', 'Comercial', [['Orçamentista QuoteFlow', 'claude'], ['Analista de Contratos', 'claude'], ['Conferente de Assinaturas', 'regras']]],
  ['WhatsApp', 'Atendimento', [['Atendente WhatsApp', 'claude'], ['Roteirista WhatsApp', 'muse'], ['Supervisor WhatsApp', 'claude']]],
  ['Atendimento e Solicitações', 'Atendimento', [['Atendente de Solicitações', 'muse'], ['Acompanhador de Clientes', 'claude'], ['Organizador de Agenda', 'regras']]],
  ['Vídeos e Edição', 'Criação', [['Produtor de Vídeo', 'claude'], ['Editor de Vídeo', 'claude'], ['Roteirista de Vídeos', 'muse']]],
  ['Carrossel e Sites', 'Criação', [['Designer de Carrossel', 'codex'], ['Roteirista de Carrossel', 'muse'], ['Designer de Sites', 'claude']]],
  ['Marketing e Publicação', 'Criação', [['Estrategista de Marketing', 'claude'], ['Calendário e Publicação', 'muse'], ['Analista de Métricas', 'openai']]],
  ['Financeiro e Cobranças', 'Financeiro', [['Cobrador', 'regras'], ['Financeiro', 'regras'], ['Conferente Cakto', 'regras']]],
  ['Estoque e NFC', 'Financeiro', [['Controlador de Estoque', 'regras'], ['Especialista NFC', 'muse'], ['Conferente de Placas', 'regras']]],
  ['Manutenção e Otimização', 'Suporte', [['Especialista Otimização Google', 'claude'], ['Manutenção de Sites', 'codex'], ['Guardião Fideliza', 'muse']]],
  ['Portal e Pós-venda', 'Suporte', [['Suporte Pós-venda', 'claude'], ['Atendente do Portal', 'muse'], ['Analista de Reviews', 'openai']]],
];
const PRENOMES = [['Bruno', 0], ['Marina', 1], ['Caio', 0], ['Lívia', 1], ['Igor', 0], ['Paula', 1], ['Heitor', 0], ['Beatriz', 1], ['Rafael', 0], ['Camila', 1], ['Otávio', 0], ['Nina', 1], ['Daniel', 0], ['Cecília', 1], ['Hugo', 0], ['Laura', 1], ['Thiago', 0], ['Renata', 1], ['Felipe', 0], ['Aline', 1], ['Lucas', 0], ['Mariana', 1], ['Enzo', 0], ['Sofia', 1], ['Rui', 0], ['Carla', 1], ['Vitor', 0], ['Júlia', 1], ['Samuel', 0], ['Bianca', 1], ['Diego', 0], ['Fernanda', 1], ['Tomás', 0], ['Alice', 1], ['Pedro', 0], ['Helena', 1], ['Gabriel', 0], ['Manuela', 1], ['Arthur', 0], ['Valentina', 1], ['Davi', 0], ['Isabella', 1], ['Miguel', 0], ['Lorena', 1], ['Bernardo', 0]];
const SOBRENOMES = ['Sato', 'Dias', 'Mendes', 'Rocha', 'Nunes', 'Freitas', 'Lima', 'Melo', 'Duarte', 'Serra', 'Reis', 'Barros', 'Couto', 'Ramos', 'Martins', 'Pires', 'Prado', 'Vaz', 'Costa', 'Moura'];
const INICIAIS = ['Pablo', 'Matheus'].flatMap((d, di) => [
  E(d, 'Dono da área', `Diretoria ${d}`, d, 'regras', false, { socio: true, ponte: true, equipe: 'Diretoria', idade: di ? 29 : 26, forma: 'Estratégico', tracos: ['profissional', 'direto'] }),
  ...EQUIPES.flatMap(([equipe, dep, cargos], ei) => cargos.map(([cargo, modelo], ci) => {
    const i = ei * 3 + ci, [pre, mulher] = PRENOMES[(i + di * 17) % PRENOMES.length];
    return E(`${pre} ${SOBRENOMES[(i * 7 + di * 3) % SOBRENOMES.length]}`, cargo, dep, d, modelo, !!mulher, {
      equipe, idade: 22 + (i * 5 + di * 3) % 27, forma: FORMAS[i % FORMAS.length],
      tracos: [TRACOS[i % TRACOS.length], TRACOS[(i + 5) % TRACOS.length]],
      ponte: cargo === 'Coordenador',
    });
  })),
]);
export const CARGOS = [...new Set(EQUIPES.flatMap(([, , c]) => c.map(([cargo]) => cargo)))];
// O caminho de um cliente pela cidade. envia = sai mensagem; roteiro = texto já aprovado.
export const FLUXO = [
  { fase: 'Buscando contato', dep: 'Prospecção', cargo: 'Caçador de Leads', t: 'Buscar contato' }, { fase: 'Qualificando', dep: 'Prospecção', cargo: 'Qualificador', t: 'Qualificar' }, { fase: 'Conversando', dep: 'Atendimento', cargo: 'Atendente WhatsApp', t: 'Responder no WhatsApp', envia: true, roteiro: true }, { fase: 'Proposta', dep: 'Comercial', cargo: 'Vendedor', t: 'Enviar proposta com preço', envia: true, roteiro: true },
  { fase: 'Contrato', dep: 'Comercial', cargo: 'Fechador', t: 'Enviar contrato', envia: true, roteiro: true }, { fase: 'Site em criação', dep: 'Criação', cargo: 'Designer de Sites', t: 'Criar o site' }, { fase: 'Conteúdo social', dep: 'Criação', cargo: 'Designer de Carrossel', t: 'Criar carrossel e vídeo do cliente' }, { fase: 'Calendário e relatório', dep: 'Criação', cargo: 'Calendário e Publicação', t: 'Agendar publicação aprovada e montar relatório' }, { fase: 'Cobrança', dep: 'Financeiro', cargo: 'Cobrador', t: 'Enviar cobrança', envia: true, roteiro: true }, { fase: 'Pós-venda', dep: 'Suporte', cargo: 'Suporte Pós-venda', t: 'Acompanhar a entrega', envia: true, roteiro: true },
];
// Quais abas do sistema cada sala representa
export const SISTEMA = [
  ['Coordenação', ['Dashboard', 'Hoje', 'AI City', 'Notificações', 'Agenda e Tarefas', 'Pendências', 'Aprovações', 'Aprovações formais', 'Relatórios', 'Intelligence', 'Conhecimento', 'Usuários', 'Auditoria', 'Configurações', 'InVertex AI Hub', 'Regras de automação', 'Automações']],
  ['Prospecção', ['Buscar', 'NFC Buscar', 'Otimização Buscar', 'Próximo Lead', 'Espião Ticket', 'Leads e CRM', 'Radar', 'Check-up', 'Novo diagnóstico', 'Diagnósticos salvos', 'Modelos de análise', 'Biblioteca de relatórios', 'Configurações do diagnóstico']],
  ['Atendimento', ['WhatsApp Auto', 'Atendimento', 'Solicitações']],
  ['Comercial', ['Clientes', 'Propostas', 'Contratos', 'Assinatura de contratos', 'Links de pagamento', 'Orçamentos', 'QuoteFlow']],
  ['Criação', ['Onboarding', 'Studio', 'Referências de cliente', 'Projetos', 'Marketing', 'Social Media Hub', 'Sites e Domínios', 'Escopo contratado']],
  ['Financeiro', ['Financeiro', 'Cobranças', 'Cakto e Infinity', 'Estoque']],
  ['Suporte', ['Otimização Google', 'Comércio Fideliza', 'Portal do Cliente', 'Documentos e Cofre', 'NFC e QR Dinâmico', 'Reviews Google', 'InVertex Monitor', 'Google Connect']],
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
// O que cada função faz no dia a dia. É rotina de personagem, nunca conta como trabalho feito.
const ATIVIDADES = {
  'Caçador de Leads': ['Pesquisando empresas da região', 'Montando a lista de contatos', 'Conferindo contatos repetidos'], Qualificador: ['Lendo o perfil das empresas', 'Separando os contatos mais quentes', 'Anotando o que cada um precisa'], Vendedor: ['Preparando uma proposta', 'Revisando os retornos do dia', 'Estudando o cliente antes de ligar'], Fechador: ['Conferindo os dados do contrato', 'Revisando condições da proposta', 'Organizando as assinaturas'],
  'Atendente WhatsApp': ['Lendo as conversas', 'Conferindo o roteiro aprovado', 'Separando dúvidas por assunto'], 'Designer de Sites': ['Ajustando a página inicial', 'Escolhendo as imagens do site', 'Testando o site no celular'], Cobrador: ['Conferindo os vencimentos', 'Organizando os recebimentos', 'Revisando os lembretes'], 'Suporte Pós-venda': ['Lendo os chamados', 'Testando o acesso do cliente', 'Anotando a solução'], Coordenador: ['Organizando a fila do dia', 'Revisando as entregas', 'Distribuindo as prioridades'], 'Dono da área': ['Vendo o resumo do dia', 'Revisando o que espera decisão', 'Planejando a semana'], 'Produtor de Vídeo': ['Editando o vídeo do cliente', 'Conferindo legenda e capa', 'Separando o material do banco do cliente'], 'Designer de Carrossel': ['Montando as páginas do carrossel', 'Conferindo o gancho da capa', 'Ajustando a identidade do cliente'], 'Calendário e Publicação': ['Organizando o calendário do mês', 'Conferindo aprovações antes de publicar', 'Montando o relatório com números reais'], 'Captador Social': ['Lendo comentários e Directs', 'Qualificando interessados do Makers', 'Preparando a próxima ação de captação'], Organizador: ['Organizando a fila do dia', 'Revisando as entregas', 'Distribuindo as prioridades'], Financeiro: ['Conferindo os vencimentos', 'Organizando os recebimentos', 'Revisando os lembretes'],
};
const DA_AREA = { Prospecção: 'Caçador de Leads', Atendimento: 'Atendente WhatsApp', Comercial: 'Vendedor', Criação: 'Designer de Sites', Financeiro: 'Cobrador', Suporte: 'Suporte Pós-venda', Coordenação: 'Coordenador' };
// número verdadeiro da sala, quando a cidade está ligada ao sistema
export function numeroDaSala(f) { if (!REAL || !dados.salas || (dados.socio && f.dono !== dados.socio)) return null; const l = f.socio ? dados.decidir : (dados.salas.find((s) => s.sala === f.dep)?.numeros ?? []).filter((n) => n.valor > 0); return l.length ? l[(f.turno + f.id) % l.length] : null; }
const dizer = (n) => `${n.rotulo}: ${n.valor}`;
// "trabalhando..." só quando está realmente trabalhando: na mesa, com
// tarefa executando ou número real da sala no sistema. Parado/pausa/conversa: nada.
export function trabalhandoDeVerdade(f) {
  return !f.suspenso && !f.cena && !f.reuniao && f.anda?.chegou && f.anda.posto === f.mesa
    && (f.tarefa?.etapa === 'executando' || !!numeroDaSala(f));
}
export function atividade(f) {
  if (f.controle) return 'Com você no controle'; if (f.suspenso) return 'Fora da equipe por enquanto';
  if (f.cena) return f.cena.pronta ? f.cena.nome : 'Indo conversar com a equipe'; if (f.reuniao) return f.anda.chegou ? `Aprovação: ${f.reuniao.titulo}` : 'Indo para a reunião';
  if (f.tarefa) return f.tarefa.etapa === 'caminho' ? `Vai começar: ${f.tarefa.titulo}` : f.tarefa.titulo;
  const p = f.anda.posto; if (p !== f.mesa) return 'Pausa para o café'; if (!f.anda.chegou) return 'Voltando para a mesa';
  const n = numeroDaSala(f); if (n) return dizer(n); if (REAL) return f.socio ? "Acompanhando o prédio" : `Acompanhando ${f.dep}`; const l = ATIVIDADES[f.cargo] ?? ATIVIDADES[DA_AREA[f.dep]] ?? ATIVIDADES.Coordenador; return l[f.turno % l.length];
}
const NA_MESA = { Prospecção: ['Achei mais um.', 'Esse parece bom.'], Comercial: ['Revisando antes de mandar.', 'Quase no ponto.'], Atendimento: ['Lendo a conversa.', 'Seguindo o roteiro.'], Criação: ['Testando essa cor.', 'Agora alinhou.'], Financeiro: ['Conferindo os valores.', 'Bate certinho.'], Suporte: ['Vendo se ficou tudo certo.', 'Anotei o pedido.'], Coordenação: ['Organizando a fila.', 'Quem está livre?'] };
export const EXEMPLOS = {
  Prospecção: ['Listar dentistas do bairro', 'Qualificar interessados do Social Media'], Comercial: ['Montar proposta de site'], Atendimento: ['Retomar conversa parada'], Criação: ['Desenhar a página inicial', 'Editar vídeo do cliente Makers', 'Montar carrossel do cliente', 'Organizar calendário e relatório do mês'], Financeiro: ['Conferir recebimentos do dia'], Suporte: ['Resolver chamado de acesso'], Coordenação: ['Organizar a fila do dia', 'Dividir as tarefas da equipe'],
};
const ROTINA = ['Café novo saindo.', 'Viu o pôr do sol daqui?', 'Vou esticar as pernas.', 'Bom demais esse café.', 'Já volto pra mesa.', 'Que tempo bom hoje.'], CHUVA = ['Essa chuva não para.', 'Alguém tem guarda-chuva?'];
export const ETAPAS = { fila: 'Na fila', caminho: 'Indo para a mesa', executando: 'Executando', revisao: 'Em revisão', aprovacao: 'Aguardando aprovação', agendada: 'Pronta para sair', concluida: 'Concluída', pausada: 'Pausada pelo limite', cancelada: 'Cancelada' };
const GUARDA_ANTIGA = REAL ? 'aicity-sistema-1' : 'aicity-teste-2';

export class Simulacao {
  constructor(elev, clima, agora, dono = 'Pablo') { this.elev = elev; this.clima = clima; this.agora = agora; this.dono = dono; this.guarda = `${GUARDA_ANTIGA}-${dono}`; this.clientes = []; this.nC = 1; this.cenas = []; this.nH = 1; this.relCena = 14; this.saida = 0; this.envio = { Pablo: 0, Matheus: 0 }; this.hAnt = null; this.func = []; this.tarefas = []; this.registro = []; this.nT = 1; this.nF = 1; this.auto = true; this.ritmo = 1; this.limite = { Pablo: 0, Matheus: 0 }; this.pausa = { Pablo: false, Matheus: false }; this.compart = { Pablo: false, Matheus: false }; this.relogio = 3; this.ouvintes = new Set(); this.baloes = []; let g = null; try { g = JSON.parse(localStorage.getItem(this.guarda) ?? localStorage.getItem(GUARDA_ANTIGA)); } catch { g = null; } if (g?.func) g = { ...g, func: g.func.filter((f) => f.dono === dono) };
    if (g?.func?.length) { for (const f of g.func) this.incluir(f, true); for (const f of INICIAIS.filter((x) => x.dono === dono && !x.socio && !this.func.some((q) => q.cargo === x.cargo && q.equipe === x.equipe))) this.incluir(f, true); for (const f of this.func) { const base = INICIAIS.find((x) => x.dono === dono && x.cargo === f.cargo); if (base) for (const k of ['equipe', 'idade', 'forma', 'tracos']) f[k] ??= base[k]; } Object.assign(this.limite, g.limite); Object.assign(this.pausa, g.pausa); Object.assign(this.compart, g.compart); this.auto = g.auto ?? true; if (g.hoje === new Date().toDateString()) Object.assign(this.envio, g.envio); } else for (const f of INICIAIS.filter((f) => f.dono === dono)) this.incluir(f, true); if (REAL) this.auto = false;
    this.anotar('Teste iniciado com dados fictícios'); if (this.auto) { for (const p of [5, 3, 0]) this.novoCliente(dono, p); }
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
  contar(dono, nome, ja) { const b = dono === 'Pablo' ? 0 : 1, gente = this.func.filter((f) => f.dono === dono && !f.suspenso && !f.saindo && !f.tarefa && !f.reuniao && !f.cena && !f.ordem && !f.controle && f.social !== false && (ja || f.anda.chegou) && (ja ? f.anda.b < 0 || f.anda.b === b : f.anda.b === b)).sort(() => rnd() - .5); for (const h of HISTORIAS.filter((x) => (!nome || x.nome === nome) && !this.cenas.some((c) => c.nome === x.nome)).map((x) => [x, rnd() + (x.lugar === 'reuniao' && gente.length > 2 ? .5 : 0)]).sort((a, c) => c[1] - a[1]).map((x) => x[0])) { const n = 1 + Math.max(...h.falas.map((x) => x[0])); if (gente.length < n) continue; let falas = h.falas; if (REAL && h.lugar === 'reuniao') { const q = dono === dados.socio ? dados.decidir.slice(0, 2) : []; if (q.length < 2) continue; falas = [[0, 'O que está esperando decisão?'], [1, `${dizer(q[0])}.`], [2, `${dizer(q[1])}.`], [0, `${dono} decide na aba certa.`]]; } const l = this.lugares(b, h.lugar, n); if (!l.length) continue; let lug = um(l), quem = gente.slice(0, n); if (ja) { const perto = l.map((g) => { const q = [...gente].sort((x, y) => Math.abs(x.anda.f - g[0].f) - Math.abs(y.anda.f - g[0].f)).slice(0, n); return [g, q, q.reduce((s, x) => s + Math.abs(x.anda.f - g[0].f), 0)]; }).sort((x, y) => x[2] - y[2])[0]; [lug, quem] = perto; }
      const c = { id: this.nH++, nome: h.nome, lugar: h.lugar, dono, falas, gente: quem, lug, i: 0, t: 0, idade: 0, pedida: !!ja }; c.gente.forEach((f, i) => { f.cena = c; f.ordem = lug[i]; }); this.cenas.push(c); this.avisar(); return c; } return null; }
  fimCena(c) { for (const f of c.gente) if (f.cena === c) { f.cena = null; if (f.ordem && c.lug.includes(f.ordem)) f.ordem = null; f.tempo = entre(5, 14); } const i = this.cenas.indexOf(c); if (i >= 0) this.cenas.splice(i, 1); }
  passoCenas(dt) { if ((this.relCena -= dt) <= 0) { this.relCena = entre(28, 50); if (!this.cenas.some((c) => c.dono === this.dono)) this.contar(this.dono); }
    for (const c of [...this.cenas]) { c.idade += dt; if (c.idade > (c.pedida ? 240 : 110)) { this.fimCena(c); this.avisar(); continue; } if (!c.gente.every((f, i) => f.anda.chegou && f.anda.posto === c.lug[i])) continue; c.pronta = true; if ((c.t -= dt) > 0) continue; if (c.i >= c.falas.length) { this.fimCena(c); this.avisar(); continue; } const [q, txt] = c.falas[c.i++]; for (const f of c.gente) f.fala = null; this.falar(c.gente[q], txt, REAL && /: \d+\.$/.test(txt) ? 'dado' : 'rotina', 3.7); c.vez = c.gente[q]; c.t = 3.9; } }
  avisar() { for (const f of this.ouvintes) f(); }
  salvar() { try { localStorage.setItem(this.guarda, JSON.stringify({ func: this.func.filter((f) => f.dono === this.dono).map(({ nome, cargo, dep, dono, modelo, mulher, socio, ponte, suspenso, custo, feitas, instrucoes, persona, visual, sup, social, perm, equipe, idade, forma, tracos, foto }) => ({ nome, cargo, dep, dono, modelo, mulher, socio, ponte, suspenso, custo, feitas, instrucoes, persona, visual, sup, social, perm, equipe, idade, forma, tracos, foto })), limite: this.limite, pausa: this.pausa, compart: this.compart, auto: this.auto, envio: this.envio, hoje: new Date().toDateString() })); } catch { /* navegador sem armazenamento: o teste segue só nesta aba */ } }
  static limpar(dono = 'Pablo') { try { localStorage.removeItem(`${GUARDA_ANTIGA}-${dono}`); } catch { /* idem */ } }
  anotar(txt, dono = '') { const d = new Date(); this.registro.unshift({ h: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), txt, dono }); if (this.registro.length > 60) this.registro.pop(); }
  mesaDe(f) { const b = f.dono === 'Pablo' ? 0 : 1, l = postos.filter((p) => p.b === b && p.tipo === 'mesa' && !p.dono); if (f.equipe?.startsWith('Marketing')) return l.find((p) => p.zona === 'principal') ?? l.find((p) => !p.socio); return l.find((p) => (f.socio ? p.socio : !p.socio) && p.dep === f.dep) ?? l.find((p) => !p.socio && p.zona === 'principal') ?? l.find((p) => !p.socio); }
  incluir(d, inicio) {
    const f = { custo: 0, feitas: 0, ponte: false, suspenso: false, instrucoes: '', ...d, id: this.nF++, corpo: pessoa({ mulher: d.mulher, fixo: d.socio ? SOCIOS[d.nome] : undefined }), tarefa: null, estado: 'rotina', tempo: entre(25, 110), turno: this.nF, troca: entre(4, 16), hist: [] }; if (!f.socio && !f.visual) { const i = f.id * 7 + (f.dono === 'Matheus' ? 3 : 0); f.visual = { mulher: f.mulher, cabelo: f.mulher ? ['cab3', 'cab4', 'cab5'][i % 3] : ['cab2', 'cab0', 'cabMatheus', 'cabPablo'][i % 4], barba: f.mulher ? '' : ['', 'barbaPablo', 'barbaMatheus'][i % 3], oculos: i % 4 === 0, gravata: !f.mulher && i % 2 === 0, pele: ['#f0c6a4', '#e2ad86', '#c98d63', '#a56b45', '#7d4c30', '#f3d0b3'][i % 6], corCabelo: ['#1c1411', '#2e1e15', '#4b3020', '#7a5230'][i % 4], paleto: ['#26324a', '#3a4048', '#1d2430', '#41536e', '#6a5a4c'][i % 5], camisa: ['#ffffff', '#dce7f5', '#f3eee4', '#c9d6e6'][i % 4] }; }
    if (f.visual && !f.socio) vestirPessoa(f.corpo, f.visual);
    f.mesa = this.mesaDe(f); if (!f.mesa) return null; f.mesa.dono = f; f.mesa.livre = false; f.anda = new Andador(f.corpo, this.elev); f.anda.lado = ((f.id % 5) - 2) * .26; if (f.suspenso) f.corpo.fora = true;
    if (inicio) { f.anda.por(f.mesa); f.corpo.gesto = 'ler'; } else { Object.assign(f.corpo, { x: CX[f.mesa.b] + entre(-3, 3), z: 31, y: .19, dentro: false }); f.anda.b = -1; f.ordem = f.mesa; } this.func.push(f); return f;
  }
  // ajustes do sócio na própria equipe: ficam guardados neste navegador
  editar(f, v) { if (v.dep !== f.dep && !this.transferir(f, v.dep, f.dono)) return false; const antes = f.nome; f.nome = v.nome.trim() || f.nome; for (const q of this.func) if (q.sup === antes) q.sup = f.nome; f.cargo = v.cargo.trim() || f.cargo; if (v.equipe !== undefined) f.equipe = v.equipe.trim() || f.equipe; if (v.idade !== undefined) f.idade = Math.min(90, Math.max(16, Number(v.idade) || f.idade || 30)); if (v.forma) f.forma = v.forma; if (v.tracos) f.tracos = Array.isArray(v.tracos) ? v.tracos : [v.tracos]; if (v.modelo && MODELOS[v.modelo]) f.modelo = v.modelo; if (v.foto !== undefined) f.foto = v.foto || undefined; f.sup = v.sup; if (v.persona !== undefined) f.persona = v.persona.trim(); f.social = !!v.social; f.perm = { salas: !!v.perm_salas, reuniao: !!v.perm_reuniao, clientes: !!v.perm_clientes, cafe: !!v.perm_cafe, fora: !!v.perm_fora, jogos: !!v.perm_jogos, bebedouro: !!v.perm_bebedouro, banheiro: !!v.perm_banheiro, limpeza: !!v.perm_limpeza }; f.visual = visualDe(f.corpo); f.mulher = f.visual.mulher; f.hist.push('Cadastro atualizado'); this.anotar(`${f.nome}: cadastro atualizado`, f.dono); this.salvar(); this.avisar(); return true; }
  supervisor(f) { return f.socio ? '' : f.sup ?? (f.dep === 'Coordenação' ? f.dono : this.func.find((q) => q.dono === f.dono && q.dep === 'Coordenação' && q !== f)?.nome ?? f.dono); }
  // cria funcionários já configurados p/ função real da equipe (3 a 5 por equipe)
  criarEquipes(dono, quantidades) { let criados = 0; const extras = ['Especialista', 'Analista', 'Assistente'];
    for (const [equipe, dep, cargos] of EQUIPES) { const alvo = Math.min(5, Math.max(3, quantidades[equipe] ?? 3));
      let n = this.func.filter((f) => f.dono === dono && f.equipe === equipe && !f.suspenso).length;
      while (n < alvo) { const usados = new Set(this.func.map((f) => f.nome)); let nome = null, mulher = false;
        for (let i = 0; i < PRENOMES.length && !nome; i++) { const [pre, m] = PRENOMES[(this.nF * 7 + i * 11) % PRENOMES.length], cand = `${pre} ${SOBRENOMES[(this.nF * 3 + i * 7) % SOBRENOMES.length]}`; if (!usados.has(cand)) { nome = cand; mulher = !!m; } }
        const [cargoBase, modelo] = cargos[n % cargos.length];
        const f = this.contratar({ nome: nome ?? `Funcionário ${this.nF}`, cargo: n < cargos.length ? cargoBase : `${extras[n - cargos.length] ?? 'Especialista'} de ${equipe}`, dep, dono, modelo, mulher, equipe, idade: 23 + (this.nF * 5) % 24, forma: FORMAS[this.nF % FORMAS.length], tracos: [TRACOS[this.nF % TRACOS.length], 'profissional'], instrucoes: `Cuida de ${equipe} (${dep}) no sistema real.`, persona: '' });
        if (!f) break; criados++; n++; } }
    this.salvar(); this.avisar(); return criados; }
  promover(f) { const escada = ['Assistente', 'Analista', 'Especialista', 'Supervisor', 'Coordenador'];
    const atual = escada.findIndex((q) => f.cargo.startsWith(q));
    const base = f.cargo.replace(/^(Assistente|Analista|Especialista|Supervisor|Coordenador)( de)? /, '');
    const prox = atual >= 0 ? escada[atual + 1] : 'Especialista'; if (!prox) return null;
    f.cargo = atual >= 0 || /^(Assistente|Analista)/.test(f.cargo) ? `${prox} de ${base}` : `${prox} · ${f.cargo}`;
    f.hist.push(`Promoção: ${f.cargo}`); this.anotar(`${f.nome} promovido(a) a ${f.cargo}`, f.dono); this.salvar(); this.avisar(); return f.cargo; }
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
    if (this.auto) { this.relogio -= d; if (this.relogio <= 0) { this.relogio = entre(9, 17); const d = this.pausa[this.dono] ? null : this.dono; if (d) { if (this.clientes.filter((c) => c.dono === d && !c.fim).length < 5) this.novoCliente(d); else if (!this.tarefas.some((t) => t.dono === d && t.dep === 'Coordenação' && t.etapa !== 'concluida' && t.etapa !== 'cancelada')) this.criar({ titulo: um(EXEMPLOS.Coordenação), dep: 'Coordenação', dono: d }); } } }
    { const { h } = this.agora(); if (this.hAnt !== null && h < this.hAnt - 12) { this.envio[this.dono] = 0; this.anotar('Novo dia: contagem de envios zerada'); mudou = true; } this.hAnt = h; }
    if ((this.saida -= dt) <= 0) { this.saida = 1.5; for (const d of [this.dono]) if (this.podeEnviar(d) && !this.pausa[d]) { const t = this.tarefas.findLast((x) => x.etapa === 'agendada' && x.dono === d); if (t) this.finalizar(t); } }
    this.passoCenas(dt);
    for (const t of [...this.tarefas]) {
      if (t.etapa === 'fila' && !this.pausa[t.dono] && !this.estourou(t.dono)) { const eq = this.func.filter((x) => x.dep === t.dep && x.dono === t.dono && !x.suspenso), do_ = eq.filter((x) => x.cargo === t.cargo), f = (do_.length ? do_ : eq).filter((x) => !x.tarefa && !x.reuniao && (!x.cena || t.manual)).sort((a, b) => a.custo - b.custo)[0]; if (f) { if (f.cena) this.fimCena(f.cena); t.quem = f; f.tarefa = t; f.estado = 'trabalho'; t.etapa = 'caminho'; t.passos.push(`Com ${f.nome}`); f.ordem = f.mesa; this.falar(f, `Assumi: ${t.titulo}`, 'tarefa'); mudou = true; } }
      else if (t.etapa === 'caminho' && t.quem.anda.chegou && t.quem.anda.posto === t.quem.mesa) { t.etapa = 'executando'; mudou = true; }
      else if (t.etapa === 'executando' || t.etapa === 'pausada') { const f = t.quem, par = this.estourou(t.dono) || this.pausa[t.dono]; if (par !== (t.etapa === 'pausada')) { t.etapa = par ? 'pausada' : 'executando'; mudou = true; } if (par) continue; t.prog = Math.min(1, t.prog + d / t.dur); const c = MODELOS[f.modelo][1] * d / 60; f.custo += c; t.custo += c; if (t.prog >= 1) { t.etapa = 'revisao'; t.rev = entre(6, 10); t.passos.push('Em revisão'); const q = this.func.find((x) => x.dep === 'Coordenação' && x.dono === t.dono && !x.suspenso && x !== f && !x.tarefa && !x.cena); if (q) this.falar(q, 'Revisando agora.', 'tarefa'); mudou = true; } }
      else if (t.etapa === 'revisao') { t.rev -= d; if (t.rev <= 0) { if (t.aprovar) this.reunir(t); else this.concluir(t); mudou = true; } }
    }
    for (const f of this.func) {
      const a = f.anda, c = f.corpo; if (f.fala && (f.fala.t -= dt) <= 0) f.fala = null; if (c.fora) continue;
      const chuva = this.clima().chuva; c.guarda = !c.dentro && chuva > .1; c.casaco = this.clima().temp < 18; c.verao = this.clima().temp > 25;
      if (f.controle) continue; // o próprio sócio está andando
      a.passo(dt, c.guarda ? 1.7 : 1.45); c.olha = null;
      if (!a.chegou) continue;
      if (f.saindo) { if (f.indoEmbora) { c.fora = true; f.saindo = f.indoEmbora = false; if (f.demitido) f.remover = true; } else { f.indoEmbora = true; a.ir({ fora: [CX[a.b < 0 ? 0 : a.b] * .6, 31.5], via: [] }, false); } continue; }
      if (f.ordem) { const o = f.ordem; f.ordem = null; if (a.posto !== o) { if (o !== f.mesa && !o.livre) continue; a.ir(o, f.ponte); if (o !== f.mesa) f.mesa.livre = false; } continue; }
      if (f.tarefa || f.reuniao) { c.gesto = f.reuniao ? 'falar' : f.tarefa.etapa === 'executando' ? 'digitar' : 'ler'; c.mao = ''; if (f.tarefa?.etapa === 'executando' && rnd() < dt * .02) this.falar(f, `${f.tarefa.titulo}, ${Math.round(f.tarefa.prog * 100)}%`, 'tarefa'); if (f.reuniao && rnd() < dt * .05) this.falar(f, um(['Pode aprovar?', 'Falta seu aval.', 'Está pronto para revisar.']), 'tarefa'); continue; }
      if (f.cena) { const s = f.cena, fala = s.vez === f; c.gesto = fala ? 'falar' : s.lugar === 'cafe' ? 'cafe' : 'descansar'; c.mao = s.lugar === 'cafe' ? 'xicara' : ''; const q = fala || !s.vez ? s.gente.find((g) => g !== f) : s.vez; if (q) c.olha = Math.atan2(q.corpo.x - c.x, q.corpo.z - c.z); continue; }
      // rotina: só visual, custo zero
      const pt = a.posto; c.mao = ''; if (pt === f.mesa) { if ((f.troca -= dt) <= 0) { f.troca = entre(9, 22); f.turno++; } c.gesto = ['digitar', 'digitar', 'ler', 'digitar', 'telefone'][f.turno % 5]; if (rnd() < dt * .006) { const n = numeroDaSala(f); if (n) this.falar(f, dizer(n), 'dado'); else if (!REAL && NA_MESA[f.dep]) this.falar(f, um(NA_MESA[f.dep]), 'rotina'); } } else if (!pt) c.gesto = 'falar'; else if (pt.tipo === 'mesa') c.gesto = 'ler'; else if (pt.tipo === 'balcao' || pt.tipo === 'cafe') { c.gesto = Math.sin(c.fasePose + performance.now() / 4000) > .2 ? 'falar' : 'cafe'; c.mao = 'xicara'; } else if (pt.tipo === 'sofa') { c.gesto = f.id % 2 ? 'ler' : 'descansar'; c.mao = f.id % 2 ? 'tablet' : ''; } else c.gesto = 'falar';
      if (pt && pt.tipo !== 'mesa' && rnd() < dt * .035) this.falar(f, chuva > .2 && rnd() > .4 ? um(CHUVA) : um(ROTINA), 'rotina');
      f.tempo -= dt; if (f.tempo > 0) continue; f.tempo = entre(60, 140);
      if (pt !== f.mesa) { a.ir(f.mesa, f.ponte); continue; }
      // pausa curta, uma pessoa por prédio; todo o resto segue na mesa
      if (f.social === false || this.func.some((q) => q !== f && q.mesa.b === f.mesa.b && !q.corpo.fora && !q.cena && !q.reuniao && !q.tarefa && !q.controle && q.anda.posto !== q.mesa)) continue;
      const podePausa = { cafe: f.perm?.cafe !== false, balcao: f.perm?.cafe !== false, jogo: f.perm?.jogos !== false, bebedouro: f.perm?.bebedouro !== false, banheiro: f.perm?.banheiro !== false, limpeza: !!f.perm?.limpeza }; const l = postos.filter((p) => p.livre && !p.dono && podePausa[p.tipo] && p.b === f.mesa.b); if (l.length) { a.ir(um(l), f.ponte); f.tempo = entre(12, 20); }
    }
    if (this.func.some((f) => f.remover)) { this.func = this.func.filter((f) => !f.remover); this.salvar(); mudou = true; }
    if (mudou) this.avisar();
  }
  reunir(t) { t.etapa = 'aprovacao'; t.passos.push('Aguardando aprovação'); const b = t.dono === 'Pablo' ? 0 : 1, salas = postos.filter((p) => p.b === b && p.tipo === 'reuniao' && p.livre), dep = salas.find((s) => postos.filter((p) => p.b === b && p.dep === s.dep && p.f === s.f && p.tipo === 'reuniao' && !p.livre).length === 0)?.dep ?? salas[0]?.dep; const v = salas.filter((p) => p.dep === dep), g = [t.quem, this.func.find((f) => f.socio && f.nome === t.dono), this.func.find((f) => f.dono === t.dono && f.dep === 'Coordenação' && f !== t.quem)].filter((f) => f && !f.suspenso && !f.reuniao && !f.controle && (f === t.quem || (!f.tarefa && !f.cena?.pedida))); g.forEach((f, i) => { if (!v[i]) return; if (f.cena) this.fimCena(f.cena); f.reuniao = t; f.estado = 'reuniao'; f.ordem = v[i]; }); t.sala = dep; this.anotar(`Reunião de aprovação: ${t.titulo}`, t.dono); }
}
export function situacao(f) { if (f.controle) return ['Com você', 'azul']; if (f.suspenso) return ['Suspenso', 'cinza']; if (f.cena) return [f.cena.pronta ? 'Conversando' : 'Indo conversar', 'verde']; if (f.reuniao) return [f.anda.chegou ? 'Em reunião' : 'Indo para a reunião', 'ambar']; if (f.tarefa) return [f.tarefa.etapa === 'executando' ? 'Trabalhando' : ETAPAS[f.tarefa.etapa], f.tarefa.etapa === 'pausada' ? 'cinza' : 'azul']; return f.anda.posto === f.mesa ? [f.anda.chegou ? 'Na mesa' : 'Voltando', 'azul'] : ['Em pausa', 'verde']; }
export function onde(f) { const a = f.anda; if (f.corpo.fora) return 'Fora do prédio'; if (a.ap) return 'Elevador'; if (a.b < 0) return 'Praça'; if (!a.chegou) return `${a.f + 1}º andar, andando`; return `${a.posto?.dep ?? 'Corredor'}, ${a.f + 1}º andar`; }
// Sugestão de vaga por palavras, sem IA
export function sugerir(txt, dono) { const t = txt.toLowerCase(); const R = [[/carrossel|post|arte social/, 'Criação', 'Designer de Carrossel', 'codex'], [/vídeo|video|reel|edição|edicao/, 'Criação', 'Produtor de Vídeo', 'claude'], [/calendário|calendario|publicar|publicação|publicacao|relatório|relatorio|social media|makers/, 'Criação', 'Calendário e Publicação', 'muse'], [/captação|captacao|interessado.*instagram|direct/, 'Prospecção', 'Captador Social', 'muse'], [/site|página|logo|arte|design|visual|cart/, 'Criação', 'Designer de Sites', 'claude'], [/cobr|mensalidade|atras|pagamento|financ|nota|caixa/, 'Financeiro', 'Cobrador', 'regras'], [/qualific|filtrar/, 'Prospecção', 'Qualificador', 'openai'], [/lead|prospec|buscar cliente|procurar/, 'Prospecção', 'Caçador de Leads', 'openai'], [/fechar|contrato/, 'Comercial', 'Fechador', 'claude'], [/vend|proposta|orçamento/, 'Comercial', 'Vendedor', 'claude'], [/suporte|chamado|problema|pós/, 'Suporte', 'Suporte Pós-venda', 'claude'], [/coorden|organiz|dividir/, 'Coordenação', 'Coordenador', 'claude'], [/whats|atend|responder|cliente/, 'Atendimento', 'Atendente WhatsApp', 'claude']]; const deps = departamentos(dono), h = R.find((r) => r[0].test(t) && deps.includes(r[1])); const [, dep, cargo, modelo] = h ?? [0, 'Atendimento', 'Atendente WhatsApp', 'claude']; return { dep, cargo, modelo, achou: !!h }; }
export function departamentos(dono) { const s = new Set(); for (const p of PLANTAS[dono === 'Pablo' ? 0 : 1]) for (const z of Object.values(p)) if (['aberto', 'equipe'].includes(z[0])) s.add(z[1]); return [...s]; }
