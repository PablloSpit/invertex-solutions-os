import { THREE, Obra, pintado, unit, rnd, entre, um, mix, lim, tela, texBrilho } from './base.js';
import { fachadas, ramo, carros } from './texturas.js';

export const VX = [-156, -52, 52, 156], VZ = [-114, -36, 42, 120], R = 8; // eixos das avenidas
export const QUADRAS = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) QUADRAS.push({ i, j, x0: VX[i] + R, x1: VX[i + 1] - R, z0: VZ[j] + R, z1: VZ[j + 1] - R });

// copa feita de ramos fotografados, com sombra suave para fora e balanço do vento
const vento = { t: { value: 0 }, f: { value: .35 } };
function copa() {
  const o = new Obra(); let q = 5; const r = () => (q = (q * 16807) % 2147483647) / 2147483647, g = new THREE.PlaneGeometry(1, 1), cl = [[0, 3.5, 0, 1.25], [.85, 3.05, .35, .85], [-.8, 3.1, -.25, .9], [.1, 4.4, -.2, .8], [-.2, 2.95, .85, .75], [.2, 3, -.9, .75]];
  cl.forEach(([x, y, z, s]) => { for (let i = 0; i < 9; i++) { const a = i * 2.4 + r(), b = (i / 8 - .5) * 2, h = Math.sqrt(Math.max(.05, 1 - b * b)) * .72 * s, py = y + b * .7 * s, l = Math.min(1, .5 + (py - 2.2) * .17 + r() * .14); o.add(g, x + Math.cos(a) * h, py, z + Math.sin(a) * h, 1.7 * s, 1.7 * s, 1, new THREE.Color(l, l, l), r() * 6.28, (r() - .5) * 1.6, r() * 6.28, 1); } });
  const G = o.geo(), p = G.attributes.position, n = G.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i) - 2.9, p.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return G;
}
function folhagem() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: ramo.map, alphaMap: ramo.alfa, alphaTest: .42, side: THREE.DoubleSide, emissiveMap: ramo.map, emissive: '#000000' });
  m.onBeforeCompile = (s) => { s.uniforms.uT = vento.t; s.uniforms.uF = vento.f;
    s.vertexShader = 'uniform float uT, uF;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float fase=instanceMatrix[3].x*.21+instanceMatrix[3].z*.17; float alto=max(0.,position.y-1.6); transformed.x+=(sin(uT*1.3+fase)*.045*alto+sin(uT*4.1+fase+position.y*3.+position.z*2.)*.035)*uF; transformed.z+=sin(uT*1.1+fase*1.3)*.03*alto*uF;');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); };
  return m;
}

export class Cidade {
  constructor(cena, ceu) {
    this.cena = cena; this.ceu = ceu; this.t = 0;
    const o = new Obra(), via = new Obra(), lit = new Obra(), torres = fachadas.map(() => new Obra()); let nT = 0; this.luzes = []; this.pocas = []; this.arv = []; this.moita = []; this.semaforos = []; this.solidos = [];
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
    for (const q of QUADRAS) {
      const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, w = q.x1 - q.x0, d = q.z1 - q.z0, meio = q.i === 1 && q.j === 1;
      o.cx(cx, 0, cz, w, .15, d, '#b9b6af'); if (!meio) o.cx(cx, .15, cz, w - 7, .04, d - 7, q.i === 1 && q.j === 2 ? '#7c8a56' : '#a5a49e');
      for (let x = q.x0 + 6; x < q.x1 - 3; x += 9.4) for (const z of [q.z0 + 1.1, q.z1 - 1.1]) this.rua(o, lit, x, z, z < cz ? Math.PI : 0, meio && z > cz && Math.abs(Math.abs(x) - 17) < 5);
      for (let z = q.z0 + 6; z < q.z1 - 3; z += 9.4) for (const x of [q.x0 + 1.1, q.x1 - 1.1]) this.rua(o, lit, x, z, x < cx ? -Math.PI / 2 : Math.PI / 2);
    }
    T(0, -96, -62, 26, 20, 58, '#a9bccb'); T(1, -122, -82, 20, 20, 74, '#8fa3b5'); T(2, -74, -90, 18, 18, 46, '#b3c1cc');
    T(1, -26, -66, 20, 18, 66, '#93a8ba'); T(0, 4, -78, 18, 20, 84, '#a7bccb'); T(2, 30, -62, 20, 16, 52, '#a2b4c2'); T(0, -8, -98, 24, 12, 44, '#9fb0bd');
    T(1, 78, -62, 22, 20, 62, '#9db1c0'); T(2, 108, -78, 24, 22, 78, '#8da2b3'); T(0, 134, -58, 18, 20, 48, '#a9bccb');
    T(2, -78, -14, 20, 18, 38, '#a3b4c0'); T(0, -108, -8, 24, 20, 50, '#98adbd'); T(1, -136, 14, 16, 20, 42, '#a9bccb'); T(1, 80, -12, 20, 18, 40, '#9fb3c2'); T(2, 112, -6, 24, 20, 56, '#91a5b5'); T(0, 138, 16, 16, 18, 44, '#a5b7c4');
    T(0, -110, 84, 24, 18, 34, '#a3b4c0'); T(1, 112, 84, 24, 18, 36, '#9db1c0');
    this.contato();
    for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2 + .1, r = entre(205, 250), x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(x) < 165 && Math.abs(z) < 128) continue; const h = entre(30, 90); torres[i % 5].add(unit.box, x, h / 2, z, entre(16, 30), h, entre(16, 26), um(['#93a8ba', '#a9bccb', '#8da2b3']), 0, 0, 0, 24); }
    this.lojas(o, lit); this.praca(o, lit); this.parque(o, lit);
    // fachadas das torres: desenho próprio, com janelas que acendem
    this.matTorre = torres.map((_, k) => new THREE.MeshLambertMaterial({ vertexColors: true, map: fachadas[k][0], emissiveMap: fachadas[k][1], emissive: '#ffffff', emissiveIntensity: 0, envMap: ceu.alvoCubo.texture, combine: THREE.MixOperation, reflectivity: [.2, .2, .08, .46, .4][k] }));
    this.matTorre.forEach((m, k) => m.color.setScalar(k > 2 ? 1.15 : 1.6));
    torres.forEach((t, k) => cena.add(t.malha(this.matTorre[k], false)));
    this.matVia = pintado(0, { envMap: ceu.alvoCubo.texture, combine: THREE.MixOperation, reflectivity: 0 }); this.matO = pintado(0); this.matLit = new THREE.MeshBasicMaterial({ vertexColors: true });
    const v = via.malha(this.matVia, false); cena.add(v, o.malha(this.matO), lit.malha(this.matLit, false));
    this.plantar(); this.luzNoturna(); this.lampadas(); this.frota();
  }
  // sombra de contato: nenhum prédio flutua
  contato() {
    const t = tela(128, 128, (c, w) => { c.clearRect(0, 0, w, w); c.filter = 'blur(7px)'; c.fillStyle = '#000'; c.fillRect(20, 20, w - 40, w - 40); }), l = [...this.solidos, [-17, 0, 13.7, 9.7], [17, 0, 13.7, 9.7]], m = new THREE.InstancedMesh(unit.plano, new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), l.length), a = new THREE.Matrix4();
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
    o.cx(0, .15, 3, 84, .03, 58, '#c6c1b6'); for (let i = -9; i <= 9; i++) o.chao(i * 4.4, .19, 21.5, .1, 20, '#aaa59a'); for (let j = 0; j < 5; j++) o.chao(0, .19, 13.4 + j * 4.4, 82, .1, '#aaa59a');
    for (const [x, z, w, d, h] of [[-32, 23, 11, 9, .8], [32, 23, 11, 9, .8], [-6.8, 25.4, 8, 6, .6], [6.8, 25.4, 8, 6, .6], [-38, 6, 7, 16, .7], [38, 6, 7, 16, .7], [-24.6, 14.6, 7, 3, .55], [24.6, 14.6, 7, 3, .55]]) { o.cx(x, .18, z, w, h, d, '#ddd8cd'); o.cx(x, h + .12, z, w - .7, .14, d - .7, '#74844f'); const n = Math.round(w * d / 24); for (let i = 0; i < n; i++) this.arv.push([x + entre(-w / 2 + 1.2, w / 2 - 1.2), h + .2, z + entre(-d / 2 + 1.1, d / 2 - 1.1), entre(.7, 1.05)]); for (let i = 0; i < w * d / 7; i++) this.moita.push([x + entre(-w / 2 + .7, w / 2 - .7), h + .25, z + entre(-d / 2 + .6, d / 2 - .6), entre(.24, .36)]); lit.cx(x, .2, z + d / 2 + .03, w - .4, .06, .02, '#ffd08a'); }
    o.cx(0, .18, 16.6, 9, .42, 5, '#ddd8cd'); this.agua = [0, .56, 16.6, 8.2, 4.2]; for (const x of [-14.5, 14.5]) for (const z of [20.5, 26]) { o.cx(x, .5, z, .55, .08, 2.4, '#a87a4f'); for (const k of [-.9, .9]) o.cx(x, .18, z + k, .5, .34, .1, '#4a525b'); (this.bancos ??= []).push([x, z, x < 0 ? Math.PI / 2 : -Math.PI / 2]); }
    for (const x of [-20.5, -13.5, 13.5, 20.5]) for (const z of [14, 22, 30]) { o.tubo(x, .18, z, .05, .8, '#39414a'); lit.cil(x, .98, z, .1, .16, '#ffdca8'); this.luzes.push([x, 1.05, z, .45]); this.pocas.push([x, z, 4.4]); }
    // estacionamento dos fundos
    o.cx(0, .16, -19, 80, .04, 13, '#50565e'); for (let i = -13; i <= 13; i++) o.chao(i * 2.9, .215, -22, .12, 5, '#e4e6e6'); this.vagas = []; for (let i = -12; i <= 12; i++) if (rnd() > .4) this.vagas.push([i * 2.9 + 1.45, -22]);
    // ponto de ônibus
    for (const x of [-4, 4]) o.cx(x, .15, 32.2, .12, 2.5, .12, '#39414a'); o.cx(0, 2.65, 32, 8.8, .12, 2, '#39414a'); o.cx(0, .55, 31.8, 5, .08, .5, '#a87a4f');
  }
  parque(o, lit) { for (let i = 0; i < 34; i++) { const x = entre(-39, 39), z = entre(56, 107); if (Math.abs(x) > 4 && Math.abs(z - 80) > 3) this.arv.push([x, .18, z, entre(.8, 1.25)]); } o.chao(0, .2, 81, 5, 54, '#cbbfa8'); o.chao(0, .205, 81, 80, 4, '#cbbfa8'); o.cil(0, .15, 81, 6, .5, '#ddd8cd'); this.lago = [0, .7, 81, 5.4]; for (const x of [-10, 10]) for (const z of [72, 90]) { o.tubo(x, .15, z, .06, 3.6, '#39414a'); lit.bola(x, 3.9, z, .24, '#ffdca8'); this.luzes.push([x, 3.9, z, .8]); this.pocas.push([x, z, 9]); } }
  plantar() {
    const tr = new Obra(); tr.tubo(0, 0, 0, .13, 2.3, '#6b5440'); tr.add(unit.cil6, .3, 2.2, 0, .1, .9, .1, '#6b5440', 0, 0, -.7); const fo = copa();
    const n = this.arv.length, a = new THREE.InstancedMesh(tr.geo(), this.matO, n), f = new THREE.InstancedMesh(fo, this.matFolha = folhagem(), n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(); this.arv.forEach(([x, y, z, s], i) => { m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, rnd() * 6, 0)), new THREE.Vector3(s, s * entre(.9, 1.15), s)); a.setMatrixAt(i, m); f.setMatrixAt(i, m); f.setColorAt(i, c.set(um(['#ffffff', '#dfe8c4', '#c5d6a0', '#f3e9b8', '#b4cc98']))); });
    const mo = new THREE.InstancedMesh(fo, this.matFolha, this.moita.length); this.moita.forEach(([x, y, z, s], i) => { m.compose(new THREE.Vector3(x, y - 2.4 * s, z), q.setFromEuler(e.set(0, rnd() * 6, 0)), new THREE.Vector3(s * 1.25, s, s * 1.25)); mo.setMatrixAt(i, m); mo.setColorAt(i, c.set(um(['#cfe08a', '#e8efb0', '#a9c46a', '#e6a07a']))); });
    for (const k of [a, f, mo]) { k.castShadow = k.receiveShadow = true; k.frustumCulled = false; this.cena.add(k); } this.folhas = f;
    this.matAgua = new THREE.MeshLambertMaterial({ color: '#35586b', envMap: this.ceu.alvoCubo.texture, reflectivity: .6, combine: THREE.MixOperation }); const [x, y, z, w, d] = this.agua, A = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), this.matAgua); A.position.set(x, y, z); const L = new THREE.Mesh(new THREE.CircleGeometry(this.lago[3], 32).rotateX(-Math.PI / 2), this.matAgua); L.position.set(this.lago[0], this.lago[1], this.lago[2]); this.cena.add(A, L);
  }
  luzNoturna() {
    const mk = (n, cor, op) => { const m = new THREE.InstancedMesh(unit.plano, new THREE.MeshBasicMaterial({ map: texBrilho, color: cor, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }), n); m.frustumCulled = false; m.renderOrder = 1; this.cena.add(m); return m; };
    const m = new THREE.Matrix4(); this.poca = mk(this.pocas.length, '#ff9d45', .4); this.pocas.forEach(([x, z, r], i) => this.poca.setMatrixAt(i, m.makeScale(r, 1, r).setPosition(x, .24, z)));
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
    this.poca.material.opacity = n * .34; this.poca.visible = this.halo.visible = n > .05; this.halo.material.opacity = n * .8; this.reflexo.visible = molhado > .1 && n > .05; this.reflexo.material.opacity = molhado * n * .5;
    this.matVia.reflectivity = molhado * .26; this.matVia.color.setScalar(1 - molhado * .42); this.matO.color.setScalar(1 - molhado * .2); this.matO.userData.brilho.value = n * .16; this.matFolha.emissive.setScalar(n * .1); this.matFolha.color.setScalar(1 - molhado * .2); vento.t.value = t; vento.f.value = .35 + this.ceu.chuva * .9;
  }
}
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), um1 = new THREE.Vector3(1, 1, 1), eixoY = new THREE.Vector3(0, 1, 0);
