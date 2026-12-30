import { THREE, Obra, pintado, unit, mix, tela } from './base.js';

export const CX = [-17, 17], Y = [0.2, 5.2, 9.2, 13.2, 17.2], TOPO = 21.2, W = 26, D = 18;
export const ALT = (f) => (f === 0 ? 5 : 4);
export const PONTE = { x0: -4, x1: 4, z0: -3.2, z1: 0 };

// Plantas de cada andar: fe/fd = frente esquerda/direita, te/td = fundo esquerda/direita.
export const ACENTO = ["#0A1628", "#0057FF"]; // cor de destaque: Pablo, Matheus
// Mesma planta nos dois prédios; muda só a sala do dono.
export const PLANTAS = ["Pablo", "Matheus"].map((dono) => [
    { fe: ["recepcao", "Atendimento"], fd: ["cafe", "Café"], te: ["espera", "Espera"], td: ["espera", "Apoio"] },
    { fe: ["aberto", "Prospecção"], fd: ["aberto", "Comercial"], te: ["reuniao", "Sala de vendas"], td: ["reuniao", "Sala de revisão"] },
    { fe: ["aberto", "Criação"], fd: ["aberto", "Financeiro"], te: ["equipe", "Suporte"], td: ["equipe", "Atendimento"] },
    { fe: ["copa", "Copa"], fd: ["descanso", "Descanso"], te: ["reuniao", "Sala de reunião"], td: ["reuniao", "Sala de treinamento"] },
    { fe: ["diretoria", `Diretoria ${dono}`], fd: ["aberto", "Coordenação"], te: ["reuniao", "Sala executiva"], td: ["espera", "Biblioteca"] },
  ]);

const K = { piso: '#b9a88f', carpete: '#8d95a1', laje: '#d9dde2', metal: '#3a4149', aco: '#a7b0b9', madeira: '#a87a4f', madeira2: '#6d4a30', branco: '#eef0f2', grafite: '#2a3038', azul: '#0057FF', tecido: '#5b6b82', planta: '#4f8a4c', vaso: '#d8d3ca', quente: '#ffcf8f' };

export const postos = []; // cadeira, sofá, balcão: onde alguém pode ficar
let nPosto = 0;

function planta(o, x, z, h = 1.2) { o.cil(x, 0, z, .2, .38, K.vaso); for (let i = 0; i < 5; i++) o.add(unit.ico, x + Math.sin(i * 2.4) * .16, .45 + h * .3 + i * h * .1, z + Math.cos(i * 2.4) * .16, .5, h * .5, .5, i % 2 ? K.planta : '#3f7441', i); }
function cadeira(o, x, z, r, cor = K.grafite) { const s = Math.sin(r), c = Math.cos(r); for (const l of [-1, 1]) { o.cx(x + c * l * .27 - s * .02, .62, z - s * l * .27 - c * .02, .05, .04, .3, K.metal, r); o.cx(x + c * l * .27 - s * .1, .45, z - s * l * .27 - c * .1, .04, .18, .04, K.metal, r); } o.cx(x - s * .29, .66, z - c * .29, .3, .2, .03, K.aco, r); o.cx(x, .42, z, .5, .09, .5, cor, r); o.cx(x - s * .25, .52, z - c * .25, .46, .55, .07, cor, r); o.tubo(x, .08, z, .035, .36, K.aco); o.cx(x, .04, z, .5, .05, .08, K.aco, r + .7); o.cx(x, .04, z, .5, .05, .08, K.aco, r - .7); }
function mesa(o, lit, x, z, r, larg = 1.6, tampo = K.madeira) {
  const s = Math.sin(r), c = Math.cos(r), p = (lx, lz) => [x + c * lx + s * lz, z - s * lx + c * lz];
  let [a, b] = p(0, .78); o.cx(a, .72, b, larg, .05, .72, tampo, r);
  for (const l of [-1, 1]) { [a, b] = p(l * (larg / 2 - .06), .78); o.cx(a, 0, b, .05, .72, .62, K.metal, r); }
  [a, b] = p(0, 1.0); o.cx(a, .77, b, .24, .02, .16, K.metal, r); o.cx(a, .78, b, .05, .2, .04, K.metal, r); o.cx(a, .93, b, .68, .4, .035, K.grafite, r);
  [a, b] = p(0, .978); lit.cx(a, .95, b, .63, .35, .01, '#9cc3ff', r);
  [a, b] = p(0, .968); lit.cx(a - 0, 1.2, b, .5, .03, .012, '#ffffff', r); lit.cx(a, 1.1, b, .4, .02, .012, '#3f7dff', r);
  [a, b] = p(0, .62); o.cx(a, .77, b, .42, .02, .14, K.branco, r); [a, b] = p(.34, .62); o.cx(a, .77, b, .07, .025, .1, K.branco, r);
  [a, b] = p(-.55, .8); o.cil(a, .77, b, .04, .1, K.branco); [a, b] = p(-.4, .62); o.cx(a, .77, b, .21, .018, .29, '#e9e4da', r + .18); [a, b] = p(-.41, .61); o.cx(a, .788, b, .15, .012, .21, nMesa % 2 ? '#0057FF' : '#5b6b82', r + .1);
  [a, b] = p(larg / 2 - .16, 1.0); o.cil(a, .77, b, .075, .02, K.metal); o.tubo(a, .78, b, .012, .4, K.metal); [a, b] = p(larg / 2 - .27, .95); o.cx(a, 1.17, b, .3, .025, .07, K.metal, r); lit.cx(a, 1.158, b, .26, .012, .05, '#ffdca8', r);
  [a, b] = p(0, 1.1); o.cx(a, .28, b, larg - .16, .42, .025, '#c3cad1', r); [a, b] = p(-(larg / 2 - .3), .8); o.cx(a, .04, b, .4, .56, .5, K.branco, r); [a, b] = p(-(larg / 2 - .3), .545); for (const y of [.2, .38]) o.cx(a, y, b, .16, .02, .02, K.metal, r);
  if (nMesa++ % 3 === 0) { [a, b] = p(-(larg / 2 - .16), 1.02); o.cil(a, .77, b, .055, .1, K.vaso); o.add(unit.ico, a, .95, b, .2, .22, .2, K.planta, 1); }
}
let nMesa = 0;
// quadro na parede: moldura, passe-partout e arte abstrata nas cores da marca
function arte(o, x, y, z, l, a, r, k = 0) { const s = Math.sin(r), c = Math.cos(r), q = (d) => [x + s * d, z + c * d]; let [i, j] = q(0); o.cx(i, y, j, l, a, .04, '#2b2320', r); [i, j] = q(.022); o.cx(i, y + .05, j, l - .1, a - .1, .01, '#f2efe8', r); const t = [['#0A1628', '#0057FF', '#c9a678'], ['#5b6b82', '#d9dde2', '#0057FF'], ['#c98b4f', '#0A1628', '#8fa3b5']][k % 3]; for (let n = 0; n < 3; n++) { [i, j] = q(.03 + n * .003); const u = (n - 1) * l * .2; o.cx(i + c * u, y + a * (.16 + n * .08), j - s * u, l * .24, a * (.62 - n * .14), .006, t[n], r); } }
function estante(o, x, z, r, l, alt = 2.1) { const s = Math.sin(r), c = Math.cos(r), cor = ['#0057FF', '#d9dde2', '#5b6b82', '#c98b4f', '#0A1628', '#e9e4da']; o.cx(x - s * .16, 0, z - c * .16, l, alt, .03, K.madeira2, r); for (const k of [-1, 1]) o.cx(x + c * k * l / 2, 0, z - s * k * l / 2, .04, alt, .36, K.madeira, r); for (let y = .06, n = 0; y < alt; y += .5, n++) { o.cx(x, y, z, l, .035, .36, K.madeira, r); if (y + .4 > alt) break; for (let u = -l / 2 + .12, k = n; u < l / 2 - .1; k++) { const w = .05 + (k * 7 % 5) * .014; if (k % 9 === 7) { o.cil(x + c * (u + .1), y + .035, z - s * (u + .1), .07, .12, K.vaso); o.add(unit.ico, x + c * (u + .1), y + .24, z - s * (u + .1), .22, .2, .22, K.planta, k); u += .28; } else { o.cx(x + c * u, y + .035, z - s * u, w, .24 + (k * 5 % 4) * .035, .22, cor[(k * 5 + n) % 6], r); u += w + .012; } } } }
function ripado(o, x, z, r, l, alt) { const s = Math.sin(r), c = Math.cos(r); o.cx(x, 0, z, l, alt, .05, K.madeira2, r); for (let u = -l / 2 + .06; u < l / 2; u += .16) o.cx(x + c * u + s * .04, 0, z - s * u + c * .04, .08, alt, .045, K.madeira, r); }
function pendente(o, lit, x, z, f, w = 1.7) { const y = ALT(f) - 1.25; for (const k of [-1, 1]) o.tubo(x + k * w * .4, y, z, .008, .95, K.metal); o.cx(x, y - .02, z, w, .07, .1, K.grafite); lit.cx(x, y - .035, z, w - .06, .015, .07, '#fff1da'); }
function lixeira(o, x, z) { o.cil(x, 0, z, .14, .36, K.metal); }
function sofa(o, x, z, r, larg, cor) { const s = Math.sin(r), c = Math.cos(r); o.cx(x, .1, z, larg, .32, .85, cor, r); o.cx(x - s * .36, .4, z - c * .36, larg, .42, .16, cor, r); for (const l of [-1, 1]) { o.cx(x + c * l * larg / 2, .1, z - s * l * larg / 2, .16, .5, .85, cor, r); for (const k of [-.3, .3]) o.cx(x + c * l * (larg / 2 - .06) + s * k, 0, z - s * l * (larg / 2 - .06) + c * k, .06, .1, .06, K.madeira2, r); }
  const n = Math.max(2, Math.round(larg / .9)), w = (larg - .2) / n; for (let k = 0; k < n; k++) { const u = (k - (n - 1) / 2) * w; o.cx(x + c * u + s * .05, .42, z - s * u + c * .05, w - .03, .1, .68, cor, r); o.add(unit.box, x + c * u - s * .24, .68, z - s * u - c * .24, w - .06, .36, .13, cor, r, -.16); }
  for (const l of [-1, 1]) { const u = l * (larg / 2 - .3); o.add(unit.box, x + c * u - s * .1, .67, z - s * u - c * .1, .36, .34, .12, l > 0 ? '#c9a678' : '#c5ccd6', r + l * .2, -.35, l * .12); } }

function posto(b, f, zona, tipo, x, z, r, via, extra = {}) { postos.push({ id: nPosto++, b, f, zona, tipo, x: CX[b] + x, z, r, via: via.map(([a, c]) => [CX[b] + a, c]), dep: PLANTAS[b][f][zona][1], livre: true, ...extra }); }

function zonaFrente(o, lit, b, f, s, tipo, zona) {
  const X = (v) => s * v, porta = [X(8), -1.5], cor = b ? '#2f63c4' : '#1c2c47';
  o.chao(X(8), .012, 4.4, 9.6, 8.8, tipo === 'cafe' || tipo === 'copa' ? '#c8b496' : tipo === 'recepcao' ? '#d8d6d0' : tipo === 'diretoria' ? '#8a6a4a' : K.carpete);
  if (tipo === 'aberto') {
    for (const z of [2.4, 6.2]) for (const x of [5.4, 10.6]) { cadeira(o, X(x), z, 0, cor); mesa(o, lit, X(x), z, 0); posto(b, f, zona, 'mesa', X(x), z, 0, [porta, [X(8), z - .7], [X(x), z - .7]]); }
    estante(o, X(12.68), 4.4, -s * Math.PI / 2, 2.6, 1.2); planta(o, X(12.5), 8.3, 1.6); planta(o, X(3.5), 8.3, 1.4); for (const z of [3.2, 7]) for (const x of [5.4, 10.6]) { pendente(o, lit, X(x), z, f); o.chao(X(x), .02, z - .3, 3.4, 2.7, b ? '#c5ccd6' : '#5b6b82'); lixeira(o, X(x) + 1.15, z + .1); }
    o.cx(X(8), 0, 4.7, .34, .95, 5.6, K.branco); for (let i = 0; i < 9; i++) o.add(unit.ico, X(8), 1.12, 2.2 + i * .62, .46, .5 + (i % 3) * .12, .52, i % 2 ? K.planta : '#3f7441', i); for (let i = 0; i < 4; i++) o.cx(X(8) + .175, .12, 2.7 + i * 1.36, .012, .7, 1.24, '#e2e6ea');
  } else if (tipo === 'diretoria') {
    cadeira(o, X(8), 3, 0, '#1b1f25'); mesa(o, lit, X(8), 3, 0, 2.5, b ? '#c9b18c' : '#2b2320'); posto(b, f, zona, 'mesa', X(8), 3, 0, [porta, [X(8), 2.2]], { socio: true });
    sofa(o, X(12.2), 5.4, -s * Math.PI / 2, 2, b ? '#3d5a86' : '#23272d'); o.cx(X(10.6), 0, 5.4, .7, .36, 1.1, b ? '#c9b18c' : '#3b2d24');
    for (const z of [4.8, 6]) posto(b, f, zona, 'sofa', X(12.05), z, -s * Math.PI / 2, [porta, [X(6), 1], [X(6), 6.9], [X(11.2), 6.9], [X(11.35), z]]);
    o.cx(X(3.7), 0, 5.8, .35, 2.3, 3, b ? '#c9b18c' : '#2b2320'); for (let i = 0; i < 10; i++) o.cx(X(3.72), .5 + (i % 3) * .6, 4.7 + i * .24, .3, .34, .12, ['#0057FF', '#d9dde2', '#5b6b82', '#a87a4f'][i % 4]);
    planta(o, X(12.4), 8.3, 1.9); planta(o, X(4), 8.3, 1.6); o.chao(X(8), .02, 5, 5, 4, b ? '#c5ccd6' : '#4a4f57');
    pendente(o, lit, X(8), 3.7, f, 2.4); arte(o, X(3.92), 1.1, 1.6, 1.3, .95, s * Math.PI / 2, b); o.cx(X(10.6), .36, 5.2, .3, .04, .22, '#e9e4da', .3); o.cil(X(10.6), .36, 5.75, .07, .14, K.vaso); o.add(unit.ico, X(10.6), .62, 5.75, .28, .28, .28, K.planta); o.cx(X(3.7), 0, 1.6, .06, 2.7, 3.6, b ? '#c9b18c' : '#4a4038'); lixeira(o, X(9.7), 3.4);
    for (const x of [7.1, 8.9]) cadeira(o, X(x), 5, Math.PI, cor);
    if (b) o.bola(X(12.4), 1.1, 1.2, .26, '#3f7dff'), o.cil(X(12.4), 0, 1.2, .18, .85, K.madeira); else o.cx(X(12.4), 0, 1.2, .5, .9, 1.4, '#2b2320'), o.cx(X(12.4), .9, 1.2, .2, .5, .7, K.aco);
  } else if (tipo === 'recepcao') {
    o.cx(X(8), 0, 3.6, 4.2, 1.08, .7, K.branco); o.cx(X(8), 1.08, 3.55, 4.4, .06, .9, K.madeira); lit.cx(X(8), .1, 3.97, 4.1, .06, .02, K.quente);
    cadeira(o, X(8), 2.6, 0); mesa(o, lit, X(8), 2.4, 0, 1.4); posto(b, f, zona, 'mesa', X(8), 2.6, 0, [porta, [X(5.2), .6], [X(6.6), 1.8], [X(8), 1.8]]);
    o.cx(X(8), 0, .5, 5.4, 3.4, .14, '#1a2a44'); for (const l of [-1, 1]) ripado(o, X(8) + l * 1.95, .6, 0, 1.5, 3.4); lit.cx(X(8), 3.38, .62, 5.3, .05, .1, K.quente); for (const x of [6.9, 9.1]) pendente(o, lit, X(x), 3.6, f, 1.5); for (let i = 0; i < 13; i++) o.cx(X(8) - 2 + i * .333, .12, 3.97, .16, .9, .03, K.madeira); o.cil(X(9.7), 1.14, 3.55, .09, .2, K.vaso); o.add(unit.ico, X(9.7), 1.5, 3.55, .44, .46, .44, K.planta); o.cx(X(6.6), 1.14, 3.6, .3, .02, .21, K.branco, .2); o.cx(X(7.1), 1.14, 3.6, .1, .06, .16, K.grafite);
    o.chao(X(11), .02, 6.4, 3.6, 3.8, '#5b6b82'); o.cil(X(10.4), 0, 6.4, .42, .36, K.madeira); o.cx(X(10.4), .36, 6.3, .3, .03, .22, '#e9e4da', .4); o.cil(X(10.5), .36, 6.65, .05, .12, K.vaso);
    sofa(o, X(12.3), 6.4, -s * Math.PI / 2, 2.6, K.tecido); for (const z of [5.6, 6.4, 7.2]) posto(b, f, zona, 'sofa', X(12.1), z, -s * Math.PI / 2, [[X(1.6), -1.5], [X(1.6), 5.8], [X(11.3), 5.8], [X(11.4), z]]);
    planta(o, X(12.4), 4.2, 1.6); planta(o, X(3.6), 8.2, 1.7);
  } else if (tipo === 'cafe' || tipo === 'copa') {
    const g = tipo === 'cafe'; o.cx(X(12.2), 0, 3.6, .75, 1.02, 5.2, g ? K.madeira2 : K.branco); o.cx(X(12.15), 1.02, 3.6, .9, .05, 5.3, g ? '#e8dcc6' : K.madeira);
    o.cx(X(12.35), 1.07, 2.2, .45, .5, .7, K.grafite); lit.cx(X(12.1), 1.4, 2.2, .02, .06, .3, '#ff9f45'); o.cx(X(12.35), 1.07, 5, .5, .34, 1, '#dfe6ee'); for (let i = 0; i < 6; i++) o.cil(X(12.1), 1.07, 3.1 + i * .16, .045, .1, K.branco);
    for (let i = 0; i < 3; i++) { o.tubo(X(11.9), ALT(f) - 1.5, 2 + i * 1.6, .012, 1.3, K.grafite); lit.bola(X(11.9), ALT(f) - 1.55, 2 + i * 1.6, .16, K.quente); }
    for (const z of [2.4, 4.4]) posto(b, f, zona, 'balcao', X(11.35), z, s * Math.PI / 2, [porta, [X(8.4), 1], [X(10.8), z]]);
    for (const [x, z] of [[5.2, 2.6], [5.2, 6.6], [9.2, 6.9]]) { o.cil(X(x), .7, z, .5, .05, g ? K.madeira2 : K.madeira); o.tubo(X(x), 0, z, .05, .7, K.metal); o.cil(X(x), 0, z, .28, .03, K.metal);
      for (const l of [-1, 1]) { const cx = X(x) + l * .82; cadeira(o, cx, z, -l * Math.PI / 2, g ? '#8a5a36' : cor); posto(b, f, zona, 'cafe', cx, z, -l * Math.PI / 2, [porta, [X(7.4), 1], [X(7.4), z - .75], [cx, z - .75]]); } }
    for (const [x, z] of [[5.2, 2.6], [5.2, 6.6], [9.2, 6.9]]) { o.tubo(X(x), ALT(f) - 1.75, z, .01, 1.45, K.grafite); o.add(unit.cone, X(x), ALT(f) - 1.72, z, .5, .3, .5, g ? '#2b2320' : '#0057FF'); lit.bola(X(x), ALT(f) - 1.86, z, .09, K.quente); o.cil(X(x) + .16, .75, z - .1, .045, .09, K.branco); o.cil(X(x) - .12, .75, z + .14, .05, .1, K.vaso); o.add(unit.ico, X(x) - .12, .94, z + .14, .17, .2, .17, K.planta); }
    for (let i = 0; i < 9; i++) o.cx(X(11.81), .1, 1.2 + i * .6, .03, .85, .5, i % 2 ? K.madeira : K.madeira2); for (const z of [2.4, 4.4]) { o.cil(X(11.35), .66, z + .9, .19, .06, '#8a5a36'); o.tubo(X(11.35), 0, z + .9, .03, .66, K.metal); o.cil(X(11.35), 0, z + .9, .18, .03, K.metal); }
    planta(o, X(3.6), 8.3, 1.5); if (g) { for (let i = 0; i < 24; i++) o.cil(X(12.75), 1.94 + (i % 3) * .45, 1.7 + Math.floor(i / 3) * .52, .05, .16 + (i % 4) * .04, ['#e9e4da', '#c98b4f', '#0A1628', '#d9dde2'][i % 4]); for (let i = 0; i < 3; i++) o.cx(X(12.75), 1.9 + i * .45, 3.6, .3, .04, 4.4, K.madeira); }
  } else { // descanso
    o.chao(X(8), .02, 4.5, 6, 5.4, '#cfc6b6'); sofa(o, X(8), 2, 0, 2.6, K.tecido); sofa(o, X(8), 7.1, Math.PI, 2.6, b ? '#3d5a86' : '#4a5058'); o.cil(X(8), 0, 4.5, .75, .36, K.madeira);
    for (const x of [7.3, 8.7]) { posto(b, f, zona, 'sofa', X(x), 2.1, 0, [porta, [X(5.6), .8], [X(5.6), 3], [X(x), 3]]); posto(b, f, zona, 'sofa', X(x), 7, Math.PI, [porta, [X(5.6), .8], [X(5.6), 6], [X(x), 6]]); }
    o.cx(X(12.75), .9, 4.5, .08, 1.3, 2.3, K.grafite); lit.cx(X(12.7), .96, 4.5, .02, 1.18, 2.18, '#6fa8ff'); planta(o, X(12.3), 8.3, 1.8); planta(o, X(3.7), 8.2, 1.6); planta(o, X(12.3), 1, 1.4); estante(o, X(3.75), 4.6, s * Math.PI / 2, 3, 1.7); o.cil(X(8), .36, 4.5, .1, .12, K.vaso); o.add(unit.ico, X(8), .62, 4.5, .34, .32, .34, K.planta); o.cx(X(8.4), .36, 4.3, .3, .03, .22, '#e9e4da', .5); pendente(o, lit, X(8), 4.5, f, 2.2);
  }
}
function salaFundo(o, vid, lit, b, f, s, tipo, zona) {
  const X = (v) => s * v, porta = [X(8), -1.5], h = ALT(f) - .3;
  o.chao(X(8), .012, -6, 9.8, 5.9, tipo === 'reuniao' ? '#7f8894' : tipo === 'espera' ? '#c9bda8' : '#98a0aa');
  // divisória de vidro com porta aberta em x=8
  for (const [a, c] of [[3.1, 7.3], [8.7, 13]]) { vid.cx(X((a + c) / 2), 0, -3.2, c - a, 2.7, .03, '#dfeaf5'); o.cx(X((a + c) / 2), 2.7, -3.2, c - a, .06, .08, K.metal); o.cx(X(a), 0, -3.2, .07, 2.76, .08, K.metal); o.cx(X(c), 0, -3.2, .07, 2.76, .08, K.metal); }
  o.cx(X(3.05), 0, -6, .12, h, 5.8, '#e6e8ea'); arte(o, X(3.14), 1.2, -5.2, 1.3, 1, s * Math.PI / 2, f); arte(o, X(3.14), 1.2, -7.2, 1.3, 1, s * Math.PI / 2, f + 1 + b); o.cx(X(3.12), 0, -6, .05, .12, 5.8, '#8f969d');
  if (tipo === 'reuniao') {
    o.cx(X(8), .7, -6, 4.6, .06, 1.5, f === 4 ? '#3a2a20' : K.madeira); o.cx(X(8), 0, -6, 2.6, .7, .4, K.metal); o.cx(X(12.85), .8, -6, .08, 1.4, 2.6, K.grafite); lit.cx(X(12.79), .86, -6, .02, 1.28, 2.48, '#7fb0ff'); lit.cx(X(12.775), 1.7, -6.2, .02, .1, 1.6, '#ffffff'); lit.cx(X(12.775), 1.4, -6.5, .02, .07, 1, '#ffffff');
    o.chao(X(8), .02, -6, 6.6, 4.2, '#5b6b82'); for (const x of [6.9, 9.1]) pendente(o, lit, X(x), -6, f, 1.8); for (const x of [6.5, 8, 9.5]) for (const z of [-6.42, -5.58]) { o.cx(X(x), .76, z, .3, .018, .21, K.grafite); o.cx(X(x) + .3, .76, z, .06, .1, .06, K.vaso); } o.cx(X(8), .76, -6, .5, .05, .14, K.metal); o.cx(X(4.2), 0, -8.5, 1.5, .8, .42, K.madeira2); o.cil(X(4.2), .8, -8.5, .1, .24, K.vaso); o.add(unit.ico, X(4.2), 1.25, -8.5, .5, .5, .5, K.planta); planta(o, X(12.3), -8.4, 1.5);
    for (const x of [6.5, 8, 9.5]) { cadeira(o, X(x), -7.3, 0); cadeira(o, X(x), -4.7, Math.PI);
      posto(b, f, zona, 'reuniao', X(x), -7.3, 0, [porta, [X(8), -3.7], [X(11.2), -4], [X(11.2), -8], [X(x), -8]]); posto(b, f, zona, 'reuniao', X(x), -4.7, Math.PI, [porta, [X(8), -3.9], [X(x), -3.95]]); }
  } else if (tipo === 'equipe') {
    for (const [x, v] of [[4.9, 6.45], [8, 6.45], [11.1, 9.55]]) { cadeira(o, X(x), -7.6, 0); mesa(o, lit, X(x), -7.6, 0); posto(b, f, zona, 'mesa', X(x), -7.6, 0, [porta, [X(8), -3.8], [X(v), -4.8], [X(v), -8.3], [X(x), -8.3]]); }
    estante(o, X(12.7), -4.6, -s * Math.PI / 2, 1.9, 1.7); planta(o, X(3.8), -4, 1.3); for (const x of [4.9, 8, 11.1]) { pendente(o, lit, X(x), -6.8, f); o.chao(X(x), .02, -7.2, 2.6, 2.6, '#5b6b82'); lixeira(o, X(x) + 1.1, -7.2); }
  } else {
    sofa(o, X(5.2), -8, 0, 2.4, K.tecido); sofa(o, X(10.8), -8, 0, 2.4, '#8a6a4a'); o.cil(X(8), 0, -7.6, .45, .42, K.madeira); for (const x of [4.6, 5.8, 10.2, 11.4]) posto(b, f, zona, 'sofa', X(x), -7.9, 0, [porta, [X(8), -4], [X(x), -7]]);
    estante(o, X(12.72), -5.2, -s * Math.PI / 2, 2.8); planta(o, X(8), -8.5, 1.5); o.chao(X(8), .02, -7.3, 8.4, 2.6, '#5b6b82'); o.cx(X(8), .42, -7.55, .3, .03, .22, '#e9e4da', .3); o.cil(X(8.2), .42, -7.75, .05, .1, K.branco); for (const x of [5.2, 10.8]) pendente(o, lit, X(x), -7, f, 1.6);
  }
}

export function montarPredios(cena, ceu) {
  const mats = {
    dentro: pintado(.4), lit: new THREE.MeshBasicMaterial({ vertexColors: true }), fora: pintado(.02),
    vidro: new THREE.MeshLambertMaterial({ color: '#566a7a', transparent: true, opacity: .5, envMap: ceu.alvoCubo.texture, reflectivity: .75, combine: THREE.MixOperation, depthWrite: false }),
    divisoria: new THREE.MeshLambertMaterial({ color: '#cfe0ee', transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide }),
  };
  // vidro refletivo de verdade: o reflexo do céu entra filtrado, sem lavar a fachada
  // cada painel tem uma inclinação mínima, e o horizonte da cidade aparece no reflexo
  mats.vidro.userData.dia = { value: 1 };
  mats.vidro.onBeforeCompile = (s) => { s.uniforms.uDia = mats.vidro.userData.dia; s.fragmentShader = 'uniform float uDia; float hv(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*4137.7); }\n' + s.fragmentShader.replace('#include <envmap_fragment>', `
    vec3 gi=normalize(vWorldPosition-cameraPosition), gn=inverseTransformDirection(normal,viewMatrix); float lado=step(.5,abs(gn.x));
    vec2 pn=vec2(floor((lado>.5?vWorldPosition.z+9.:vWorldPosition.x+30.)/1.3+.01),floor((vWorldPosition.y-1.2)/2.)); float hp=hv(pn+lado*17.); gn=normalize(gn+vec3(hv(pn+3.)-.5,hv(pn+7.)-.5,hv(pn+11.)-.5)*.028);
    vec3 rf=reflect(gi,gn); vec3 ceuR=textureCube(envMap,vec3(flipEnvMap*rf.x,max(rf.y,.04),rf.z)).rgb; float az=atan(rf.z,rf.x)*7.+vWorldPosition.x*.012, bl=floor(az), fz=fract(az);
    float alto=.05+hv(vec2(bl,2.))*.34, bd=smoothstep(.0,.03,fz)*smoothstep(1.,.97,fz); float torre=(1.-smoothstep(alto-.006,alto+.006,rf.y))*mix(.75,1.,bd); vec3 predio=mix(vec3(.16,.24,.33),vec3(.3,.4,.5),hv(vec2(bl,5.)))*(.75+.35*step(.45,fract(rf.y*26.)))*(.35+.65*uDia);
    vec3 azul=ceuR*mix(vec3(.4,.56,.74),vec3(.62,.76,.9),clamp(rf.y*1.6,0.,1.)); vec3 esp=mix(azul,predio,torre*.72)*(.9+hp*.16); float fr=pow(1.-min(1.,abs(dot(gi,gn))),3.);
    outgoingLight=esp+specularStrength*0.; diffuseColor.a=clamp(diffuseColor.a*(.92+hp*.12)*(vWorldPosition.y<5.?.72:1.)+fr*.45,0.,.97);`); };
  const andares = [[], []], logo = new THREE.TextureLoader().load('img/icon.png'), nome = new THREE.TextureLoader().load('img/wordmark.png'), nomeEsc = nome;
  logo.colorSpace = nome.colorSpace = THREE.SRGBColorSpace;
  for (let b = 0; b < 2; b++) {
    for (let f = 0; f < 5; f++) {
      const g = new THREE.Group(); g.position.set(CX[b], Y[f], 0); g.userData = { b, f };
      const o = new Obra(), lit = new Obra(), vid = new Obra(), fo = new Obra(), gl = new Obra(), h = ALT(f), t = .3;
      // laje com vão do elevador
      for (const [x, z, w, d] of [[-7.3, 0, 11.4, D], [7.3, 0, 11.4, D], [0, 1.5, 3.2, 15]]) o.cx(x, -t, z, w, t, d, f ? K.laje : '#c9c4ba');
      o.chao(0, .01, 4.4, 6, 9, f ? '#a9a295' : '#dcd8cf'); o.chao(0, .011, -1.6, W - .4, 3, f ? '#a9a295' : '#dcd8cf'); o.chao(0, .01, -4.5, 6, 3, f ? '#a9a295' : '#dcd8cf');
      // luz de teto do andar de baixo
      if (f) for (const [x, z, w, d] of [[-7.3, 0, 11.4, D], [7.3, 0, 11.4, D], [0, 1.5, 3.2, 15]]) lit.cx(x, -t - .012, z, w, .01, d, "#9a9c9c");
      if (f) for (const x of [-10, -6, 6, 10]) for (const z of [-6, 2.6, 6.4]) lit.cx(x, -t - .03, z, 1.8, .03, .22, '#fff1da');
      const pl = PLANTAS[b][f];
      zonaFrente(o, lit, b, f, -1, pl.fe[0], 'fe'); zonaFrente(o, lit, b, f, 1, pl.fd[0], 'fd'); salaFundo(o, vid, lit, b, f, -1, pl.te[0], 'te'); salaFundo(o, vid, lit, b, f, 1, pl.td[0], 'td');
      // caixa do elevador
      for (const s of [-1, 1]) { o.cx(s * 1.66, -t, -7.5, .12, h, 3, '#59626d'); o.cx(s * 1.2, 0, -6, .85, h - t, .14, '#6b7580'); }
      o.cx(0, 2.35, -6, 1.6, h - t - 2.35, .14, '#6b7580'); for (const s of [-1, 1]) { o.cx(s * .83, 0, -5.91, .07, 2.42, .05, '#d5dae0'); o.cx(s * 1.56, 0, -5.92, .06, h - t, .03, '#4c555f'); } o.cx(0, 2.36, -5.91, 1.73, .07, .05, '#d5dae0'); o.cx(1.1, 1.02, -5.92, .13, .3, .02, '#20262d'); lit.cx(1.1, 1.18, -5.905, .05, .05, .01, '#8fbaff'); lit.cx(1.1, 1.09, -5.905, .05, .05, .01, '#8fbaff');
      { const n = new THREE.Mesh(new THREE.PlaneGeometry(.62, .31), new THREE.MeshBasicMaterial({ map: tela(128, 64, (c) => { c.fillStyle = '#0A1628'; c.fillRect(0, 0, 128, 64); c.fillStyle = '#ffffff'; c.font = '600 40px Segoe UI, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`${f + 1}º`, 64, 34); }) })); n.position.set(0, 2.62, -5.915); g.add(n); }
      if (f) { planta(o, -2.4, 7.9, 1.5); planta(o, 2.4, 7.9, 1.5); sofa(o, 0, 7.6, Math.PI, 2, '#8d95a1'); }
      // fachada: pilares, esquadrias finas, aletas
      for (const [x, z] of [[-13, -9], [13, -9], [-13, 9], [13, 9], [-3, 9], [3, 9], [-3, -9], [3, -9]]) fo.cx(x, -t, z, .42, h, .42, '#717b86');
      const ponteLado = b ? -1 : 1, aberto = (x, z) => (f === 0 && z > 8 && Math.abs(x) < 1.6) || (f === 4 && x * ponteLado > 12 && z > -3.1 && z < -.1);
      for (let i = 0; i <= 20; i++) for (const z of [-9, 9]) { const x = -13 + i * 1.3; if (!aberto(x, z)) fo.cx(x, 0, z, .1, h - t, .1, K.metal); if (f && i % 2 === 0) fo.cx(x, -t, z + Math.sign(z) * .3, .09, h, .42, K.aco); }
      for (let i = 0; i <= 14; i++) for (const x of [-13, 13]) { const z = -9 + i * 18 / 14; if (!aberto(x, z)) fo.cx(x, 0, z, .1, h - t, .1, K.metal); if (f && i % 2 === 0) fo.cx(x + Math.sign(x) * .3, -t, z, .42, h, .09, K.aco); }
      for (const z of [-9, 9]) { fo.cx(0, -t, z, W + .5, t, .5, '#c3cad1'); if (!(f === 0 && z > 0)) fo.cx(0, 2.75, z, W, .1, .1, K.metal); else for (const s of [-1, 1]) fo.cx(s * 7.3, 2.75, z, 11.4, .1, .1, K.metal); }
      for (const x of [-13, 13]) { fo.cx(x, -t, 0, .5, t, D + .5, '#c3cad1'); fo.cx(x, 2.75, 0, .1, .1, D, K.metal); }
      const pano = (x, z, w, d, y = 0, alt = h - t) => gl.cx(x, y, z, w, alt, d, '#ffffff');
      pano(0, -9, W, .02); if (f) pano(0, 9, W, .02); else { pano(-7.3, 9, 11.4, .02); pano(7.3, 9, 11.4, .02); pano(0, 9, 3.2, .02, 3, h - t - 3); }
      for (const x of [-13, 13]) if (f === 4 && x * ponteLado > 0) { pano(x, -6.1, .02, 5.8); pano(x, 4.5, .02, 9); } else pano(x, 0, .02, D);
      if (f === 0) { // entrada: marquise e logo oficial, só aqui
        fo.cx(0, 3.25, 10.4, 7.2, .22, 3.2, ACENTO[b]); for (const s of [-1, 1]) fo.cx(s * 3.3, -.05, 11.7, .16, 3.3, .16, K.metal); lit.cx(0, 3.2, 10.4, 6.4, .04, 2.4, '#ffdca8');
        lit.cx(0, 3.47, 11.9, 5.6, 1.15, .1, '#f7f9fb');
        const p1 = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: logo, transparent: true })); p1.position.set(-2.05, 4.05, 11.97);
        const p2 = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 3.7 * .28), new THREE.MeshBasicMaterial({ map: nome, transparent: true })); p2.position.set(.55, 4.05, 11.97); g.add(p1, p2); g.userData.placa = [p1, p2];
        const sr = pl.fe[0] === 'recepcao' ? -1 : 1, q = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), p1.material); o.cx(sr * 8, 1.5, .6, 2.1, 1.75, .06, '#f7f9fb'); q.position.set(sr * 8, 2.37, .645); g.add(q);
        // embasamento de granito: o prédio encosta no chão
        for (const [x, z, w, d] of [[-7.55, 9.42, 11.9, .5], [7.55, 9.42, 11.9, .5], [0, -9.42, W + 1.3, .5], [-13.42, 0, .5, D + 1.3], [13.42, 0, .5, D + 1.3]]) { fo.cx(x, -.2, z, w, .52, d, '#8f969d'); fo.cx(x, .32, z, w + .04, .05, d + .04, '#c3cad1'); }
        for (const [k, l] of [[0, 1.5], [1, .9]]) fo.cx(0, -.2, 9.6 + l / 2, 3.6 + (1 - k) * 1.2, .12 + k * .06, l, '#a9a295'); for (const s of [-1, 1]) { o.cx(s * 2.6, .12, 10.2, .7, .55, .7, '#d8d3ca'); for (let i = 0; i < 4; i++) o.add(unit.ico, s * 2.6 + Math.sin(i * 2) * .12, .95 + i * .22, 10.2 + Math.cos(i * 2) * .12, .62 - i * .08, .5, .62 - i * .08, i % 2 ? K.planta : '#3f7441', i); }
        o.cx(0, .015, 7.6, 2.6, .012, 1.7, '#3a4149');
      }
      const m = [o.malha(mats.dentro), fo.malha(mats.fora), lit.malha(mats.lit, false), vid.malha(mats.divisoria, false), gl.malha(mats.vidro, false)]; m[3].renderOrder = 2; m[4].renderOrder = 3; m[4].castShadow = f > 0 && false;
      g.add(...m); cena.add(g); andares[b].push(g);
    }
    // cobertura: mesma forma, detalhe próprio de cada sócio
    const g = new THREE.Group(); g.position.set(CX[b], TOPO, 0); const o = new Obra(), lit = new Obra(), v = new Obra();
    o.cx(0, -.3, 0, W + .5, .35, D + .5, "#c3cad1"); lit.cx(0, -.312, 0, W, .01, D, "#9a9c9c"); for (const x of [-10, -6, 6, 10]) for (const z of [-6, 2.6, 6.4]) lit.cx(x, -.34, z, 1.8, .03, .22, '#fff1da');
    for (const z of [-9, 9]) v.cx(0, .05, z, W, 1.05, .03, '#fff'); for (const x of [-13, 13]) v.cx(x, .05, 0, .03, 1.05, D, '#fff');
    o.cx(0, .05, -7.2, 4, 2.7, 3.4, '#a7b0b9'); o.cx(8, .05, -6.6, 3.4, 1.3, 2, '#8d959e'); o.cx(-8, .05, -6.6, 3.4, 1.3, 2, '#8d959e');
    const cor = b ? '#c9a678' : '#2b3037', dk = b ? '#b98f60' : '#4a4038'; o.chao(0, .06, 3, 20, 9, dk);
    for (const x of [-4, 4]) for (const z of [0, 6]) o.cx(x, .05, z, .18, 2.7, .18, cor); for (let i = 0; i < 11; i++) o.cx(0, 2.75, i * .6, 8.6, .12, .12, cor);
    if (b) { for (const x of [-9, 9]) { o.cx(x, .05, 3, 3.2, .55, 6, '#d8d3ca'); for (let i = 0; i < 9; i++) o.add(unit.ico, x + Math.sin(i * 5) * 1.1, 1, .8 + i * .55, 1.3, 1.2, 1.3, i % 2 ? '#4f8a4c' : '#6aa35a', i); } sofa(o, 0, 1.6, 0, 3, '#3d5a86'); }
    else { sofa(o, -2, 1.4, 0, 2.4, '#23272d'); sofa(o, 2, 4.8, Math.PI, 2.4, '#23272d'); o.cx(9, .05, 3, 3, 1, 5, '#2b3037'); lit.cx(9, 1.05, 3, 2.4, .05, .3, '#ff9f45'); for (const z of [-1, 7.4]) for (const x of [-9, -7]) planta(o, x, z, 2); }
    g.add(o.malha(mats.fora), lit.malha(mats.lit, false), v.malha(mats.vidro, false)); g.children[2].renderOrder = 3; cena.add(g); andares[b].push(g);
  }
  // ponte de vidro do 5º andar
  const g = new THREE.Group(); g.position.y = Y[4]; const o = new Obra(), v = new Obra(), l = new Obra(), zc = (PONTE.z0 + PONTE.z1) / 2;
  o.cx(0, -.3, zc, 8, .3, 3.3, '#c3cad1'); o.chao(0, .012, zc, 8, 3, '#a9a295'); o.cx(0, 3, zc, 8, .16, 3.4, '#c3cad1'); l.cx(0, 2.95, zc, 7.6, .05, .16, '#fff1da');
  for (let i = 0; i <= 6; i++) for (const z of [PONTE.z0, PONTE.z1]) o.cx(-4 + i * 8 / 6, 0, z, .07, 3, .07, K.metal); for (const z of [PONTE.z0, PONTE.z1]) { v.cx(0, 0, z, 8, 3, .02, '#fff'); o.cx(0, 1.02, z, 8, .05, .06, K.aco); }
  g.add(o.malha(mats.dentro), l.malha(mats.lit, false), v.malha(mats.vidro, false)); g.children[2].renderOrder = 3; cena.add(g);
  return { andares, ponte: g, mats };
}

// Elevador de verdade: chamada, espera, portas, embarque, viagem e desembarque.
export class Elevador {
  constructor(b, cena, mats) {
    this.b = b; this.f = 0; this.y = Y[0]; this.v = 0; this.alvo = null; this.porta = 0; this.fase = 'parado'; this.t = 0; this.gente = [];
    const o = new Obra(), l = new Obra(); o.cx(0, -.08, -7.5, 3, .1, 2.7, '#6b7580'); for (const s of [-1, 1]) o.cx(s * 1.46, 0, -7.5, .06, 2.5, 2.7, '#a7b0b9'); o.cx(0, 0, -8.82, 3, 2.5, .06, '#c3cad1'); o.cx(0, 2.5, -7.5, 3, .06, 2.7, '#a7b0b9'); l.cx(0, 2.46, -7.5, 2, .04, 1.4, '#fff1da'); o.cx(0, .95, -8.74, 2.6, .05, .05, '#3a4149');
    this.cab = new THREE.Group(); this.cab.add(o.malha(mats.dentro, false), l.malha(mats.lit, false)); cena.add(this.cab);
    this.folhas = new THREE.InstancedMesh(new THREE.BoxGeometry(.785, 2.35, .05), new THREE.MeshLambertMaterial({ color: '#b4bcc5', emissive: '#4a5058' }), 10); this.folhas.frustumCulled = false; cena.add(this.folhas); this.vis = [1, 1, 1, 1, 1]; this.abertura = [0, 0, 0, 0, 0];
  }
  pedir(a, de, para) { const p = { a, de, para, fase: 'espera', vaga: -1 }; this.gente.push(p); return p; }
  largar(p) { this.gente = this.gente.filter((q) => q !== p); }
  passo(dt) {
    const g = this.gente; this.t += dt;
    if (this.fase === 'parado') {
      const aqui = g.some((p) => (p.fase === 'dentro' && p.para === this.f) || (p.fase === 'espera' && p.pronto && p.de === this.f));
      if (aqui) this.fase = 'abrindo';
      else { const d = g.filter((p) => p.fase === 'dentro').map((p) => p.para), e = g.filter((p) => p.fase === 'espera').map((p) => p.de), l = d.length ? d : e; if (l.length) { this.alvo = l.sort((x, y) => Math.abs(x - this.f) - Math.abs(y - this.f))[0]; if (this.alvo !== this.f) this.fase = 'indo'; } }
    } else if (this.fase === 'indo') {
      const y = Y[this.alvo], d = y - this.y, max = Math.min(4.6, Math.sqrt(2 * 2.2 * Math.abs(d)) + .05); this.v = Math.min(max, this.v + 2.6 * dt);
      if (Math.abs(d) <= this.v * dt + .004) { this.y = y; this.v = 0; this.f = this.alvo; this.fase = 'abrindo'; } else this.y += Math.sign(d) * this.v * dt;
    } else if (this.fase === 'abrindo') { this.porta = Math.min(1, this.porta + dt * 1.6); if (this.porta === 1) { this.fase = 'aberto'; this.t = 0; for (const p of g) if (p.fase === 'dentro' && p.para === this.f) p.fase = 'saindo'; } }
    else if (this.fase === 'aberto') {
      const saindo = g.some((p) => p.fase === 'saindo');
      if (!saindo) { const vagas = [0, 1, 2, 3].filter((n) => !g.some((p) => p.vaga === n)); for (const p of g) if (p.fase === 'espera' && p.pronto && p.de === this.f && vagas.length) { p.vaga = vagas.shift(); p.fase = 'entrando'; } }
      if (saindo || g.some((p) => p.fase === 'entrando')) this.t = 0; else if (this.t > .8) this.fase = 'fechando';
    } else if (this.fase === 'fechando') { this.porta = Math.max(0, this.porta - dt * 1.6); if (g.some((p) => p.fase === 'espera' && p.pronto && p.de === this.f) && g.filter((p) => p.vaga >= 0).length < 4) this.fase = 'abrindo'; else if (!this.porta) this.fase = 'parado'; }
    this.cab.position.set(CX[this.b], this.y, 0);
    for (let f = 0; f < 5; f++) { const a = f === this.f && this.fase !== 'indo' ? this.porta : 0; for (const s of [0, 1]) { m4.makeScale(this.vis[f], this.vis[f], this.vis[f]).setPosition(CX[this.b] + (s ? 1 : -1) * mix(.4, 1.14, a), Y[f] + 1.18, -6.09); this.folhas.setMatrixAt(f * 2 + s, m4); } }
    this.folhas.instanceMatrix.needsUpdate = true;
  }
  static vaga(n) { return [[-.75, .75, -.75, .75][n] ?? 0, [-7, -7, -8.1, -8.1][n] ?? -7.5]; }
}
const m4 = new THREE.Matrix4();
