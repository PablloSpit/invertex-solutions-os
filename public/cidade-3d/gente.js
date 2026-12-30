import { THREE, Obra, pintado, unit, lim, mix, rnd, entre, um } from './base.js';
import { CX, Y, postos, Elevador } from './predios.js';
import { QUADRAS } from './cidade.js';

/* ---------- corpo: peças pintadas, juntas de verdade, tudo instanciado ---------- */
function lofte(aneis, seg = 16, achata = 2.5) { // cada anel: [y, meiaLargura, meiaProfundidade, z]
  const p = [], i = []; for (const [y, a, b, z = 0] of aneis) for (let k = 0; k < seg; k++) { const t = k / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / achata; p.push(Math.sign(c) * Math.abs(c) ** e * a, y, Math.sign(s) * Math.abs(s) ** e * b + z); }
  for (let j = 0; j < aneis.length - 1; j++) for (let k = 0; k < seg; k++) { const a = j * seg + k, b = j * seg + (k + 1) % seg; i.push(a, a + seg, b, b, a + seg, b + seg); }
  for (const [j, inv] of [[0, 0], [aneis.length - 1, 1]]) { const c = p.length / 3; p.push(0, aneis[j][0], aneis[j][3] ?? 0); for (let k = 0; k < seg; k++) { const a = j * seg + k, b = j * seg + (k + 1) % seg; inv ? i.push(c, b, a) : i.push(c, a, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); return g;
}
const HR = .19; // raio da cabeça
function esculpir(g) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const b = lim(-y / HR, 0, 1), c = lim(y / HR, 0, 1); x *= .98 - b * b * .17; z *= 1.02 - b * b * .06 + (z > 0 ? 0 : c * .05); y *= 1.08 + b * .04; if (z > 0) z -= .012 * (1 - Math.abs(y) / HR > .5 ? 1 : 0); p.setXYZ(i, x, y, z); } g.computeVertexNormals(); return g; }
function naFace(az, y, fora = 1) { // ponto na pele: ângulo a partir da frente e altura
  const b = lim(-y / (HR * 1.15), 0, 1), r = Math.sqrt(Math.max(.02, 1 - (y / (HR * 1.16)) ** 2)) * HR; return [Math.sin(az) * r * (.98 - b * b * .17) * fora, y, Math.cos(az) * r * (1.02 - b * b * .06) * fora]; }
const TUFO = new THREE.IcosahedronGeometry(.5, 1), BR = '#ffffff';
function pecas() {
  const P = {}, obra = (fn, cam) => { const o = new Obra(); o.camada = cam ?? 0; fn(o); return o.geo(); };
  const cab = esculpir(new THREE.SphereGeometry(HR, 26, 20));
  P.cabeca = obra((o) => { o.add(cab, 0, 0, 0, 1, 1, 1, BR); for (const s of [-1, 1]) { o.add(unit.sph, s * .178, -.01, -.008, .05, .095, .068, '#f3e6e0', s * .3); o.add(unit.sph, s * .19, -.012, .006, .026, .055, .038, '#e8b7a6', s * .3); o.add(unit.sph, s * .105, -.072, .145, .105, .075, .045, '#f6c1a8', s * .45); } o.add(unit.sph, 0, -.032, .19, .052, .062, .058, '#fdf3ef'); o.add(unit.sph, 0, -.004, .18, .03, .082, .034, BR); o.cil(0, -.3, -.01, .07, .17, '#f0e2db'); });
  P.rosto = obra((o) => { for (const s of [-1, 1]) { const [x, y, z] = naFace(s * .37, .03, .965);
      o.add(unit.sph, x, y, z, .082, .068, .036, '#ffffff', s * .3);
      o.add(unit.sph, x * .985, y - .002, z + .014, .044, .052, .022, '#4a2b18', s * .18);
      o.add(unit.sph, x * .985, y - .002, z + .023, .023, .03, .014, '#090605', s * .18);
      o.add(unit.sph, x * .985 + .009, y + .012, z + .031, .011, .011, .006, '#ffffff');
      o.add(unit.sph, x * .985 - .008, y - .012, z + .03, .006, .006, .004, '#ffffff');
      o.add(unit.box, x * 1.01, y + .043, z + .012, .082, .009, .012, '#241611', s * .34, 0, -s * .16);
      for (let k = 0; k < 3; k++) o.add(unit.box, x + s * (.026 + k * .012), y + .035 - k * .004, z + .014, .018, .005, .008, '#241611', s * .4, 0, s * (.55 + k * .18));
      o.add(unit.box, x * 1.02, y + .075, z + .008, .082, .017, .016, '#2a1c14', s * .36, 0, -s * .1);
      const [bx, , bz] = naFace(s * .72, -.062, .99); o.add(unit.sph, bx, -.062, bz, .062, .034, .018, '#e98f7d', s * .65); }
    const n = 10; for (let k = 0; k <= n; k++) { const a = (k / n - .5) * .86, y = -.098 + Math.abs(k / n - .5) ** 2 * .105, [x, , z] = naFace(a, y, 1.006);
      o.add(unit.sph, x, y, z, .027, .017, .014, '#9e403d');
      if (k > 0 && k < n) { const h = naFace(a, y + .009, 1.002); o.add(unit.box, h[0], y + .009, h[2], .024, .016, .012, '#fffdf8', a); } }
    o.add(unit.sph, 0, -.118, .166, .062, .018, .018, '#c65b55'); });
  // cabelos
  const capa = (o, esc, corte, tomb, cor = BR) => { const g = new THREE.SphereGeometry(HR, 22, 12, 0, Math.PI * 2, 0, corte); g.rotateX(tomb); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * .93, p.getY(i) * 1.13, p.getZ(i)); g.computeVertexNormals(); o.add(g, 0, .004, -.006, esc, esc, esc, cor); };
  P.cab0 = obra((o) => { capa(o, 1.08, 1.66, -.68); o.add(unit.sph, 0, .165, .045, .31, .13, .24, BR); for (let k = 0; k < 11; k++) { const x = (k - 5) * .031; o.add(TUFO, x, .19 - Math.abs(k - 5) * .006, .105 - Math.abs(x) * .32, .072, .062, .078, k % 2 ? '#d8d8d8' : BR, k * .35, .25); } for (const q of [-1, 1]) o.add(unit.sph, q * .155, .055, -.015, .075, .17, .15, '#e2e2e2'); });
  P.cabPablo = obra((o) => { capa(o, 1.06, 1.12, -.3); let q = 3; const r = () => (q = (q * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 62; k++) { const a = r() * 6.283, d = Math.sqrt(r()), x = Math.cos(a) * d * .128, z = Math.sin(a) * d * .145 - .005; const y = Math.sqrt(Math.max(.01, 1 - (x / .175) ** 2 - (z / .195) ** 2)) * .2 + .004; const e = .05 + r() * .026; o.add(TUFO, x, y, z, e, e * .9, e, r() > .4 ? BR : '#c4c4c4'); } for (let k = 0; k < 9; k++) { const x = (k - 4) * .029; o.add(TUFO, x, .148 + (k % 2) * .014, .128 - Math.abs(x) * .28, .05, .05, .05, k % 2 ? BR : '#d0d0d0'); } });
  P.cabMatheus = obra((o) => { capa(o, 1.06, 1.12, -.3); let q = 11; const r = () => (q = (q * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 46; k++) { const a = r() * 6.283, d = Math.sqrt(r()), x = Math.cos(a) * d * .125, z = Math.sin(a) * d * .135 - .012; const y = Math.sqrt(Math.max(.01, 1 - (x / .175) ** 2 - (z / .19) ** 2)) * .198; o.add(TUFO, x, y, z, .066, .042, .075, r() > .5 ? BR : '#cfcfcf', r()); } for (let k = 0; k < 7; k++) o.add(TUFO, (k - 3) * .032 + .006, .162, .115 - Math.abs(k - 3) * .009, .056, .05, .06, BR, 0, .4); });
  P.fade = obra((o) => capa(o, 1.03, 1.62, -.84));
  P.cab2 = obra((o) => { capa(o, 1.085, 1.7, -.68); o.add(unit.sph, .05, .17, .08, .24, .115, .18, BR, .2, 0, -.22); o.add(unit.sph, -.1, .145, .055, .15, .11, .2, '#dedede', 0, 0, .5); for (let k = 0; k < 9; k++) o.add(TUFO, -.11 + k * .028, .185 - k * .003, .12 - k * .006, .07, .058, .075, k % 2 ? '#cfcfcf' : BR, k * .4, .3, -.25); for (const q of [-1, 1]) o.add(unit.sph, q * .16, .045, -.02, .07, .18, .15, BR); });
  P.cab3 = obra((o) => { capa(o, 1.1, 1.7, -.7); o.add(unit.sph, 0, -.12, -.085, .37, .56, .22, BR); for (const s of [-1, 1]) { o.add(unit.sph, s * .165, -.08, .015, .09, .46, .15, BR); o.add(unit.sph, s * .145, -.28, .035, .075, .3, .12, '#dcdcdc', s * .12, 0, s * .08); } o.add(unit.sph, .065, .16, .1, .23, .1, .12, BR, .3, 0, -.35); o.add(unit.sph, -.075, .155, .095, .18, .085, .11, '#e4e4e4', -.25, 0, .3); for (let k = 0; k < 8; k++) o.add(TUFO, (k - 3.5) * .04, .195 - Math.abs(k - 3.5) * .008, .075, .075, .06, .08, k % 2 ? '#d2d2d2' : BR, k * .4); });
  P.cab4 = obra((o) => { capa(o, 1.09, 1.7, -.68); o.add(unit.sph, 0, .195, -.13, .18, .17, .18, BR); o.add(unit.sph, -.055, .17, .095, .24, .09, .12, BR, -.3, 0, .3); o.add(unit.sph, .085, .15, .07, .15, .08, .13, '#dedede', .25, 0, -.3); for (const q of [-1, 1]) o.add(unit.sph, q * .158, .035, -.01, .07, .19, .14, BR); });
  const pelo = (o, l) => { for (const [a, y, e] of l) for (const s of a ? [-1, 1] : [1]) { const [x, , z] = naFace(a * s, y, 1.012); o.add(TUFO, x, y, z, e, e * .8, e * .62, BR, a * s); } };
  P.barbaPablo = obra((o) => { const l = []; for (let k = 0; k <= 5; k++) l.push([.06 + k * .068, -.058 - k * k * .0009, .034 - k * .0016]); for (let k = 0; k < 5; k++) l.push([.42 + (k % 2) * .03, -.075 - k * .017, .03]); for (let a = 0; a <= 4; a++) for (let j = 0; j < 4; j++) l.push([a * .1, -.128 - j * .019, .046]); pelo(o, l); });
  P.barbaMatheus = obra((o) => { const l = []; for (let k = 0; k <= 5; k++) l.push([.05 + k * .072, -.057 - k * k * .0008, .031]); for (let a = 0; a <= 15; a++) { const az = a * .098, topo = az < .42 ? -.128 : mix(-.108, .015, (az - .42) / 1.05); for (let y = topo; y > -.188 + az * .03; y -= .024) l.push([az, y, .043]); } pelo(o, l); });
  P.oculos = obra((o) => { for (const s of [-1, 1]) { const x = s * .066; for (const [a, b, w, h] of [[0, .03, .092, .007], [0, -.03, .078, .004], [.044, 0, .005, .06], [-.044, 0, .005, .06]]) o.add(unit.box, x + a, .026 + b, .18, w, h, .006, '#5a5f66', s * .14); o.add(unit.box, s * .15, .036, .08, .006, .008, .2, '#5a5f66', -s * .05); } o.add(unit.box, 0, .036, .187, .036, .006, .006, '#8a8f96'); });
  // roupas
  P.paleto = obra((o) => { o.add(lofte([[-.14, .178, .12], [-.03, .162, .108], [.11, .15, .102], [.27, .19, .12], [.4, .215, .12], [.47, .185, .103], [.505, .105, .078], [.52, .072, .067]]), 0, 0, 0, 1, 1, 1, BR);
    for (const s of [-1, 1]) { o.add(unit.sph, s * .19, .425, 0, .13, .13, .15, BR); o.add(unit.box, s * .068, .345, .116, .055, .27, .018, '#e3e3e3', s * .22, -.05, s * .34); o.add(unit.box, s * .105, .055, .108, .082, .02, .014, '#d2d2d2', s * .3); o.add(unit.box, s * .145, .025, .09, .055, .09, .012, '#c8c8c8', s * .45); }
    o.add(unit.box, -.112, .315, .112, .045, .045, .012, '#ffffff', -.25, 0, .35); o.add(unit.sph, 0, .14, .116, .02, .02, .012, '#8a8a8a'); o.add(unit.sph, 0, .045, .112, .018, .018, .011, '#777777'); });
  P.camisa = obra((o) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, .17, .118, .07, .47, .098, -.07, .47, .098, .062, .36, .121, -.062, .36, .121], 3)); g.setIndex([0, 3, 4, 3, 1, 2, 3, 2, 4]); g.computeVertexNormals(); o.add(g, 0, 0, .006, 1, 1, 1, BR); o.cil(0, .47, 0, .073, .06, '#eeeeee'); });
  P.gravata = obra((o) => { o.add(unit.box, 0, .34, .132, .036, .24, .01, BR, 0, -.06); o.add(unit.box, 0, .46, .118, .04, .035, .02, '#dddddd'); });
  P.gola = obra((o) => o.add(lofte([[.46, .088, .082], [.5, .079, .075], [.57, .074, .071], [.585, .07, .067]]), 0, 0, 0, 1, 1, 1, BR));
  P.casaco = obra((o) => { for (let k = 0; k < 7; k++) { const y = -.27 + k * .105; o.add(lofte([[0, .185 + (k > 3 ? .015 : 0), .128], [.03, .212 + (k > 3 ? .012 : 0), .148], [.075, .212 + (k > 3 ? .012 : 0), .148], [.108, .185 + (k > 3 ? .012 : 0), .128]], 14), 0, y, 0, 1, 1, 1, k % 2 ? BR : '#ececec'); } o.add(lofte([[.44, .13, .11], [.5, .115, .105], [.58, .1, .098]], 14), 0, 0, 0, 1, 1, 1, '#dcdcdc'); o.add(unit.box, 0, .1, .152, .014, .72, .012, '#9a9a9a'); });
  P.cachecol = obra((o) => { o.add(lofte([[.47, .1, .096], [.51, .112, .108], [.56, .1, .096]]), 0, 0, 0, 1, 1, 1, BR); o.add(unit.box, .05, .36, .14, .075, .26, .03, '#eeeeee', 0, -.05); });
  P.gorro = obra((o) => { capa(o, 1.13, 1.55, -.28); o.add(new THREE.TorusGeometry(.165, .026, 6, 20).rotateX(Math.PI / 2 - .28), 0, .045, -.004, 1, 1, 1.04, '#e2e2e2'); o.bola(0, .235, -.06, .035, BR); });
  P.quadril = obra((o) => o.add(lofte([[-.1, .148, .105], [0, .158, .108], [.1, .15, .1]]), 0, 0, 0, 1, 1, 1, BR));
  const memb = (l) => obra((o) => o.add(lofte(l, 12, 2.1), 0, 0, 0, 1, 1, 1, BR));
  P.coxa = memb([[.05, .055, .06], [.02, .09, .096], [-.2, .08, .086], [-.4, .066, .07], [-.44, .045, .05]]);
  P.canela = memb([[.045, .045, .05], [.01, .068, .073], [-.2, .062, .068], [-.4, .06, .07], [-.41, .034, .045]]);
  P.sapato = obra((o) => { o.add(unit.sph, 0, -.415, .045, .1, .1, .25, BR); o.add(unit.sph, 0, -.425, .1, .095, .075, .14, BR); o.add(unit.box, 0, -.452, .04, .088, .022, .25, '#6a5a4c'); });
  P.braco = memb([[.05, .04, .045], [.02, .068, .072], [-.05, .071, .074], [-.24, .058, .061], [-.285, .036, .04]]);
  P.ante = memb([[.035, .036, .038], [0, .058, .06], [-.12, .053, .055], [-.225, .047, .049], [-.23, .034, .034]]);
  P.mao = obra((o) => { o.add(unit.sph, 0, -.272, .004, .078, .115, .058, BR); for (let k = 0; k < 4; k++) o.add(unit.sph, (k - 1.5) * .019, -.325, .006, .02, .058, .023, BR); o.add(unit.sph, .034, -.27, .02, .02, .055, .02, BR, 0, .3, .5); });
  P.maoL = obra((o) => o.add(unit.ico, 0, -.285, .004, .068, .14, .055, BR));
  P.cabecaL = obra((o) => { o.add(esculpir(new THREE.SphereGeometry(HR, 12, 9)), 0, 0, 0, 1, 1, 1, BR); o.add(unit.cil6, 0, -.21, -.01, .12, .16, .12, '#f0e2db'); });
  P.cabL = obra((o) => { const g = new THREE.SphereGeometry(HR, 12, 6, 0, Math.PI * 2, 0, 1.66).rotateX(-.68); o.add(g, 0, .004, -.006, 1, 1.2, 1.06, BR); });
  P.relogio = obra((o) => { o.add(new THREE.TorusGeometry(.047, .009, 5, 14).rotateX(Math.PI / 2), 0, -.205, 0, 1, 1, 1, '#b8bfc6'); o.add(unit.cyl, .05, -.205, 0, .042, .014, .042, '#c9d0d6', 0, 0, Math.PI / 2); o.add(unit.cyl, .057, -.205, 0, .032, .006, .032, '#11151a', 0, 0, Math.PI / 2); });
  P.xicara = obra((o) => { o.cil(0, -.36, .07, .036, .085, '#ffffff'); o.cil(0, -.278, .07, .03, .006, '#4a2c18'); });
  P.guarda = obra((o) => { const g = new THREE.SphereGeometry(.62, 16, 5, 0, Math.PI * 2, 0, 1.05); o.add(g, 0, .28, 0, 1, .8, 1, BR); o.cil(0, -.35, 0, .012, 1.1, '#3a4149'); });
  // objetos no mesmo estilo detalhado dos personagens (imagem aprovada)
  P.carrinho = obra((o) => { // moisés com capota, cobertor, chassi e rodas com calota
    o.add(unit.sph, 0, .6, .02, .56, .36, .84, '#7f8fb0'); o.add(unit.sph, 0, .66, .02, .5, .3, .76, '#a9b8d4');
    o.add(unit.sph, 0, .7, .16, .42, .2, .5, '#f2b8c6'); o.add(unit.sph, 0, .74, -.14, .22, .2, .22, '#f0c6a4');
    o.add(unit.sph, 0, .82, -.16, .2, .12, .2, '#3a2a20');
    for (let k = 0; k < 4; k++) o.add(new THREE.SphereGeometry(.5, 14, 6, 0, Math.PI, 0, 1.15), 0, .68, -.3 + k * .02, .58, .52 - k * .05, .5, k % 2 ? '#5a6b8a' : '#6b7fa3', Math.PI / 2);
    o.add(unit.box, 0, .44, 0, .46, .05, .66, '#3a4048'); o.add(unit.box, 0, .3, 0, .4, .16, .52, '#54627a');
    for (const sx of [-1, 1]) { o.add(unit.box, sx * .22, .38, -.34, .035, .5, .035, '#c9d0d6', 0, .45); o.add(unit.box, sx * .22, .38, .3, .035, .46, .035, '#c9d0d6', 0, -.4);
      for (const [z, r] of [[.3, .17], [-.3, .13]]) { o.add(unit.cyl, sx * .26, r, z, r * 2, .055, r * 2, '#22262b', 0, 0, Math.PI / 2); o.add(unit.cyl, sx * .295, r, z, r * .9, .02, r * .9, '#c9d0d6', 0, 0, Math.PI / 2); } }
    o.add(unit.box, 0, .82, -.56, .48, .045, .045, '#3a4048'); o.add(unit.box, 0, .82, -.56, .3, .055, .055, '#8a5a3a');
    for (const sx of [-1, 1]) o.add(unit.box, sx * .23, .64, -.46, .035, .44, .035, '#c9d0d6', 0, .42); });
  P.saco = obra((o) => { o.add(unit.sph, 0, -.44, .02, .24, .3, .24, '#23272d'); o.add(unit.sph, -.05, -.36, .08, .16, .2, .16, '#2e333a'); o.add(unit.sph, .07, -.5, -.05, .15, .18, .15, '#1b1f24');
    o.add(unit.cyl, 0, -.24, .02, .07, .09, .07, '#2e333a'); o.add(unit.sph, 0, -.18, .02, .09, .07, .09, '#3a4048'); o.add(unit.box, .05, -.16, .02, .1, .03, .04, '#3a4048', .4, 0, .5); });
  P.bengala = obra((o) => { o.cil(.03, -.66, .07, .015, .8, '#6b4a2f'); o.add(new THREE.TorusGeometry(.055, .016, 6, 12, Math.PI), .03, -.2, .07, 1, 1, 1, '#8a6238', 0, 0, 0); o.cil(.03, -.68, .07, .02, .05, '#22262b'); });
  P.sacola = obra((o) => { o.add(unit.box, 0, -.5, .02, .28, .36, .14, '#d9b36a'); o.add(unit.box, 0, -.5, .095, .2, .24, .012, '#b9563f'); o.add(unit.sph, -.06, -.3, .02, .12, .1, .1, '#6f8f6a'); o.add(unit.box, .07, -.3, .02, .09, .14, .09, '#f3eee4');
    for (const sx of [-1, 1]) o.add(new THREE.TorusGeometry(.055, .012, 5, 10, Math.PI), sx * .07, -.31, .02, 1, 1, 1, '#b07a34'); });
  P.vassoura = obra((o) => { o.cil(0, -.78, .26, .017, 1.2, '#8a6238'); o.add(unit.box, 0, -1.3, .4, .34, .07, .1, '#54627a', 0, .3);
    for (let k = 0; k < 9; k++) o.add(unit.box, (k - 4) * .036, -1.42, .44, .026, .18, .05, k % 2 ? '#c9a86a' : '#b8934f', 0, .3, (k - 4) * .06); });
  P.tablet = obra((o) => { o.add(unit.box, 0, -.3, .1, .2, .015, .27, '#20262d'); o.add(unit.box, 0, -.291, .1, .18, .004, .245, '#a9c8ff'); });
  for (const k in P) { const c = /^cab(?!eca)|^barba|^fade/.test(k) ? 11 : /^(paleto|camisa|gravata|gola|casaco|cachecol|gorro|quadril|coxa|canela|braco|ante)$/.test(k) ? 10 : 0; P[k].attributes.camada.array.fill(c); }
  P.sombra = new THREE.CircleGeometry(.36, 14).rotateX(-Math.PI / 2);
  return P;
}
const MAX = 110;
export class Elenco {
  constructor(cena) {
    this.mat = pintado(.12); this.m = {}; this.luz = { value: .46 }; const P = pecas();
    // quem está dentro do prédio recebe a luz interna
    const compila = this.mat.onBeforeCompile; this.mat.onBeforeCompile = (s) => { compila(s); s.uniforms.uDentro = this.luz; s.vertexShader = 'attribute float dentro; varying float vDentro;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vDentro=dentro;'); s.fragmentShader = 'varying float vDentro; uniform float uDentro;\n' + s.fragmentShader.replace('* uBrilho', '* mix(uBrilho,uDentro,vDentro)'); };
    const ms = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .26, depthWrite: false });
    for (const k in P) { const g = P[k], n = /coxa|canela|sapato|braco|ante|mao/.test(k) ? MAX * 2 : MAX; const at = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('dentro', at); const i = new THREE.InstancedMesh(g, k === 'sombra' ? ms : this.mat, n); i.frustumCulled = false; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); i.setColorAt(0, new THREE.Color('#fff')); i.count = 0; i.userData.dentro = at; if (k === 'sombra') i.renderOrder = 1; cena.add(i); this.m[k] = i; }
  }
  xicaras = [];
  zerar() { this.xicaras.length = 0; for (const k in this.m) this.m[k].count = 0; }
  fechar() { for (const k in this.m) { const i = this.m[k]; i.visible = i.count > 0; if (i.visible) { i.instanceMatrix.needsUpdate = i.instanceColor.needsUpdate = i.userData.dentro.needsUpdate = true; } } }
  por(k, mt, cor, d) { const i = this.m[k], n = i.count; if (n >= i.instanceMatrix.count) return; i.setMatrixAt(n, mt); i.setColorAt(n, cor); i.userData.dentro.array[n] = d; i.count = n + 1; }
  desenhar(a, longe) {
    const c = a.cor, d = a.dentro ? 1 : 0, p = a.pose, R = this.R; let n = 0; const j = (pai, x, y, z, rx, rz = 0, ry = 0) => { const m = pilha[n++]; m.makeRotationFromEuler(eul.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z); return pai ? m.premultiply(pai) : m; };
    const raiz = pilha[n++]; raiz.makeRotationY(a.r).setPosition(a.x, a.y, a.z); if (a.esc !== 1) raiz.scale(esc.setScalar(a.esc));
    if (!longe) { const s = pilha[n++]; s.makeTranslation(a.x, a.y + .03, a.z); this.por('sombra', s, BRANCO, 0); }
    const frio = !a.dentro && a.casaco, calor = !a.dentro && a.verao && !frio, q = j(raiz, 0, p[0], 0, p[1] * .4), t = j(q, 0, .07, 0, p[1] * .6), h = j(t, 0, .685, .012, p[2], 0, p[3]);
    this.por('quadril', q, c.calca, d); this.por(frio ? 'casaco' : 'paleto', t, frio ? c.casaco : calor ? c.camisa : c.paleto, d);
    if (!longe && !frio) { if (a.gola) this.por('gola', t, c.camisa, d); if (!calor) { this.por('camisa', t, c.camisa, d); if (a.gravata) this.por('gravata', t, c.gravata, d); } } if (frio && a.cachecol) this.por('cachecol', t, c.gravata, d);
    this.por(longe ? 'cabecaL' : 'cabeca', h, c.pele, d); if (frio && a.gorro) this.por('gorro', h, c.gravata, d); else { this.por(longe ? 'cabL' : a.cabelo, h, c.cabelo, d); if (c.fade && !longe) this.por('fade', h, c.fade, d); } if (!longe) { this.por('rosto', h, BRANCO, d); if (a.oculos) this.por('oculos', h, BRANCO, d); } if (a.barba && !longe) this.por(a.barba, h, c.cabelo, d);
    for (const s of [0, 1]) { const L = s ? 1 : -1, cx = j(q, L * .082, -.04, 0, p[4 + s]), cn = j(cx, 0, -.41, 0, p[6 + s]); this.por('coxa', cx, c.calca, d); this.por('canela', cn, c.calca, d); this.por('sapato', cn, c.sapato, d); const largo = frio ? 1.05 : 1, b = j(t, L * .212 * largo, .425, 0, p[8 + s], L * p[12] + (p[14 + s] || 0)), an = j(b, 0, -.262, 0, p[10 + s], -L * p[13]); if (frio) { b.scale(gordo); an.scale(gordo); } this.por('braco', b, frio ? c.casaco : calor ? c.camisa : c.paleto, d); this.por('ante', an, frio ? c.casaco : calor ? c.pele : c.paleto, d); this.por(longe ? 'maoL' : 'mao', an, c.pele, d); if (longe) continue; if (s && a.relogio) this.por('relogio', an, BRANCO, d); if (s && a.mao === 'xicara') { this.por('xicara', an, BRANCO, d); const e = an.elements; this.xicaras.push([e[12] - e[4] * .27 + e[8] * .06, e[13] - e[5] * .27 + e[9] * .06, e[14] - e[6] * .27 + e[10] * .06]); } if (s && a.mao === 'tablet') this.por('tablet', an, BRANCO, d); if (s && a.mao === 'bengala') this.por('bengala', an, BRANCO, d); if (!s && a.mao === 'sacola') this.por('sacola', an, BRANCO, d); if (s && a.mao === 'vassoura') this.por('vassoura', an, BRANCO, d); }
    if (!longe && a.prop === 'carrinho') this.por('carrinho', j(raiz, 0, 0, .72, 0), BRANCO, 0);
    if (!longe && a.prop === 'saco') this.por('saco', j(raiz, .42, 0, .18, 0), BRANCO, 0);
    if (a.guarda && !a.dentro) this.por('guarda', j(raiz, .2, 1.72, .12, 0), c.gravata, 0);
  }
}
const pilha = Array.from({ length: 24 }, () => new THREE.Matrix4()), eul = new THREE.Euler(), esc = new THREE.Vector3(), gordo = new THREE.Vector3(1.25, 1, 1.25), BRANCO = new THREE.Color('#ffffff');

/* ---------- movimento ---------- */
// pose: 0 altura do quadril, 1 inclinação, 2 cabeça x, 3 cabeça y, 4-5 coxas, 6-7 joelhos, 8-9 ombros, 10-11 cotovelos, 12 abertura, 13 fechar antebraço
const H0 = .9;
export function posar(a, dt, t) {
  const alvo = tmpP, s = a.fasePose, g = a.gesto; alvo.fill(0); alvo[0] = H0; alvo[12] = .09; alvo[10] = alvo[11] = -.12; alvo[1] = 0;
  if (a.andando) { const p = a.passada, v = lim(a.vel / 1.3, .6, 1.5); alvo[0] = H0 - .02 + Math.abs(Math.cos(p)) * .022; alvo[1] = .05 * v; for (const k of [0, 1]) { const f = p + k * Math.PI; alvo[4 + k] = -Math.sin(f) * .52 * v; alvo[6 + k] = Math.max(0, Math.cos(f)) * .95 * v + .06; alvo[8 + k] = Math.sin(f) * .42 * v; alvo[10 + k] = -.38 - Math.max(0, -Math.sin(f)) * .3; } }
  else if (a.sentado) { alvo[0] = .56; alvo[4] = alvo[5] = -1.5; alvo[6] = alvo[7] = 1.45; alvo[8] = alvo[9] = -.35; alvo[10] = alvo[11] = -.75; alvo[13] = .25;
    if (g === 'digitar') { alvo[1] = .1; alvo[2] = .06; alvo[3] = Math.sin(t * .5 + s) * .12; alvo[8] = -.62 + Math.sin(t * 11 + s) * .03; alvo[9] = -.62 + Math.sin(t * 13 + s * 2) * .03; alvo[10] = -.95 + Math.sin(t * 15 + s) * .06; alvo[11] = -.95 + Math.sin(t * 12.4 + s) * .06; }
    if (g === 'ler') { alvo[1] = -.06; alvo[2] = .1; alvo[9] = -.5; alvo[11] = -1.25; alvo[3] = Math.sin(t * .4 + s) * .15; }
    if (g === 'falar') { const f = Math.sin(t * .9 + s) > -.1; alvo[1] = .06; alvo[2] = Math.sin(t * 2.2 + s) * .07; alvo[3] = Math.sin(t * .7 + s) * .4; if (f) { alvo[8] = -.7 + Math.sin(t * 3.1 + s) * .22; alvo[10] = -1.2 + Math.sin(t * 4 + s) * .25; } }
    if (g === 'cafe') { const f = Math.max(0, Math.sin(t * .55 + s)) ** 3; alvo[9] = mix(-.5, -.95, f); alvo[11] = mix(-1.1, -1.75, f); alvo[2] = -f * .12; alvo[3] = Math.sin(t * .6 + s) * .3; }
    if (g === 'descansar') { alvo[1] = -.16; alvo[2] = -.05 + Math.sin(t * .3 + s) * .06; alvo[4] = -1.35; alvo[6] = 1.15; } }
  else { alvo[0] = H0 + Math.sin(t * 1.6 + s) * .004; alvo[3] = Math.sin(t * .45 + s) * .35; alvo[4] = -.02; alvo[5] = .03;
    if (g === 'cafe') { const f = Math.max(0, Math.sin(t * .55 + s)) ** 3; alvo[9] = mix(-.35, -.95, f); alvo[11] = mix(-1.45, -1.85, f); } if (g === 'falar') { alvo[8] = -.45 + Math.sin(t * 2.9 + s) * .2; alvo[10] = -1.15 + Math.sin(t * 3.7 + s) * .3; } if (g === 'ler') { alvo[9] = -.4; alvo[11] = -1.2; alvo[2] = .25; } }
  if (a.guarda && !a.dentro) { alvo[9] = -.35; alvo[11] = -1.7; }
    // gestos sociais rua/escritorio (sobrepoem a base)
  if (g === 'abraco') { alvo[1] = .14; alvo[8] = alvo[9] = -.95; alvo[10] = alvo[11] = -.55; alvo[12] = .55; alvo[14] = -.5; alvo[15] = .5; alvo[13] = .7; alvo[2] = .08; }
  if (g === 'maos-dadas') { const lado = a.ladoMao ?? 1; alvo[8 + lado] = -.08; alvo[10 + lado] = -.18; alvo[14 + lado] = (lado ? -.62 : .62); }
  if (g === 'empurrar') { alvo[1] = .12; alvo[8] = alvo[9] = -.72; alvo[10] = alvo[11] = -.28; alvo[12] = .16; }
  if (g === 'pegar-lixo') { const f = Math.max(0, Math.sin(t * .8 + s)) ** 2; alvo[0] = mix(H0, .62, f); alvo[1] = mix(.05, .95, f); alvo[9] = mix(-.3, -.15, f); alvo[11] = mix(-.4, -.05, f); alvo[8] = -.2; alvo[2] = f * .3; }
  if (g === 'varrer') { const f = Math.sin(t * 1.7 + s); alvo[1] = .32; alvo[3] = f * .18; alvo[8] = -.55 + f * .25; alvo[9] = -.75 - f * .2; alvo[10] = -.5; alvo[11] = -.35; alvo[12] = .3; }
  if (g === 'celular') { alvo[9] = -.55; alvo[11] = -1.95; alvo[2] = .22; alvo[3] = Math.sin(t * .5 + s) * .1; }
  if (g === 'acenar') { alvo[9] = -2.75; alvo[11] = -.25 + Math.sin(t * 6 + s) * .45; alvo[3] = Math.sin(t * 1.2 + s) * .15; }
  if (g === 'mouse' && a.sentado) { alvo[1] = .09; alvo[8] = -.66 + Math.sin(t * 9 + s) * .02; alvo[10] = -.98; alvo[9] = -.58 + Math.sin(t * 1.8 + s) * .07; alvo[11] = -.82 + Math.cos(t * 1.8 + s) * .06; alvo[3] = Math.sin(t * .45 + s) * .14; }
  if (g === 'cruzar' && a.sentado) { alvo[1] = -.12; alvo[4] = -1.42; alvo[6] = 1.3; alvo[5] = -1.58; alvo[7] = 1.62; alvo[8] = -.4; alvo[9] = -.5; alvo[10] = -.8; alvo[11] = -1.15; alvo[3] = Math.sin(t * .5 + s) * .3; }
  const k = 1 - Math.exp(-dt * (a.andando ? 14 : 7)); for (let i = 0; i < 16; i++) a.pose[i] += (alvo[i] - a.pose[i]) * k;
}
const tmpP = new Float32Array(16);

const PELES = ['#f0c6a4', '#e2ad86', '#c98d63', '#a56b45', '#7d4c30', '#f3d0b3'], CABELOS = ['#1c1411', '#2e1e15', '#4b3020', '#7a5230', '#15120f', '#8d8580'], TERNOS = ['#172b4d', '#24262b', '#34445c', '#1d2430', '#4b3428', '#5b6470', '#243a5e', '#3d2c3f'], CAMISAS = ['#ffffff', '#dce7f5', '#f3eee4', '#c9d6e6', '#efe0dc'], GRAV = ['#0057FF', '#7a2434', '#2f5d50', '#5b6b82', '#b07a34', '#3d3f6b'];
const C = (v) => new THREE.Color(v);
export function pessoa(op = {}) {
  const mulher = op.mulher ?? rnd() > .5, terno = mulher ? um(['#243a5e', '#6d2f45', '#28565a', '#7a4a2f', '#3d2c5e', '#8a5a6a', '#2f4a3a']) : um(TERNOS);
  return { mulher, x: 0, y: 0, z: 0, r: 0, esc: mulher ? .95 : 1, pose: new Float32Array(16).fill(0).map((_, i) => i === 0 ? H0 : 0), passada: rnd() * 6, fasePose: rnd() * 20, vel: 1.3, andando: false, sentado: false, gesto: '', dentro: false, mao: '', cabelo: mulher ? um(['cab3', 'cab4', 'cab3']) : um(['cab0', 'cab2', 'cab2']), barba: !mulher && rnd() > .65 ? 'barbaMatheus' : '', oculos: rnd() > .72, gravata: !mulher && rnd() > .45, gola: false, relogio: rnd() > .5, cachecol: rnd() > .4, gorro: rnd() > .55, temGuarda: rnd() > .3,
    cor: { pele: C(um(PELES)), cabelo: C(um(CABELOS)), paleto: C(terno), calca: C(rnd() > .5 ? terno : um(['#23272d', '#3a4048', '#4b4238'])), camisa: C(mulher ? um(['#ffffff', '#f6d9df', '#d9e8ff', '#fff1d6', '#dff2e6']) : um(CAMISAS)), gravata: C(um(GRAV)), sapato: C(um(['#17120f', '#3b2417', '#22262b'])), casaco: C(um(['#23324d', '#5a4636', '#3c4a3e', '#7a2f35', '#2a2d33', '#8a7a66'])) }, ...op.fixo };
}
export const SOCIOS = {
  Pablo: { esc: 1.03, cabelo: 'cabPablo', barba: 'barbaPablo', oculos: false, gravata: false, gola: true, relogio: true, cor: { fade: C('#523629'), pele: C('#e0a886'), cabelo: C('#1a1310'), paleto: C('#24262b'), calca: C('#1c1e22'), camisa: C('#121316'), gravata: C('#2a2d33'), sapato: C('#0f0d0c'), casaco: C('#1e2126') } },
  Matheus: { esc: 1, cabelo: 'cabMatheus', barba: 'barbaMatheus', oculos: true, gravata: false, gola: false, relogio: false, cor: { fade: C('#503529'), pele: C('#dca27e'), cabelo: C('#231812'), paleto: C('#2b456f'), calca: C('#39414d'), camisa: C('#f4f6f9'), gravata: C('#2b456f'), sapato: C('#3b2417'), casaco: C('#1f3350') } },
};

/* ---------- caminhos ---------- */
const COR = -1.5; // corredor
export class Andador {
  constructor(a, elev) { this.a = a; this.elev = elev; this.b = 0; this.f = 0; this.volta = []; this.fila = []; this.posto = null; this.chegou = true; this.ap = null; this.lado = (Math.random() - .5) * .8; }
  por(posto) { const a = this.a; this.soltar(); this.posto = posto; posto.livre = false; this.b = posto.b; this.f = posto.f; a.x = posto.x; a.y = Y[posto.f]; a.z = posto.z; a.r = posto.r; a.dentro = true; this.volta = [...posto.via].reverse(); this.chegou = true; this.sentar(); }
  soltar() { if (this.posto) { this.posto.livre = true; this.posto = null; } }
  sentar() { const p = this.posto, a = this.a; a.andando = false; a.sentado = p ? p.tipo !== 'balcao' : false; if (p) { a.x = p.x; a.z = p.z; a.r = p.r; } }
  // destino: posto, ou {fora:[x,z], r}
  ir(d, ponteOk) {
    const f = [], a = this.a; const anda = (x, z) => f.push({ x, z }); a.sentado = false; a.gesto = ''; a.mao = '';
    if (this.ap) { this.elev[this.ap.b].largar(this.ap.p); this.ap = null; }
    if (this.b >= 0 && a.dentro) { for (const [x, z] of this.volta) anda(x, z); if (!this.volta.length && this.chegou === false) anda(a.x, COR); } else if (this.b >= 0) this.b = -1;
    this.soltar(); let { b, f: an } = this; const elev = (para) => { if (an === para) return; const l = this.lado; anda(CX[b] + l, COR - .4); f.push({ el: b, de: an, para }); an = para; }, sai = () => { elev(0); anda(CX[b] + .5, COR); anda(CX[b] + .5, 9.6); f.push({ fora: 1 }); anda(CX[b] + .5, 12.6); b = -1; }, entra = (n) => { anda(CX[n] - .5, 12.6); anda(CX[n] - .5, 9.4); f.push({ entra: n }); anda(CX[n] - .5, COR); b = n; an = 0; };
    if (d.fora) { if (b >= 0) sai(); for (const [x, z] of d.via ?? []) anda(x, z); anda(d.fora[0], d.fora[1]); this.volta = []; }
    else { if (b < 0) entra(d.b); else if (b !== d.b) { if (ponteOk) { elev(4); const l = d.b > b ? 1 : -1; anda(CX[b] + l * 10, COR + this.lado * .8); f.push({ ponte: d.b }); anda(CX[d.b] - l * 10, COR + this.lado * .8); b = d.b; } else { sai(); entra(d.b); } } elev(d.f); for (const [x, z] of d.via) anda(x, z); anda(d.x, d.z); this.posto = d; d.livre = false; this.volta = [...d.via].reverse(); }
    this.fila = f; this.dest = d; this.chegou = false;
  }
  rumo(x, z, dt, vel) { const a = this.a, dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz); if (d < .06 || d <= vel * dt) { a.x = x; a.z = z; return true; } const r = Math.atan2(dx, dz); let e = ((r - a.r + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; a.r += e * (1 - Math.exp(-dt * 10)); a.x += dx / d * vel * dt; a.z += dz / d * vel * dt; a.andando = true; a.vel = vel; a.passada += vel * dt * 3.9; return false; }
  virar(r, dt) { const a = this.a, e = ((r - a.r + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; a.r += e * (1 - Math.exp(-dt * 8)); }
  passo(dt, vel = 1.45) {
    if (this.chegou) return true; const a = this.a, n = this.fila[0];
    if (!n) { this.chegou = true; a.andando = false; if (this.dest.fora) { a.r = this.dest.r ?? a.r; a.sentado = !!this.dest.senta; } else this.sentar(); return true; }
    if (n.fora) { a.dentro = false; this.b = -1; this.f = 0; a.y = .19; this.fila.shift(); return false; } if (n.entra !== undefined) { a.dentro = true; this.b = n.entra; this.f = 0; a.y = Y[0]; this.fila.shift(); return false; } if (n.ponte !== undefined) { this.b = n.ponte; this.fila.shift(); return false; }
    if (n.el !== undefined) {
      const E = this.elev[n.el]; if (!this.ap) { this.ap = { b: n.el, p: E.pedir(this, n.de, n.para) }; const k = E.gente.filter((q) => q.fase === 'espera' && q.de === n.de).length - 1; this.esp = [CX[n.el] + ((k % 4) - 1.5) * .75, -4.7 + Math.floor(k / 4) * .7]; }
      const p = this.ap.p; a.andando = false;
      if (p.fase === 'espera') { if (this.rumo(this.esp[0], this.esp[1], dt, vel)) { p.pronto = true; a.andando = false; this.virar(Math.PI, dt); } }
      else if (p.fase === 'entrando') { const v = Elevador.vaga(p.vaga), x = CX[n.el] + v[0]; if (!p.meio) { if (this.rumo(CX[n.el] + v[0] * .4, -5.7, dt, vel)) p.meio = 1; } else if (this.rumo(x, v[1], dt, vel)) { p.fase = 'dentro'; a.andando = false; } }
      else if (p.fase === 'dentro') { this.virar(0, dt); a.y = E.y; this.f = E.f; }
      else if (p.fase === 'saindo') { a.y = E.y; this.f = n.para; if (this.rumo(CX[n.el] + this.lado * .5, -5.2, dt, vel)) { E.largar(p); this.ap = null; a.y = Y[n.para]; this.fila.shift(); } }
      return false;
    }
    if (this.rumo(n.x, n.z, dt, vel)) this.fila.shift(); return false;
  }
}


/* ---------- 50 pessoas normais da rua (catalogo aprovado 30/12) ----------
   13 homens + 12 mulheres + 10 criancas + 5 bebes + 10 idosos = 50.
   Intercalados p/ os niveis Leve/Medio tambem mostrarem todas as idades.
   Roupa normal (sem terno/gravata/uniforme); presets em presets-rua-50.json. */
export const RUA50 = (() => { const quotas = [['homem', 13, 13], ['mulher', 12, 12], ['crianca', 10, 10], ['bebe', 5, 5], ['idoso', 10, 10]], l = [];
  while (l.length < 50) { let melhor = null; for (const q of quotas) if (q[1] > 0 && (!melhor || q[1] / q[2] > melhor[1] / melhor[2])) melhor = q; melhor[1]--; l.push(melhor[0]); } return l; })();
const RUA_ROUPA = ['#b9563f', '#6f8f6a', '#d9b36a', '#7f8fb0', '#54627a', '#c7ccd1', '#8a5a7a', '#3f7a8a', '#d98a4a', '#5a7a3f'], RUA_CALCA = ['#2e4a6b', '#23272d', '#6b7a8a', '#4b4238', '#8a9ab0'];
function vestirRua(p, i) { const cat = RUA50[i % 50]; p.rua = cat; p.gravata = false; p.gola = false;
  p.cor.paleto = C(RUA_ROUPA[i % RUA_ROUPA.length]); p.cor.calca = C(RUA_CALCA[i % RUA_CALCA.length]); p.cor.camisa = C('#ffffff');
  if (cat === 'homem') { p.esc = entre(.94, 1.04); p.v0 = entre(1.15, 1.55); p.cabelo = um(['cab0', 'cab2']); }
  else if (cat === 'mulher') { p.esc = entre(.9, .99); p.v0 = entre(1.1, 1.45); p.cabelo = um(['cab3', 'cab4']); p.barba = ''; }
  else if (cat === 'crianca') { p.esc = entre(.58, .72); p.v0 = entre(1.0, 1.4); p.barba = ''; p.oculos = false; p.cabelo = um(['cab0', 'cab3', 'cab4']); }
  else if (cat === 'bebe') { p.esc = entre(.38, .46); p.v0 = entre(.45, .65); p.barba = ''; p.oculos = false; p.temGuarda = false; p.cor.paleto = C(um(['#a9c8e8', '#f2b8c6', '#f7e3a1', '#b8e0c8'])); }
  else { p.esc = entre(.88, .96); p.v0 = entre(.65, .95); p.cor.cabelo = C(um(['#d8d8d8', '#c9c9c9', '#e8e8e8'])); p.oculos = rnd() > .25; p.cabelo = um(['cab0', 'cab4']); }
  return p; }

/* ---------- pedestres: ambiente, sem IA e sem trabalho ---------- */
const REC = 2.2;
export class Pedestres {
  constructor(cidade, n) { this.cid = cidade; this.l = []; this.nos = []; QUADRAS.forEach((q, k) => { for (const [x, z] of [[q.x0 + REC, q.z0 + REC], [q.x1 - REC, q.z0 + REC], [q.x1 - REC, q.z1 - REC], [q.x0 + REC, q.z1 - REC]]) this.nos.push({ x, z, k, l: [] }); });
    const N = this.nos; for (let k = 0; k < 9; k++) for (let i = 0; i < 4; i++) { const a = k * 4 + i, b = k * 4 + (i + 1) % 4; N[a].l.push([b, -1]); N[b].l.push([a, -1]); } for (let a = 0; a < N.length; a++) for (let b = 0; b < N.length; b++) { if (N[a].k === N[b].k) continue; const dx = Math.abs(N[a].x - N[b].x), dz = Math.abs(N[a].z - N[b].z); if (dx < 21 && dz < .1) N[a].l.push([b, 1]); if (dz < 21 && dx < .1) N[a].l.push([b, 0]); }
    { const cn = (a, b) => { N[a].l.push([b, -1]); N[b].l.push([a, -1]); }, sem = (a, b) => { N[a].l = N[a].l.filter((e) => e[0] !== b); }; sem(18, 19); sem(19, 18); const i = N.length; for (const [x, z] of [[-17, 30], [17, 30], [-17, 12.4], [17, 12.4]]) N.push({ x, z, k: 4, l: [] }); cn(19, i); cn(i, i + 1); cn(i + 1, 18); cn(i, i + 2); cn(i + 1, i + 3); cn(i + 2, i + 3); }
    const perto = [36, 37, 38, 39, 19, 18, 36, 39, 16, 17, 18, 19, 20, 21, 22, 23, 12, 13, 14, 15, 4, 5, 6, 7, 28, 29, 30, 31]; for (let i = 0; i < n; i++) { const p = pessoa(), a = perto[i % perto.length], e = um(N[a].l.filter((q) => q[1] < 0)), b = e[0], f = rnd(); if (rnd() > .5) { p.cor.paleto = C(um(['#b9563f', '#6f8f6a', '#d9b36a', '#7f8fb0', '#c7ccd1', '#54627a'])); p.gravata = false; } p.x = mix(N[a].x, N[b].x, f); p.z = mix(N[a].z, N[b].z, f); p.y = .18; p.de = a; p.ate = b; p.cruz = -1; p.lat = entre(-1, 1); p.v0 = entre(1.1, 1.55); p.vivo = 1; vestirRua(p, i); this.l.push(p); } }
  cenas(dt, t) { // vinhetas vivas na praca/calcada (ambiente, sem IA)
    const L = this.l, por = (cat, uso) => L.find((p) => p.rua === cat && !p.cenaRua && uso(p));
    if (!this._cenas) { this._cenas = 1;
      const casal = (z, v, fase) => { const a = por('homem', () => 1), b = por('mulher', () => 1); if (a && b) { a.cenaRua = { tipo: 'casal', par: b, z, v, fase, lado: 1 }; b.cenaRua = { tipo: 'casal', par: a, z, v, fase, lado: -1 }; a.ladoMao = 1; b.ladoMao = 0; } };
      casal(24.6, .95, 0); casal(26.4, .8, 2.4);
      const mae = por('mulher', () => 1); if (mae) { mae.cenaRua = { tipo: 'carrinho', z: 22.6, v: .85, fase: 1.2 }; mae.prop = 'carrinho'; }
      const cri = por('crianca', () => 1), adulto = por('mulher', () => 1);
      if (cri && adulto) { adulto.cenaRua = { tipo: 'crianca', par: cri, z: 20.8, v: .9, fase: 4 }; cri.cenaRua = { tipo: 'crianca', par: adulto, z: 20.8, v: .9, fase: 4, filho: 1 }; adulto.ladoMao = 1; cri.ladoMao = 0; }
      const c1 = por('homem', () => 1), c2 = por('mulher', () => 1);
      if (c1 && c2) { c1.cenaRua = { tipo: 'conversa', x: -8.5, z: 19.4, r: .7 }; c2.cenaRua = { tipo: 'conversa', x: -7.6, z: 19.9, r: .7 + Math.PI }; }
      const a1 = por('mulher', () => 1), a2 = por('homem', () => 1);
      if (a1 && a2) { a1.cenaRua = { tipo: 'abraco', x: 8.2, z: 19.6, lado: -1 }; a2.cenaRua = { tipo: 'abraco', x: 8.2, z: 19.6, lado: 1 }; }
      const lixo = por('homem', () => 1); if (lixo) { lixo.cenaRua = { tipo: 'lixo', x: 13.2, z: 24.8 }; lixo.prop = 'saco'; }
      const gari = por('mulher', () => 1); if (gari) { gari.cenaRua = { tipo: 'varrer', x: -13.5, z: 25.6 }; gari.mao = 'vassoura'; gari.cor.paleto = C('#e07b2a'); gari.cor.calca = C('#e07b2a'); }
      for (const p of L) if (p.rua === 'idoso' && !p.cenaRua) p.mao = 'bengala';
      for (const p of L) if ((p.rua === 'mulher' || p.rua === 'idoso') && !p.cenaRua && rnd() > .6) p.mao = 'sacola';
    }
    for (const p of L) { const c = p.cenaRua; if (!c) continue; p.y = .19; p.guarda = false;
      if (c.tipo === 'casal' || c.tipo === 'carrinho' || c.tipo === 'crianca') { const x = Math.sin(t * c.v * .055 + c.fase) * 15, dir = Math.cos(t * c.v * .055 + c.fase) >= 0 ? 1 : -1;
        const off = c.tipo === 'carrinho' ? 0 : (c.filho ? .62 : c.lado !== undefined ? c.lado * .34 : .34) * dir;
        p.x = x + (c.tipo === 'crianca' && !c.filho ? -.3 * dir : 0); p.z = c.z + off; p.r = dir > 0 ? Math.PI / 2 : -Math.PI / 2; p.andando = true; p.vel = c.v; p.passada += dt * c.v * 3.9;
        p.gesto = c.tipo === 'carrinho' ? 'empurrar' : 'maos-dadas'; }
      else if (c.tipo === 'conversa') { p.x = c.x; p.z = c.z; p.r = c.r; p.andando = false; p.gesto = Math.sin(t * .45 + p.fasePose) > 0 ? 'falar' : 'cafe'; p.mao = p.gesto === 'cafe' ? 'xicara' : ''; }
      else if (c.tipo === 'abraco') { const f = (Math.sin(t * .32 + 1) + 1) / 2, d = mix(1.5, .42, Math.min(1, f * 1.6)); p.x = c.x + c.lado * d / 2; p.z = c.z; p.r = c.lado < 0 ? Math.PI / 2 : -Math.PI / 2; p.andando = f < .55; p.vel = .7; if (p.andando) p.passada += dt * 2.6; p.gesto = f >= .55 ? 'abraco' : ''; }
      else if (c.tipo === 'lixo') { p.x = c.x; p.z = c.z; p.r = -.6; p.andando = false; p.gesto = 'pegar-lixo'; }
      else if (c.tipo === 'varrer') { p.x = c.x + Math.sin(t * .22) * 1.6; p.z = c.z; p.r = Math.cos(t * .22) >= 0 ? 1.1 : -1.1; p.andando = false; p.gesto = 'varrer'; }
    }
  }
  passo(dt, chuva, n) { const [f, tf] = this.cid.sinal(); this._t = (this._t || 0) + dt; this.cenas(dt, this._t); this.n = Math.min(n, this.l.length); for (let i = 0; i < this.n; i++) { const p = this.l[i]; if (p.cenaRua) continue; const N = this.nos[p.ate]; let v = p.v0 * (1 + chuva * (p.temGuarda ? .15 : .7)); p.guarda = p.temGuarda && chuva > .1; p.andando = false;
      if (p.espera) { const ok = p.cruz === 1 ? f === 0 : f === 2; if (!(ok && tf < 5)) { const r = Math.atan2(N.x - p.x, N.z - p.z); p.r += (((r - p.r + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 6); continue; } p.espera = false; }
      if (p.cruz >= 0) { v = Math.max(v, 1.9); p.y = Math.abs(p.x - this.nos[p.de].x) + Math.abs(p.z - this.nos[p.de].z) > 2.6 && Math.abs(p.x - N.x) + Math.abs(p.z - N.z) > 2.6 ? .02 : .16; } else p.y = Math.abs(p.x) < 42 && p.z > -26 && p.z < 32 ? .19 : .16;
      const lx = p.cruz < 0 ? p.lat : p.lat * .8, dx = N.x + lx - p.x, dz = N.z + lx - p.z, d = Math.hypot(dx, dz); if (d < .2) { const ant = p.de; p.de = p.ate; const op = this.nos[p.de].l.filter((e) => e[0] !== ant); const lista = op.length ? op : this.nos[p.de].l; let e = um(lista); if (Math.hypot(this.nos[e[0]].x, this.nos[e[0]].z - 20) > 62) e = um(lista); p.ate = e[0]; p.cruz = e[1]; p.espera = e[1] >= 0; continue; }
      const r = Math.atan2(dx, dz); p.r += (((r - p.r + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 6); p.x += dx / d * v * dt; p.z += dz / d * v * dt; p.andando = true; p.vel = v; p.passada += v * dt * 3.9; } }
}
export { postos };
