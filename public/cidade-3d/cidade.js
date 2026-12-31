import { THREE, Obra, pintado, unit, rnd, entre, um, mix, lim, tela, texBrilho } from './base.js';
import { fachadas, ramo, carros } from './texturas.js';
import { casas } from './casas.js';

export const VX = [-156, -52, 52, 156], VZ = [-114, -36, 42, 120], R = 8; // eixos das avenidas
export const QUADRAS = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) QUADRAS.push({ i, j, x0: VX[i] + R, x1: VX[i + 1] - R, z0: VZ[j] + R, z1: VZ[j + 1] - R });

// copa feita de ramos fotografados, com sombra suave para fora e balanço do vento
const vento = { t: { value: 0 }, f: { value: .35 } };
function copa() {
  const o = new Obra(); let q = 5; const r = () => (q = (q * 16807) % 2147483647) / 2147483647, g = new THREE.PlaneGeometry(1, 1), cl = [[0, 3.5, 0, 1.25], [.85, 3.05, .35, .85], [-.8, 3.1, -.25, .9], [.1, 4.4, -.2, .8], [-.2, 2.95, .85, .75], [.2, 3, -.9, .75]];
  cl.forEach(([x, y, z, s]) => { for (let i = 0; i < 9; i++) { const a = i * 2.4 + r(), b = (i / 8 - .5) * 2, h = Math.sqrt(Math.max(.05, 1 - b * b)) * .72 * s, py = y + b * .7 * s, l = Math.min(1.25, .8 + (py - 2.2) * .16 + r() * .16); o.add(g, x + Math.cos(a) * h, py, z + Math.sin(a) * h, 1.7 * s, 1.7 * s, 1, new THREE.Color(l, l, l), r() * 6.28, (r() - .5) * 1.6, r() * 6.28, 1); } });
  const G = o.geo(), p = G.attributes.position, n = G.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i) - 2.9, p.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return G;
}
function folhagem() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: ramo.map, alphaMap: ramo.alfa, alphaTest: .42, side: THREE.DoubleSide, emissiveMap: ramo.map, emissive: '#000000' });
  m.onBeforeCompile = (s) => { s.uniforms.uT = vento.t; s.uniforms.uF = vento.f;
    s.vertexShader = 'uniform float uT, uF;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float fase=instanceMatrix[3].x*.21+instanceMatrix[3].z*.17; float alto=max(0.,position.y-1.6); transformed.x+=(sin(uT*1.3+fase)*.045*alto+sin(uT*4.1+fase+position.y*3.+position.z*2.)*.035)*uF; transformed.z+=sin(uT*1.1+fase*1.3)*.03*alto*uF;');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); };
  return m;
}

const bolota = () => { const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position, v = [], ix = []; for (let i = 0; i < p.count; i++) { let k = v.findIndex((a) => Math.hypot(a[0] - p.getX(i), a[1] - p.getY(i), a[2] - p.getZ(i)) < 1e-3); if (k < 0) k = v.push([p.getX(i), p.getY(i), p.getZ(i)]) - 1; ix.push(k); } const s = new THREE.BufferGeometry(), f = new Float32Array(v.flat()); s.setAttribute('position', new THREE.BufferAttribute(f, 3)); s.setAttribute('normal', new THREE.BufferAttribute(f.slice(), 3)); s.setIndex(ix); return s; };
export class Cidade {
  constructor(cena, ceu, meu = 0) {
    this.cena = cena; this.ceu = ceu; this.meu = meu; this.t = 0;
    const o = new Obra(), via = new Obra(), lit = new Obra(), torres = [...fachadas, ...casas].map(() => new Obra()); let nT = 0; this.luzes = []; this.pocas = []; this.arv = []; this.moita = []; this.flor = []; this.semaforos = []; this.solidos = [];
    via.camada = 1; via.chao(0, 0, 0, 900, 900, '#565a5f'); via.camada = 0;
    const marca = (x, z, w, d, c = '#e4e6e6') => via.chao(x, .025, z, w, d, c);
    const livre = (v, l) => l.every((e) => Math.abs(v - e) > R + 4.4);
    for (const x of VX) for (let z = -210; z < 214; z += 6) if (livre(z, VZ)) { for (const s of [-3.7, 3.7]) marca(x + s, z, .16, 2.8); if (livre(z + 3, VZ)) for (const s of [-.16, .16]) marca(x + s, z + 1.5, .12, 6, '#d9a93a'); }
    for (const z of VZ) for (let x = -250; x < 254; x += 6) if (livre(x, VX)) { for (const s of [-3.7, 3.7]) marca(x, z + s, 2.8, .16); if (livre(x + 3, VX)) for (const s of [-.16, .16]) marca(x + 1.5, z + s, 6, .12, '#d9a93a'); }
    for (const x of VX) for (const z of VZ) { for (let i = -6; i <= 6; i++) for (const s of [-1, 1]) { marca(x + i * 1.18, z + s * 10.2, .62, 3); marca(x + s * 10.2, z + i * 1.18, 3, .62); }
      marca(x + 3.8, z + 12.9, 7, .35); marca(x - 3.8, z - 12.9, 7, .35); marca(x + 12.9, z - 3.8, .35, 7); marca(x - 12.9, z + 3.8, .35, 7);
      for (const [a, c, r, eixo] of [[9, 9.2, 0, 0], [-9, -9.2, Math.PI, 0], [9.2, -9, Math.PI / 2, 1], [-9.2, 9, -Math.PI / 2, 1]]) this.poste(o, x + a, z + c, r, eixo); }
    // quadras
    // cada torre tem volume, embasamento, coroamento e pele próprios
    const T = (l, x, z, w, d, h, cor) => {
      const n = nT++, forma = n % 6, base = n % 4, pele = [3, l, 4, l, 3, (l + 1) % 3][forma], cx = (l === 1 || pele > 2) && !(pele === 1) ? ['#c6d6e2', '#b4cbdc', '#d3dee6'][n % 3] : cor, rep = [24, 26, 20, 15, 18][pele] * [1, 1.18, .86][n % 3];
      this.solidos.push([x, z, w / 2 + 1.2, d / 2 + 1.2]); const vol = (a, y0, c, b, e, y1) => { torres[pele].add(unit.box, a, (y0 + y1) / 2, c, b, y1 - y0, e, cx, 0, 0, 0, rep); o.cx(a, y1, c, b + .3, .7, e + .3, '#98a1aa'); }, y0 = 5.5, H = h + 3;
      if (forma === 1) { vol(x, y0, z, w, d, h * .52); vol(x, h * .52 + .7, z, w * .8, d * .8, h * .8); vol(x, h * .8 + .7, z, w * .56, d * .56, H); o.tubo(x, H, z, .18, 9, '#87909a'); }
      else if (forma === 2) { vol(x - w * .18, y0, z, w * .64, d, H); vol(x + w * .33, y0, z + d * .06, w * .34, d * .84, h * .72); }
      else if (forma === 3) { vol(x, y0, z, w, d, H); for (let i = 0; i <= Math.round(w / 2.6); i++) for (const s of [-1, 1]) o.cx(x - w / 2 + i * w / Math.round(w / 2.6), y0, z + s * (d / 2 + .22), .22, H - y0 + 2.2, .5, '#c3cad1'); for (let i = 0; i <= Math.round(d / 2.6); i++) for (const s of [-1, 1]) o.cx(x + s * (w / 2 + .22), y0, z - d / 2 + i * d / Math.round(d / 2.6), .5, H - y0 + 2.2, .22, '#c3cad1'); }
      else if (forma === 4) { vol(x, y0, z, w * .94, d * .94, H); for (let y = y0 + 3.6; y < H - 2; y += 7.2) o.cx(x, y, z, w + .5, .42, d + .5, '#d9dde2'); }
      else if (forma === 5) { vol(x, y0, z, w, d, h * .84); vol(x + w * .14, h * .84 + .7, z - d * .1, w * .7, d * .74, H); for (let i = 0; i < 5; i++) o.add(unit.ico, x - w * .4 + (i % 2) * 1.2, h * .84 + 1.4, z - d * .4 + i * d * .2, 2, 1.7, 2, i % 2 ? '#4f8a4c' : '#3f7441', i); }
      else { vol(x, y0, z, w, d, H); for (const s of [-1, 1]) { o.cx(x, H + .7, z + s * d / 2, w + .3, 2.6, .25, '#aab1b8'); o.cx(x + s * w / 2, H + .7, z, .25, 2.6, d + .3, '#aab1b8'); } }
      if (forma !== 1) { o.cx(x + w * .15, H + .7, z, w * .3, 2, d * .32, '#87909a'); o.cx(x - w * .16, H + .7, z - d * .16, w * .18, 1.3, d * .2, '#8f969d'); o.tubo(x - w * .1, H + .7, z + d * .2, .07, 4 + n % 3 * 2, '#87909a'); }
      const quente = ['#c79a63', '#8b98a3', '#d2ad7d', '#a98d6b'][base], pedra = ['#b9b4a9', '#8f969d', '#d9cfc0', '#87909a'][base]; o.cx(x, .15, z, w + 1.2, .5, d + 1.2, pedra); lit.cx(x, .65, z, w + .1, 4.2, d + .1, quente); o.cx(x, 4.8, z, w + 1.4, .75, d + 1.4, pedra);
      const passo = [2.2, 4.4, 3.1, 1.5][base], lg = [.28, .8, .5, .12][base], cp = [pedra, pedra, '#c7b8a4', '#2f363e'][base];
      for (let i = 0, k = Math.round(w / passo); i <= k; i++) for (const s of [-1, 1]) o.cx(x - w / 2 + i * w / k, .65, z + s * (d / 2 + .2), lg, 4.2, .5, cp); for (let i = 0, k = Math.round(d / passo); i <= k; i++) for (const s of [-1, 1]) o.cx(x + s * (w / 2 + .2), .65, z - d / 2 + i * d / k, .5, 4.2, lg, cp);
      for (const s of [-1, 1]) { o.cx(x, 3.1, z + s * (d / 2 + .16), w, .14, .16, '#2f363e'); o.cx(x, 3.7, z + s * (d / 2 + 1.5), Math.min(7, w * .4), .18, 2.4, ['#2b3037', '#3f5674', '#5a4636', '#d9dde2'][base]); } };
    this.predio = (x, z, w, d, n, e, op = {}) => this.casa(o, lit, torres, x, z, w, d, n, e, op);
    for (const q of QUADRAS) {
      const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, w = q.x1 - q.x0, d = q.z1 - q.z0, meio = q.i === 1 && q.j === 1;
      o.cx(cx, 0, cz, w, .15, d, meio ? '#cfd3d8' : '#b9b6af'); if (!meio) o.cx(cx, .15, cz, w - 7, .04, d - 7, '#6f9459');
      for (let x = q.x0 + 6; x < q.x1 - 3; x += 9.4) for (const z of [q.z0 + 1.1, q.z1 - 1.1]) this.rua(o, lit, x, z, z < cz ? Math.PI : 0, meio && z > cz && Math.abs(Math.abs(x) - 17) < 5);
      for (let z = q.z0 + 6; z < q.z1 - 3; z += 9.4) for (const x of [q.x0 + 1.1, q.x1 - 1.1]) this.rua(o, lit, x, z, x < cx ? -Math.PI / 2 : Math.PI / 2);
    }
    const P = this.predio;
    P(-98, -66, 24, 18, 11, 1, { ala: 2, topo: 2 }); P(-126, -88, 18, 18, 8, 0); P(-74, -92, 18, 16, 9, 4, { topo: 1 }); P(-128, -58, 16, 14, 6, 3); P(-72, -58, 16, 13, 6, 0, { topo: 1 });
    P(-27, -68, 19, 16, 9, 0, { topo: 2 }); P(3, -84, 18, 18, 12, 1, { topo: 2, ala: 4 }); P(31, -66, 19, 15, 8, 2, { topo: 1 }); P(-28, -96, 20, 12, 7, 4); P(33, -95, 18, 13, 9, 3);
    P(77, -64, 20, 18, 10, 4, { topo: 2 }); P(108, -82, 22, 18, 12, 1, { ala: 0, topo: 1 }); P(133, -58, 16, 16, 7, 0, { topo: 1 }); P(80, -95, 17, 14, 7, 2);
    P(-79, -16, 18, 15, 7, 0, { topo: 2 }); P(-108, -12, 20, 16, 9, 1, { ala: 3, topo: 1 }); P(-134, 12, 15, 17, 6, 4); P(-101, 12, 15, 11, 5, 2, { topo: 1 });
    P(80, -14, 18, 15, 7, 3, { topo: 2 }); P(110, -12, 20, 17, 9, 0, { ala: 1, topo: 1 }); P(136, 14, 15, 17, 6, 1, { topo: 1 }); P(102, 13, 14, 11, 5, 4);
    P(-110, 86, 22, 16, 6, 1, { topo: 1 }); P(-76, 96, 16, 14, 5, 0); P(112, 86, 22, 16, 6, 4, { topo: 1 }); P(77, 97, 16, 13, 5, 2);
    // jardins e caminhos entre os prédios
    for (const q of QUADRAS) { if (q.i === 1) continue; o.chao((q.x0 + q.x1) / 2, .2, (q.z0 + q.z1) / 2, q.x1 - q.x0 - 7, 3.4, '#b7ab9a'); o.chao((q.x0 + q.x1) / 2, .201, (q.z0 + q.z1) / 2, 3.4, q.z1 - q.z0 - 7, '#b7ab9a'); for (let i = 0, k = 0; i < 90 && k < 15; i++) { const x = entre(q.x0 + 6, q.x1 - 6), z = entre(q.z0 + 6, q.z1 - 6); if (this.solidos.some(([a, b, w, d]) => Math.abs(x - a) < w + 2 && Math.abs(z - b) < d + 2.6) || Math.abs(x - (q.x0 + q.x1) / 2) < 3 || Math.abs(z - (q.z0 + q.z1) / 2) < 3 || (q.j === 1 && z > 20)) continue; k++; this.arv.push([x, .19, z, entre(.95, 1.35)]); if (k % 2) this.moita.push([x + 1.3, .3, z + .8, entre(.3, .5)]); } }
    this.solidos.push([0, 0, 43, 27]);
    
this.contato();
    this.arredores(o, lit, torres);
    this.lojas(o, lit); this.praca(o, lit); this.parque(o, lit);
    // fachadas das torres: desenho próprio, com janelas que acendem
    const peles = [...fachadas, ...casas.map((c) => c.mapa)];
    this.matTorre = torres.map((_, k) => new THREE.MeshLambertMaterial({ vertexColors: true, map: peles[k][0], emissiveMap: peles[k][1], emissive: '#ffffff', emissiveIntensity: 0, envMap: ceu.alvoCubo.texture, combine: THREE.MixOperation, reflectivity: [.2, .2, .08, .46, .4][k] ?? .03 }));
    this.matTorre.forEach((m, k) => m.color.setScalar(k > 4 ? 1.08 : k > 2 ? 1.15 : 1.6));
    torres.forEach((t, k) => { if (t.p.length) { const m = t.malha(this.matTorre[k], k > 4); cena.add(m); } });
    this.matVia = pintado(0, { envMap: ceu.alvoCubo.texture, combine: THREE.MixOperation, reflectivity: 0 }); this.matO = pintado(0); this.matLit = new THREE.MeshBasicMaterial({ vertexColors: true });
    const v = via.malha(this.matVia, false); cena.add(v, o.malha(this.matO), lit.malha(this.matLit, false));
    this.plantar(); this.luzNoturna(); this.lampadas(); this.frota();
  }
  // prédio residencial: loja no térreo, andares com laje, sacadas com plantas e cobertura verde
  casa(o, lit, torres, x, z, w, d, n, e, op) {
    const E = casas[e], F = torres[fachadas.length + e], a = 3.1, y0 = 4.6, k = this.nCasa = (this.nCasa ?? 0) + 1, rec = op.topo ?? 0, H = y0 + n * a, B = E.laje; this.solidos.push([x, z, w / 2 + 1.2, d / 2 + 1.2]);
    const vol = (cx, cz, W, D, y, na, F2 = F) => F2.add(unit.box, cx, y + na * a / 2, cz, W, na * a, D, '#ffffff', 0, 0, 0, [Math.round(W / a) / 4, Math.round(D / a) / 4, na / 4, (k % 4) / 4]);
    const verde = (cx, cz, W, D, y) => { for (const [px, pz, l, r] of [[0, D / 2 - .55, W, 0], [0, -D / 2 + .55, W, 0], [W / 2 - .55, 0, D, 1], [-W / 2 + .55, 0, D, 1]]) { o.cx(cx + px, y, cz + pz, r ? .8 : l - .4, .55, r ? l - .4 : .8, B); for (let i = 1.2; i < l - 1; i += 2.1) { const s = entre(.34, .56), t = i - l / 2; this.moita.push([cx + px + (r ? 0 : t), y + .5, cz + pz + (r ? t : 0), s]); } } };
    vol(x, z, w, d, y0, n - rec); for (let i = 0; i <= n - rec; i++) o.cx(x, y0 + i * a - .16, z, w + .5, .24, d + .5, B);
    if (op.ala !== undefined) { const m = Math.max(3, n - 4), W = w * .5, s = k % 2 ? 1 : -1; vol(x + s * w * .36, z + d * .34, W, d * .62, y0, m, torres[fachadas.length + op.ala]); for (let i = 0; i <= m; i++) o.cx(x + s * w * .36, y0 + i * a - .14, z + d * .34, W + .4, .2, d * .62 + .4, casas[op.ala].laje); o.cx(x + s * w * .36, .15, z + d * .34, W, y0, d * .62, casas[op.ala].p); verde(x + s * w * .36, z + d * .34, W, d * .62, y0 + m * a + .1); }
    // sacadas empilhadas
    const cols = Math.max(2, Math.round(w / a)); for (const s of [-1, 1]) for (let c = 0; c < cols; c++) { if ((c + e + (k % 4)) % 2) continue; const px = x - w / 2 + (c + .5) * w / cols, pz = z + s * (d / 2 + .8); for (let i = 0; i < n - rec; i++) { const y = y0 + i * a; o.cx(px, y - .1, pz, w / cols * 1.02, .2, 1.7, B); if (e === 1 || e === 3) { o.cx(px, y + .1, pz + s * .8, w / cols, .92, .05, '#a9c0cf'); o.cx(px, y + 1.02, pz + s * .8, w / cols, .06, .09, '#4b535c'); } else { o.cx(px, y + .98, pz + s * .8, w / cols, .07, .08, '#2f363e'); for (let b = -2; b <= 2; b++) o.cx(px + b * w / cols / 5, y + .1, pz + s * .8, .04, .9, .04, '#2f363e'); } if ((i * 7 + c * 3 + k) % 3 === 0) this.moita.push([px + entre(-.7, .7), y + .5, pz + s * .45, entre(.3, .5)]); } }
    for (const s of [-1, 1]) if (d > 14) for (let i = 1; i < n - rec; i += 1) { const y = y0 + i * a; o.cx(x + s * (w / 2 + .6), y - .1, z + d * .12, 1.3, .2, 3.4, B); o.cx(x + s * (w / 2 + 1.2), y + .1, z + d * .12, .06, .9, 3.4, e === 0 || e === 4 ? '#2f363e' : '#a9c0cf'); }
    let yt = y0 + (n - rec) * a, W = w, D = d; for (let i = 0; i < rec; i++) { verde(x, z, W, D, yt + .1); W -= 4.4; D -= 4; vol(x, z, W, D, yt, 1); o.cx(x, yt + a - .1, z, W + 1.6, .3, D + 1.6, B); yt += a; }
    if (!rec) { for (const s of [-1, 1]) { o.cx(x, yt, z + s * d / 2, w + .3, 1, .22, B); o.cx(x + s * w / 2, yt, z, .22, 1, d + .3, B); } } verde(x, z, W, D, yt + .15);
    o.cx(x + W * .12, yt, z - D * .1, Math.min(5, W * .4), 2.6, Math.min(4, D * .4), '#d9dde2'); o.cil(x - W * .2, yt, z - D * .15, 1.1, 2, '#8fa3b5'); o.tubo(x + W * .2, yt + 2.6, z - D * .1, .05, 3, '#87909a');
    // térreo com vitrines, toldos e luz quente
    const pedra = ['#d9cfc0', '#c3cad1', '#8f969d', '#d8d3ca', '#c7b8a4'][e]; o.cx(x, .15, z, w + 1.2, .4, d + 1.2, pedra); lit.cx(x, .55, z, w - .2, 3.5, d - .2, '#c98f55'); o.cx(x, 3.95, z, w + .9, .7, d + .9, pedra);
    for (const [l, r] of [[w, 0], [d, 1]]) { const q = Math.round(l / 3.4); for (let i = 0; i <= q; i++) for (const s of [-1, 1]) { const t = -l / 2 + i * l / q; o.cx(r ? x + s * w / 2 : x + t, .4, r ? z + t : z + s * d / 2, .42, 3.7, .42, pedra); if (i < q) { const u = t + l / q / 2; o.cx(r ? x + s * (w / 2 + .02) : x + u, .5, r ? z + u : z + s * (d / 2 + .02), r ? .1 : .08, 3.4, r ? .08 : .1, '#2f363e'); o.cx(r ? x + s * (w / 2 + .02) : x + u, 2.9, r ? z + u : z + s * (d / 2 + .02), r ? .1 : l / q, .08, r ? l / q : .1, '#2f363e'); if ((i + k) % 2 === 0) o.add(unit.box, r ? x + s * (w / 2 + .95) : x + u, 3.35, r ? z + u : z + s * (d / 2 + .95), r ? 1.7 : l / q - .3, .07, r ? l / q - .3 : 1.7, ['#23415f', '#8a3f32', '#e9e4da', '#2f5d50', '#b07a34'][(k + i) % 5], 0, r ? 0 : s * .28, r ? -s * .28 : 0); } } }
    for (const s of [-1, 1]) for (let i = 2; i < w - 1; i += 3.2) if (rnd() > .35) { o.cx(x - w / 2 + i, .15, z + s * (d / 2 + 1.1), 1.5, .5, .6, '#8f877b'); this.moita.push([x - w / 2 + i, .75, z + s * (d / 2 + 1.1), .42]); }
    this.pocas.push([x, z + d / 2 + 2, 13], [x, z - d / 2 - 2, 13]);
  }
  // bairro em volta: prédios baixos, casas com telhado, árvores e morros com luzes
  arredores(o, lit, torres) {
    const fora = (x, z, m = 0) => Math.abs(x) > 168 + m || Math.abs(z) > 132 + m, F = fachadas.length, tel = ['#a8583c', '#8f4a35', '#b56a48', '#7a6a5c'], par = ['#e9e4da', '#d9cfc0', '#e6d2b0', '#c7ccd1', '#d9a98a'];
    o.chao(0, .03, -262, 1100, 258, '#5d8a4b'); o.chao(0, .03, 262, 1100, 258, '#5d8a4b'); for (const s of [-1, 1]) o.chao(s * 360, .03, 0, 384, 266, '#5d8a4b');
    for (let i = 0; i < 74; i++) { const a = i / 74 * 6.283 + entre(-.03, .03), r = entre(178, 268), x = Math.cos(a) * r * 1.12, z = Math.sin(a) * r * .9; if (!fora(x, z, 12)) continue; const n = Math.floor(entre(4, 13)), w = entre(13, 20), d = entre(12, 17), e = i * 3 % 5; torres[F + e].add(unit.box, x, n * 1.55, z, w, n * 3.1, d, '#ffffff', 0, 0, 0, [Math.round(w / 3.1) / 4, Math.round(d / 3.1) / 4, n / 4, i % 4 / 4]); o.cx(x, n * 3.1, z, w + .5, .7, d + .5, casas[e].laje); o.cx(x + 2, n * 3.1 + .7, z, 4, 2.4, 4, '#c3cad1'); }
    for (let i = 0; i < 6; i++) { const a = -2.62 + i * .42, r = entre(222, 236), h = entre(36, 52), x = Math.cos(a) * r, z = Math.sin(a) * r; const y = this.morro(x, z) * .8; torres[i % 3].add(unit.box, x, y + h / 2, z, 20, h, 18, ['#c6ccd2', '#a9b7c4', '#d0c8bc'][i % 3], 0, 0, 0, 22); }
    const telha = new THREE.CylinderGeometry(.02, .72, 1, 4, 1).rotateY(Math.PI / 4); for (let i = 0; i < 210; i++) { const a = rnd() * 6.283, r = entre(172, 330), x = Math.cos(a) * r * 1.1, z = Math.sin(a) * r * .9; if (!fora(x, z, 4)) continue; const w = entre(7, 11), d = entre(6, 9), h = entre(3, 6.5), y = this.morro(x, z); o.cx(x, y - 2, z, w, h + 2, d, um(par)); o.add(telha, x, y + h + 1.1, z, w * 1.06, 2.2, d * 1.06, um(tel)); if (i % 2) lit.cx(x + 1.4, y + 1.2, z + d / 2 + .02, 1.5, 1.2, .05, '#ffcf8f'); }
    // morros
    const N = 96, M = 9, p = [], c = [], ix = [], cor = new THREE.Color(); for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const a = i / N * 6.2832, r = 232 + j * 30, x = Math.cos(a) * r * 1.1, z = Math.sin(a) * r * .95, y = this.morro(x, z); p.push(x, y, z); cor.set(['#4f7a42', '#5d8a4b', '#44703c', '#6a9150'][(i * 7 + j * 5) % 4]).multiplyScalar(.8 + Math.min(.3, y * .008)); c.push(cor.r, cor.g, cor.b); if (j < M && i < N) { const k = j * (N + 1) + i; ix.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); const h = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); h.matrixAutoUpdate = false; this.cena.add(h);
    // copas distantes: volumes simples, uma chamada só
    const n = 2600, t = this.mLonge = new THREE.InstancedMesh(bolota(), this.matLonge = new THREE.MeshLambertMaterial(), n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); let k = 0; for (let i = 0; i < 7000 && k < n; i++) { const a = rnd() * 6.283, r = entre(150, 400), x = Math.cos(a) * r * 1.1, z = Math.sin(a) * r * .92; if (!fora(x, z)) continue; const s = entre(2.2, 4.6), y = this.morro(x, z); t.setMatrixAt(k, m.compose(new THREE.Vector3(x, y + s * .8, z), q.setFromEuler(e.set(rnd() * 3, rnd() * 6, 0)), new THREE.Vector3(s * 1.15, s, s * 1.15))); t.setColorAt(k++, cor.set(um(['#3d6a30', '#4c7a39', '#33592b', '#5d8440', '#456f34']))); } t.count = this.nLonge = k; t.frustumCulled = false; this.cena.add(t);
    for (let i = 0; i < 260; i++) { const a = rnd() * 6.283, r = entre(190, 360), x = Math.cos(a) * r * 1.1, z = Math.sin(a) * r * .92; if (fora(x, z)) this.luzes.push([x, this.morro(x, z) + entre(3, 7), z, .3]); }
  }
  morro(x, z) { const r = Math.hypot(x / 1.1, z / .95), a = Math.atan2(z, x), k = lim((r - 240) / 170, 0, 1); return k * k * (3 - 2 * k) * (34 + 22 * Math.sin(a * 3 + 1.2) + 15 * Math.sin(a * 7 + 4) + 6 * Math.sin(a * 17)) * (z < 60 ? .66 : .4) + .02; }
  // canteiro de contorno curvo com meio-fio, gramado abaulado, flores e árvores
  canteiro(o, lit, cx, cz, rx, rz, giro, h, arv, forma = 0) {
    const n = 44, pt = (f, y) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.2832, k = 1 + .1 * Math.sin(a * 2 + forma) + .05 * Math.sin(a * 3 + forma * 2), x = Math.cos(a) * (rx * k - f), z = Math.sin(a) * (rz * k - f), c = Math.cos(giro), s = Math.sin(giro); return [cx + x * c + z * s, y, cz - x * s + z * c]; });
    const tira = (A, B, cor) => { const p = [], ix = []; for (let i = 0; i <= n; i++) p.push(...A[i % n], ...B[i % n]); for (let i = 0; i < n; i++) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); o.add(g, 0, 0, 0, 1, 1, 1, cor); };
    const y = .18; tira(pt(0, y + h), pt(0, y), '#ddd8cd'); tira(pt(.34, y + h), pt(0, y + h), '#ddd8cd'); tira(pt(.4, y + h - .08), pt(.34, y + h), '#ddd8cd'); let ant = pt(.4, y + h - .08); for (const [f, s] of [[.32, .1], [.66, .2], [1, .24]]) { const at = ant.map((_, i) => { const b = pt(.4, 0)[i]; return [cx + (b[0] - cx) * (1.0001 - f), y + h - .08 + s, cz + (b[2] - cz) * (1.0001 - f)]; }); tira(at, ant, '#6f9459'); ant = at; }
    const dentro = (f, a) => { const x = Math.cos(a) * rx * f, z = Math.sin(a) * rz * f, c = Math.cos(giro), s = Math.sin(giro); return [cx + x * c + z * s, cz - x * s + z * c]; };
    const m = Math.round(rx * rz * .9); for (let i = 0; i < m; i++) { const [x, z] = dentro(.22 + .34 * rnd() * (1 + .3 * Math.sin(i)), forma + 1 + i / m * 3.6); if (i % 3 === 0) this.moita.push([x, y + h + .12, z, entre(.16, .26), '#a9c46a']); else this.flor.push([x, y + h + .2, z, entre(.8, 1.3), um(['#ff9db0', '#ffffff', '#ffd45e', '#e88ad0', '#ff7f6b', '#ffb3d1'])]); } for (let i = 0; i < n; i += 2) { const [x, z] = dentro(.86, i / n * 6.283); this.moita.push([x, y + h + .1, z, entre(.2, .3), um(['#a9c46a', '#8fb35a', '#cfe08a'])]); }
    for (let i = 0; i < arv; i++) { const [x, z] = dentro(.55, forma + 4.4 + i * 1.1); this.arv.push([x, y + h, z, entre(.85, 1.2)]); this.pocas.push([x, z, 5.5]); this.luzes.push([x, y + h + .5, z, .3]); }
  }
  mesinhas(o, x, z, cor) { o.cil(x, .92, z, .55, .05, '#a87a4f'); o.tubo(x, .18, z, .05, .75, '#39414a'); o.cil(x, .18, z, .3, .04, '#39414a'); const s = new THREE.ConeGeometry(.5, 1, 8, 1, true); o.add(s, x, 2.75, z, 3, .55, 3, cor, .39); o.add(s, x, 2.72, z, 2.98, -.5, 2.98, cor, .39); o.tubo(x, .9, z, .03, 2.1, '#e8e8e8'); for (let i = 0; i < 4; i++) { const a = i * 1.571 + .5, cx = x + Math.sin(a) * .98, cz = z + Math.cos(a) * .98; o.cx(cx, .6, cz, .42, .05, .42, '#a87a4f', a); o.cx(cx + Math.sin(a) * .2, .65, cz + Math.cos(a) * .2, .42, .45, .05, '#a87a4f', a); for (const [u, v] of [[-.17, -.17], [.17, -.17], [-.17, .17], [.17, .17]]) o.cx(cx + u, .18, cz + v, .035, .43, .035, '#6d4a30'); } o.cil(x + .2, .97, z, .04, .09, '#ffffff'); o.cil(x - .2, .97, z + .1, .04, .09, '#ffffff'); }
  // em aparelho fraco a cidade usa menos arbustos e menos copas distantes
  detalhe(n) { const k = [.42, .72, .92, 1][n] ?? 1; this.mMoita.count = Math.round(this.moita.length * k); this.mLonge.count = Math.round(this.nLonge * k); }
  // sombra de contato: nenhum prédio flutua
  contato() {
    const t = tela(128, 128, (c, w) => { c.clearRect(0, 0, w, w); c.filter = 'blur(7px)'; c.fillStyle = '#000'; c.fillRect(20, 20, w - 40, w - 40); }), l = [...this.solidos, [[0, 0, 42.5, 26.7]]], m = new THREE.InstancedMesh(unit.plano, new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), l.length), a = new THREE.Matrix4();
    l.forEach(([x, z, w, d], i) => m.setMatrixAt(i, a.makeScale(w * 2 * 1.3, 1, d * 2 * 1.36).setPosition(x, .222, z))); m.frustumCulled = false; m.renderOrder = .2; this.cena.add(m);
  }
  poste(o, x, z, r, eixo) { const s = Math.sin(r), c = Math.cos(r); o.tubo(x, .1, z, .09, 5.4, '#2f363e'); o.cx(x - c * 2.6, 5.3, z + s * 2.6, 5.2, .1, .1, '#2f363e', r); for (const k of [2.4, 4.9]) { o.cx(x - c * k, 4.45, z + s * k, .34, 1, .3, '#1b2026', r); this.semaforos.push({ x: x - c * k + s * .17, z: z + s * k + c * .17, y: 4.95, eixo }); } }
  rua(o, lit, x, z, r, livre) {
    const n = this.nr = (this.nr ?? 0) + 1; if (livre) return;
    if (n % 3 === 0) { const s = Math.sin(r), c = Math.cos(r); o.tubo(x, .15, z, .07, 6, '#39414a'); o.cx(x + s * .9, 6.1, z + c * .9, .14, .08, 1.9, '#39414a', r); lit.cx(x + s * 1.6, 6.04, z + c * 1.6, .22, .06, .6, '#ffd9a0', r); this.luzes.push([x + s * 1.6, 5.95, z + c * 1.6, 1]); this.pocas.push([x + s * 2.4, z + c * 2.4, 13]); }
    else { o.cx(x, .15, z, 1.7, .05, 1.7, '#7a6a55'); this.arv.push([x, .15, z, entre(.85, 1.15)]); }
  }
  lojas(o, lit) {
    const nomes = ['Cafeteria', 'Livraria', 'Farmácia', 'Mercado', 'Padaria', 'Ateliê', 'Floricultura', 'Restaurante'], cores = ['#8a4b34', '#2f5d50', '#e9e4da', '#c28a3a', '#a5563c', '#3f5674', '#5d7f52', '#6b3f3a'];
    const pos = []; for (let k = 0; k < 4; k++) pos.push([-70 - k * 12.4, 27.5, 0], [70 + k * 12.4, 27.5, 0]); for (let k = 0; k < 4; k++) pos.push([-70 - k * 12.4, 58, Math.PI], [70 + k * 12.4, 58, Math.PI]);
    pos.forEach(([x, z, r], k) => { this.solidos.push([x, z - Math.cos(r), 6.3, 5]); const s = Math.cos(r), h = 4.4 + (k % 3) * 1.7, cor = ['#d9cfc0', '#c7b8a4', '#e6e1d8', '#b7a18a'][k % 4]; o.cx(x, .15, z - s * 1, 11.6, h, 9, cor); o.cx(x, h + .1, z - s * 1, 12, .35, 9.4, '#8f877b'); lit.cx(x, .6, z + s * 3.52, 9.6, 2.3, .06, '#f0b46c'); for (let i = -2; i <= 2; i++) o.cx(x + i * 2.4, .4, z + s * 3.58, .12, 2.6, .1, '#2f363e'); o.add(unit.box, x, 3.15, z + s * 4.3, 10, .08, 1.7, cores[k % 8], 0, s * .3); if (h > 5) for (let i = -1; i <= 1; i++) lit.cx(x + i * 3.4, 4.2, z + s * 3.52, 1.5, 1.2, .06, '#d99c58');
      const t = tela(256, 48, (c, w, a) => { c.fillStyle = cores[k % 8]; c.fillRect(0, 0, w, a); c.fillStyle = ['#e9e4da'].includes(cores[k % 8]) ? '#1f7a4a' : '#fff8ec'; c.font = '600 30px Archivo, Segoe UI, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(nomes[k % 8], w / 2, a / 2 + 2); });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1), new THREE.MeshBasicMaterial({ map: t })); p.position.set(x, 3.86, z + s * 3.6); p.rotation.y = r; (this.placas ??= []).push(p.material); this.cena.add(p);
      if (k % 4 === 0) for (const i of [-3, 0, 3]) { o.cil(x + i, .8, z + s * 6.4, .4, .05, '#d9d2c5'); o.tubo(x + i, .15, z + s * 6.4, .04, .66, '#39414a'); o.add(unit.cone, x + i, 2.5, z + s * 6.4, 2.2, .5, 2.2, cores[k % 8]); o.tubo(x + i, .8, z + s * 6.4, .025, 1.6, '#e8e8e8'); }
      this.pocas.push([x, z + s * 5.4, 11]); });
  }
  praca(o, lit) {
    // escritório ocupa o quarteirão inteiro; sobra só a calçada frontal e o ponto de ônibus
    o.cx(0, .15, 30.5, 88, .03, 7, '#b7ab9a'); this.vagas = [];
    const cv = new THREE.CatmullRomCurve3([[-30, 0, 32.8], [-12, 0, 33.4], [12, 0, 33.4], [30, 0, 32.8]].map((v) => new THREE.Vector3(...v))), n = 24, q = [];
    for (let i = 0; i <= n; i++) { const pt = cv.getPoint(i / n), t = cv.getTangent(i / n); for (const s of [-1, 1]) q.push(pt.x + s * t.z * .7, .3, pt.z - s * t.x * .7); }
    const ix = []; for (let i = 0; i < n; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); g.setIndex(ix); g.computeVertexNormals(); this.canal = g;
    for (const x of [-3.9, 0, 3.9]) { o.cx(x, .15, 32.5, .12, 2.55, .12, '#2f363e'); o.add(unit.box, x, 2.78, 31.9, .1, .1, 2, '#2f363e', 0, -.07); } o.add(unit.box, 0, 2.86, 31.8, 8.8, .09, 2.3, '#5b7f9c', 0, -.07); lit.cx(0, 2.7, 32.1, 7.4, .04, .12, '#fff1da'); for (let i = 0; i < 4; i++) o.cx(0, .62, 31.85 + i * .13, 4.6, .05, .1, '#a87a4f'); for (const x of [-2, 2]) o.cx(x, .15, 32.05, .08, .48, .4, '#2f363e'); o.tubo(5.2, .15, 32.4, .05, 3, '#2f363e'); o.cx(5.2, 2.5, 32.4, .7, .7, .06, '#0057FF');
    this.vidros = [[0, 1.5, 32.52, 7.7, 1.9, .03], [-3.9, 1.5, 31.8, .03, 1.9, 1.2]];
  }
  parque(o, lit) { for (let i = 0; i < 34; i++) { const x = entre(-39, 39), z = entre(56, 107); if (Math.abs(x) > 4 && Math.abs(z - 80) > 3) this.arv.push([x, .18, z, entre(.8, 1.25)]); } o.chao(0, .2, 81, 5, 54, '#cbbfa8'); o.chao(0, .205, 81, 80, 4, '#cbbfa8'); o.cil(0, .15, 81, 6, .5, '#ddd8cd'); this.lago = [0, .7, 81, 5.4]; for (const x of [-10, 10]) for (const z of [72, 90]) { o.tubo(x, .15, z, .06, 3.6, '#39414a'); lit.bola(x, 3.9, z, .24, '#ffdca8'); this.luzes.push([x, 3.9, z, .8]); this.pocas.push([x, z, 9]); } }
  plantar() {
    const tr = new Obra(); tr.tubo(0, 0, 0, .13, 2.3, '#6b5440'); tr.add(unit.cil6, .3, 2.2, 0, .1, .9, .1, '#6b5440', 0, 0, -.7); const fo = copa();
    const n = this.arv.length, a = new THREE.InstancedMesh(tr.geo(), this.matO, n), f = new THREE.InstancedMesh(fo, this.matFolha = folhagem(), n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(); this.arv.forEach(([x, y, z, s], i) => { m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, rnd() * 6, 0)), new THREE.Vector3(s, s * entre(.9, 1.15), s)); a.setMatrixAt(i, m); f.setMatrixAt(i, m); f.setColorAt(i, c.set(um(['#d9f0a8', '#c8e694', '#b2d980', '#e6efac', '#a5cf78']))); });
    for (let i = this.moita.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [this.moita[i], this.moita[j]] = [this.moita[j], this.moita[i]]; }
    const mo = this.mMoita = new THREE.InstancedMesh(fo, this.matFolha, this.moita.length); this.moita.forEach(([x, y, z, s], i) => { m.compose(new THREE.Vector3(x, y - 2.4 * s, z), q.setFromEuler(e.set(0, rnd() * 6, 0)), new THREE.Vector3(s * 1.25, s, s * 1.25)); mo.setMatrixAt(i, m); mo.setColorAt(i, c.set(this.moita[i][4] ?? um(['#cfe08a', '#e8efb0', '#a9c46a', '#8fb35a']))); });
    for (const k of [a, f, mo]) { k.castShadow = k.receiveShadow = true; k.frustumCulled = false; this.cena.add(k); } this.folhas = f;
    if (this.flor.length) { const f = new Obra(); for (let i = 0; i < 9; i++) f.add(unit.ico, Math.sin(i * 2.4) * .16, .03 + (i % 3) * .05, Math.cos(i * 2.4) * .16, .11, .09, .11, '#ffffff', i); const fl = new THREE.InstancedMesh(f.geo(), this.matO, this.flor.length); this.flor.forEach(([x, y, z, s, cor], i) => { fl.setMatrixAt(i, m.makeScale(s, s, s).setPosition(x, y, z)); fl.setColorAt(i, c.set(cor)); }); fl.receiveShadow = true; fl.frustumCulled = false; this.cena.add(fl); }
    this.matAgua = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: '#0c3a55', color: '#3b8fc0', envMap: this.ceu.alvoCubo.texture, reflectivity: .6, combine: THREE.MixOperation }); const A = new THREE.Mesh(this.canal, this.matAgua), vr = new THREE.MeshLambertMaterial({ color: '#cfe4f2', transparent: true, opacity: .3, depthWrite: false }); for (const [x, y, z, w, h, d] of this.vidros) { const v = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), vr); v.position.set(x, y, z); v.renderOrder = 2; this.cena.add(v); } const L = new THREE.Mesh(new THREE.CircleGeometry(this.lago[3], 32).rotateX(-Math.PI / 2), this.matAgua); L.position.set(this.lago[0], this.lago[1], this.lago[2]); this.cena.add(A, L);
  }
  // verde do terraço e da base dos prédios: fica no grupo do andar e some no corte
  jardim(grupo, l) { const fo = this.folhas.geometry, f = new THREE.InstancedMesh(fo, this.matFolha, l.length), m = new THREE.Matrix4(), c = new THREE.Color(); l.forEach(([x, y, z, s, arv], i) => { m.makeRotationY(i * 1.7).scale(new THREE.Vector3(s * (arv ? 1 : 1.25), s, s * (arv ? 1 : 1.25))).setPosition(x, y - (arv ? 0 : 2.4 * s), z); f.setMatrixAt(i, m); f.setColorAt(i, c.set(um(['#d9f0a8', '#c8e694', '#b2d980', '#cfe08a']))); }); f.receiveShadow = true; f.frustumCulled = false; grupo.add(f); }
  luzNoturna() {
    const mk = (n, cor, op) => { const m = new THREE.InstancedMesh(unit.plano, new THREE.MeshBasicMaterial({ map: texBrilho, color: cor, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }), n); m.frustumCulled = false; m.renderOrder = 1; this.cena.add(m); return m; };
    const m = new THREE.Matrix4(); this.poca = mk(this.pocas.length, '#ff9a3c', .5); this.pocas.forEach(([x, z, r], i) => this.poca.setMatrixAt(i, m.makeScale(r, 1, r).setPosition(x, .24, z)));
    const g = new THREE.BufferGeometry(), p = []; for (const [x, y, z] of this.luzes) p.push(x, y, z); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); this.halo = new THREE.Points(g, new THREE.PointsMaterial({ map: texBrilho, color: '#ffb866', size: 3.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.halo.frustumCulled = false; this.cena.add(this.halo);
    this.farol = mk(70, '#fff0cf', .5); this.lant = mk(70, '#ff2a20', .55); this.reflexo = mk(this.luzes.length, '#ffae5c', .35); this.luzes.forEach(([x, , z, s], i) => this.reflexo.setMatrixAt(i, m.makeScale(1.4 * s + .4, 1, 12 * s).setPosition(x, .23, z + 3)));
  }
  lampadas() { const n = this.semaforos.length; this.bulbo = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.13, 1), new THREE.MeshBasicMaterial(), n * 3); this.bulbo.frustumCulled = false; const m = new THREE.Matrix4(); this.semaforos.forEach((s, i) => { for (let k = 0; k < 3; k++) this.bulbo.setMatrixAt(i * 3 + k, m.makeTranslation(s.x, s.y + .3 - k * .3, s.z)); }); this.cena.add(this.bulbo); this.fase = -1; this.pintarSemaforo(0); }
  // ciclo: 0 verde NS, 1 amarelo NS, 2 verde LO, 3 amarelo LO
  sinal() { const c = this.t % 36; return c < 16 ? [0, c] : c < 18 ? [1, c - 16] : c < 34 ? [2, c - 18] : [3, c - 34]; }
  verde(eixo) { const [f] = this.sinal(); return eixo === 0 ? f === 0 : f === 2; }
  pintarSemaforo(f) { if (f === this.fase) return; this.fase = f; const c = new THREE.Color(), on = [['#ff3b30', '#ffc02e', '#2fe06d'], ['#3a1613', '#3a2f12', '#123a20']]; this.semaforos.forEach((s, i) => { const v = s.eixo === 0 ? (f === 0 ? 2 : f === 1 ? 1 : 0) : (f === 2 ? 2 : f === 3 ? 1 : 0); for (let k = 0; k < 3; k++) this.bulbo.setColorAt(i * 3 + k, c.set(on[k === v ? 0 : 1][k])); }); this.bulbo.instanceColor.needsUpdate = true; }
  frota() {
    this.frotas = {}; for (const n in carros) for (const longe of [0, 1]) { const { g, t, l } = carros[n], k = longe ? n + 'L' : n, m = new THREE.InstancedMesh(longe ? l : g, new THREE.MeshLambertMaterial({ ...(longe ? { vertexColors: true } : { map: t, emissiveMap: t }), emissive: '#000000', envMap: this.ceu.alvoCubo.texture, combine: THREE.MixOperation, reflectivity: .05 }), 60); m.setColorAt(0, new THREE.Color()); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.cena.add(m); this.frotas[k] = m; }
    this.carros = []; const modelos = ['cross', 'sedan', 'suv', 'hatch', 'sedan2'], tinta = (t) => new THREE.Color(t === 'cross' ? um(['#ffffff', '#ffffff', '#8fa6c8', '#6d737a', '#c9b9a0']) : t === 'suv' ? um(['#ffffff', '#ffffff', '#9fb4d8', '#b98d80']) : '#ffffff');
    for (let k = 0; k < 60; k++) { const eixo = k % 2, via = eixo ? [2, 2, 1, 2, 3][k % 5] : [1, 2, 2, 1, 1, 2, 3][k % 7], dir = k % 4 < 2 ? 1 : -1, tipo = k % 13 === 5 ? 'onibus' : modelos[k % 5]; this.carros.push({ eixo, via, dir, fx: tipo === 'onibus' ? 1 : k % 8 < 4 ? 0 : 1, s: entre(-210, 210), v: 8, max: entre(9, 13), tipo, cor: tinta(tipo), comp: tipo === 'onibus' ? 11 : 4.6 }); }
    this.estac = this.vagas.map(([x, z]) => { const tipo = um(modelos); return { x, z, tipo, cor: tinta(tipo) }; }); this.nCarros = 30;
  }
  passo(dt, t, cam) {
    this.t += dt; const [f, tf] = this.sinal(); this.pintarSemaforo(f); const noite = this.ceu.noite, molhado = this.ceu.molhado, lento = 1 - this.ceu.chuva * .32, cont = {}, perto = this.perto ?? 1600, m = tmpM, q = tmpQ; let nf = 0; const aceso = noite > .35 || this.ceu.chuva > .2 || this.ceu.v.nev < .4;
    for (const k in this.frotas) cont[k] = 0; const por = (tipo, x, z, r, cor) => { if ((x - cam.x) ** 2 + (z - cam.z) ** 2 + cam.y ** 2 > perto && tipo !== 'onibus') tipo += 'L'; const F = this.frotas[tipo], i = cont[tipo]++; if (i >= 60) return; m.compose(tmpV.set(x, .02, z), q.setFromAxisAngle(eixoY, r), um1); F.setMatrixAt(i, m); F.setColorAt(i, cor); };
    const l = this.carros; for (let k = 0; k < this.nCarros; k++) { const c = l[k], cruz = c.eixo ? VX : VZ; let livre = 60;
      for (const e of cruz) { const pare = (e - c.s) * c.dir - (R + 5.2) - c.comp / 2; if (pare > -1.2 && pare < livre) { const vd = this.verde(c.eixo), ama = f === (c.eixo ? 3 : 1); if (!vd && !(ama && pare < c.v * .8)) livre = Math.max(0, pare); } }
      for (let j = 0; j < this.nCarros; j++) { const d = l[j]; if (j === k || d.eixo !== c.eixo || d.via !== c.via || d.dir !== c.dir || d.fx !== c.fx) continue; let g = (d.s - c.s) * c.dir; if (g < 0) g += 440; if (g === 0) g = j > k ? .1 : 440; g -= (c.comp + d.comp) / 2 + 1.6; if (g < livre) livre = Math.max(0, g); }
      const alvo = Math.min(c.max * lento, Math.sqrt(2 * 3.2 * livre)); c.freio = alvo < c.v - .3; c.v = alvo < c.v ? Math.max(alvo, c.v - 9 * dt) : Math.min(alvo, c.v + 2.6 * dt); c.s += c.v * c.dir * dt; if (c.s > 220) c.s -= 440; if (c.s < -220) c.s += 440;
      const of = (c.fx ? 5.6 : 1.95) * c.dir; let x, z, r; if (c.eixo) { x = c.s; z = VZ[c.via] + of; r = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2; } else { x = VX[c.via] - of; z = c.s; r = c.dir > 0 ? 0 : Math.PI; } por(c.tipo, x, z, r, c.cor);
      if (aceso) { const sx = Math.sin(r), cz = Math.cos(r), h = c.comp / 2; m.compose(tmpV.set(x + sx * (h + 3.4), .06, z + cz * (h + 3.4)), q.setFromAxisAngle(eixoY, r), tmpS.set(3.6, 1, 8.5)); this.farol.setMatrixAt(nf, m); const b = c.freio || c.v < .4 ? 1.5 : .9; m.compose(tmpV.set(x - sx * (h + .5), .07, z - cz * (h + .5)), q, tmpS.set(2.6 * b, 1, (2 + molhado * 3) * b)); this.lant.setMatrixAt(nf++, m); } }
    for (const e of this.estac) por(e.tipo, e.x, e.z, Math.PI, e.cor);
    for (const k in this.frotas) { const F = this.frotas[k]; F.count = Math.min(60, cont[k]); F.instanceMatrix.needsUpdate = F.instanceColor.needsUpdate = true; F.material.emissive.setScalar(noite * (k.endsWith('L') ? .05 : .16)); F.visible = F.count > 0; }
    this.farol.count = this.lant.count = nf; this.farol.visible = this.lant.visible = nf > 0; this.farol.instanceMatrix.needsUpdate = this.lant.instanceMatrix.needsUpdate = true;
    const n = this.ceu.acesas ?? noite; for (const k of this.matTorre) k.emissiveIntensity = n * .85 + this.ceu.cinza * .12; this.matLit.color.setScalar(mix(.62, 1.35, Math.max(n, this.ceu.cinza * .5))); for (const p of this.placas) p.color.setScalar(mix(.85, 1.1, n));
    this.poca.material.opacity = n * .72; this.poca.visible = this.halo.visible = n > .05; this.halo.material.opacity = n * .8; this.reflexo.visible = molhado > .1 && n > .05; this.reflexo.material.opacity = molhado * n * .5;
    this.matVia.reflectivity = molhado * .26; this.matVia.color.setScalar(1 - molhado * .42); this.matO.color.setScalar(1 - molhado * .2); this.matO.userData.brilho.value = n * .16; this.matFolha.emissive.setRGB(n * .34, n * .2, n * .05); this.matLonge?.emissive.setRGB(n * .02, n * .03, n * .03); this.matFolha.color.setScalar(1 - molhado * .2); vento.t.value = t; vento.f.value = .35 + this.ceu.chuva * .9;
  }
}
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), um1 = new THREE.Vector3(1, 1, 1), eixoY = new THREE.Vector3(0, 1, 0);
