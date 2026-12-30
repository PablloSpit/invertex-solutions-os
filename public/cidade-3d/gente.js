import { THREE, pintado, lim, mix, rnd, entre, um } from './base.js';
import { CX, Y, postos, Elevador } from './predios.js';
import { QUADRAS } from './cidade.js';
import { pecas, CAMADAS } from './corpo.js';

const MAX = 110;
export class Elenco {
  constructor(cena, leve) {
    this.mat = pintado(.12); this.m = {}; this.luz = { value: .46 }; const { P, T } = pecas(leve);
    // quem está dentro do prédio recebe a luz interna
    const veste = (mat) => { const compila = mat.onBeforeCompile; mat.onBeforeCompile = (s) => { compila(s); s.uniforms.uDentro = this.luz; s.vertexShader = 'attribute float dentro; varying float vDentro;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vDentro=dentro;'); s.fragmentShader = 'varying float vDentro; uniform float uDentro;\n' + s.fragmentShader.replace('* uBrilho', '* mix(uBrilho,uDentro,vDentro)'); }; return mat; };
    veste(this.mat); const ms = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .26, depthWrite: false });
    for (const k in P) { const g = P[k], n = /coxa|canela|sapato|braco|ante|punho|mao/.test(k) ? MAX * 2 : MAX; const at = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('dentro', at);
      let mat = k === 'sombra' ? ms : this.mat; if (T[k]) { mat = pintado(.12, { map: T[k], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); mat.userData.brilho = this.mat.userData.brilho; veste(mat); }
      const i = new THREE.InstancedMesh(g, mat, n); i.frustumCulled = false; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); i.setColorAt(0, new THREE.Color('#fff')); i.count = 0; i.userData.dentro = at; if (k === 'sombra') i.renderOrder = 1; for (const c in CAMADAS) if (k.startsWith(c)) i.renderOrder = CAMADAS[c]; cena.add(i); this.m[k] = i; }
  }
  xicaras = [];
  zerar() { this.xicaras.length = 0; for (const k in this.m) this.m[k].count = 0; }
  fechar() { for (const k in this.m) { const i = this.m[k]; i.visible = i.count > 0; if (i.visible) { i.instanceMatrix.needsUpdate = i.instanceColor.needsUpdate = i.userData.dentro.needsUpdate = true; } } }
  por(k, mt, cor, d) { const i = this.m[k], n = i.count; if (n >= i.instanceMatrix.count) return; i.setMatrixAt(n, mt); i.setColorAt(n, cor); i.userData.dentro.array[n] = d; i.count = n + 1; }
  desenhar(a, longe) {
    const c = a.cor, d = a.dentro ? 1 : 0, p = a.pose, M = a.mulher ? 'M' : ''; let n = 0; const j = (pai, x, y, z, rx, rz = 0, ry = 0) => { const m = pilha[n++]; m.makeRotationFromEuler(eul.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z); return pai ? m.premultiply(pai) : m; };
    const raiz = pilha[n++]; raiz.makeRotationY(a.r).setPosition(a.x, a.y, a.z); if (a.esc !== 1) raiz.scale(esc.setScalar(a.esc));
    if (!longe) { const s = pilha[n++]; s.makeTranslation(a.x, a.y + .035, a.z); this.por('sombra', s, BRANCO, 0); }
    const frio = !a.dentro && a.casaco, calor = !a.dentro && a.verao && !frio && !a.gola, q = j(raiz, 0, p[0], 0, p[1] * .4), t = j(q, 0, .07, 0, p[1] * .6), h = j(t, 0, .693, .012, p[2], 0, p[3]);
    this.por('quadril', q, c.calca, d); this.por(frio ? 'casaco' : 'paleto' + M, t, frio ? c.casaco : calor ? c.camisa : c.paleto, d);
    if (!longe && !frio) { if (a.gola) this.por('gola', t, c.camisa, d); else if (!calor) this.por('colarinho', t, c.camisa, d); if (!calor) { this.por('camisa' + M, t, c.camisa, d); if (a.gravata) this.por('gravata' + M, t, c.gravata, d); } } if (frio && a.cachecol) this.por('cachecol', t, c.gravata, d);
    this.por(longe ? 'cabecaL' : 'cabeca', h, c.pele, d); if (frio && a.gorro) this.por('gorro', h, c.gravata, d); else { this.por(longe ? 'cabL' : a.cabelo, h, c.cabelo, d); if (!longe && /Pablo|Matheus/.test(a.cabelo)) this.por('fade', h, c.cabelo, d); }
    if (!longe) { this.por(a.rosto ?? (a.mulher ? 'rostoM' : 'rostoH'), h, BRANCO, d); if (a.barba) this.por(a.barba, h, c.cabelo, d); if (a.oculos) this.por('oculos', h, BRANCO, d); }
    for (const s of [0, 1]) { const L = s ? 1 : -1, cx = j(q, L * .08, -.04, 0, p[4 + s]), cn = j(cx, 0, -.41, 0, p[6 + s]); this.por('coxa', cx, c.calca, d); this.por('canela', cn, c.calca, d); this.por('sapato', cn, c.sapato, d); const largo = frio ? 1.05 : M ? .9 : 1, b = j(t, L * .183 * largo, .402, 0, p[8 + s], L * p[12]), an = j(b, 0, -.262, 0, p[10 + s], -L * p[13]), vira = a.gesto === 'digitar' ? L * -1.25 : 0, ma = vira && !longe ? j(an, 0, 0, 0, 0, 0, vira) : an; if (frio) { b.scale(gordo); an.scale(gordo); } else if (M) { b.scale(fino); an.scale(fino); }
      this.por('braco', b, frio ? c.casaco : calor ? c.camisa : c.paleto, d); this.por('ante', an, frio ? c.casaco : calor ? c.pele : c.paleto, d); if (!longe && !frio && !calor && !a.gola) this.por('punho', an, c.camisa, d); this.por(longe ? 'maoL' : 'mao', ma, c.pele, d); if (longe) continue; if (s && a.relogio) this.por('relogio', an, BRANCO, d); if (s && a.mao === 'xicara') { this.por('xicara', an, BRANCO, d); const e = an.elements; this.xicaras.push([e[12] - e[4] * .27 + e[8] * .06, e[13] - e[5] * .27 + e[9] * .06, e[14] - e[6] * .27 + e[10] * .06]); } if (s && a.mao === 'tablet') this.por('tablet', an, BRANCO, d); }
    if (a.guarda && !a.dentro) this.por('guarda', j(raiz, .2, 1.72, .12, 0), c.gravata, 0);
  }
}
const pilha = Array.from({ length: 28 }, () => new THREE.Matrix4()), eul = new THREE.Euler(), esc = new THREE.Vector3(), gordo = new THREE.Vector3(1.25, 1, 1.25), fino = new THREE.Vector3(.87, 1, .87), BRANCO = new THREE.Color('#ffffff');

/* ---------- movimento ---------- */
// pose: 0 altura do quadril, 1 inclinação, 2 cabeça x, 3 cabeça y, 4-5 coxas, 6-7 joelhos, 8-9 ombros, 10-11 cotovelos, 12 abertura, 13 fechar antebraço
const H0 = .9;
export function posar(a, dt, t) {
  const alvo = tmpP, s = a.fasePose, g = a.gesto; alvo.fill(0); alvo[0] = H0; alvo[12] = .1; alvo[10] = alvo[11] = -.12; alvo[1] = 0;
  if (a.andando) { const p = a.passada, v = lim(a.vel / 1.3, .6, 1.5); alvo[0] = H0 - .02 + Math.abs(Math.cos(p)) * .022; alvo[1] = .05 * v; for (const k of [0, 1]) { const f = p + k * Math.PI; alvo[4 + k] = -Math.sin(f) * .52 * v; alvo[6 + k] = Math.max(0, Math.cos(f)) * .95 * v + .06; alvo[8 + k] = Math.sin(f) * .42 * v; alvo[10 + k] = -.38 - Math.max(0, -Math.sin(f)) * .3; } }
  else if (a.sentado) { alvo[0] = .56; alvo[4] = alvo[5] = -1.5; alvo[6] = alvo[7] = 1.45; alvo[8] = alvo[9] = -.35; alvo[10] = alvo[11] = -.75; alvo[13] = .25;
    if (g === 'digitar') { alvo[1] = .1; alvo[2] = .06; alvo[3] = Math.sin(t * .5 + s) * .12; alvo[8] = -.62 + Math.sin(t * 11 + s) * .03; alvo[9] = -.62 + Math.sin(t * 13 + s * 2) * .03; alvo[10] = -.95 + Math.sin(t * 15 + s) * .06; alvo[11] = -.95 + Math.sin(t * 12.4 + s) * .06; }
    if (g === 'telefone') { alvo[1] = -.04; alvo[3] = Math.sin(t * .35 + s) * .3; alvo[9] = -.72; alvo[11] = -2.25; alvo[8] = -.5 + Math.sin(t * 1.7 + s) * .1; alvo[10] = -1.05 + Math.sin(t * 2.3 + s) * .12; }
    if (g === 'ler') { alvo[1] = -.06; alvo[2] = .1; alvo[9] = -.5; alvo[11] = -1.25; alvo[3] = Math.sin(t * .4 + s) * .15; }
    if (g === 'falar') { const f = Math.sin(t * .9 + s) > -.1; alvo[1] = .06; alvo[2] = Math.sin(t * 2.2 + s) * .07; alvo[3] = Math.sin(t * .7 + s) * .4; if (f) { alvo[8] = -.7 + Math.sin(t * 3.1 + s) * .22; alvo[10] = -1.2 + Math.sin(t * 4 + s) * .25; } }
    if (g === 'cafe') { const f = Math.max(0, Math.sin(t * .55 + s)) ** 3; alvo[9] = mix(-.5, -.95, f); alvo[11] = mix(-1.1, -1.75, f); alvo[2] = -f * .12; alvo[3] = Math.sin(t * .6 + s) * .3; }
    if (g === 'descansar') { alvo[1] = -.16; alvo[2] = -.05 + Math.sin(t * .3 + s) * .06; alvo[4] = -1.35; alvo[6] = 1.15; } }
  else { alvo[0] = H0 + Math.sin(t * 1.6 + s) * .004; alvo[3] = Math.sin(t * .45 + s) * .35; alvo[4] = -.02; alvo[5] = .03;
    if (g === 'cafe') { const f = Math.max(0, Math.sin(t * .55 + s)) ** 3; alvo[9] = mix(-.35, -.95, f); alvo[11] = mix(-1.45, -1.85, f); } if (g === 'falar') { alvo[8] = -.45 + Math.sin(t * 2.9 + s) * .2; alvo[10] = -1.15 + Math.sin(t * 3.7 + s) * .3; } if (g === 'ler') { alvo[9] = -.4; alvo[11] = -1.2; alvo[2] = .25; } }
  if (a.olha != null && !a.andando) alvo[3] = lim(((a.olha - a.r + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI, -1, 1) + Math.sin(t * .7 + s) * .06;
  if (a.guarda && !a.dentro) { alvo[9] = -.35; alvo[11] = -1.7; }
  const k = 1 - Math.exp(-dt * (a.andando ? 14 : 7)); for (let i = 0; i < 14; i++) a.pose[i] += (alvo[i] - a.pose[i]) * k;
}
const tmpP = new Float32Array(14);

export const PELES = ['#f0c6a4', '#e2ad86', '#c98d63', '#a56b45', '#7d4c30', '#f3d0b3'], CABELOS = ['#1c1411', '#2e1e15', '#4b3020', '#7a5230', '#15120f', '#9a7048'], TERNOS = ['#26324a', '#3a4048', '#5b6470', '#1d2430', '#6a5a4c', '#7c8794', '#41536e', '#8b7a68'], CAMISAS = ['#ffffff', '#dce7f5', '#f3eee4', '#c9d6e6', '#efe0dc'], GRAV = ['#0057FF', '#7a2434', '#2f5d50', '#5b6b82', '#b07a34', '#3d3f6b'];
const C = (v) => new THREE.Color(v);
export const CORTES = { M: [['cab2', 'De lado'], ['cab0', 'Curto'], ['cabMatheus', 'Topete'], ['cabPablo', 'Cacheado']], F: [['cab3', 'Longo'], ['cab4', 'Preso'], ['cab5', 'Volumoso']] };
export const BARBAS = [['', 'Sem barba'], ['barbaPablo', 'Cavanhaque'], ['barbaMatheus', 'Cheia']];
export function pessoa(op = {}) {
  const mulher = op.mulher ?? rnd() > .5, terno = um(TERNOS);
  return { x: 0, y: 0, z: 0, r: 0, mulher, esc: mulher ? .95 : 1, pose: new Float32Array(14).fill(0).map((_, i) => i === 0 ? H0 : 0), passada: rnd() * 6, fasePose: rnd() * 20, vel: 1.3, andando: false, sentado: false, gesto: '', dentro: false, mao: '', cabelo: mulher ? um(['cab3', 'cab4', 'cab5']) : um(['cab0', 'cab2', 'cab2', 'cabMatheus']), barba: mulher ? '' : um(['', '', 'barbaMatheus', 'barbaPablo']), oculos: rnd() > .72, gravata: !mulher && rnd() > .45, gola: false, relogio: rnd() > .5, cachecol: rnd() > .4, gorro: rnd() > .55, temGuarda: rnd() > .3,
    cor: { pele: C(um(PELES)), cabelo: C(um(CABELOS)), paleto: C(terno), calca: C(rnd() > .5 ? terno : um(['#23272d', '#3a4048', '#4b4238'])), camisa: C(um(CAMISAS)), gravata: C(um(GRAV)), sapato: C(um(['#17120f', '#3b2417', '#22262b'])), casaco: C(um(['#23324d', '#5a4636', '#3c4a3e', '#7a2f35', '#2a2d33', '#8a7a66'])) }, ...op.fixo };
}
// aparência editável de cada funcionário
const hex = (c) => `#${c.getHexString()}`;
export const visualDe = (c) => ({ mulher: c.mulher, cabelo: c.cabelo, barba: c.barba, oculos: c.oculos, gravata: c.gravata, pele: hex(c.cor.pele), corCabelo: hex(c.cor.cabelo), paleto: hex(c.cor.paleto), camisa: hex(c.cor.camisa) });
export function vestirPessoa(c, v) { const l = CORTES[v.mulher ? 'F' : 'M'].map((q) => q[0]); Object.assign(c, { mulher: !!v.mulher, esc: v.mulher ? .95 : 1, cabelo: l.includes(v.cabelo) ? v.cabelo : l[0], barba: v.mulher ? '' : v.barba ?? '', oculos: !!v.oculos, gravata: !!v.gravata }); c.cor.pele.set(v.pele); c.cor.cabelo.set(v.corCabelo); c.cor.paleto.set(v.paleto); c.cor.calca.set(v.paleto).multiplyScalar(.82); c.cor.camisa.set(v.camisa); }
export const SOCIOS = {
  Pablo: { mulher: false, esc: 1.03, rosto: 'rostoPablo', cabelo: 'cabPablo', barba: 'barbaPablo', oculos: false, gravata: false, gola: true, relogio: true, cor: { pele: C('#dfa584'), cabelo: C('#1b1412'), paleto: C('#212327'), calca: C('#1b1d20'), camisa: C('#0f1012'), gravata: C('#2a2d33'), sapato: C('#0f0d0c'), casaco: C('#1e2126') } },
  Matheus: { mulher: false, esc: 1, rosto: 'rostoMatheus', cabelo: 'cabMatheus', barba: 'barbaMatheus', oculos: true, gravata: false, gola: false, relogio: false, cor: { pele: C('#d79f7c'), cabelo: C('#241914'), paleto: C('#24406b'), calca: C('#2c3440'), camisa: C('#f4f6f9'), gravata: C('#2b456f'), sapato: C('#3b2417'), casaco: C('#1f3350') } },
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
  if (cat === 'homem') { p.mulher = false; p.esc = entre(.94, 1.04); p.v0 = entre(1.15, 1.55); p.cabelo = um(['cab0', 'cab2']); }
  else if (cat === 'mulher') { p.mulher = true; p.esc = entre(.9, .99); p.v0 = entre(1.1, 1.45); p.cabelo = um(['cab3', 'cab4', 'cab5']); p.barba = ''; }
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
  passo(dt, chuva, n) { const [f, tf] = this.cid.sinal(); this.n = Math.min(n, this.l.length); for (let i = 0; i < this.n; i++) { const p = this.l[i], N = this.nos[p.ate]; let v = p.v0 * (1 + chuva * (p.temGuarda ? .15 : .7)); p.guarda = p.temGuarda && chuva > .1; p.andando = false;
      if (p.espera) { const ok = p.cruz === 1 ? f === 0 : f === 2; if (!(ok && tf < 5)) { const r = Math.atan2(N.x - p.x, N.z - p.z); p.r += (((r - p.r + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 6); continue; } p.espera = false; }
      if (p.cruz >= 0) { v = Math.max(v, 1.9); p.y = Math.abs(p.x - this.nos[p.de].x) + Math.abs(p.z - this.nos[p.de].z) > 2.6 && Math.abs(p.x - N.x) + Math.abs(p.z - N.z) > 2.6 ? .02 : .16; } else p.y = Math.abs(p.x) < 42 && p.z > -26 && p.z < 32 ? .19 : .16;
      const lx = p.cruz < 0 ? p.lat : p.lat * .8, dx = N.x + lx - p.x, dz = N.z + lx - p.z, d = Math.hypot(dx, dz); if (d < .2) { const ant = p.de; p.de = p.ate; const op = this.nos[p.de].l.filter((e) => e[0] !== ant); const lista = op.length ? op : this.nos[p.de].l; let e = um(lista); if (Math.hypot(this.nos[e[0]].x, this.nos[e[0]].z - 20) > 62) e = um(lista); p.ate = e[0]; p.cruz = e[1]; p.espera = e[1] >= 0; continue; }
      const r = Math.atan2(dx, dz); p.r += (((r - p.r + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 6); p.x += dx / d * v * dt; p.z += dz / d * v * dt; p.andando = true; p.vel = v; p.passada += v * dt * 3.9; } }
}
export { postos };
