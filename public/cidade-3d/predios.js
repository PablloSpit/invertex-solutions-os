import { THREE, Obra, pintado, unit, tela } from './base.js';

// Área gigante de UM andar por sócio: Pablo à esquerda (b=0), Matheus à direita (b=1).
// Mesma planta, fachada, móveis e personagens de antes; o que muda é que as salas
// que viviam em 5 andares agora ficam lado a lado, em volta da sala principal.
// Contrato preservado p/ principal/simul/gente: CX, Y[0], PLANTAS[b][0][zona]=[tipo,nome],
// postos {b,f:0,zona,tipo,x,z,r,via,dep,livre,socio}, andares[b]=[andar,cobertura], ponte, mats.
export const CX = [-17, 17], Y = [0.2], TOPO = 6.4, W = 26, D = 18, ESC = 1.75; // espaço amplo: salas grandes e folgadas por equipe
export const ALT = () => 6.2; // pé-direito do andar único
export const PONTE = { x0: -4, x1: 4, z0: -3.2, z1: 0 }; // passagem térrea entre as áreas
export const ACENTO = ["#0A1628", "#0057FF"]; // cor de destaque: Pablo, Matheus
export const PLANTAS = ["Pablo", "Matheus"].map((dono) => [{
  principal: ["principal", "Sala principal"],
  coordenacao: ["aberto", "Coordenação"], prospeccao: ["aberto", "Prospecção"],
  atendimento: ["aberto", "Atendimento"], comercial: ["aberto", "Comercial"],
  criacao: ["aberto", "Criação"], financeiro: ["aberto", "Financeiro"], suporte: ["aberto", "Suporte"],
  diretoria: ["diretoria", `CEO ${dono}`], reuniao: ["reuniao", "Sala de reunião"],
}]);
// Salas de trabalho em volta da sala principal (coords locais; lado -1 esquerda, +1 direita).
// 2-3 postos de mesa por área; porta = vão na divisória de vidro com a sala principal.
// 6 mesas por sala (2 equipes de 3 por sala); salas rasas usam mesas mais estreitas
// Salas grandes, retângulos largos e fundos (nada de faixa fina): 4 por lado,
// todas com a mesma profundidade, mesas em duas ilhas com corredor no meio.
const MESAS = [6.1, 7.8, 9.5, 11.2, 12.35];
export const SALAS = [
  // planta da referência (vista de cima): 3 salas por coluna lateral,
  // centro dono/reunião/jogos e fileira inferior com entrada no meio
  { zona: 'coordenacao', lado: -1, z0: -8.85, z1: -4.27, porta: -6.55, mesas: MESAS.map((x) => -x), mesaZ: -6.55, larg: 1.5, filas: [-7.5, -5.6] },
  { zona: 'prospeccao', lado: -1, z0: -4.27, z1: 0.31, porta: -2.0, mesas: MESAS.map((x) => -x), mesaZ: -2.0, larg: 1.5, filas: [-2.95, -1.05] },
  { zona: 'suporte', lado: -1, z0: 0.31, z1: 4.9, porta: 2.6, mesas: MESAS.map((x) => -x), mesaZ: 2.6, larg: 1.5, filas: [1.65, 3.55] },
  { zona: 'diretoria', lado: 1, z0: -8.85, z1: -4.27, porta: -6.55, mesas: [8.7], mesaZ: -6.9 },
  { zona: 'financeiro', lado: 1, z0: -4.27, z1: 0.31, porta: -2.0, mesas: MESAS, mesaZ: -2.0, larg: 1.5, filas: [-2.95, -1.05] },
  { zona: 'comercial', lado: 1, z0: 0.31, z1: 4.9, porta: 2.6, mesas: MESAS, mesaZ: 2.6, larg: 1.5, filas: [1.65, 3.55] },
  { zona: 'criacao', lado: -1, fundo: true, cx: -8.7, z0: 4.9, z1: 8.85, porta: 4.9, mesas: MESAS.map((x) => -x), mesaZ: 6.9, larg: 1.5, filas: [6.05, 7.95] },
  { zona: 'atendimento', lado: 1, fundo: true, cx: 8.7, z0: 4.9, z1: 8.85, porta: 4.9, mesas: MESAS, mesaZ: 6.9, larg: 1.5, filas: [6.05, 7.95] },
];

const K = { piso: '#b9a88f', carpete: '#8d95a1', laje: '#d9dde2', metal: '#3a4149', aco: '#a7b0b9', madeira: '#a87a4f', madeira2: '#6d4a30', branco: '#eef0f2', grafite: '#2a3038', azul: '#0057FF', tecido: '#5b6b82', planta: '#4f8a4c', vaso: '#d8d3ca', quente: '#ffcf8f' };

function planta(o, x, z, h = 1.2) { o.cil(x, 0, z, .2, .38, K.vaso); for (let i = 0; i < 5; i++) o.add(unit.ico, x + Math.sin(i * 2.4) * .16, .45 + h * .3 + i * h * .1, z + Math.cos(i * 2.4) * .16, .5, h * .5, .5, i % 2 ? K.planta : '#3f7441', i); }
function cadeira(o, x, z, r, cor = K.grafite) { const s = Math.sin(r), c = Math.cos(r); for (const l of [-1, 1]) { o.cx(x + c * l * .27 - s * .02, .62, z - s * l * .27 - c * .02, .05, .04, .3, K.metal, r); o.cx(x + c * l * .27 - s * .1, .45, z - s * l * .27 - c * .1, .04, .18, .04, K.metal, r); } o.cx(x - s * .29, .66, z - c * .29, .3, .2, .03, K.aco, r); o.cx(x, .42, z, .5, .09, .5, cor, r); o.cx(x - s * .25, .52, z - c * .25, .46, .55, .07, cor, r); o.tubo(x, .08, z, .035, .36, K.aco); o.cx(x, .04, z, .5, .05, .08, K.aco, r + .7); o.cx(x, .04, z, .5, .05, .08, K.aco, r - .7); }
function mesa(o, lit, x, z, r, larg = 1.6, tampo = K.madeira, g = null, zona = 'principal') {
  const s = Math.sin(r), c = Math.cos(r), p = (lx, lz) => [x + c * lx + s * lz, z - s * lx + c * lz];
  let [a, b] = p(0, .78); o.cx(a, .72, b, larg, .05, .72, tampo, r);
  for (const l of [-1, 1]) { [a, b] = p(l * (larg / 2 - .06), .78); o.cx(a, 0, b, .05, .72, .62, K.metal, r); }
  [a, b] = p(0, 1.0); o.cx(a, .77, b, .24, .02, .16, K.metal, r); o.cx(a, .78, b, .05, .2, .04, K.metal, r); o.cx(a, .93, b, .68, .4, .035, K.grafite, r);
  [a, b] = p(0, .978); lit.cx(a, .95, b, .63, .35, .01, '#9cc3ff', r);
  if (g) { const t = new THREE.Mesh(new THREE.PlaneGeometry(.6, .375), new THREE.MeshBasicMaterial({ map: telaFuncao(zona) })); const [tx, tz] = p(0, .972); t.position.set(tx, .95, tz); t.rotation.y = r + Math.PI; g.add(t); }
  [a, b] = p(0, .968); lit.cx(a - 0, 1.2, b, .5, .03, .012, '#ffffff', r); lit.cx(a, 1.1, b, .4, .02, .012, '#3f7dff', r);
  [a, b] = p(0, .62); o.cx(a, .77, b, .42, .02, .14, K.branco, r); [a, b] = p(.34, .62); o.cx(a, .77, b, .07, .025, .1, K.branco, r);
  for (let kx = -3; kx <= 3; kx++) for (let kz = 0; kz < 3; kz++) { const [qx, qz] = p(kx * .052, .585 + kz * .038); o.cx(qx, .782, qz, .042, .008, .03, kz === 0 && kx === 0 ? '#0057FF' : '#d7dde5', r); }
  [a, b] = p(.34, .62); o.add(unit.ico, a, .795, b, .07, .035, .11, '#2a3038', r);
  [a, b] = p(-.52, .95); o.cx(a, .775, b, .3, .015, .21, '#c3cad1', r + .25); [a, b] = p(-.52, 1.04); o.cx(a, .86, b, .3, .19, .015, '#9cc3ff', r + .25);
  [a, b] = p(-.55, .8); o.cil(a, .77, b, .04, .1, K.branco); [a, b] = p(-.4, .62); o.cx(a, .77, b, .21, .018, .29, '#e9e4da', r + .18); [a, b] = p(-.41, .61); o.cx(a, .788, b, .15, .012, .21, nMesa % 2 ? '#0057FF' : '#5b6b82', r + .1);
  [a, b] = p(larg / 2 - .16, 1.0); o.cil(a, .77, b, .075, .02, K.metal); o.tubo(a, .78, b, .012, .4, K.metal); [a, b] = p(larg / 2 - .27, .95); o.cx(a, 1.17, b, .3, .025, .07, K.metal, r); lit.cx(a, 1.158, b, .26, .012, .05, '#ffdca8', r);
  [a, b] = p(0, 1.1); o.cx(a, .28, b, larg - .16, .42, .025, '#c3cad1', r); [a, b] = p(-(larg / 2 - .3), .8); o.cx(a, .04, b, .4, .56, .5, K.branco, r); [a, b] = p(-(larg / 2 - .3), .545); for (const y of [.2, .38]) o.cx(a, y, b, .16, .02, .02, K.metal, r);
  if (nMesa++ % 3 === 0) { [a, b] = p(-(larg / 2 - .16), 1.02); o.cil(a, .77, b, .055, .1, K.vaso); o.add(unit.ico, a, .95, b, .2, .22, .2, K.planta, 1); }
}
let nMesa = 0;
// tela do notebook por função: marketing, código, conversa, valores...
const TELAS_FUNCAO = {};
function telaFuncao(zona) { if (TELAS_FUNCAO[zona]) return TELAS_FUNCAO[zona];
  const tipo = { criacao: 'codigo', comercial: 'proposta', atendimento: 'conversa', financeiro: 'valores', suporte: 'chamado', prospeccao: 'mapa', coordenacao: 'painel', principal: 'marketing', diretoria: 'painel' }[zona] ?? 'painel';
  const tex = tela(256, 160, (c) => { c.fillStyle = tipo === 'codigo' ? '#0d1526' : '#f4f7fb'; c.fillRect(0, 0, 256, 160); c.fillStyle = '#0057FF'; c.fillRect(0, 0, 256, 22); c.fillStyle = '#fff'; c.font = '700 13px Segoe UI,sans-serif'; c.fillText({ marketing: 'Marketing · campanha', codigo: 'Criando o site', conversa: 'WhatsApp do cliente', proposta: 'Proposta comercial', valores: 'Financeiro · recebimentos', chamado: 'Suporte · chamado', mapa: 'Prospecção · mapa', painel: 'Painel do dia' }[tipo], 10, 15);
    if (tipo === 'codigo') { const cor = ['#7dd3fc', '#f0abfc', '#a7f3d0', '#fcd34d', '#e2e8f0']; for (let i = 0; i < 9; i++) { c.fillStyle = cor[i % 5]; c.fillRect(14 + (i % 3) * 22, 36 + i * 13, 60 + (i * 37) % 110, 7); } }
    else if (tipo === 'conversa') { for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? '#dcf8c6' : '#fff'; c.beginPath(); c.roundRect(i % 2 ? 110 : 14, 34 + i * 30, 128, 22, 8); c.fill(); c.fillStyle = '#94a3b8'; c.fillRect((i % 2 ? 122 : 26), 42 + i * 30, 90, 6); } }
    else if (tipo === 'marketing' || tipo === 'painel') { for (let i = 0; i < 7; i++) { const h = 24 + (i * 29) % 70; c.fillStyle = i === 6 ? '#0057FF' : '#bfdbfe'; c.fillRect(22 + i * 32, 142 - h, 20, h); } c.strokeStyle = '#0A1628'; c.lineWidth = 3; c.beginPath(); c.moveTo(22, 120); c.lineTo(90, 84); c.lineTo(150, 96); c.lineTo(228, 44); c.stroke(); }
    else if (tipo === 'mapa') { c.fillStyle = '#dbeafe'; c.fillRect(0, 22, 256, 138); c.strokeStyle = '#fff'; c.lineWidth = 9; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(0, 50 + i * 34); c.lineTo(256, 34 + i * 38); c.stroke(); } for (const [x, y] of [[60, 70], [140, 100], [205, 60]]) { c.fillStyle = '#dc2626'; c.beginPath(); c.arc(x, y, 9, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 3.5, 0, 7); c.fill(); } }
    else { for (let i = 0; i < 5; i++) { c.fillStyle = '#fff'; c.fillRect(14, 34 + i * 24, 228, 18); c.fillStyle = '#cbd5e1'; c.fillRect(22, 40 + i * 24, 110, 6); c.fillStyle = tipo === 'valores' ? '#16a34a' : '#0057FF'; c.fillRect(196, 40 + i * 24, 36, 6); } } });
  return TELAS_FUNCAO[zona] = tex; }
// quadro na parede: moldura, passe-partout e arte abstrata nas cores da marca
function arte(o, x, y, z, l, a, r, k = 0) { const s = Math.sin(r), c = Math.cos(r), q = (d) => [x + s * d, z + c * d]; let [i, j] = q(0); o.cx(i, y, j, l, a, .04, '#2b2320', r); [i, j] = q(.022); o.cx(i, y + .05, j, l - .1, a - .1, .01, '#f2efe8', r); const t = [['#0A1628', '#0057FF', '#c9a678'], ['#5b6b82', '#d9dde2', '#0057FF'], ['#c98b4f', '#0A1628', '#8fa3b5']][Math.abs(Math.round(k)) % 3]; for (let n = 0; n < 3; n++) { [i, j] = q(.03 + n * .003); const u = (n - 1) * l * .2; o.cx(i + c * u, y + a * (.16 + n * .08), j - s * u, l * .24, a * (.62 - n * .14), .006, t[n], r); } }
function estante(o, x, z, r, l, alt = 2.1) { const s = Math.sin(r), c = Math.cos(r), cor = ['#0057FF', '#d9dde2', '#5b6b82', '#c98b4f', '#0A1628', '#e9e4da']; o.cx(x - s * .16, 0, z - c * .16, l, alt, .03, K.madeira2, r); for (const k of [-1, 1]) o.cx(x + c * k * l / 2, 0, z - s * k * l / 2, .04, alt, .36, K.madeira, r); for (let y = .06, n = 0; y < alt; y += .5, n++) { o.cx(x, y, z, l, .035, .36, K.madeira, r); if (y + .4 > alt) break; for (let u = -l / 2 + .12, k = n; u < l / 2 - .1; k++) { const w = .05 + (k * 7 % 5) * .014; if (k % 9 === 7) { o.cil(x + c * (u + .1), y + .035, z - s * (u + .1), .07, .12, K.vaso); o.add(unit.ico, x + c * (u + .1), y + .24, z - s * (u + .1), .22, .2, .22, K.planta, k); u += .28; } else { o.cx(x + c * u, y + .035, z - s * u, w, .24 + (k * 5 % 4) * .035, .22, cor[(k * 5 + n) % 6], r); u += w + .012; } } } }
function ripado(o, x, z, r, l, alt) { const s = Math.sin(r), c = Math.cos(r); o.cx(x, 0, z, l, alt, .05, K.madeira2, r); for (let u = -l / 2 + .06; u < l / 2; u += .16) o.cx(x + c * u + s * .04, 0, z - s * u + c * .04, .08, alt, .045, K.madeira, r); }
function pendente(o, lit, x, z, f, w = 1.7) { const y = 3.55; for (const k of [-1, 1]) o.tubo(x + k * w * .4, y, z, .008, ALT(f) - .35 - y, K.metal); o.cx(x, y - .02, z, w, .07, .1, K.grafite); lit.cx(x, y - .035, z, w - .06, .015, .07, '#fff1da'); }
function lixeira(o, x, z) { o.cil(x, 0, z, .14, .36, K.metal); }
function sofa(o, x, z, r, larg, cor) { const s = Math.sin(r), c = Math.cos(r); o.cx(x, .1, z, larg, .32, .85, cor, r); o.cx(x - s * .36, .4, z - c * .36, larg, .42, .16, cor, r); for (const l of [-1, 1]) { o.cx(x + c * l * larg / 2, .1, z - s * l * larg / 2, .16, .5, .85, cor, r); for (const k of [-.3, .3]) o.cx(x + c * l * (larg / 2 - .06) + s * k, 0, z - s * l * (larg / 2 - .06) + c * k, .06, .1, .06, K.madeira2, r); }
  const n = Math.max(2, Math.round(larg / .9)), w = (larg - .2) / n; for (let k = 0; k < n; k++) { const u = (k - (n - 1) / 2) * w; o.cx(x + c * u + s * .05, .42, z - s * u + c * .05, w - .03, .1, .68, cor, r); o.add(unit.box, x + c * u - s * .24, .68, z - s * u - c * .24, w - .06, .36, .13, cor, r, -.16); }
  for (const l of [-1, 1]) { const u = l * (larg / 2 - .3); o.add(unit.box, x + c * u - s * .1, .67, z - s * u - c * .1, .36, .34, .12, l > 0 ? '#c9a678' : '#c5ccd6', r + l * .2, -.35, l * .12); } }


export const verdes = []; // [prédio, grupo, x, y, z, tamanho, árvore]
export const postos = []; // cadeira, sofá, balcão: onde alguém pode ficar
let nPosto = 0;
function posto(b, zona, tipo, x, z, r, via, extra = {}) { postos.push({ id: nPosto++, b, f: 0, zona, tipo, x: CX[b] + x * ESC, z: z * ESC, r, via: via.map(([a, c]) => [CX[b] + a * ESC, c * ESC]), dep: PLANTAS[b][0][zona][1], livre: true, ...extra }); }
// caminho da sala principal até um posto de sala lateral, sempre pela porta da sala
function viaSala(sala, x, z) {
  const l = sala.lado;
  if (sala.fundo) return [[l * 1.4, -1.5], [l * 1.4, 4.15], [l * 8.7, 4.15], [l * 8.7, 5.65], [x, Math.max(5.65, z - .85)]];
  const atras = Math.max(-8.55, z - .85);
  const meio = sala.porta > 0 ? [[l * 1.4, -1.5], [l * 1.4, sala.porta]] : [[l * 1.4, -1.5], [l * 1.4, -4.9], [l * 3.9, -4.9], [l * 3.9, sala.porta]];
  return [...meio, [l * 3.9, sala.porta], [l * 5.3, sala.porta], [l * 5.3, atras], [x, atras]];
}
const viaPrincipal = (x, z, aprox) => [[Math.sign(x || 1) * 1.4, -1.5], [x, aprox ?? z]];

/* ---------- tela grande de faturamento da sala principal (placeholder) ----------
   Sem dados: mostra o painel aguardando. Depois, quem tiver os números chama
   window.aicityFaturamento(dados) ou window.aicityFaturamento(dados, b).
   Formatos aceitos: dados.faturamentoDia.moedas (o mesmo de dados.js) ou { total, rotulo }. */
const teloes = [];
function desenharTelao(t, dados) {
  const c = t.ctx, W2 = 1024, H2 = 384, dono = t.b ? 'Matheus' : 'Pablo';
  c.fillStyle = '#0A1628'; c.fillRect(0, 0, W2, H2);
  c.fillStyle = '#0057FF'; c.fillRect(0, 0, W2, 10);
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.fillStyle = '#ffffff'; c.font = '800 54px Segoe UI, sans-serif'; c.fillText('INVERTEX', 48, 92);
  c.fillStyle = '#8fa3b5'; c.font = '600 26px Segoe UI, sans-serif'; c.fillText('S O L U T I O N S', 50, 130);
  c.fillStyle = '#8fa3b5'; c.font = '600 27px Segoe UI, sans-serif';
  c.fillText(`DIA · ÁREA DE ${dono.toUpperCase()}`, 420, 72);
  const r = dados?.resumoDia, moedas = r?.faturamento?.moedas ?? dados?.faturamentoDia?.moedas ?? dados?.moedas;
  const brl = (v, m) => v.toLocaleString('pt-BR', { style: 'currency', currency: m });
  let grande = 'R$ —';
  if (moedas && Object.keys(moedas).length) { const [m, v] = Object.entries(moedas)[0]; grande = brl(v.empresa ?? 0, m); }
  else if (typeof dados?.total === 'number') grande = brl(dados.total, dados.moeda ?? 'BRL');
  c.fillStyle = '#ffffff'; c.font = '700 92px Segoe UI, sans-serif'; c.fillText(grande, 416, 176);
  c.fillStyle = '#8fa3b5'; c.font = '500 27px Segoe UI, sans-serif'; c.fillText('Faturamento do dia', 420, 216);
  const cli = r?.clientes, perf = r?.performance;
  c.fillStyle = '#ffffff'; c.font = '700 64px Segoe UI, sans-serif';
  c.fillText(cli == null ? '—' : String(cli), 420, 316);
  c.fillStyle = '#4ade80'; c.fillText(perf == null ? '—' : `${perf}%`, 700, 316);
  c.fillStyle = '#8fa3b5'; c.font = '500 25px Segoe UI, sans-serif';
  c.fillText('Clientes no dia', 420, 352); c.fillText('Performance do dia', 700, 352);
  for (let i = 0; i < 7; i++) { const h = 30 + ((i * 37) % 5) * 20; c.fillStyle = i === 6 ? '#0057FF' : '#22344d'; c.fillRect(56 + i * 34, 348 - h, 22, h); }
  t.tex.needsUpdate = true;
}
export function atualizarFaturamento(dados, b) { for (const t of teloes) if (b === undefined || t.b === b) desenharTelao(t, dados); }
if (typeof window !== 'undefined') window.aicityFaturamento = atualizarFaturamento;


const EQUIPES_SALA = { coordenacao: ['Coordenação', 'Automação e IA'], prospeccao: ['Prospecção', 'Diagnóstico e Radar'], criacao: ['Vídeos e Edição', 'Carrossel e Sites'], comercial: ['Vendas', 'Orçamentos e Contratos'], atendimento: ['WhatsApp', 'Atendimento e Solicitações'], financeiro: ['Financeiro e Cobranças', 'Estoque e NFC'], suporte: ['Manutenção e Otimização', 'Portal e Pós-venda'], diretoria: ['CEO'] };
function placaTexto(g, texto, x, y, z, ry = 0, larg = 3.4) {
  const tex = tela(640, 112, (c) => { c.fillStyle = '#0A1628'; c.fillRect(0, 0, 640, 112); c.fillStyle = '#0057FF'; c.fillRect(0, 98, 640, 14); c.fillStyle = '#fff'; c.font = '600 40px Segoe UI, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(texto, 320, 50); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(larg, larg * .175), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m;
}
function placaSala(g, b, sala) {
  const nome = PLANTAS[b][0][sala.zona][1];
  const tex = tela(512, 128, (c) => { c.fillStyle = '#0A1628'; c.fillRect(0, 0, 512, 128); c.fillStyle = b ? '#0057FF' : '#c9a678'; c.fillRect(0, 112, 512, 16); c.fillStyle = '#fff'; c.font = '600 52px Segoe UI, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(nome, 256, 58); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.3, .575), new THREE.MeshBasicMaterial({ map: tex }));
  m.position.set(sala.cx ?? sala.lado * 8.7, 2.35, sala.z1 - .35); m.rotation.y = 0; m.scale.set(1.35, 1.35, 1); g.add(m);
}

// sala de trabalho: mesas em fileira, estante, planta, pendentes, carpete
function salaTrabalho(o, lit, g, b, sala) {
  const l = sala.lado, cor = b ? '#2f63c4' : '#1c2c47', zc = (sala.z0 + sala.z1) / 2, cx = sala.cx ?? l * 8.7;
  o.chao(cx, .012, zc, 8.1, sala.z1 - sala.z0, sala.zona === 'diretoria' ? '#8a6a4a' : K.carpete);
  o.chao(cx, .02, (sala.z0 + sala.z1) / 2, 7.6, sala.z1 - sala.z0 - .7, b ? '#c5ccd6' : '#5b6b82'); for (const px of [cx - 1.7, cx + 1.7]) planta(o, px, (sala.z0 + sala.z1) / 2, 1.15);
  for (const mz of sala.filas ?? [sala.mesaZ]) for (const x of sala.mesas) {
    const socio = sala.zona === 'diretoria';
    cadeira(o, x, mz, 0, socio ? '#1b1f25' : cor);
    mesa(o, lit, x, mz, 0, socio ? 2.5 : sala.larg ?? 1.6, socio ? (b ? '#c9b18c' : '#2b2320') : K.madeira, g, sala.zona);
    posto(b, sala.zona, 'mesa', x, mz, 0, viaSala(sala, x, mz), socio ? { socio: true } : {});
    pendente(o, lit, x, mz + .7, 0); if (!sala.larg) lixeira(o, x + 1.15, mz + .1);
  }
  (EQUIPES_SALA[sala.zona] ?? []).forEach((eq, i) => placaTexto(g, eq, cx, 2.85, sala.filas ? sala.filas[i] + .95 : zc + (i - .5) * 1.35, 0, 3.1));
  sala.fundo ? estante(o, cx, 8.6, Math.PI, Math.min(2.8, sala.z1 - sala.z0 - .6), 1.7) : estante(o, l * 12.68, zc, -l * Math.PI / 2, Math.min(2.8, sala.z1 - sala.z0 - .6), 1.7);
  planta(o, l * 12.4, sala.z1 - .55, 1.5); planta(o, l * 5.15, sala.z0 + .5, 1.3);
  arte(o, l * 12.82, 1.5, sala.z0 + 1.1, 1.2, .9, -l * Math.PI / 2, b + sala.porta);
  if (sala.zona === 'diretoria') {
    sofa(o, 12.0, -6.6, -Math.PI / 2, 2, b ? '#3d5a86' : '#23272d');
    o.cx(10.7, 0, -6.6, .7, .36, 1.1, b ? '#c9b18c' : '#3b2d24');
    for (const z of [-7.1, -6.1]) posto(b, 'diretoria', 'sofa', 11.85, z, -Math.PI / 2, [...viaSala(sala, 10.8, z).slice(0, -1), [10.8, z]]);
    for (const x of [7.8, 9.6]) cadeira(o, x, -5.55, Math.PI, cor);
    if (b) o.bola(5.6, 1.1, -8.2, .26, '#3f7dff'), o.cil(5.6, 0, -8.2, .18, .85, K.madeira);
    else o.cx(5.6, 0, -8.2, .5, .9, 1.4, '#2b2320'), o.cx(5.6, .9, -8.2, .2, .5, .7, K.aco);
  }
}

// divisórias de vidro: salas laterais x sala principal, com porta por sala
function divisorias(o, vid, b) {
  const h = 1.45, BR = '#f4f5f7', CAP = '#0A1628';
  for (const l of [-1, 1]) {
    const portas = SALAS.filter((s) => s.lado === l && !s.fundo).map((s) => s.porta).sort((a, c) => a - c);
    let z = -8.85; const trechos = [];
    for (const pz of portas) { trechos.push([z, pz - .65]); z = pz + .65; } trechos.push([z, 4.9]);
    for (const [a, c] of trechos) if (c - a > .05) { o.cx(l * 4.6, 0, (a + c) / 2, .16, h, c - a, BR); o.cx(l * 4.6, h, (a + c) / 2, .2, .07, c - a, CAP); }
    for (const pz of portas) { for (const d of [-.65, .65]) o.cx(l * 4.6, 0, pz + d, .18, h + .25, .18, BR); o.cx(l * 4.6 - l * .55, 0, pz - .62, 1.1, 2.15, .06, '#8a6a4a', l * .5); o.bola(l * 4.6 - l * 1.02, 1.05, pz - .35, .045, K.aco); }
    for (const pz of [-4.27, 0.31]) { o.cx(l * 8.7, 0, pz, 8.2, h, .16, BR); o.cx(l * 8.7, h, pz, 8.2, .07, .2, CAP); }
    // fileira inferior: parede em z=4.9 com porta da sala do fundo
    for (const [a, c] of [[l * 1.8, l * 7.9], [l * 9.5, l * 13]]) { const m = (a + c) / 2; o.cx(m, 0, 4.9, Math.abs(c - a), h, .16, BR); o.cx(m, h, 4.9, Math.abs(c - a), .07, .2, CAP); }
    for (const d of [-.8, .8]) o.cx(l * 8.7 + d, 0, 4.9, .18, h + .25, .18, BR); o.cx(l * 8.7 - .75, 0, 5.45, .06, 2.15, 1.1, '#8a6a4a', .5); o.bola(l * 8.7 - .48, 1.05, 5.9, .045, K.aco);
  }
  for (const pz of [-4.35, .15]) { o.cx(0, 0, pz, 9.2, h, .16, BR); o.cx(0, h, pz, 9.2, .07, .2, CAP); }
}

// sala principal: entrada, recepção, café, lounge, mesa de reunião e o telão
function salaPrincipal(o, lit, g, b, logo) {
  const cor = b ? '#2f63c4' : '#1c2c47';
  o.chao(0, .01, 0, 9.2, 17.8, '#dcd8cf');
  o.chao(0, .014, -1.5, 25.6, 2.6, '#a9a295'); // corredor que cruza a área e a passagem
  o.chao(0, .02, -5.2, 7.6, 6.4, b ? '#c5ccd6' : '#5b6b82');
  // telão de faturamento na parede do fundo, moldura e luz
  o.cx(0, 1.55, -8.86, 7.9, 3.2, .14, '#141a22'); lit.cx(0, 4.78, -8.8, 7.9, .05, .06, K.quente);
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 384;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const telao = { b, ctx: cv.getContext('2d'), tex }; teloes.push(telao); desenharTelao(telao, null);
  const tm = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 2.81), new THREE.MeshBasicMaterial({ map: tex }));
  tm.position.set(0, 3.15, -8.78); g.add(tm);
  for (const l of [-1, 1]) for (let i = 0; i < 6; i++) o.add(unit.ico, l * 4.25, .8 + i * .62, -8.72, .3, .66, .18, ['#6aa35a', '#4f8a4c', '#3f7441'][(i + b) % 3], i);
  // mesa de reunião diante do telão
  o.cx(0, .7, -6.2, 4.6, .06, 1.5, b ? '#3a2a20' : K.madeira); o.cx(0, 0, -6.2, 2.6, .7, .4, K.metal);
  for (const x of [-1.6, 0, 1.6]) for (const z of [-6.62, -5.78]) o.cx(x, .76, z, .3, .018, .21, K.grafite);
  for (const x of [-1.6, 0, 1.6]) {
    cadeira(o, x, -7.35, 0, cor); posto(b, 'reuniao', 'reuniao', x, -7.35, 0, [[x, -2.9], [x, -4.9], [x * 1.7, -4.9], [x * 1.7, -8.1], [x, -8.1]]);
    cadeira(o, x, -5.05, Math.PI, cor); posto(b, 'reuniao', 'reuniao', x, -5.05, Math.PI, [[x, -2.9], [x, -4.25]]);
  }
  for (const x of [-1.6, 1.6]) pendente(o, lit, x, -6.2, 0, 1.8);
  // lounge voltado p/ o telão
  for (const l of [-1, 1]) {
    sofa(o, l * 3.1, -3.8, Math.PI, 2.2, b ? '#3d5a86' : K.tecido);
    o.cil(l * 3.1, 0, -4.85, .42, .36, K.madeira); o.cx(l * 3.1, .36, -4.8, .3, .03, .22, '#e9e4da', .4);
    for (const d of [-.55, .55]) posto(b, 'principal', 'sofa', l * 3.1 + d, -3.7, Math.PI, viaPrincipal(l * 3.1 + d, -3.7, -2.85));
    planta(o, l * 4.05, -2.75, 1.6);
  }
  // recepção à esquerda da entrada, logo oficial na divisória
  o.cx(-3.75, 0, 6.9, .7, 1.08, 3.4, K.branco); o.cx(-3.75, 1.08, 6.9, .9, .06, 3.6, K.madeira); lit.cx(-3.38, .1, 6.9, .02, .06, 3.3, K.quente);
  o.cx(-4.45, 1.35, 6.9, .08, 1.9, 2.1, '#f7f9fb');
  const q = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: logo, transparent: true }));
  q.position.set(-4.4, 2.3, 6.9); q.rotation.y = Math.PI / 2; g.add(q);
  planta(o, -4.0, 8.35, 1.7); planta(o, 4.0, 8.35, 1.7);
  // café: balcão na divisória direita + mesinhas na sala principal
  o.cx(4.32, 0, 3.4, .55, 1.02, 2.4, K.madeira2); o.cx(4.28, 1.02, 3.4, .68, .05, 2.5, '#e8dcc6');
  o.cx(4.38, 1.07, 2.75, .4, .5, .6, K.grafite); lit.cx(4.16, 1.4, 2.75, .02, .06, .26, '#ff9f45');
  for (let i = 0; i < 5; i++) o.cil(4.25, 1.07, 3.55 + i * .17, .045, .1, K.branco);
  for (const z of [2.9, 3.9]) { o.cil(3.75, .66, z + .55, .19, .06, '#8a5a36'); o.tubo(3.75, 0, z + .55, .03, .66, K.metal); posto(b, 'principal', 'balcao', 3.75, z, Math.PI / 2, [[1.4, -1.5], [1.4, 3.4], [3.1, 3.4]]); }
  for (const l of [-1, 1]) {
    o.cil(l * 3.4, .7, 7.7, .5, .05, K.madeira2); o.tubo(l * 3.4, 0, 7.7, .05, .7, K.metal); o.cil(l * 3.4, 0, 7.7, .28, .03, K.metal);
    o.tubo(l * 3.4, 3.9, 7.7, .01, ALT(0) - 4.2, K.grafite); o.add(unit.cone, l * 3.4, 3.85, 7.7, .5, .3, .5, b ? '#0057FF' : '#2b2320'); lit.bola(l * 3.4, 3.72, 7.7, .09, K.quente);
    o.cil(l * 3.4 + .16, .75, 7.6, .045, .09, K.branco);
    for (const d of [-1, 1]) { const x = l * 3.4 + d * .82; cadeira(o, x, 7.7, -d * Math.PI / 2, '#8a5a36'); posto(b, 'principal', 'cafe', x, 7.7, -d * Math.PI / 2, viaPrincipal(x, 7.7, 6.85)); }
  }
  // ilha de trabalho da equipe de Marketing e Publicação, no meio da sala principal
  o.chao(0, .018, 1.35, 7.6, 2.4, b ? '#c5ccd6' : '#5b6b82');
  for (const mz of [.75, 1.95]) for (const x of [-2.6, 0, 2.6]) { cadeira(o, x, mz, 0, cor); mesa(o, lit, x, mz, 0, 1.6, K.madeira, g, 'principal'); posto(b, 'principal', 'mesa', x, mz, 0, viaPrincipal(x, mz, -.6)); }
  for (const z of [1.2, 4.6]) pendente(o, lit, 0, z, 0, 2.4);
  arte(o, 4.52, 1.6, 6.9, 1.5, 1.1, -Math.PI / 2, b); arte(o, -4.52, 1.6, 1.2, 1.3, 1, Math.PI / 2, b + 1);
  // área de pausa e jogos: sinuca, pebolim, bebedouro, banheiro e limpeza
  const sinuca = (x, z) => { o.cx(x, .62, z, 2.7, .18, 1.45, '#5b3a22'); o.cx(x, .8, z, 2.45, .05, 1.2, '#1e7a4c'); for (const [dx, dz] of [[-1.25,-.62],[1.25,-.62],[-1.25,.62],[1.25,.62]]) o.cx(x+dx, 0, z+dz, .14, .62, .14, '#3b2413');
    const bolas = ['#fff','#f5c542','#0057FF','#e11d48','#111','#16a34a','#f97316','#7c3aed']; bolas.forEach((cor,i)=>o.bola(x-.8+(i%4)*.42, .9, z-.28+Math.floor(i/4)*.5, .075, cor));
    o.tubo(x-.4, .92, z+.85, .018, 1.5, '#c9a678'); };
  const pebolim = (x, z) => { o.cx(x, .55, z, 1.55, .42, .95, '#0A1628'); o.cx(x, .97, z, 1.4, .04, .8, '#2f9e5f'); for (const [dx,dz] of [[-.65,-.38],[.65,-.38],[-.65,.38],[.65,.38]]) o.cx(x+dx, 0, z+dz, .09, .55, .09, K.metal);
    for (let i=0;i<4;i++){ o.tubo(x-.55+i*.37, 1.06, z, .014, .95, K.aco); for (let j=0;j<3;j++) o.cx(x-.55+i*.37, .98, z-.28+j*.28, .07, .13, .07, i%2?'#0057FF':'#e11d48'); } };
  sinuca(-2.35, 3.55); pebolim(2.35, 3.55);
  placaTexto(g, 'Pausa e jogos', 0, 2.6, 2.55, 0, 2.6);
  for (const [x,z,r] of [[-2.35,2.6,0],[-2.35,4.5,Math.PI],[2.35,2.75,0],[2.35,4.35,Math.PI]]) posto(b, 'principal', 'jogo', x, z, r, viaPrincipal(x, z, 2.2));
  // bebedouro ao lado do café
  o.cx(4.15, 0, 1.55, .42, .95, .42, K.branco); o.cil(4.15, .95, 1.55, .17, .42, '#bfe0ff'); o.cx(3.9, .72, 1.55, .08, .06, .12, '#0057FF');
  posto(b, 'principal', 'bebedouro', 3.65, 1.55, Math.PI/2, viaPrincipal(3.65, 1.55, -.6));
  // banheiro: porta e placa na divisória esquerda
  o.cx(-4.55, 0, -1.6, .08, 2.25, 1.05, '#8a6a4a'); o.bola(-4.46, 1.05, -1.25, .045, K.aco);
  placaTexto(g, 'Banheiro', -4.5, 2.55, -1.6, Math.PI/2, 1.5);
  posto(b, 'principal', 'banheiro', -4.05, -1.6, -Math.PI/2, viaPrincipal(-4.05, -1.6, -1.5));
  o.cx(4.55, 0, -1.6, .08, 2.25, 1.05, '#8a6a4a'); o.bola(4.46, 1.05, -1.25, .045, K.aco);
  placaTexto(g, 'Banheiros', 4.5, 2.55, -1.6, -Math.PI/2, 1.7);
  posto(b, 'principal', 'banheiro', 4.05, -1.6, Math.PI/2, viaPrincipal(4.05, -1.6, -1.5));
  // carrinho de limpeza perto da recepção
  o.cx(-4.05, .18, 4.55, .55, .62, .8, '#f5c542'); o.cil(-4.05, .8, 4.4, .17, .22, '#5b6b82'); o.tubo(-3.82, .3, 4.9, .02, 1.15, K.aco);
  placaTexto(g, 'Limpeza', -4.5, 1.7, 4.55, Math.PI/2, 1.2);
  posto(b, 'principal', 'limpeza', -3.55, 4.55, -Math.PI/2, viaPrincipal(-3.55, 4.55, 3.9));
  o.chao(0, .015, 7.6, 2.6, 1.7, '#3a4149');
}

export function montarPredios(cena, ceu, meu = 0) {
  const mats = {
    dentro: pintado(.4), lit: new THREE.MeshBasicMaterial({ vertexColors: true }), fora: pintado(.02),
    vidro: new THREE.MeshLambertMaterial({ color: '#566a7a', transparent: true, opacity: .5, envMap: ceu.alvoCubo.texture, reflectivity: .75, combine: THREE.MixOperation, depthWrite: false }),
    divisoria: new THREE.MeshLambertMaterial({ color: '#cfe0ee', transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide }),
  };
  mats.vidro.userData.dia = { value: 1 }; mats.vidro.userData.aceso = { value: 0 }; mats.vidro.userData.oco = { value: 0 };
  mats.vidro.onBeforeCompile = (s) => { s.uniforms.uDia = mats.vidro.userData.dia; s.uniforms.uAceso = mats.vidro.userData.aceso; s.uniforms.uOco = mats.vidro.userData.oco; s.fragmentShader = 'uniform float uDia, uAceso, uOco; float hv(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*4137.7); }\n' + s.fragmentShader.replace('#include <envmap_fragment>', `
    vec3 gi=normalize(vWorldPosition-cameraPosition), gn=inverseTransformDirection(normal,viewMatrix); float lado=step(.5,abs(gn.x));
    vec2 pn=vec2(floor((lado>.5?vWorldPosition.z+9.:vWorldPosition.x+30.)/1.3+.01),floor((vWorldPosition.y-1.2)/2.)); float hp=hv(pn+lado*17.); gn=normalize(gn+vec3(hv(pn+3.)-.5,hv(pn+7.)-.5,hv(pn+11.)-.5)*.028);
    vec3 rf=reflect(gi,gn); vec3 ceuR=textureCube(envMap,vec3(flipEnvMap*rf.x,max(rf.y,.04),rf.z)).rgb; float az=atan(rf.z,rf.x)*7.+vWorldPosition.x*.012, bl=floor(az), fz=fract(az);
    float alto=.05+hv(vec2(bl,2.))*.34, bd=smoothstep(.0,.03,fz)*smoothstep(1.,.97,fz); float torre=(1.-smoothstep(alto-.006,alto+.006,rf.y))*mix(.75,1.,bd); vec3 predio=mix(vec3(.05,.1,.19),vec3(.12,.2,.33),hv(vec2(bl,5.)))*(.75+.35*step(.45,fract(rf.y*26.)))*(.35+.65*uDia);
    vec3 azul=ceuR*mix(vec3(.09,.18,.34),vec3(.17,.33,.58),clamp(rf.y*1.7,0.,1.)); vec3 esp=mix(azul,predio,torre*.72)*(.9+hp*.16); float fr=pow(1.-min(1.,abs(dot(gi,gn))),3.);
    float sl=floor((lado>.5?vWorldPosition.z+9.:vWorldPosition.x+30.)/2.6+.01), an=floor((vWorldPosition.y-1.2)/4.), py=fract((vWorldPosition.y-1.2)/4.), terreo=step(vWorldPosition.y,6.2), jan=max(terreo,step(.52,hv(vec2(sl,an*3.+lado*29.)))*(.55+.45*hv(vec2(sl+5.,an))));
    esp=mix(esp,vec3(.012,.035,.095)+esp*vec3(.16,.3,.52),uAceso); esp=mix(esp,vec3(.95,.46,.12)*(.3+.75*smoothstep(0.,1.,py)),jan*uAceso*.86);
    outgoingLight=esp+specularStrength*0.; diffuseColor.a=clamp(diffuseColor.a*(.92+hp*.12)*(vWorldPosition.y<6.2?.3+.25*uAceso:1.)+fr*.45,0.,.97)*(1.-.3*uAceso*jan); diffuseColor.a=mix(diffuseColor.a,1.,uOco*step(5.,vWorldPosition.y)*step(vWorldPosition.y,7.));`); };
  const andares = [[], []], logo = new THREE.TextureLoader().load('img/icon.png'), nome = new THREE.TextureLoader().load('img/wordmark.png');
  logo.colorSpace = nome.colorSpace = THREE.SRGBColorSpace; logo.anisotropy = nome.anisotropy = 8;
  for (const b of [meu]) {
    const g = new THREE.Group(); g.position.set(CX[b], Y[0], 0); g.scale.set(ESC, 1, ESC); g.userData = { b, f: 0 };
    const o = new Obra(), lit = new Obra(), vid = new Obra(), fo = new Obra(), gl = new Obra(), foF = new Obra(), glF = new Obra(), h = ALT(0), t = .3;
    o.cx(0, -t, 0, W, t, D, '#c9c4ba'); // laje do andar único
    for (const sala of SALAS) { salaTrabalho(o, lit, g, b, sala); placaSala(g, b, sala); } placaTexto(g, `Sala principal · ${b ? 'Matheus' : 'Pablo'}`, 0, 5.45, -8.72, 0, 5.2); placaTexto(g, 'Sala de Reuniões', 0, 2.7, -4.2, 0, 3.4); placaTexto(g, 'Painel do dia', 0, 5.0, -8.7, 0, 2.6); placaTexto(g, 'Marketing e Publicação', 0, 3.15, 3.62, 0, 3.6);
    divisorias(o, vid, b); salaPrincipal(o, lit, g, b, logo);
    // fachada: pilares, esquadrias finas, aletas — mesma linguagem, pé-direito alto
    const BR = '#f1f1ee', MT = '#1b2632';
    for (const [x, z] of [[-13, -9], [13, -9], [-13, 9], [13, 9]]) { fo.cil(x * .985, 0, z * .985, .3, h - t, '#e6e1d8'); fo.cil(x * .985, 0, z * .985, .38, .25, '#c7b8a4'); }
    const ponteLado = b ? -1 : 1, aberto = (x, z) => (z > 8 && Math.abs(x) < 1.6) || (x * ponteLado > 12 && z > -3.1 && z < -.1);
    for (let i = 0; i <= 20; i++) for (const z of [-9, 9]) { const x = -13 + i * 1.3; if (!aberto(x, z) && Math.abs(x) >= 4.2) (z > 0 ? foF : fo).cx(x, 0, z, .055, h - t, .12, MT); }
    for (let i = 0; i <= 14; i++) for (const x of [-13, 13]) { const z = -9 + i * 18 / 14; if (!aberto(x, z)) fo.cx(x, 0, z, .12, h - t, .055, MT); }
    for (const z of [-9, 9]) { const q = z > 0 ? foF : fo; q.cx(0, h - .95, z + Math.sign(z) * .42, W + 1.8, .75, 1, BR); q.cx(0, -.36, z + Math.sign(z) * .42, W + 1.8, .4, 1, BR); for (const y of [2.75, 4.7]) if (!(z > 0 && y < 3)) q.cx(0, y, z, W, .06, .1, MT); else for (const s of [-1, 1]) q.cx(s * 7.3, y, z, 11.4, .06, .1, MT); }
    for (const x of [-13, 13]) { fo.cx(x + Math.sign(x) * .42, h - .95, 0, 1, .75, D + 1.8, BR); fo.cx(x + Math.sign(x) * .42, -.36, 0, 1, .4, D + 1.8, BR); for (const y of [2.75, 4.7]) fo.cx(x, y, 0, .1, .06, D, MT); if (x * ponteLado < 0) fo.cx(x + Math.sign(x) * .12, -t, -6.6, .34, h, 3.4, '#d9dde2'); }
    for (const [x, z, w, d] of [[0, -9.05, W, .28], [-8.2, 9.05, 9.6, .28], [8.2, 9.05, 9.6, .28], [-13.05, 0, .28, D], [13.05, 0, .28, D]]) fo.cx(x, 0, z, w, 1.25, d, '#f4f5f7');
    const pano = (x, z, w, d, y = 0, alt = h - t) => gl.cx(x, y, z, w, alt, d, '#ffffff');
    pano(0, -9, W, .02); glF.cx(-7.3, 0, 9, 11.4, h - t, .02, '#ffffff'); glF.cx(7.3, 0, 9, 11.4, h - t, .02, '#ffffff'); glF.cx(0, 3, 9, 3.2, h - t - 3, .02, '#ffffff');
    for (const x of [-13, 13]) if (x * ponteLado > 0) { pano(x, -6.1, .02, 5.8); pano(x, 4.5, .02, 9); } else pano(x, 0, .02, D);
    // entrada: marquise e logo oficial
    fo.cx(0, 0, 9.55, 5.6, 3.6, .5, '#0A1628'); lit.cx(-1.65, 0, 9.86, .09, 3.1, .06, '#2f7dff'); lit.cx(1.65, 0, 9.86, .09, 3.1, .06, '#2f7dff'); lit.cx(0, 3.08, 9.86, 3.4, .09, .06, '#2f7dff'); fo.cx(0, 3.25, 10.4, 7.2, .26, 3.2, '#23303f'); fo.cx(0, 3.3, 12.02, 7.24, .12, .05, b ? ACENTO[1] : '#c9a678'); for (const s of [-1, 1]) fo.cx(s * 3.3, -.05, 11.7, .16, 3.3, .16, K.metal); lit.cx(0, 3.2, 10.4, 6.4, .04, 2.4, '#ffdca8');
    lit.cx(0, 3.82, 11.9, 9.6, 1.65, .1, '#f7f9fb');
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.65), new THREE.MeshBasicMaterial({ map: logo, transparent: true })); p1.position.set(-3.55, 4.65, 11.97);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 6.2 * .28), new THREE.MeshBasicMaterial({ map: nome, transparent: true })); p2.position.set(.85, 4.65, 11.97); g.add(p1, p2); g.userData.placa = [p1, p2];
    for (const [x, z, w, d] of [[-7.55, 9.42, 11.9, .5], [7.55, 9.42, 11.9, .5], [0, -9.42, W + 1.3, .5], [-13.42, 0, .5, D + 1.3], [13.42, 0, .5, D + 1.3]]) { fo.cx(x, -.2, z, w, .52, d, '#8f969d'); fo.cx(x, .32, z, w + .04, .05, d + .04, '#c3cad1'); }
    for (const [k, l] of [[0, 1.5], [1, .9]]) fo.cx(0, -.2, 9.6 + l / 2, 3.6 + (1 - k) * 1.2, .12 + k * .06, l, '#a9a295'); for (const s of [-1, 1]) { o.cx(s * 2.6, .12, 10.2, .7, .55, .7, '#d8d3ca'); for (let i = 0; i < 4; i++) o.add(unit.ico, s * 2.6 + Math.sin(i * 2) * .12, .95 + i * .22, 10.2 + Math.cos(i * 2) * .12, .62 - i * .08, .5, .62 - i * .08, i % 2 ? K.planta : '#3f7441', i); }
    for (const s of [-1, 1]) { fo.cx(s * 8.1, -.05, 10.35, 8.6, .55, 1, '#ddd8cd'); for (let i = 0; i < 13; i++) verdes.push([b, 0, s * 8.1 - 3.9 + i * .65, .66, 10.35 + (i % 2 - .5) * .2, .3 + (i % 3) * .05]); }
    // quarteirão completo de ponta a ponta ao redor do escritório
    for (const [x, z, w, d] of [[0, -10.6, 29.5, 2.2], [0, 13.6, 29.5, 2.2], [-14.6, 1.5, 2.2, 26.4], [14.6, 1.5, 2.2, 26.4]]) fo.cx(x, -.18, z, w, .3, d, '#cfd3d8');
    for (const s of [-1, 1]) { fo.cx(s * 8.3, -.05, 11.55, 10.6, .18, 2.6, '#6f9459'); fo.cx(s * 8.3, .02, 11.55, 9.8, .1, 1.9, '#7fae66');
      for (const dx of [-3.6, 0, 3.6]) { fo.cil(s * 8.3 + dx, .05, 11.55, .09, .8, K.madeira2); fo.add(unit.ico, s * 8.3 + dx, 1.35, 11.55, 1.15, 1.05, 1.15, '#4f8a4c', dx); }
      fo.cx(s * 8.3, .12, 13.15, 1.9, .1, .5, K.madeira); fo.cx(s * 8.3, .45, 13.38, 1.9, .5, .08, K.madeira);
      for (const dx of [-4.8, 4.8]) { fo.tubo(s * 8.3 + dx, 0, 13.2, .05, 3.4, K.metal); lit.bola(s * 8.3 + dx, 3.55, 13.2, .14, K.quente); } }
    fo.cx(0, -.04, 11.8, 3.4, .16, 3.4, '#ddd8cd');
    const matFrente = mats.fora.clone(); matFrente.transparent = true; const matVidroFrente = mats.vidro.clone(); const m = [o.malha(mats.dentro), fo.malha(mats.fora), lit.malha(mats.lit, false), vid.malha(mats.divisoria, false), gl.malha(mats.vidro, false), foF.malha(matFrente, false), glF.malha(matVidroFrente, false)]; m[3].renderOrder = 2; m[4].renderOrder = 3; m[5].renderOrder = 4; m[6].renderOrder = 5; g.userData.frente = [matFrente, matVidroFrente]; g.userData.malhasFrente = [m[5], m[6]];
    g.add(...m); cena.add(g); andares[b].push(g);
  }
  const g = new THREE.Group(); // sem telhado e sem ligação com o outro escritório
  return { andares, ponte: g, mats, frente: andares[meu]?.[0]?.userData.frente ?? [], placaFrente: andares[meu]?.[0]?.userData.placa ?? [], malhasFrente: andares[meu]?.[0]?.userData.malhasFrente ?? [], faturamento: atualizarFaturamento };
}

// Sem elevador no andar único: classe mantida só p/ principal/gente não quebrarem.
export class Elevador {
  constructor(b) { this.b = b; this.f = 0; this.y = Y[0]; this.v = 0; this.alvo = null; this.porta = 0; this.fase = 'parado'; this.t = 0; this.gente = []; this.vis = [1]; this.abertura = [0]; }
  pedir(a, de, para) { const p = { a, de: 0, para: 0, fase: 'dentro', vaga: -1 }; this.gente.push(p); return p; }
  largar(p) { this.gente = this.gente.filter((q) => q !== p); }
  passo() { this.y = Y[0]; this.f = 0; }
  static vaga(n) { return [[-.75, .75, -.75, .75][n] ?? 0, [-7, -7, -8.1, -8.1][n] ?? -7.5]; }
}

export const CENTRO_SALA = Object.fromEntries(SALAS.map((s) => [PLANTAS[0][0][s.zona][1].replace(' Pablo',''), { x: s.cx ?? s.lado * 8.7, z: (s.z0 + s.z1) / 2, lado: s.lado }]));
