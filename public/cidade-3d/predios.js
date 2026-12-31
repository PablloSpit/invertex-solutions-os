import { THREE, Obra, pintado, unit, tela } from './base.js';

/* City IA reconstruída do zero (31/12/2026) a partir do pacote de Pabllo:
   planta_baixa_ortogonal_com_portas.png + 10 folhas de assets + logos.
   Quarteirão inteiro de ponta a ponta: 84 x 52,5 m, um andar, escala real (ESC=1).
   15 salas independentes no perímetro, cada uma com porta própria para o
   corredor interno; lobby central com recepção curva e lounge; dois blocos
   de banheiros no meio; painel de indicadores no fundo norte; entrada dupla
   no centro da fachada sul. Paredes brancas sólidas e altas, portas sólidas,
   nada de vidro em parede ou divisória. Sem telhado: vista de cima igual à
   planta, paredes da frente somem ao aproximar (principal.js).
   Contrato preservado p/ principal/simul/gente/telas/vida:
   CX, Y, TOPO, W, D, ESC, ALT, PONTE, PLANTAS, SALAS, verdes, postos,
   montarPredios -> { andares, ponte, mats, frente, placaFrente, malhasFrente },
   Elevador, CENTRO_SALA, atualizarFaturamento. */
export const CX = [0, 0], Y = [0.2], TOPO = 5.2, W = 84, D = 52.5, ESC = 1;
export const ALT = () => 4.8;
export const PONTE = { x0: -2.1, x1: 2.1, z0: 19, z1: 26.25 }; // entrada sul
export const ACENTO = ['#0A1628', '#0057FF'];
export const PLANTAS = ['Pablo', 'Matheus'].map((dono) => [{
  principal: ['principal', 'Sala principal'],
  coordenacao: ['aberto', 'Coordenação'], prospeccao: ['aberto', 'Prospecção'],
  atendimento: ['aberto', 'Atendimento'], comercial: ['aberto', 'Comercial'],
  criacao: ['aberto', 'Criação'], financeiro: ['aberto', 'Financeiro'], suporte: ['aberto', 'Suporte'],
  diretoria: ['diretoria', `CEO ${dono}`], reuniao: ['reuniao', 'Sala de reunião'],
}]);

/* Planta fiel à imagem (x -42..42, z -26,25..26,25; norte = -z, fundo/painel).
   Norte: Jogos | TI | PAINEL | Marketing | CEO.
   Oeste: Projetos, Design, Financeira, Suporte (canto sul).
   Leste: Reuniões, Inovação, Atendimento (canto sul).
   Sul: Suporte | Vendas | Operações | ENTRADA | Estratégia | Jurídico | Atendimento. */
export const SALAS = [
  { nome: 'Sala de Jogos', tam: '7 x 6 m', zona: 'principal', tipo: 'jogos', x0: -42, x1: -26.25, z0: -26.25, z1: -13.125, porta: [-26.25, -19.5] },
  { nome: 'Sala de TI', tam: '6 x 5 m', zona: 'coordenacao', x0: -26.25, x1: -12.25, z0: -26.25, z1: -13.125, porta: [-19.25, -13.125] },
  { nome: 'Sala de Marketing', tam: '6 x 5 m', zona: 'criacao', x0: 12.25, x1: 26.25, z0: -26.25, z1: -13.125, porta: [19.25, -13.125] },
  { nome: 'Sala do CEO', tam: '8 x 7 m', zona: 'diretoria', tipo: 'ceo', x0: 26.25, x1: 42, z0: -26.25, z1: -10.5, porta: [26.25, -18] },
  { nome: 'Sala de Projetos', tam: '6 x 5 m', zona: 'prospeccao', x0: -42, x1: -26.25, z0: -13.125, z1: -4.375, porta: [-26.25, -8.75] },
  { nome: 'Sala de Design', tam: '6 x 5 m', zona: 'criacao', x0: -42, x1: -26.25, z0: -4.375, z1: 4.375, porta: [-26.25, 0] },
  { nome: 'Sala Financeira', tam: '6 x 5 m', zona: 'financeiro', x0: -42, x1: -26.25, z0: 4.375, z1: 13.125, porta: [-26.25, 8.75] },
  { nome: 'Sala de Suporte', tam: '6 x 5 m', zona: 'suporte', x0: -42, x1: -26.25, z0: 13.125, z1: 26.25, porta: [-26.25, 19.5] },
  { nome: 'Sala de Reuniões', tam: '8 x 6 m', zona: 'reuniao', tipo: 'reuniao', x0: 26.25, x1: 42, z0: -10.5, z1: 2.625, porta: [26.25, -4] },
  { nome: 'Sala de Inovação', tam: '6 x 5 m', zona: 'coordenacao', x0: 26.25, x1: 42, z0: 2.625, z1: 13.125, porta: [26.25, 7.9] },
  { nome: 'Sala de Atendimento', tam: '6 x 5 m', zona: 'atendimento', x0: 26.25, x1: 42, z0: 13.125, z1: 26.25, porta: [26.25, 19.5] },
  { nome: 'Sala de Vendas', tam: '6 x 5 m', zona: 'comercial', x0: -26.25, x1: -12.25, z0: 13.125, z1: 26.25, porta: [-19.25, 13.125] },
  { nome: 'Sala de Operações', tam: '6 x 5 m', zona: 'suporte', x0: -12.25, x1: -2.1, z0: 13.125, z1: 26.25, porta: [-7.2, 13.125] },
  { nome: 'Sala de Estratégia', tam: '6 x 5 m', zona: 'coordenacao', x0: 2.1, x1: 12.25, z0: 13.125, z1: 26.25, porta: [7.2, 13.125] },
  { nome: 'Sala Jurídico', tam: '6 x 5 m', zona: 'comercial', x0: 12.25, x1: 26.25, z0: 13.125, z1: 26.25, porta: [19.25, 13.125] },
];
for (const s of SALAS) { s.cx = (s.x0 + s.x1) / 2; s.cz = (s.z0 + s.z1) / 2; s.lado = Math.sign(s.cx) || 1; }
// banheiros comuns dos dois lados do lobby (planta: blocos no meio)
const BANHEIROS = [-1, 1].map((l) => ({ l, x0: l < 0 ? -21.9 : 14, x1: l < 0 ? -14 : 21.9, z0: -5.25, z1: 7.875, porta: [l < 0 ? -14 : 14, 1.3] }));
for (const b of BANHEIROS) { b.cx = (b.x0 + b.x1) / 2; b.cz = (b.z0 + b.z1) / 2; }

export const verdes = [];
export const postos = [];
let nPosto = 0;
function posto(b, zona, tipo, x, z, r, via, extra = {}) {
  postos.push({ id: nPosto++, b, f: 0, zona, tipo, x, z, r, via, dep: PLANTAS[b][0][zona][1], livre: true, ...extra });
}
// caminho lobby -> corredor -> porta da sala -> posto (nunca atravessa outra sala)
function viaSala(sala, x, z) {
  const [px, pz] = sala.porta;
  const dx = px - sala.cx, dz = pz - sala.cz, m = Math.hypot(dx, dz) || 1;
  const fora = [px + (dx / m) * 2.2, pz + (dz / m) * 2.2];
  const dentro = [px - (dx / m) * 1.6, pz - (dz / m) * 1.6];
  const lado = Math.sign(px) || 1;
  // corredores reais da planta: faixa sul, laterais entre banheiros e salas
  // e faixa norte; ninguém atravessa banheiro nem outra sala p/ chegar.
  let rota;
  if (Math.abs(px) === 26.25) rota = [[0, 9.5], [lado * 23.5, 9.5], [lado * 23.5, pz]];
  else if (pz < 0) rota = [[0, 9.5], [lado * 23.5, 9.5], [lado * 23.5, -11], [px, -11]];
  else rota = [[0, 9.5], [px, 9.5]];
  return [...rota, fora, [px, pz], dentro, [x, z]];
}
const viaLobby = (x, z) => {
  if (z < 8 && Math.abs(x) < 7) {
    const lado = Math.sign(x || 1) * 8.2;
    return [[0, 9.5], [lado, 9.5], [lado, z], [x, z]];
  }
  return [[0, 9.5], [x, 9.5], [x, z]];
};

/* Paleta das folhas de assets: madeira clara, grafite/preto, cinza, branco,
   azul InVertex, verde só em planta/sinuca, quente na iluminação. */
const K = {
  parede: '#f7f8fa', parede2: '#eceff3', cap: '#0A1628', rodape: '#232a33',
  piso: '#e8e2d4', carpete: '#4a5563', carpete2: '#39434f', madeira: '#b98a5a',
  madeira2: '#7a5636', madeira3: '#d3ab7d', grafite: '#23272d', preto: '#14181e',
  metal: '#3a4149', aco: '#a7b0b9', branco: '#f2f4f6', azul: '#0057FF',
  azulClaro: '#2f7dff', tecido: '#5b6b82', sofa: '#2c3138', planta: '#3f7d43',
  planta2: '#2f6334', vaso: '#e8e4da', quente: '#ffd9a0', tela: '#9cc3ff',
};
const pt = (x, z, r, lx, lz) => [x + Math.cos(r) * lx + Math.sin(r) * lz, z - Math.sin(r) * lx + Math.cos(r) * lz];
/* LOD da reconstrução: detalhe visual sem estourar o celular. Esferas e
   folhagens pequenas usam malha leve; o desenho continua em poucas malhas
   agrupadas por Obra (dentro/fora/luz/frente), sem milhares de draw calls. */
const ICO_LEVE = new THREE.IcosahedronGeometry(.5, 0);
const CIL_LEVE = new THREE.CylinderGeometry(.5, .5, 1, 10);
const bola = (o, x, y, z, r, cor, sy = 1) => o.add(ICO_LEVE, x, y, z, r * 2, r * 2 * sy, r * 2, cor);
const cil = (o, x, y, z, r, h, cor) => o.add(CIL_LEVE, x, y + h / 2, z, r * 2, h, r * 2, cor);

/* ---- 03 decoração / 08 tapetes: planta em vaso branco ---- */
function planta(o, x, z, h = 1.25) {
  cil(o, x, 0, z, .21, .42, K.vaso); cil(o, x, .4, z, .17, .06, '#cbbfa8');
  o.tubo(x, .42, z, .025, h * .45, K.madeira2);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, rr = .17 + (i % 3) * .06;
    o.add(ICO_LEVE, x + Math.sin(a) * rr, .62 + h * .34 + i * h * .075, z + Math.cos(a) * rr, .42, h * .42, .42, i % 2 ? K.planta : K.planta2, a);
  }
}
function tapete(o, x, z, w, d, cor = K.carpete) {
  o.chao(x, .021, z, w, d, cor); o.chao(x, .024, z, w - .5, d - .5, cor === K.carpete ? '#556272' : cor);
}
/* ---- 01 mobiliário: cadeira de escritório, sofá, estante ---- */
function cadeira(o, x, z, r, cor = K.grafite) {
  let [a, b] = pt(x, z, r, 0, 0);
  o.cx(a, .45, b, .52, .09, .5, cor, r);
  [a, b] = pt(x, z, r, 0, -.27); o.add(unit.box, a, .82, b, .5, .62, .08, cor, r, -.1);
  [a, b] = pt(x, z, r, 0, -.3); o.cx(a, 1.12, b, .3, .12, .06, cor, r);
  for (const l of [-1, 1]) {
    [a, b] = pt(x, z, r, l * .3, -.02); o.cx(a, .66, b, .06, .04, .34, K.metal, r);
    [a, b] = pt(x, z, r, l * .3, -.14); o.cx(a, .5, b, .04, .18, .04, K.metal, r);
  }
  o.tubo(x, .1, z, .035, .36, K.aco);
  for (let i = 0; i < 5; i++) {
    const a2 = r + i * 1.257;
    o.cx(x + Math.sin(a2) * .24, .05, z + Math.cos(a2) * .24, .3, .035, .06, K.metal, a2 + Math.PI / 2);
    bola(o, x + Math.sin(a2) * .36, .045, z + Math.cos(a2) * .36, .045, K.preto);
  }
}
function sofa(o, x, z, r, larg, cor = K.sofa) {
  let [a, b] = pt(x, z, r, 0, 0); o.cx(a, .12, b, larg, .34, .92, cor, r);
  [a, b] = pt(x, z, r, 0, -.4); o.cx(a, .42, b, larg, .5, .18, cor, r);
  for (const l of [-1, 1]) {
    [a, b] = pt(x, z, r, l * (larg / 2 - .09), 0); o.cx(a, .12, b, .18, .56, .92, cor, r);
    for (const k of [-.34, .34]) { [a, b] = pt(x, z, r, l * (larg / 2 - .14), k); o.cx(a, 0, b, .06, .12, .06, K.madeira2, r); }
  }
  const n = Math.max(2, Math.round(larg / .95)), w = (larg - .36) / n;
  for (let k = 0; k < n; k++) {
    const u = (k - (n - 1) / 2) * w;
    [a, b] = pt(x, z, r, u, .06); o.cx(a, .46, b, w - .04, .12, .72, cor, r);
    [a, b] = pt(x, z, r, u, -.28); o.add(unit.box, a, .74, b, w - .08, .4, .14, cor, r, -.16);
  }
  for (const l of [-1, 1]) {
    [a, b] = pt(x, z, r, l * (larg / 2 - .42), -.08);
    o.add(unit.box, a, .72, b, .38, .36, .13, l > 0 ? '#c9a678' : '#8fa3b5', r + l * .25, -.3, l * .15);
  }
}
function estante(o, x, z, r, l, alt = 2.15) {
  const cores = [K.azul, '#d9dde2', K.tecido, '#c98b4f', K.cap, '#e9e4da'];
  let [a, b] = pt(x, z, r, 0, -.17); o.cx(a, 0, b, l, alt, .04, K.madeira2, r);
  for (const k of [-1, 1]) { [a, b] = pt(x, z, r, k * l / 2, 0); o.cx(a, 0, b, .05, alt, .38, K.madeira, r); }
  for (let y = .08, n = 0; y < alt - .1; y += .52, n++) {
    [a, b] = pt(x, z, r, 0, 0); o.cx(a, y, b, l, .04, .38, K.madeira, r);
    if (y + .45 > alt) break;
    for (let u = -l / 2 + .14, k = n * 3; u < l / 2 - .12; k++) {
      if (k % 9 === 7) {
        [a, b] = pt(x, z, r, u + .1, 0); cil(o, a, y + .04, b, .075, .13, K.vaso);
        o.add(ICO_LEVE, a, y + .3, b, .24, .22, .24, K.planta, k); u += .3;
      } else {
        const w = .075 + (k * 7 % 5) * .018;
        [a, b] = pt(x, z, r, u, 0); o.cx(a, y + .04, b, w, .26 + (k * 5 % 4) * .04, .24, cores[(k * 5 + n) % 6], r);
        u += w + .038;
      }
    }
  }
}
function arte(o, x, y, z, l, a, r, k = 0) {
  const t = [[K.cap, K.azul, '#c9a678'], [K.tecido, '#d9dde2', K.azul], ['#c98b4f', K.cap, '#8fa3b5']][Math.abs(Math.round(k)) % 3];
  let [i, j] = pt(x, z, r, 0, 0); o.cx(i, y, j, l, a, .05, '#2b2320', r);
  [i, j] = pt(x, z, r, 0, .03); o.cx(i, y + .06, j, l - .12, a - .12, .015, '#f2efe8', r);
  for (let n = 0; n < 3; n++) {
    const u = (n - 1) * l * .21;
    [i, j] = pt(x, z, r, u, .045 + n * .004);
    o.cx(i, y + a * (.18 + n * .07), j, l * .25, a * (.6 - n * .13), .008, t[n], r);
  }
}
/* ---- 07 iluminação: pendente linear, anel, luminária de chão ---- */
function pendente(o, lit, x, z, w = 2.2, r = 0) {
  const y = 3.05;
  for (const k of [-1, 1]) { const [a, b] = pt(x, z, r, k * w * .42, 0); o.tubo(a, y + .05, b, .008, .85, K.metal); }
  o.cx(x, y, z, w, .07, .11, K.grafite, r);
  lit.cx(x, y - .018, z, w - .08, .02, .075, '#fff1da', r);
}
function anelLuz(o, lit, x, z, raio = .85) {
  o.tubo(x, 3.3, z, .01, .7, K.metal);
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2;
    lit.cx(x + Math.sin(a) * raio, 3.24, z + Math.cos(a) * raio, .42, .045, .07, '#ffe7bd', a + Math.PI / 2);
  }
}
function luminariaChao(o, lit, x, z) {
  cil(o, x, 0, z, .16, .04, K.metal); o.tubo(x, .04, z, .018, 1.5, K.metal);
  o.add(unit.cone, x, 1.66, z, .44, .34, .44, '#e9e4da');
  bola(lit, x, 1.56, z, .07, K.quente);
}

/* ---- 02 computadores: tela por função (marketing, código, conversa...) ---- */
const TELAS_FUNCAO = {};
function telaFuncao(zona) {
  if (TELAS_FUNCAO[zona]) return TELAS_FUNCAO[zona];
  const tipo = { criacao: 'codigo', comercial: 'proposta', atendimento: 'conversa', financeiro: 'valores', suporte: 'chamado', prospeccao: 'mapa', coordenacao: 'painel', principal: 'marketing', diretoria: 'painel', reuniao: 'painel' }[zona] ?? 'painel';
  const tex = tela(256, 160, (c) => {
    c.fillStyle = tipo === 'codigo' ? '#0d1526' : '#f4f7fb'; c.fillRect(0, 0, 256, 160);
    c.fillStyle = '#0057FF'; c.fillRect(0, 0, 256, 22);
    c.fillStyle = '#fff'; c.font = '700 13px Segoe UI,sans-serif';
    c.fillText({ marketing: 'Marketing · campanha', codigo: 'Criando o site', conversa: 'WhatsApp do cliente', proposta: 'Proposta comercial', valores: 'Financeiro · recebimentos', chamado: 'Suporte · chamado', mapa: 'Prospecção · mapa', painel: 'Painel do dia' }[tipo], 10, 15);
    if (tipo === 'codigo') { const cor = ['#7dd3fc', '#f0abfc', '#a7f3d0', '#fcd34d', '#e2e8f0']; for (let i = 0; i < 9; i++) { c.fillStyle = cor[i % 5]; c.fillRect(14 + (i % 3) * 22, 36 + i * 13, 60 + (i * 37) % 110, 7); } }
    else if (tipo === 'conversa') { for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? '#dcf8c6' : '#fff'; c.beginPath(); c.roundRect(i % 2 ? 110 : 14, 34 + i * 30, 128, 22, 8); c.fill(); c.fillStyle = '#94a3b8'; c.fillRect((i % 2 ? 122 : 26), 42 + i * 30, 90, 6); } }
    else if (tipo === 'marketing' || tipo === 'painel') { for (let i = 0; i < 7; i++) { const h = 24 + (i * 29) % 70; c.fillStyle = i === 6 ? '#0057FF' : '#bfdbfe'; c.fillRect(22 + i * 32, 142 - h, 20, h); } c.strokeStyle = '#0A1628'; c.lineWidth = 3; c.beginPath(); c.moveTo(22, 120); c.lineTo(90, 84); c.lineTo(150, 96); c.lineTo(228, 44); c.stroke(); }
    else if (tipo === 'mapa') { c.fillStyle = '#dbeafe'; c.fillRect(0, 22, 256, 138); c.strokeStyle = '#fff'; c.lineWidth = 9; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(0, 50 + i * 34); c.lineTo(256, 34 + i * 38); c.stroke(); } for (const [x, y] of [[60, 70], [140, 100], [205, 60]]) { c.fillStyle = '#dc2626'; c.beginPath(); c.arc(x, y, 9, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 3.5, 0, 7); c.fill(); } }
    else { for (let i = 0; i < 5; i++) { c.fillStyle = '#fff'; c.fillRect(14, 34 + i * 24, 228, 18); c.fillStyle = '#cbd5e1'; c.fillRect(22, 40 + i * 24, 110, 6); c.fillStyle = tipo === 'valores' ? '#16a34a' : '#0057FF'; c.fillRect(196, 40 + i * 24, 36, 6); } }
  });
  return TELAS_FUNCAO[zona] = tex;
}
let nMesa = 0;
/* mesa de trabalho completa da folha 01+02: tampo de madeira, monitor com
   tela da função, notebook, teclado, mouse, headset, caneca, papéis,
   luminária de mesa, gaveteiro e divisória baixa atrás. Cadeira em x,z
   olhando para +z local (r gira o conjunto). */
function mesa(o, lit, g, x, z, r, zona, larg = 1.9, tampo = K.madeira3) {
  const P = (lx, lz) => pt(x, z, r, lx, lz);
  let [a, b] = P(0, .85); o.cx(a, .73, b, larg, .06, .85, tampo, r);
  for (const l of [-1, 1]) { [a, b] = P(l * (larg / 2 - .07), .85); o.cx(a, 0, b, .06, .73, .72, K.metal, r); }
  [a, b] = P(0, 1.22); o.cx(a, .2, b, larg - .2, .5, .04, '#c3cad1', r); // divisória baixa
  // monitor
  [a, b] = P(-.18, 1.05); o.cx(a, .76, b, .26, .02, .2, K.metal, r); o.cx(a, .78, b, .06, .22, .05, K.metal, r);
  o.cx(a, .96, b, .72, .44, .04, K.preto, r);
  const telaM = new THREE.Mesh(new THREE.PlaneGeometry(.66, .38), new THREE.MeshBasicMaterial({ map: telaFuncao(zona) }));
  const [tx, tz] = P(-.18, 1.025); telaM.position.set(tx, 1.18, tz); telaM.rotation.y = r + Math.PI; g.add(telaM);
  // notebook aberto ao lado
  [a, b] = P(.52, .92); o.cx(a, .765, b, .34, .02, .24, '#c3cad1', r + .3);
  const nb = new THREE.Mesh(new THREE.PlaneGeometry(.32, .2), new THREE.MeshBasicMaterial({ map: telaFuncao(zona) }));
  const [nx, nz] = P(.52, 1.03); nb.position.set(nx, .88, nz); nb.rotation.y = r + .3 + Math.PI; nb.rotation.x = -.18; g.add(nb);
  [a, b] = P(.52, 1.045); o.add(unit.box, a, .88, b, .34, .22, .015, K.grafite, r + .3, -.18);
  // teclado, mouse, celular, headset
  [a, b] = P(-.18, .62); o.cx(a, .76, b, .46, .025, .16, K.branco, r);
  for (let kz = 0; kz < 3; kz++) { const [qx, qz] = P(-.18, .585 + kz * .042); o.cx(qx, .778, qz, .4, .008, .033, kz === 0 ? '#c9d6e8' : '#d7dde5', r); } { const [qx, qz] = P(-.18, .585); o.cx(qx, .786, qz, .05, .008, .033, K.azul, r); }
  [a, b] = P(.16, .62); o.add(ICO_LEVE, a, .79, b, .075, .04, .12, K.grafite, r);
  [a, b] = P(.78, .66); o.cx(a, .76, b, .09, .015, .18, K.preto, r + .4); lit.cx(a, .77, b, .07, .006, .15, K.tela, r + .4);
  [a, b] = P(-.72, .7); o.add(ICO_LEVE, a, .8, b, .2, .07, .24, K.preto, r); // headset no suporte
  o.tubo(a, .76, b, .012, .2, K.metal);
  // caneca, papéis, plantinha, luminária, gaveteiro, lixeira
  [a, b] = P(-.58, .95); cil(o, a, .76, b, .045, .11, K.branco);
  [a, b] = P(.3, .55); o.cx(a, .76, b, .24, .015, .32, '#e9e4da', r + .2);
  [a, b] = P(.31, .54); o.cx(a, .772, b, .17, .01, .24, nMesa % 2 ? K.azul : K.tecido, r + .12);
  if (nMesa % 3 === 0) { [a, b] = P(-(larg / 2 - .18), 1.08); cil(o, a, .76, b, .06, .11, K.vaso); o.add(ICO_LEVE, a, .97, b, .22, .24, .22, K.planta, 1); }
  [a, b] = P(larg / 2 - .16, 1.12); cil(o, a, .76, b, .08, .025, K.metal); o.tubo(a, .78, b, .013, .42, K.metal);
  [a, b] = P(larg / 2 - .3, 1.02); o.cx(a, 1.2, b, .34, .03, .08, K.metal, r); lit.cx(a, 1.185, b, .3, .015, .055, '#ffdca8', r);
  [a, b] = P(-(larg / 2 - .32), .85); o.cx(a, 0, b, .44, .62, .56, K.branco, r);
  for (const y of [.18, .38]) { const [hx, hz] = P(-(larg / 2 - .32), .56); o.cx(hx, y, hz, .18, .025, .02, K.metal, r); }
  [a, b] = P(larg / 2 + .28, .45); cil(o, a, 0, b, .15, .38, K.metal);
  nMesa++;
}
/* rack de servidores da folha 02 (sala de TI) */
function servidor(o, lit, x, z, r) {
  let [a, b] = pt(x, z, r, 0, 0); o.cx(a, 0, b, .8, 2.1, .7, K.preto, r);
  for (let i = 0; i < 7; i++) {
    [a, b] = pt(x, z, r, 0, .36); o.cx(a, .18 + i * .27, b, .68, .2, .03, '#1c2735', r);
    for (let j = 0; j < 4; j++) { const [qx, qz] = pt(x, z, r, -.24 + j * .15, .385); lit.cx(qx, .3 + i * .27, qz, .045, .045, .012, j % 2 ? '#4ade80' : K.azulClaro, r); }
  }
}
/* ---- 05 extras: sinuca, pebolim, fliperama, vending machine ---- */
function sinuca(o, lit, x, z, r = 0) {
  let [a, b] = pt(x, z, r, 0, 0);
  o.cx(a, .6, b, 3.6, .22, 1.95, '#5b3a22', r); o.cx(a, .82, b, 3.25, .05, 1.6, '#1e7a4c', r);
  for (const [dx, dz] of [[-1.62, -.8], [1.62, -.8], [-1.62, .8], [1.62, .8], [0, -.8], [0, .8]]) {
    [a, b] = pt(x, z, r, dx, dz); cil(o, a, .8, b, .11, .07, K.preto);
  }
  for (const [dx, dz] of [[-1.55, -.75], [1.55, -.75], [-1.55, .75], [1.55, .75]]) {
    [a, b] = pt(x, z, r, dx, dz); o.cx(a, 0, b, .18, .6, .18, '#3b2413', r);
  }
  ['#fff', '#f5c542', K.azul, '#e11d48', '#111', '#16a34a', '#f97316', '#7c3aed', '#fff'].forEach((cor, i) => {
    const [qx, qz] = pt(x, z, r, -1.05 + (i % 5) * .5, -.36 + Math.floor(i / 5) * .68);
    bola(o, qx, .93, qz, .085, cor);
  });
  for (const l of [-1, 1]) { const [qx, qz] = pt(x, z, r, l * 1.1, 1.18); o.tubo(qx, .88, qz, .018, 1.5, K.madeira3); }
  pendente(o, lit, x, z, 2.6, r);
}
function pebolim(o, x, z, r = 0) {
  let [a, b] = pt(x, z, r, 0, 0);
  o.cx(a, .55, b, 2.0, .45, 1.2, K.cap, r); o.cx(a, 1.0, b, 1.8, .05, 1.0, '#2f9e5f', r);
  for (const [dx, dz] of [[-.85, -.48], [.85, -.48], [-.85, .48], [.85, .48]]) {
    [a, b] = pt(x, z, r, dx, dz); o.cx(a, 0, b, .11, .55, .11, K.metal, r);
  }
  for (let i = 0; i < 4; i++) {
    const [qx, qz] = pt(x, z, r, -.68 + i * .45, 0);
    o.add(unit.cil6, qx, 1.1, qz, .035, .035, 1.35, K.aco, r + Math.PI / 2, Math.PI / 2);
    for (let j = 0; j < 3; j++) { const [ux, uz] = pt(x, z, r, -.68 + i * .45, -.36 + j * .36); o.cx(ux, 1.02, uz, .09, .16, .09, i % 2 ? K.azul : '#e11d48', r); }
  }
}
function fliperama(o, lit, x, z, r) {
  let [a, b] = pt(x, z, r, 0, 0); o.cx(a, 0, b, .78, 1.85, .85, '#1d2a6b', r);
  [a, b] = pt(x, z, r, 0, .44); o.cx(a, 1.62, b, .7, .2, .04, K.azul, r);
  lit.cx(a, 1.66, b, .6, .12, .045, '#7dd3fc', r);
  [a, b] = pt(x, z, r, 0, .4); o.add(unit.box, a, 1.18, b, .6, .55, .04, K.preto, r, -.22);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(.52, .46), new THREE.MeshBasicMaterial({ map: telaFuncao('principal') }));
  const [sx, sz] = pt(x, z, r, 0, .43); scr.position.set(sx, 1.18, sz); scr.rotation.y = r; scr.rotation.x = -.22; lit && scr;
  [a, b] = pt(x, z, r, 0, .48); o.cx(a, .82, b, .68, .06, .3, K.grafite, r);
  for (const dx of [-.18, .02, .2]) { const [qx, qz] = pt(x, z, r, dx, .52); bola(o, qx, .9, qz, .04, dx < 0 ? '#e11d48' : '#f5c542'); }
  return scr;
}
function vending(o, lit, x, z, r) {
  let [a, b] = pt(x, z, r, 0, 0); o.cx(a, 0, b, .95, 1.9, .75, K.grafite, r);
  [a, b] = pt(x, z, r, -.14, .39); o.cx(a, .55, b, .58, 1.15, .03, '#101820', r);
  const cores = ['#e11d48', '#f59e0b', K.azul, '#16a34a', '#7c3aed', '#f5c542'];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const [qx, qz] = pt(x, z, r, -.32 + j * .18, .41);
    lit.cx(qx, .68 + i * .28, qz, .11, .2, .015, cores[(i * 3 + j) % 6], r);
  }
  [a, b] = pt(x, z, r, .32, .39); lit.cx(a, 1.35, b, .2, .3, .02, K.tela, r);
  [a, b] = pt(x, z, r, -.14, .4); o.cx(a, .18, b, .58, .3, .03, K.preto, r);
}

/* ---- 04 portas e divisórias: parede branca sólida alta, cap navy,
   rodapé escuro, porta sólida entreaberta com batente, verga e maçaneta.
   Nada de vidro. h = altura da parede. ---- */
function parede(o, x0, z0, x1, z1, porta, h = 3.3, esp = .28) {
  const horiz = z0 === z1, segs = [];
  const naParede = porta && ((horiz && porta[1] === z0 && porta[0] > Math.min(x0, x1) && porta[0] < Math.max(x0, x1)) ||
    (!horiz && porta[0] === x0 && porta[1] > Math.min(z0, z1) && porta[1] < Math.max(z0, z1)));
  if (naParede) {
    const c = horiz ? porta[0] : porta[1], a = horiz ? x0 : z0, b2 = horiz ? x1 : z1;
    segs.push([a, c - .62], [c + .62, b2]);
    for (const d of [-.66, .66]) o.cx(horiz ? c + d : x0, 0, horiz ? z0 : c + d, horiz ? .16 : esp + .1, 2.45, horiz ? esp + .1 : .16, K.cap);
    o.cx(horiz ? c : x0, 2.45, horiz ? z0 : c, horiz ? 1.48 : esp + .1, h - 2.45, horiz ? esp + .1 : 1.48, K.parede); // verga da porta
    o.cx(horiz ? c : x0, 2.42, horiz ? z0 : c, horiz ? 1.48 : esp + .16, .07, horiz ? esp + .16 : 1.48, K.cap);
    // folha sólida entreaberta (madeira escura, painel rebaixado, maçaneta)
    const giro = horiz ? .62 : -.62, fx = horiz ? c - .6 : x0, fz = horiz ? z0 : c - .6;
    const [mx, mz] = pt(fx, fz, giro, horiz ? .58 : 0, horiz ? 0 : .58);
    o.cx(mx, .03, mz, horiz ? 1.16 : .07, 2.36, horiz ? .07 : 1.16, '#4a3a2c', giro);
    const [px2, pz2] = pt(fx, fz, giro, horiz ? .58 : .045, horiz ? .045 : .58);
    o.cx(px2, .55, pz2, horiz ? .86 : .02, 1.5, horiz ? .02 : .86, '#5d4834', giro);
    const [hx, hz] = pt(fx, fz, giro, horiz ? 1.02 : .09, horiz ? .09 : 1.02);
    bola(o, hx, 1.05, hz, .055, '#c9a678');
  } else segs.push([horiz ? x0 : z0, horiz ? x1 : z1]);
  for (const [a, b2] of segs) {
    const l = Math.abs(b2 - a); if (l < .08) continue;
    const m = (a + b2) / 2;
    o.cx(horiz ? m : x0, 0, horiz ? z0 : m, horiz ? l : esp, h, horiz ? esp : l, K.parede);
    o.cx(horiz ? m : x0, h, horiz ? z0 : m, horiz ? l : esp + .1, .1, horiz ? esp + .1 : l, K.cap);
    o.cx(horiz ? m : x0, 0, horiz ? z0 : m, horiz ? l : esp + .04, .14, horiz ? esp + .04 : l, K.rodape);
  }
}
function divisorias(o) {
  for (const s of SALAS) {
    parede(o, s.x0, s.z0, s.x1, s.z0, s.porta);
    parede(o, s.x0, s.z1, s.x1, s.z1, s.porta);
    parede(o, s.x0, s.z0, s.x0, s.z1, s.porta);
    parede(o, s.x1, s.z0, s.x1, s.z1, s.porta);
  }
  for (const b of BANHEIROS) {
    parede(o, b.x0, b.z0, b.x1, b.z0, null);
    parede(o, b.x0, b.z1, b.x1, b.z1, null);
    parede(o, b.x0, b.z0, b.x0, b.z1, b.porta);
    parede(o, b.x1, b.z0, b.x1, b.z1, b.porta);
  }
}
/* ---- 10 sinalização: placa da sala, equipes, SAÍDA, pictogramas ---- */
function placa(g, texto, sub, x, y, z, ry = 0, larg = 4.4, fundo = '#0A1628', cor = '#ffffff') {
  const tex = tela(768, sub ? 192 : 128, (c, w, h) => {
    c.fillStyle = fundo; c.fillRect(0, 0, w, h);
    c.fillStyle = '#0057FF'; c.fillRect(0, h - 14, w, 14);
    c.fillStyle = cor; c.textAlign = 'center';
    c.font = '650 58px Segoe UI,sans-serif'; c.fillText(texto, w / 2, sub ? 82 : 82);
    if (sub) { c.fillStyle = '#b9c9de'; c.font = '500 44px Segoe UI,sans-serif'; c.fillText(sub, w / 2, 150); }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(larg, larg * (sub ? .25 : .167)), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m;
}
const EQUIPES_SALA = {
  coordenacao: ['Coordenação', 'Automação e IA'], prospeccao: ['Prospecção', 'Diagnóstico e Radar'],
  criacao: ['Vídeos e Edição', 'Carrossel e Sites', 'Marketing e Publicação'],
  comercial: ['Vendas', 'Orçamentos e Contratos'], atendimento: ['WhatsApp', 'Atendimento e Solicitações'],
  financeiro: ['Financeiro e Cobranças', 'Estoque e NFC'], suporte: ['Manutenção e Otimização', 'Portal e Pós-venda'],
  diretoria: ['CEO'], principal: ['Pausa e Jogos'], reuniao: ['Reuniões e Aprovações'],
};

/* ---- painel grande do fundo norte: logo + faturamento do dia BRL e USD
   separados (sem converter), clientes e performance. Sem pilares na frente. ---- */
const teloes = [];
// logo exata em branco com detalhe azul (escuro/cinza viram branco, azul fica)
function branca(img) {
  const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  const c = cv.getContext('2d'); c.drawImage(img, 0, 0);
  const d = c.getImageData(0, 0, cv.width, cv.height), a = d.data;
  for (let i = 0; i < a.length; i += 4) {
    const r = a[i], g = a[i + 1], b = a[i + 2];
    if (b > 120 && b > r + 40) { a[i] = 0; a[i + 1] = 87; a[i + 2] = 255; }
    else { a[i] = a[i + 1] = a[i + 2] = 255; }
    a[i + 3] = Math.min(a[i + 3], Math.max(0, (255 - Math.min(r, g, b)) * 3));
  }
  c.putImageData(d, 0, 0); return cv;
}
function texturaBranca(src) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 4;
  const tex = new THREE.CanvasTexture(cv);
  const img = new Image(); img.onload = () => { const b = branca(img); cv.width = b.width; cv.height = b.height; cv.getContext('2d').drawImage(b, 0, 0); tex.needsUpdate = true; };
  img.src = src; return tex;
}
function desenharTelao(t, dados) {
  const c = t.ctx, W2 = 1536, H2 = 512, dono = t.b ? 'Matheus' : 'Pablo';
  c.fillStyle = '#0A1628'; c.fillRect(0, 0, W2, H2);
  c.fillStyle = '#0057FF'; c.fillRect(0, 0, W2, 12); c.fillRect(0, 0, 18, H2); c.fillRect(W2 - 18, 0, 18, H2);
  // as duas logos exatas, símbolo e escrita em branco com detalhe azul
  if (t.logoImg?.complete && t.logoImg.naturalWidth) c.drawImage(branca(t.logoImg), 48, 28, 196, 194);
  if (t.textoImg?.complete && t.textoImg.naturalWidth) c.drawImage(branca(t.textoImg), 268, 52, 720, 146);
  c.textAlign = 'right'; c.font = '600 30px Segoe UI,sans-serif';
  c.fillText(`FATURAMENTO DO DIA · ÁREA DE ${dono.toUpperCase()}`, W2 - 48, 84);
  const r = dados?.resumoDia, moedas = r?.faturamento?.moedas ?? dados?.faturamentoDia?.moedas ?? dados?.moedas ?? {};
  const fmt = (v, m) => (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: m });
  // só o faturamento do dia, bem grande: BRL e USD separados, sem converter
  const caixa = (x, rot, val) => {
    c.strokeStyle = '#2b4a73'; c.lineWidth = 3; c.strokeRect(x, 268, 700, 200);
    c.fillStyle = '#8fa3b5'; c.font = '600 34px Segoe UI,sans-serif'; c.textAlign = 'center';
    c.fillText(rot, x + 350, 330);
    c.fillStyle = '#ffffff'; c.font = '800 104px Segoe UI,sans-serif'; c.fillText(val, x + 350, 442);
  };
  caixa(48, 'Faturamento do Dia · Real (BRL)', fmt(moedas.BRL?.empresa, 'BRL'));
  caixa(788, 'Faturamento do Dia · Dólar (USD)', fmt(moedas.USD?.empresa, 'USD'));
  t.tex.needsUpdate = true;
}
export function atualizarFaturamento(dados, b) {
  for (const t of teloes) if (b === undefined || t.b === b) { t.dados = dados; desenharTelao(t, dados); }
}
if (typeof window !== 'undefined') window.aicityFaturamento = atualizarFaturamento;

/* ---- salas da planta, mobiliadas pelas folhas de assets ---- */
function salaTrabalho(o, lit, g, b, sala) {
  const w = sala.x1 - sala.x0, d = sala.z1 - sala.z0;
  // 09 paredes e pisos + 08 tapete
  o.chao(sala.cx, .012, sala.cz, w, d, sala.tipo === 'ceo' ? '#c8a878' : '#ddd6c6');
  tapete(o, sala.cx, sala.cz, Math.min(w - 2.4, 11), Math.min(d - 2.2, 8.5), sala.tipo === 'jogos' ? K.carpete2 : K.carpete);
  planta(o, sala.x0 + 1, sala.z0 + 1, 1.45); planta(o, sala.x1 - 1, sala.z1 - 1, 1.3);
  placa(g, sala.nome, `(${sala.tam})`, sala.cx, 3.62, sala.cz, 0, 5.2);
  const eq = EQUIPES_SALA[sala.zona] ?? [];
  eq.forEach((nome, i) => placa(g, nome, null, sala.cx + (i - (eq.length - 1) / 2) * 4.6, 2.78, sala.z0 + .32, 0, 4.2));

  if (sala.tipo === 'jogos') {
    sinuca(o, lit, sala.cx - 1.2, sala.cz - 2.6, 0);
    pebolim(o, sala.cx + .6, sala.cz + 2.9, 0);
    g.add(fliperama(o, lit, sala.x0 + 1.1, sala.cz + 2.2, Math.PI / 2));
    vending(o, lit, sala.x1 - 1, sala.z0 + 1.1, Math.PI);
    sofa(o, sala.cx + 4.6, sala.cz - 3.4, Math.PI, 3.2, K.grafite);
    luminariaChao(o, lit, sala.x1 - 1.1, sala.cz + 3.6);
    arte(o, sala.cx, 1.7, sala.z0 + .3, 2.2, 1.4, 0, 2);
    for (const [x, z, r] of [[sala.cx - 1.2, sala.cz - 4.6, 0], [sala.cx - 1.2, sala.cz - .6, Math.PI], [sala.cx + .6, sala.cz + 1.6, 0], [sala.cx + .6, sala.cz + 4.2, Math.PI], [sala.cx + 4.6, sala.cz - 3.3, Math.PI]])
      posto(b, 'principal', 'jogo', x, z, r, viaSala(sala, x, z));
    return;
  }
  if (sala.tipo === 'reuniao') {
    o.cx(sala.cx, .72, sala.cz, 7.6, .07, 2.3, K.madeira3);
    o.cx(sala.cx, 0, sala.cz, 4.6, .72, .7, K.metal);
    for (const dx of [-3, -1.5, 0, 1.5, 3]) for (const s of [-1, 1]) {
      const z = sala.cz + s * 1.85;
      cadeira(o, sala.cx + dx, z, s < 0 ? 0 : Math.PI, s < 0 ? '#1c2c47' : '#2f63c4');
      posto(b, 'reuniao', 'reuniao', sala.cx + dx, z, s < 0 ? 0 : Math.PI, viaSala(sala, sala.cx + dx, z));
      o.cx(sala.cx + dx, .76, sala.cz + s * .62, .36, .02, .26, K.grafite);
      cil(o, sala.cx + dx + .42, .76, sala.cz + s * .62, .04, .1, K.branco);
    }
    // tela de apresentação na parede do fundo + relógio
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.2), new THREE.MeshBasicMaterial({ map: telaFuncao('coordenacao') }));
    scr.position.set(sala.cx, 2.1, sala.z0 + .34); g.add(scr);
    o.cx(sala.cx, 1.0, sala.z0 + .3, 4.8, 2.4, .06, K.preto);
    pendente(o, lit, sala.cx - 2.2, sala.cz, 2.8); pendente(o, lit, sala.cx + 2.2, sala.cz, 2.8);
    estante(o, sala.x1 - .55, sala.cz, -Math.PI / 2, 4.4, 2.0);
    return;
  }
  if (sala.tipo === 'ceo') {
    cadeira(o, sala.cx, sala.cz - 2.2, 0, K.preto);
    mesa(o, lit, g, sala.cx, sala.cz - 2.2, 0, 'diretoria', 3.4, K.madeira2);
    posto(b, 'diretoria', 'mesa', sala.cx, sala.cz - 2.2, 0, viaSala(sala, sala.cx, sala.cz - 2.2), { socio: true });
    for (const dx of [-1.3, 1.3]) cadeira(o, sala.cx + dx, sala.cz + .2, Math.PI, '#1c2c47');
    sofa(o, sala.cx, sala.cz + 4.1, Math.PI, 4.4, K.grafite);
    cil(o, sala.cx, 0, sala.cz + 2.6, .95, .4, K.madeira); cil(o, sala.cx, .4, sala.cz + 2.6, .34, .05, '#e9e4da');
    for (const dx of [-1.2, 1.2]) posto(b, 'diretoria', 'sofa', sala.cx + dx, sala.cz + 4.0, Math.PI, viaSala(sala, sala.cx + dx, sala.cz + 4.0));
    estante(o, sala.cx - 3.6, sala.z0 + .55, 0, 4.6, 2.2);
    arte(o, sala.cx + 3.8, 1.75, sala.z0 + .32, 2.3, 1.5, 0, b);
    anelLuz(o, lit, sala.cx, sala.cz + .8, 1.15);
    luminariaChao(o, lit, sala.x0 + 1.2, sala.cz + 4.4);
    return;
  }
  // sala de trabalho: duas ilhas de mesas frente a frente (catálogo)
  const cols = Math.max(3, Math.min(5, Math.floor((w - 3) / 2.9)));
  const xs = Array.from({ length: cols }, (_, i) => sala.cx + (i - (cols - 1) / 2) * 2.9);
  for (const [mz, r] of [[sala.cz - 1.55, 0], [sala.cz + 1.55, Math.PI]]) {
    for (const x of xs) {
      cadeira(o, x, mz, r, r ? '#2f63c4' : '#1c2c47');
      mesa(o, lit, g, x, mz, r, sala.zona);
      posto(b, sala.zona, 'mesa', x, mz, r, viaSala(sala, x, mz));
    }
    pendente(o, lit, sala.cx, mz + (r ? -0.85 : 0.85), Math.min(7.5, cols * 2.4));
  }
  estante(o, sala.cx, sala.z0 + .55, 0, Math.min(5, w - 4), 1.95);
  arte(o, sala.x0 + .32, 1.75, sala.cz, 1.7, 1.15, Math.PI / 2, b + sala.cx);
  arte(o, sala.x1 - .32, 1.75, sala.cz - 2, 1.5, 1.05, -Math.PI / 2, b + sala.cz);
  if (sala.nome === 'Sala de TI') for (let i = 0; i < 3; i++) servidor(o, lit, sala.x1 - 1.1, sala.z0 + 1.6 + i * 1.7, -Math.PI / 2);
  if (sala.nome === 'Sala de Design') {
    // mesa de desenho / prancheta inclinada
    o.cx(sala.x0 + 1.4, .78, sala.cz + 2.6, 1.7, .05, 1.1, K.branco, .4);
    o.cx(sala.x0 + 1.4, 0, sala.cz + 2.6, .08, .78, .08, K.metal);
  }
}
/* ---- 06 banheiros e utilidades ---- */
function banheiro(o, lit, g, b, ban) {
  const { l, cx, cz } = ban;
  o.chao(cx, .014, cz, ban.x1 - ban.x0, ban.z1 - ban.z0, '#b9c8d4');
  o.chao(cx, .017, cz, ban.x1 - ban.x0 - .8, ban.z1 - ban.z0 - .8, '#dbe7f2');
  placa(g, 'Banheiros (M/F)', '(4 x 5 m)', cx, 3.62, cz, 0, 4.6);
  // cabines com divisória sólida e porta, vasos
  for (let i = 0; i < 3; i++) {
    const x = cx - 2.3 + i * 2.3, z = ban.z0 + 1.35;
    o.cx(x - 1.08, 0, z, .06, 2.25, 2.1, K.branco); o.cx(x + 1.08, 0, z, .06, 2.25, 2.1, K.branco);
    o.cx(x, 0, z + 1.02, 1.9, 1.95, .06, '#1c2c47'); bola(o, x + .78, 1.02, z + 1.1, .05, '#c9a678');
    o.cx(x, .42, z - .55, .52, .5, .68, K.branco); cil(o, x, .42, z - .18, .24, .14, K.branco);
    o.cx(x, .72, z - .82, .56, .55, .18, K.branco); cil(o, x + .34, .95, z - .6, .07, .22, '#dbeafe');
  }
  // mictórios, pias com espelho sólido claro, dispenser, lixeiras
  for (const dz of [-1.6, .2]) {
    o.cx(ban.x0 + .42, .55, cz + dz, .42, .75, .55, K.branco);
    cil(o, ban.x0 + .42, .5, cz + dz, .2, .12, '#dbeafe');
  }
  o.cx(cx, .84, ban.z1 - .75, 5.6, .09, .75, K.branco);
  o.cx(cx, 0, ban.z1 - .75, 5.4, .84, .6, '#8fa3b5');
  for (const dx of [-1.9, 0, 1.9]) {
    cil(o, cx + dx, .93, ban.z1 - .75, .32, .13, '#dbeafe');
    o.tubo(cx + dx, .93, ban.z1 - 1.02, .025, .3, K.aco);
    lit.cx(cx + dx, 1.45, ban.z1 - .28, 1.15, 1.25, .04, '#cfe6f7');
    o.cx(cx + dx, 2.72, ban.z1 - .28, 1.25, .07, .06, K.cap);
  }
  o.cx(ban.x1 - .45, 1.25, cz + 2.2, .3, .5, .18, K.branco); // dispenser
  for (const dx of [-2.6, 2.6]) cil(o, cx + dx, 0, ban.z1 - 1.7, .19, .5, K.metal);
  planta(o, cx + 3.1, ban.z1 - 1.4, 1.0);
  lit.cx(cx, 3.08, cz, 4.6, .05, .2, '#fff1da');
  // pictogramas M/F ao lado da porta (sinalização)
  placa(g, l < 0 ? '♀  ♂' : '♂  ♀', null, ban.porta[0] + (l < 0 ? .35 : -.35), 2.75, ban.porta[1] + 1.6, l < 0 ? Math.PI / 2 : -Math.PI / 2, 1.5, '#1c2c47');
  posto(b, 'principal', 'banheiro', ban.porta[0] + (l < 0 ? -1.7 : 1.7), ban.porta[1], l < 0 ? Math.PI / 2 : -Math.PI / 2, [[0, 9.5], [l * 11, 9.5], [l * 11, ban.porta[1]], [ban.porta[0], ban.porta[1]], [ban.porta[0] + (l < 0 ? -1.7 : 1.7), ban.porta[1]]]);
}

/* ---- centro da planta: painel ao fundo, recepção curva, lounge, café ---- */
function lobby(o, lit, g, b, logo, nome, nomeClaro) {
  // 09 piso: porcelanato claro quadriculado do quarteirão inteiro
  const pisoTex = tela(256, 256, (c) => {
    c.fillStyle = '#e9e3d3'; c.fillRect(0, 0, 256, 256);
    c.strokeStyle = '#cfc6b2'; c.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, 256); c.stroke(); c.beginPath(); c.moveTo(0, i * 64); c.lineTo(256, i * 64); c.stroke(); }
    c.fillStyle = '#e2dac8'; c.fillRect(64, 64, 64, 64); c.fillRect(192, 192, 64, 64);
  });
  pisoTex.wrapS = pisoTex.wrapT = THREE.RepeatWrapping; pisoTex.repeat.set(21, 13.125);
  const piso = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshLambertMaterial({ map: pisoTex }));
  piso.rotation.x = -Math.PI / 2; piso.position.y = .008; piso.receiveShadow = true; g.add(piso);
  o.chao(0, .012, 19.5, 4.2, 13.5, '#3a4149'); // tapete/corredor da entrada
  o.chao(0, .015, 19.5, 3.4, 12.7, '#4a5563');

  // painel grande ao fundo norte, entre TI e Marketing (logo + faturamento)
  o.cx(0, 0, -25.95, 24.5, 5.0, .5, K.cap);
  lit.cx(0, 4.92, -25.66, 24.5, .09, .06, K.azul);
  const cv = document.createElement('canvas'); cv.width = 1536; cv.height = 512;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const telao = { b, ctx: cv.getContext('2d'), tex, logoImg: new Image(), textoImg: new Image() }; teloes.push(telao);
  telao.logoImg.onload = telao.textoImg.onload = () => desenharTelao(telao, telao.dados ?? null);
  telao.logoImg.src = 'img/icon.png'; telao.textoImg.src = 'img/wordmark.png'; desenharTelao(telao, null);
  const tm = new THREE.Mesh(new THREE.PlaneGeometry(23.6, 4.55), new THREE.MeshBasicMaterial({ map: tex }));
  tm.position.set(0, 2.55, -25.66); g.add(tm);

  // recepção curva branca/azul com logo original, no centro (catálogo)
  o.cx(0, 0, -10.6, 13.5, 2.75, .3, '#10294d');
  lit.cx(0, 2.78, -10.42, 13.5, .07, .06, K.azulClaro);
  lit.cx(0, .06, -10.42, 13.5, .07, .06, K.azulClaro);
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), new THREE.MeshBasicMaterial({ map: logo, transparent: true }));
  q.position.set(-4.7, 1.45, -10.42); g.add(q);
  const qn = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 8.6 * 381 / 1885), new THREE.MeshBasicMaterial({ map: nomeClaro, transparent: true }));
  qn.position.set(1.5, 1.45, -10.42); g.add(qn);
  placa(g, 'Recepção', null, 0, 3.08, -10.4, 0, 3.4);
  for (let i = -4; i <= 4; i++) {
    const a = i * .21, x = Math.sin(a) * 5.6, z = -6.4 + (1 - Math.cos(a)) * 2.4;
    o.cx(x, 0, z, 1.55, 1.12, .7, K.branco, -a);
    o.cx(x, 1.12, z, 1.62, .06, .78, K.cap, -a);
    lit.cx(Math.sin(a) * 5.98, .16, -6.4 + (1 - Math.cos(a)) * 2.4 + .34, 1.45, .07, .05, K.azul, -a);
  }
  for (const dx of [-2.2, 2.2]) {
    cadeira(o, dx, -8.1, 0, K.grafite);
    o.cx(dx, 1.18, -7.15, .78, .46, .04, K.preto);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(.72, .4), new THREE.MeshBasicMaterial({ map: telaFuncao('atendimento') }));
    scr.position.set(dx, 1.41, -7.18); scr.rotation.y = Math.PI; g.add(scr);
    posto(b, 'principal', 'balcao', dx, -8.1, 0, viaLobby(dx, -8.1));
  }
  for (const l of [-1, 1]) { planta(o, l * 7.6, -9.4, 1.9); planta(o, l * 7.6, -4.6, 1.6); planta(o, l * 11.5, -11.5, 1.7); }

  // lounge central sobre tapete cinza (catálogo: sofás pretos + mesa redonda)
  tapete(o, 0, 3.4, 13.5, 8.6, K.carpete2);
  sofa(o, 0, 6.6, Math.PI, 5.6, K.grafite);
  sofa(o, -5.2, 3.2, Math.PI / 2, 3.6, K.grafite);
  sofa(o, 5.2, 3.2, -Math.PI / 2, 3.6, K.grafite);
  sofa(o, 0, .1, 0, 3.6, '#39434f');
  cil(o, 0, 0, 3.3, 1.05, .42, K.madeira); cil(o, 0, .42, 3.3, .38, .06, '#e9e4da');
  cil(o, -.4, .48, 3.1, .05, .11, K.branco); o.cx(.42, .48, 3.55, .3, .03, .22, K.azul, .4);
  for (const dx of [-1.7, 0, 1.7]) posto(b, 'principal', 'sofa', dx, 6.5, Math.PI, viaLobby(dx, 6.5));
  for (const l of [-1, 1]) for (const dz of [-.9, .9])
    posto(b, 'principal', 'sofa', l * 5.1, 3.2 + dz, l < 0 ? Math.PI / 2 : -Math.PI / 2, viaLobby(l * 5.1, 3.2 + dz));
  for (const l of [-1, 1]) { planta(o, l * 7.4, 7.6, 1.75); luminariaChao(o, lit, l * 7.2, -.6); }
  pendente(o, lit, 0, 3.4, 5.2);

  // café: mesinhas redondas, cadeiras, pendentes, bebedouro, limpeza
  for (const l of [-1, 1]) for (const z of [10.6, 12.2]) {
    cil(o, l * 8.6, .72, z, .62, .05, K.madeira2); o.tubo(l * 8.6, 0, z, .05, .72, K.metal);
    o.tubo(l * 8.6, 3.35, z, .01, .8, K.grafite);
    o.add(unit.cone, l * 8.6, 3.22, z, .62, .34, .62, K.cap); bola(lit, l * 8.6, 3.08, z, .1, K.quente);
    cil(o, l * 8.6 - .25, .77, z + .15, .045, .11, K.branco);
    for (const d of [-1, 1]) {
      const x = l * 8.6 + d * 1.05;
      cadeira(o, x, z, -d * Math.PI / 2, '#8a5a36');
      posto(b, 'principal', 'cafe', x, z, -d * Math.PI / 2, viaLobby(x, z));
    }
  }
  for (const l of [-1, 1]) {
    const x = l * 12.6;
    o.cx(x, 0, 9.6, .5, 1.0, .5, K.branco); cil(o, x, 1.0, 9.6, .2, .46, '#bfe0ff');
    placa(g, 'Bebedouro', null, x, 2.1, 9.6, 0, 2.0);
    posto(b, 'principal', 'bebedouro', x - l * .9, 9.6, l < 0 ? -Math.PI / 2 : Math.PI / 2, viaLobby(x - l * .9, 9.6));
  }
  o.cx(-11.8, .16, 12.4, .68, .66, .95, '#f5c542'); cil(o, -11.8, .82, 12.2, .2, .24, K.tecido);
  o.tubo(-11.5, .3, 12.8, .022, 1.25, K.aco);
  placa(g, 'Limpeza', null, -11.8, 2.0, 12.4, 0, 1.9);
  posto(b, 'principal', 'limpeza', -11.0, 12.4, -Math.PI / 2, viaLobby(-11.0, 12.4));
  vending(o, lit, 12.4, 12.6, Math.PI);
  // jardim vertical + quadros nos corredores (08/03)
  for (const l of [-1, 1]) {
    o.cx(l * 13.6, .7, -11.8, .18, 2.2, 3.4, '#2c3138');
    for (let i = 0; i < 12; i++) o.add(ICO_LEVE, l * 13.45, 1.0 + (i % 4) * .5, -13.1 + Math.floor(i / 4) * 1.25, .34, .4, .5, i % 2 ? K.planta : K.planta2, i);
    arte(o, l * 25.9, 1.75, -11, 1.8, 1.25, l < 0 ? Math.PI / 2 : -Math.PI / 2, l);
  }
  for (const z of [-11.5, 10.8]) pendente(o, lit, 0, z, 4.2);
}

/* ---- perímetro: parede branca alta sólida, faixa escura de janela
   (painel sólido, sem vidro), cap navy, entrada dupla sul com logo ---- */
function perimetro(o, lit, fo, foF, g, logo, nome) {
  const HX = W / 2, HZ = D / 2, HP = 4.8;
  // norte e laterais (fixas)
  parede(o, -HX, -HZ, HX, -HZ, null, HP, .45);
  parede(o, -HX, -HZ, -HX, HZ, null, HP, .45);
  parede(o, HX, -HZ, HX, HZ, null, HP, .45);
  // sul em duas partes + entrada central (some ao aproximar: foF)
  parede(foF, -HX, HZ, -2.1, HZ, null, HP, .45);
  parede(foF, 2.1, HZ, HX, HZ, null, HP, .45);
  parede(foF, -2.1, HZ, 2.1, HZ, [0, HZ], HP, .45);
  // faixa de janela escura sólida com esquadria, por fora
  const janela = (alvo, x, z, larg, r) => {
    alvo.cx(x, 2.0, z, larg, 1.5, .07, '#16283f', r);
    alvo.cx(x, 3.52, z, larg + .12, .09, .1, K.cap, r);
    alvo.cx(x, 1.94, z, larg + .12, .09, .1, K.cap, r);
    for (let i = 1; i < 4; i++) {
      const [mx, mz] = pt(x, z, r, -larg / 2 + i * larg / 4, 0);
      alvo.cx(mx, 2.0, mz, .07, 1.5, .09, K.cap, r);
    }
    lit.cx(x, 3.62, z, larg, .045, .05, '#7dd3fc', r);
  };
  for (let x = -HX + 4.2; x < HX - 2; x += 7) janela(o, x, -HZ - .27, 5.2, 0);
  for (const s of [-1, 1]) for (let z = -HZ + 4.2; z < HZ - 2; z += 7) janela(o, s * (HX + .27), z, 5.2, Math.PI / 2);
  for (let x = -HX + 4.2; x < HX - 2; x += 7) { if (Math.abs(x) < 5) continue; janela(foF, x, HZ + .27, 5.2, 0); }
  // portal da entrada: moldura navy, neon azul, logo original, SAÍDA
  foF.cx(0, 4.05, HZ + .1, 7.6, .75, .6, K.cap);
  lit.cx(-2.35, 0, HZ + .42, .1, 4.05, .07, K.azulClaro);
  lit.cx(2.35, 0, HZ + .42, .1, 4.05, .07, K.azulClaro);
  lit.cx(0, 4.0, HZ + .42, 4.8, .1, .07, K.azulClaro);
  // placa grande da entrada: logo oficial legível de longe, fundo branco
  foF.cx(0, 3.45, HZ + .34, 11.8, 2.05, .1, K.cap);
  foF.cx(0, 3.55, HZ + .38, 11.4, 1.85, .1, '#ffffff');
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.55), new THREE.MeshBasicMaterial({ map: logo, transparent: true }));
  p1.position.set(-4.35, 4.48, HZ + .46);
  const p2 = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.6 * 362 / 1869), new THREE.MeshBasicMaterial({ map: nome, transparent: true }));
  p2.position.set(.75, 4.48, HZ + .46);
  g.add(p1, p2);
  placa(g, 'SAÍDA', null, 0, 3.15, HZ - .5, Math.PI, 1.7, '#13794a');
  placa(g, '♿', null, 3.4, 1.7, HZ - .42, Math.PI, .8, '#0057FF');
  // calçada do quarteirão, caminho, canteiros com plantas, bancos, postes
  fo.cx(0, -.18, HZ + 2.6, W + 3, .3, 5.2, '#cfd3d8');
  fo.cx(0, -.04, HZ + 2.6, 4.6, .22, 5.2, '#ddd8cd');
  for (const s of [-1, 1]) {
    fo.cx(s * 16, -.02, HZ + 2.6, 20, .34, 3.6, '#e6e1d8');
    for (let i = 0; i < 7; i++) planta(fo, s * (8.5 + i * 2.6), HZ + 2.6, 1.15 + (i % 3) * .22);
    fo.cx(s * 16, .32, HZ + 4.35, 2.4, .1, .6, K.madeira);
    fo.cx(s * 16, .62, HZ + 4.62, 2.4, .6, .08, K.madeira);
    for (const dx of [-9, 9]) {
      fo.tubo(s * 16 + dx, 0, HZ + 4.5, .055, 3.6, K.metal);
      bola(lit, s * 16 + dx, 3.78, HZ + 4.5, .16, K.quente);
    }
    planta(fo, s * 3.4, HZ + 1.5, 1.6);
  }
  return [p1, p2];
}

export function montarPredios(cena, ceu, meu = 0) {
  const mats = {
    dentro: pintado(.4),
    lit: new THREE.MeshBasicMaterial({ vertexColors: true }),
    fora: pintado(.02),
  };
  const andares = [[], []];
  const logo = new THREE.TextureLoader().load('img/icon.png');
  const nome = new THREE.TextureLoader().load('img/wordmark.png');
  const logoClaro = texturaBranca('img/icon.png');
  const nomeClaro = texturaBranca('img/wordmark.png');
  logo.colorSpace = nome.colorSpace = logoClaro.colorSpace = nomeClaro.colorSpace = THREE.SRGBColorSpace;
  logo.anisotropy = nome.anisotropy = logoClaro.anisotropy = nomeClaro.anisotropy = 8;
  for (const b of [meu]) {
    const g = new THREE.Group();
    g.position.set(CX[b], Y[0], 0);
    g.userData = { b, f: 0 };
    const o = new Obra(), lit = new Obra(), fo = new Obra(), foF = new Obra();
    o.cx(0, -.35, 0, W + .8, .35, D + .8, '#c9c4ba'); // laje do quarteirão inteiro
    for (const sala of SALAS) salaTrabalho(o, lit, g, b, sala);
    for (const ban of BANHEIROS) banheiro(o, lit, g, b, ban);
    divisorias(o);
    lobby(o, lit, g, b, logoClaro, nome, nomeClaro);
    const placaFrente = perimetro(o, lit, fo, foF, g, logo, nome);
    const matFrente = mats.fora.clone(); matFrente.transparent = true;
    const malhas = [o.malha(mats.dentro), fo.malha(mats.fora), lit.malha(mats.lit, false), foF.malha(matFrente, false)];
    malhas[3].renderOrder = 4;
    g.userData.frente = [matFrente];
    g.userData.malhasFrente = [malhas[3]];
    g.userData.placa = placaFrente;
    g.add(...malhas);
    cena.add(g);
    andares[b].push(g);
  }
  const ponte = new THREE.Group(); // sem telhado, sem ligação com o outro escritório
  return {
    andares, ponte, mats,
    frente: andares[meu]?.[0]?.userData.frente ?? [],
    placaFrente: andares[meu]?.[0]?.userData.placa ?? [],
    malhasFrente: andares[meu]?.[0]?.userData.malhasFrente ?? [],
    faturamento: atualizarFaturamento,
  };
}

// Sem elevador no andar único: classe mantida só p/ principal/gente não quebrarem.
export class Elevador {
  constructor(b) { this.b = b; this.f = 0; this.y = Y[0]; this.v = 0; this.alvo = null; this.porta = 0; this.fase = 'parado'; this.t = 0; this.gente = []; this.vis = [1]; this.abertura = [0]; }
  pedir(a) { const p = { a, de: 0, para: 0, fase: 'dentro', vaga: -1 }; this.gente.push(p); return p; }
  largar(p) { this.gente = this.gente.filter((q) => q !== p); }
  passo() { this.y = Y[0]; this.f = 0; }
  static vaga(n) { return [[-.75, .75, -.75, .75][n] ?? 0, [19, 19, 20.1, 20.1][n] ?? 19]; }
}

export const CENTRO_SALA = {};
for (const s of SALAS) {
  const dep = PLANTAS[0][0][s.zona][1].replace(/ (Pablo|Matheus)$/, '');
  CENTRO_SALA[dep] ??= { x: s.cx, z: s.cz, lado: s.lado };
  CENTRO_SALA[s.nome] = { x: s.cx, z: s.cz, lado: s.lado };
}
CENTRO_SALA['Marketing e Publicação'] = { x: 19.25, z: -19.7, lado: 1 };
CENTRO_SALA['Diretoria'] = CENTRO_SALA['CEO'];
CENTRO_SALA['Sala Financeira'] = { x: -34.1, z: 8.75, lado: -1 };
