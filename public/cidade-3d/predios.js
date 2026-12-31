import { THREE, Obra, pintado, unit, tela } from './base.js';

// Área gigante de UM andar por sócio: Pablo à esquerda (b=0), Matheus à direita (b=1).
// Mesma planta, fachada, móveis e personagens de antes; o que muda é que as salas
// que viviam em 5 andares agora ficam lado a lado, em volta da sala principal.
// Contrato preservado p/ principal/simul/gente: CX, Y[0], PLANTAS[b][0][zona]=[tipo,nome],
// postos {b,f:0,zona,tipo,x,z,r,via,dep,livre,socio}, andares[b]=[andar,cobertura], ponte, mats.
export const CX = [0, 0], Y = [0.2], TOPO = 6.4, W = 48, D = 30, ESC = 1.75; // quarteirão inteiro: 84 x 52,5 m, um andar
export const ALT = () => 6.2;
export const PONTE = { x0: -1.2, x1: 1.2, z0: 7.5, z1: 15 };
export const ACENTO = ["#0A1628", "#0057FF"];
export const PLANTAS = ["Pablo", "Matheus"].map((dono) => [{
  principal: ["principal", "Sala principal"],
  coordenacao: ["aberto", "Coordenação"], prospeccao: ["aberto", "Prospecção"],
  atendimento: ["aberto", "Atendimento"], comercial: ["aberto", "Comercial"],
  criacao: ["aberto", "Criação"], financeiro: ["aberto", "Financeiro"], suporte: ["aberto", "Suporte"],
  diretoria: ["diretoria", `CEO ${dono}`], reuniao: ["reuniao", "Sala de reunião"],
}]);
// Planta recriada do zero da imagem vista de cima (coords locais, x -24..24, z -15..15):
// perímetro de salas, centro com recepção/lounge/banheiros, painel ao fundo, entrada na frente.
export const SALAS = [
  { nome: 'Sala de Jogos', tam: '7 x 6 m', zona: 'principal', tipo: 'jogos', x0: -24, x1: -15, z0: -15, z1: -7.5, porta: [-15, -11.2] },
  { nome: 'Sala de TI', tam: '6 x 5 m', zona: 'coordenacao', x0: -15, x1: -7, z0: -15, z1: -7.5, porta: [-11, -7.5] },
  { nome: 'Sala de Marketing', tam: '6 x 5 m', zona: 'principal', x0: 7, x1: 15, z0: -15, z1: -7.5, porta: [11, -7.5] },
  { nome: 'Sala do CEO', tam: '8 x 7 m', zona: 'diretoria', x0: 15, x1: 24, z0: -15, z1: -6, porta: [15, -10.5] },
  { nome: 'Sala de Projetos', tam: '6 x 5 m', zona: 'prospeccao', x0: -24, x1: -15, z0: -7.5, z1: -2, porta: [-15, -4.7] },
  { nome: 'Sala de Design', tam: '6 x 5 m', zona: 'criacao', x0: -24, x1: -15, z0: -2, z1: 3.5, porta: [-15, .7] },
  { nome: 'Sala de Suporte', tam: '6 x 5 m', zona: 'suporte', x0: -24, x1: -15, z0: 3.5, z1: 15, porta: [-15, 7] },
  { nome: 'Sala de Reuniões', tam: '8 x 6 m', zona: 'reuniao', tipo: 'reuniao', x0: 15, x1: 24, z0: -6, z1: 1.5, porta: [15, -2.2] },
  { nome: 'Sala de Inovação', tam: '6 x 5 m', zona: 'comercial', x0: 15, x1: 24, z0: 1.5, z1: 7.5, porta: [15, 4.5] },
  { nome: 'Sala de Atendimento', tam: '6 x 5 m', zona: 'atendimento', x0: 15, x1: 24, z0: 7.5, z1: 15, porta: [15, 11.2] },
  { nome: 'Sala de Vendas', tam: '6 x 5 m', zona: 'comercial', x0: -15, x1: -7, z0: 7.5, z1: 15, porta: [-11, 7.5] },
  { nome: 'Sala de Operações', tam: '6 x 5 m', zona: 'financeiro', x0: -7, x1: -1.2, z0: 7.5, z1: 15, porta: [-4.1, 7.5] },
  { nome: 'Sala de Estratégia', tam: '6 x 5 m', zona: 'coordenacao', x0: 1.2, x1: 7, z0: 7.5, z1: 15, porta: [4.1, 7.5] },
  { nome: 'Sala Jurídico', tam: '6 x 5 m', zona: 'financeiro', x0: 7, x1: 15, z0: 7.5, z1: 15, porta: [11, 7.5] },
];
for (const s of SALAS) { s.cx = (s.x0 + s.x1) / 2; s.cz = (s.z0 + s.z1) / 2; s.lado = Math.sign(s.cx) || 1; }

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
// caminho do lobby central até o posto, sempre pela porta da sala
function viaSala(sala, x, z) {
  const [px, pz] = sala.porta, dx = px - sala.cx, dz = pz - sala.cz, m = Math.hypot(dx, dz) || 1;
  return [[0, 0], [px + dx / m * 1.3, pz + dz / m * 1.3], [px - dx / m * 1.3, pz - dz / m * 1.3], [x, Math.min(z, sala.cz)]];
}
const viaPrincipal = (x, z) => [[0, 0], [x, z]];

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
  if (t.logoImg?.complete && t.logoImg.naturalWidth) c.drawImage(t.logoImg, 40, 26, 96, 96);
  c.fillStyle = '#ffffff'; c.font = '800 54px Segoe UI, sans-serif'; c.fillText('INVERTEX', 152, 92);
  c.fillStyle = '#8fa3b5'; c.font = '600 26px Segoe UI, sans-serif'; c.fillText('S O L U T I O N S', 154, 130);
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
export function atualizarFaturamento(dados, b) { for (const t of teloes) if (b === undefined || t.b === b) { t.dados = dados; desenharTelao(t, dados); } }
if (typeof window !== 'undefined') window.aicityFaturamento = atualizarFaturamento;


const EQUIPES_SALA = { coordenacao: ['Coordenação', 'Automação e IA'], prospeccao: ['Prospecção', 'Diagnóstico e Radar'], criacao: ['Vídeos e Edição', 'Carrossel e Sites'], comercial: ['Vendas', 'Orçamentos e Contratos'], atendimento: ['WhatsApp', 'Atendimento e Solicitações'], financeiro: ['Financeiro e Cobranças', 'Estoque e NFC'], suporte: ['Manutenção e Otimização', 'Portal e Pós-venda'], diretoria: ['CEO'], principal: ['Marketing e Publicação'] };
function placaTexto(g, texto, x, y, z, ry = 0, larg = 3.4) {
  const tex = tela(640, 112, (c) => { c.fillStyle = '#0A1628'; c.fillRect(0, 0, 640, 112); c.fillStyle = '#0057FF'; c.fillRect(0, 98, 640, 14); c.fillStyle = '#fff'; c.font = '600 40px Segoe UI, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(texto, 320, 50); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(larg, larg * .175), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m;
}
function placaSala(g, b, sala) {
  const tex = tela(640, 160, (c) => { c.fillStyle = '#0A1628'; c.fillRect(0, 0, 640, 160); c.fillStyle = '#0057FF'; c.fillRect(0, 144, 640, 16); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '600 46px Segoe UI, sans-serif'; c.fillText(sala.nome, 320, 66); c.fillStyle = '#b9c9de'; c.font = '500 36px Segoe UI, sans-serif'; c.fillText(`(${sala.tam})`, 320, 118); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3.6, .9), new THREE.MeshBasicMaterial({ map: tex }));
  m.position.set(sala.cx, 3.05, sala.cz); g.add(m);
}
const sinuca = (o, x, z) => { o.cx(x, .62, z, 3.4, .18, 1.8, '#5b3a22'); o.cx(x, .8, z, 3.1, .05, 1.5, '#1e7a4c'); for (const [dx, dz] of [[-1.55, -.75], [1.55, -.75], [-1.55, .75], [1.55, .75]]) o.cx(x + dx, 0, z + dz, .16, .62, .16, '#3b2413');
  ['#fff', '#f5c542', '#0057FF', '#e11d48', '#111', '#16a34a', '#f97316', '#7c3aed'].forEach((cor, i) => o.bola(x - 1 + (i % 4) * .55, .9, z - .35 + Math.floor(i / 4) * .65, .09, cor)); };
const pebolim = (o, x, z) => { o.cx(x, .55, z, 1.9, .42, 1.15, '#0A1628'); o.cx(x, .97, z, 1.7, .04, .95, '#2f9e5f'); for (const [dx, dz] of [[-.8, -.45], [.8, -.45], [-.8, .45], [.8, .45]]) o.cx(x + dx, 0, z + dz, .1, .55, .1, K.metal);
  for (let i = 0; i < 4; i++) { o.tubo(x - .65 + i * .44, 1.06, z, .016, 1.15, K.aco); for (let j = 0; j < 3; j++) o.cx(x - .65 + i * .44, .98, z - .34 + j * .34, .08, .15, .08, i % 2 ? '#0057FF' : '#e11d48'); } };

function salaTrabalho(o, lit, g, b, sala) {
  const cor = b ? '#2f63c4' : '#1c2c47', w = sala.x1 - sala.x0, d = sala.z1 - sala.z0;
  o.chao(sala.cx, .012, sala.cz, w, d, sala.zona === 'diretoria' ? '#6d5a44' : '#aeb6bf');
  o.chao(sala.cx, .02, sala.cz, w - 1.2, d - 1.2, sala.tipo ? '#c9c2b4' : (b ? '#c5ccd6' : '#5b6b82'));
  planta(o, sala.x0 + .8, sala.z0 + .8, 1.4); planta(o, sala.x1 - .8, sala.z1 - .8, 1.3);
  if (sala.tipo === 'jogos') {
    sinuca(o, sala.cx - .6, sala.cz - 1.4); pebolim(o, sala.cx + .4, sala.cz + 1.9);
    o.cx(sala.x0 + .7, 0, sala.cz + 1.8, .7, 1.9, 1.1, '#141a22'); lit.cx(sala.x0 + 1.08, 1.15, sala.cz + 1.8, .03, 1.1, .8, '#7dd3fc'); // fliperama
    sofa(o, sala.cx + 2.6, sala.cz - 2.2, Math.PI, 2.4, '#23272d');
    for (const [x, z, r] of [[sala.cx - .6, sala.cz - 3, 0], [sala.cx - .6, sala.cz + .2, Math.PI], [sala.cx + .4, sala.cz + .9, 0], [sala.cx + .4, sala.cz + 2.9, Math.PI]]) posto(b, 'principal', 'jogo', x, z, r, viaSala(sala, x, z));
    return;
  }
  if (sala.tipo === 'reuniao') {
    o.cx(sala.cx, .7, sala.cz, 5.6, .06, 1.9, K.madeira); o.cx(sala.cx, 0, sala.cz, 3.4, .7, .5, K.metal);
    for (const dx of [-2.1, -.7, .7, 2.1]) for (const s of [-1, 1]) { const z = sala.cz + s * 1.55; cadeira(o, sala.cx + dx, z, s < 0 ? 0 : Math.PI, cor); posto(b, 'reuniao', 'reuniao', sala.cx + dx, z, s < 0 ? 0 : Math.PI, viaSala(sala, sala.cx + dx, z)); o.cx(sala.cx + dx, .76, sala.cz + s * .55, .34, .02, .24, K.grafite); }
    pendente(o, lit, sala.cx - 1.6, sala.cz, 0, 2.2); pendente(o, lit, sala.cx + 1.6, sala.cz, 0, 2.2);
    estante(o, sala.x1 - .45, sala.cz, -Math.PI / 2, 3, 1.9);
    return;
  }
  if (sala.zona === 'diretoria') {
    cadeira(o, sala.cx, sala.cz - 1.6, 0, '#1b1f25'); mesa(o, lit, sala.cx, sala.cz - 1.6, 0, 3.2, b ? '#c9b18c' : '#2b2320', g, 'diretoria');
    posto(b, 'diretoria', 'mesa', sala.cx, sala.cz - 1.6, 0, viaSala(sala, sala.cx, sala.cz - 1.6), { socio: true });
    for (const dx of [-1.1, 1.1]) cadeira(o, sala.cx + dx, sala.cz + .1, Math.PI, cor);
    sofa(o, sala.cx, sala.cz + 2.6, Math.PI, 3.4, b ? '#3d5a86' : '#23272d'); o.cx(sala.cx, 0, sala.cz + 1.55, 1.5, .36, .8, K.madeira2);
    for (const dx of [-.9, .9]) posto(b, 'diretoria', 'sofa', sala.cx + dx, sala.cz + 2.5, Math.PI, viaSala(sala, sala.cx + dx, sala.cz + 2.5));
    estante(o, sala.cx - 2.4, sala.z0 + .45, 0, 3.4, 2); arte(o, sala.cx + 2.6, 1.6, sala.z0 + .25, 1.6, 1.1, 0, b);
    pendente(o, lit, sala.cx, sala.cz - .8, 0, 2.6);
    return;
  }
  // mesas em duas ilhas de 5 (3 a 5 funcionários por equipe, 2 equipes por sala)
  const xs = [-3.4, -1.7, 0, 1.7, 3.4].map((v) => sala.cx + v * Math.min(1, (w - 1.6) / 7.6));
  for (const mz of [sala.cz - 1.7, sala.cz + 1.35]) for (const x of xs) {
    cadeira(o, x, mz, 0, cor); mesa(o, lit, x, mz, 0, 1.5, K.madeira, g, sala.zona);
    posto(b, sala.zona, 'mesa', x, mz, 0, viaSala(sala, x, mz)); pendente(o, lit, x, mz + .75, 0, 1.4);
  }
  (EQUIPES_SALA[sala.zona] ?? []).forEach((eq, i) => placaTexto(g, eq, sala.cx, 3.15, sala.cz + (i ? 2.6 : -2.9), 0, 3.2));
  estante(o, sala.cx, sala.z0 + .42, 0, Math.min(3.2, w - 2), 1.8);
  arte(o, sala.x0 + .25, 1.55, sala.cz, 1.3, .95, Math.PI / 2, b + sala.cx);
}

// paredes baixas brancas com friso navy, porta entreaberta em cada sala (imagem)
function parede(o, x0, z0, x1, z1, porta) {
  const h = 2.6, BR = '#f7f8fa', CAP = '#0A1628', horiz = z0 === z1;
  const segs = [];
  if (porta && ((horiz && porta[1] === z0 && porta[0] > Math.min(x0, x1) && porta[0] < Math.max(x0, x1)) || (!horiz && porta[0] === x0 && porta[1] > Math.min(z0, z1) && porta[1] < Math.max(z0, z1)))) {
    const c = horiz ? porta[0] : porta[1], a = horiz ? x0 : z0, b2 = horiz ? x1 : z1;
    segs.push([a, c - .75], [c + .75, b2]);
    for (const d of [-.78, .78]) o.cx(horiz ? c + d : x0, 0, horiz ? z0 : c + d, .22, h, .22, '#0A1628');
    o.cx(horiz ? c : x0, 2.32, horiz ? z0 : c, horiz ? 1.78 : .22, .28, horiz ? .22 : 1.78, '#0A1628'); // verga da porta
    o.cx(horiz ? c - .72 : x0 + .5, 0, horiz ? z0 + .5 : c - .72, horiz ? 1.35 : .07, 2.3, horiz ? .07 : 1.35, '#7a5a3c', horiz ? .55 : -.55);
    o.cx(horiz ? c - .72 : x0 + .55, .35, horiz ? z0 + .55 : c - .72, horiz ? 1.1 : .03, 1.5, horiz ? .03 : 1.1, '#8a6a4a', horiz ? .55 : -.55);
    o.bola(horiz ? c - 1.25 : x0 + .95, 1.08, horiz ? z0 + .85 : c - 1.25, .06, '#c9a678');
  } else segs.push([horiz ? x0 : z0, horiz ? x1 : z1]);
  for (const [a, b2] of segs) { const l = Math.abs(b2 - a); if (l < .08) continue; const m = (a + b2) / 2;
    o.cx(horiz ? m : x0, 0, horiz ? z0 : m, horiz ? l : .18, h, horiz ? .18 : l, BR);
    o.cx(horiz ? m : x0, h, horiz ? z0 : m, horiz ? l : .24, .08, horiz ? .24 : l, CAP); }
}
function divisorias(o) {
  for (const s of SALAS) {
    parede(o, s.x0, s.z0, s.x1, s.z0, s.porta); parede(o, s.x0, s.z1, s.x1, s.z1, s.porta);
    parede(o, s.x0, s.z0, s.x0, s.z1, s.porta); parede(o, s.x1, s.z0, s.x1, s.z1, s.porta);
  }
  // banheiros dos dois lados do centro
  for (const l of [-1, 1]) {
    const x0 = l < 0 ? -12.5 : 8, x1 = l < 0 ? -8 : 12.5;
    parede(o, x0, -3, x1, -3, null); parede(o, x0, 4.5, x1, 4.5, null);
    parede(o, x0, -3, x0, 4.5, l < 0 ? null : [x0, .7]); parede(o, x1, -3, x1, 4.5, l < 0 ? [x1, .7] : null);
  }
}

// centro da imagem: painel ao fundo, recepção com logo, lounge, café, banheiros
function salaPrincipal(o, lit, g, b, logo) {
  const cor = b ? '#2f63c4' : '#1c2c47';
  o.chao(0, .01, 0, W, D, '#dcd8cf'); // piso claro do quarteirão inteiro
  o.chao(0, .016, 0, 30, 15, '#e6e1d5'); // lobby central
  o.chao(0, .018, 11.2, 2.4, 7.6, '#3a4149'); // corredor da entrada
  // painel grande ao fundo (faturamento do dia), entre TI e Marketing
  o.cx(0, 1.2, -14.8, 13.6, 4.6, .18, '#0A1628'); lit.cx(0, 5.82, -14.68, 13.6, .06, .06, K.azul);
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 384;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const telao = { b, ctx: cv.getContext('2d'), tex, logoImg: new Image() }; teloes.push(telao);
  telao.logoImg.onload = () => desenharTelao(telao, telao.dados ?? null); telao.logoImg.src = 'img/icon.png'; desenharTelao(telao, null);
  const tm = new THREE.Mesh(new THREE.PlaneGeometry(12.8, 4.8), new THREE.MeshBasicMaterial({ map: tex }));
  tm.position.set(0, 3.55, -14.68); g.add(tm);
  // recepção curva com parede da logo, no centro
  o.cx(0, 1.5, -5.6, 7.6, 3.1, .16, '#0A1628');
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshBasicMaterial({ map: logo, transparent: true }));
  q.position.set(-2.4, 3.1, -5.48); g.add(q); placaTexto(g, `Sala principal · ${b ? 'Matheus' : 'Pablo'}`, 0, 5.1, -14.66, 0, 5); placaTexto(g, 'Painel do dia', 0, 1.05, -14.66, 0, 2.6); placaTexto(g, 'INVERTEX SOLUTIONS', .9, 3.1, -5.48, 0, 5.6);
  for (let i = -3; i <= 3; i++) { const a = i * .24; o.cx(Math.sin(a) * 3.4, 0, -3.4 + (1 - Math.cos(a)) * 1.6, 1.15, 1.08, .55, K.branco, -a); lit.cx(Math.sin(a) * 3.72, .12, -3.4 + (1 - Math.cos(a)) * 1.6 + .3, 1.05, .06, .04, K.azul, -a); }
  for (const l of [-1, 1]) { planta(o, l * 4.6, -4.6, 1.9); planta(o, l * 4.6, -1.6, 1.6); }
  posto(b, 'principal', 'balcao', 0, -4.15, 0, viaPrincipal(0, -4.15));
  // lounge central
  o.chao(0, .02, 2.2, 8.6, 5.4, '#33415c'); o.chao(0, .026, 2.2, 7.8, 4.6, '#42536e'); for (const l of [-1,1]) planta(o, l*4.9, 4.6, 1.7);
  sofa(o, 0, 3.9, Math.PI, 4.2, '#23272d'); sofa(o, -3.4, 1.8, Math.PI / 2, 2.6, K.tecido); sofa(o, 3.4, 1.8, -Math.PI / 2, 2.6, K.tecido);
  o.cil(0, 0, 2.1, .85, .38, K.madeira); o.cil(0, .38, 2.1, .3, .05, '#e9e4da');
  for (const dx of [-1.2, 0, 1.2]) posto(b, 'principal', 'sofa', dx, 3.8, Math.PI, viaPrincipal(dx, 3.8));
  for (const l of [-1, 1]) for (const dz of [-.6, .6]) posto(b, 'principal', 'sofa', l * 3.3, 1.8 + dz, l < 0 ? Math.PI / 2 : -Math.PI / 2, viaPrincipal(l * 3.3, 1.8 + dz));
  // café e mesinhas perto da entrada
  for (const l of [-1, 1]) for (const z of [5.6, 6.9]) {
    o.cil(l * 5.6, .7, z, .55, .05, K.madeira2); o.tubo(l * 5.6, 0, z, .05, .7, K.metal);
    o.tubo(l * 5.6, 3.9, z, .01, ALT(0) - 4.2, K.grafite); o.add(unit.cone, l * 5.6, 3.85, z, .55, .3, .55, '#0A1628'); lit.bola(l * 5.6, 3.72, z, .09, K.quente);
    for (const d of [-1, 1]) { const x = l * 5.6 + d * .9; cadeira(o, x, z, -d * Math.PI / 2, '#8a5a36'); posto(b, 'principal', 'cafe', x, z, -d * Math.PI / 2, viaPrincipal(x, z)); }
  }
  // banheiros (M/F) dos dois lados, com placa e posto de pausa
  for (const l of [-1, 1]) {
    const cx = l * 10.25;
    o.chao(cx, .02, .75, 4.5, 7.5, '#9fb4c8'); o.chao(cx, .026, .75, 3.9, 6.9, '#dbe7f2');
    for (let i = 0; i < 3; i++) { o.cx(cx - 1.2 + i * 1.2, 0, -2.2, .95, 2.05, 1.3, '#eef0f2'); o.cx(cx - 1.2 + i * 1.2, 0, -1.52, .8, 1.95, .06, '#1c2c47'); o.bola(cx - .92 + i * 1.2, 1.02, -1.44, .045, '#c9a678'); o.cil(cx - 1.2 + i * 1.2, 0, .9, .26, .8, K.branco); o.cil(cx - 1.2 + i * 1.2, .8, .9, .3, .06, '#dbeafe'); }
    o.cx(cx, .85, 3.9, 3.6, .08, .7, K.branco); for (const dx of [-1.2, 0, 1.2]) { o.cil(cx + dx, .93, 3.9, .3, .12, '#dbeafe'); lit.cx(cx + dx, 1.85, 4.32, .72, .85, .03, '#bfe0ff'); o.cx(cx + dx, 2.78, 4.34, .8, .07, .05, '#0A1628'); }
    planta(o, cx + 1.75, 3.6, 1.1); lit.cx(cx, 3.1, .75, 3.4, .05, .18, '#fff1da');
    placaTexto(g, 'Banheiros (M/F) (4 x 5 m)', cx, 3.05, .75, 0, 3.4);
    posto(b, 'principal', 'banheiro', cx - l * 3.1, .7, l < 0 ? -Math.PI / 2 : Math.PI / 2, viaPrincipal(cx - l * 3.1, .7));
    // bebedouro e limpeza junto ao banheiro
    o.cx(cx - l * 2.9, 0, 3.4, .45, .95, .45, K.branco); o.cil(cx - l * 2.9, .95, 3.4, .18, .42, '#bfe0ff');
    posto(b, 'principal', 'bebedouro', cx - l * 3.6, 3.4, l < 0 ? -Math.PI / 2 : Math.PI / 2, viaPrincipal(cx - l * 3.6, 3.4));
  }
  o.cx(-6.9, .18, 6.6, .6, .62, .85, '#f5c542'); o.cil(-6.9, .8, 6.45, .18, .22, '#5b6b82'); o.tubo(-6.65, .3, 7, .02, 1.15, K.aco);
  placaTexto(g, 'Limpeza', -6.9, 1.8, 6.6, 0, 1.4);
  posto(b, 'principal', 'limpeza', -6.3, 6.6, -Math.PI / 2, viaPrincipal(-6.3, 6.6));
  for (const z of [-1, 2.2, 5.4]) pendente(o, lit, 0, z, 0, 3);
  arte(o, -14.7, 1.7, -5.5, 1.6, 1.15, Math.PI / 2, b); arte(o, 14.7, 1.7, 6.5, 1.6, 1.15, -Math.PI / 2, b + 1);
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
    for (const sala of SALAS) { salaTrabalho(o, lit, g, b, sala); placaSala(g, b, sala); }
    divisorias(o); salaPrincipal(o, lit, g, b, logo);
    // fachada do quarteirão inteiro: parede branca baixa, vidro e friso navy (imagem)
    const BR = '#f1f1ee', MT = '#1b2632', HX = W / 2, HZ = D / 2;
    for (const [x, z] of [[-HX, -HZ], [HX, -HZ], [-HX, HZ], [HX, HZ]]) { fo.cil(x, 0, z, .34, h - t, '#e6e1d8'); fo.cil(x, 0, z, .44, .25, '#c7b8a4'); }
    for (let x = -HX; x <= HX; x += 2.4) for (const z of [-HZ, HZ]) { if (z > 0 && Math.abs(x) < 2.4) continue; (z > 0 ? foF : fo).cx(x, 0, z, .07, h - t, .14, MT); }
    for (let z = -HZ; z <= HZ; z += 2.4) for (const x of [-HX, HX]) fo.cx(x, 0, z, .14, h - t, .07, MT);
    for (const z of [-HZ, HZ]) { const q = z > 0 ? foF : fo; q.cx(0, h - .8, z, W + .6, .65, .5, BR); q.cx(0, h - .12, z, W + .7, .12, .56, MT); for (const y of [2.9, 4.8]) { if (z > 0 && y < 3.4) { for (const s of [-1, 1]) q.cx(s * 13.2, y, z, 21.6, .07, .12, MT); } else q.cx(0, y, z, W, .07, .12, MT); } }
    for (const x of [-HX, HX]) { fo.cx(x, h - .8, 0, .5, .65, D + .6, BR); fo.cx(x, h - .12, 0, .56, .12, D + .7, MT); for (const y of [2.9, 4.8]) fo.cx(x, y, 0, .12, .07, D, MT); }
    // paredes brancas altas do perímetro (imagem), faixa de janela escura, sem vidro inteiro
    const HP = 3.6;
    fo.cx(0, 0, -HZ, W, HP, .32, '#f7f8fa'); fo.cx(0, HP, -HZ, W + .3, .14, .44, MT);
    for (const x of [-HX, HX]) { fo.cx(x, 0, 0, .32, HP, D, '#f7f8fa'); fo.cx(x, HP, 0, .44, .14, D + .3, MT); }
    for (let x = -HX + 2.4; x < HX - 1; x += 4.8) lit.cx(x, 2.05, -HZ - .18, 3.4, 1.05, .05, '#16283f');
    for (const x of [-HX, HX]) for (let z = -HZ + 2.4; z < HZ - 1; z += 4.8) lit.cx(x + Math.sign(x) * .18, 2.05, z, .05, 1.05, 3.4, '#16283f');
    for (const s of [-1, 1]) { foF.cx(s * 13.2, 0, HZ, 21.6, HP, .32, '#f7f8fa'); foF.cx(s * 13.2, HP, HZ, 21.9, .14, .44, MT);
      for (let x = 4.8; x < 22; x += 4.8) lit.cx(s * x, 2.05, HZ + .18, 3.4, 1.05, .05, '#16283f'); }
    foF.cx(0, HP, HZ, 4.8, .14, .44, MT);
    gl.cx(0, -2, -HZ, .01, .01, .01, '#ffffff'); glF.cx(0, -2, HZ, .01, .01, .01, '#ffffff');
    // entrada central na frente: portal navy, neon azul e logo grande (imagem)
    fo.cx(0, 0, HZ + .45, 9.6, 4.4, .55, '#0A1628');
    lit.cx(-1.9, 0, HZ + .78, .1, 3.4, .06, '#2f7dff'); lit.cx(1.9, 0, HZ + .78, .1, 3.4, .06, '#2f7dff'); lit.cx(0, 3.38, HZ + .78, 3.9, .1, .06, '#2f7dff');
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.55), new THREE.MeshBasicMaterial({ map: logo, transparent: true })); p1.position.set(-3.3, 3.95, HZ + .8);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6 * .28), new THREE.MeshBasicMaterial({ map: nome, transparent: true })); p2.position.set(1.0, 3.95, HZ + .8); g.add(p1, p2); g.userData.placa = [p1, p2];
    // jardim frontal da imagem: gramados curvos, árvores, bancos, caminho e piscina à direita
    fo.cx(0, -.16, HZ + 2.1, W + 2.4, .26, 4.2, '#cfd3d8'); // calçada de ponta a ponta
    for (const s of [-1, 1]) {
      fo.cil(s * 13.5, -.02, HZ + 2.15, 7.6, .22, '#6f9459'); fo.cil(s * 13.5, .08, HZ + 2.15, 6.7, .14, '#7fae66');
      for (const dx of [-3.4, 0, 3.4]) { fo.cil(s * 13.5 + dx, .1, HZ + 2.15, .1, .9, K.madeira2); fo.add(unit.ico, s * 13.5 + dx, 1.7, HZ + 2.15, 1.5, 1.35, 1.5, '#4f8a4c', dx); }
      fo.cx(s * 13.5, .16, HZ + 3.65, 2.1, .1, .55, K.madeira); fo.cx(s * 13.5, .5, HZ + 3.9, 2.1, .55, .08, K.madeira);
      for (const dx of [-5.6, 5.6]) { fo.tubo(s * 13.5 + dx, 0, HZ + 3.8, .05, 3.4, K.metal); lit.bola(s * 13.5 + dx, 3.55, HZ + 3.8, .15, K.quente); }
    }
    fo.cil(21.8, .02, HZ + 2.2, 2.5, .18, '#3b8fc0'); fo.cil(21.8, .14, HZ + 2.2, 2.15, .1, '#63b3e0'); // piscina
    fo.cx(0, -.02, HZ + 2.2, 3.6, .2, 4.4, '#ddd8cd'); // caminho central
    for (const s of [-1, 1]) { o.cx(s * 2.7, .12, HZ + 1.1, .75, .55, .75, '#d8d3ca'); for (let i = 0; i < 4; i++) o.add(unit.ico, s * 2.7 + Math.sin(i * 2) * .13, .95 + i * .22, HZ + 1.1 + Math.cos(i * 2) * .13, .66 - i * .08, .5, .66 - i * .08, i % 2 ? K.planta : '#3f7441', i); }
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

export const CENTRO_SALA = {};
for (const s of SALAS) { const dep = PLANTAS[0][0][s.zona][1].replace(/ (Pablo|Matheus)$/, ''); CENTRO_SALA[dep] ??= { x: s.cx, z: s.cz, lado: s.lado }; CENTRO_SALA[s.nome] = { x: s.cx, z: s.cz, lado: s.lado }; }
CENTRO_SALA['Marketing e Publicação'] = { x: 11, z: -11.2, lado: 1 };
CENTRO_SALA['Diretoria'] = CENTRO_SALA['CEO'];
