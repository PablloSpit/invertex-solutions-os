import { THREE, lim, mix } from './base.js';
import { OrbitControls } from './lib/OrbitControls.js';
import { Ceu, CLIMAS } from './ceu.js';
import { verdes, montarPredios, Elevador, CX, Y, TOPO, W, D, ESC, PLANTAS, ALT, PONTE, CENTRO_SALA } from './predios.js';
import { Cidade } from './cidade.js';
import { Elenco, Pedestres, Andador, posar, pessoa, postos } from './gente.js';
import { Simulacao, onde, atividade } from './simul.js';
import { Som } from './som.js';
import { relevo } from './texturas.js';
import { Portas, Fumaca } from './vida.js';
import { Povo, Rua } from './povo.js';
import { Tela } from './telas.js';
import { NO_SISTEMA, REAL, dados, ler } from './dados.js';

const $ = (s) => document.querySelector(s), calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
const abre = (v) => { window.__cidadeCarga?.marco(v * 100); return new Promise((r) => setTimeout(r, 16)); };
let pronto = false; addEventListener('unhandledrejection', () => { if (!pronto) window.__cidadeCarga?.erro(); });
const cv = $('#cena');
const teste = document.createElement('canvas').getContext('webgl2'); const placa = teste ? (teste.getExtension('WEBGL_debug_renderer_info') ? teste.getParameter(teste.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) : '') : '';
teste?.getExtension('WEBGL_lose_context')?.loseContext();
const fraca = /SwiftShader|Basic Render|Mali-[4T]|Adreno \(TM\) [1-5]\d\d|Intel\(R\) HD Graphics(?: [2-5]\d\d)?[ ,)]/i.test(placa) || (navigator.hardwareConcurrency ?? 4) <= 2 || (navigator.deviceMemory ?? 8) <= 2;
if (!teste) { $('#abrindo p').textContent = 'Este navegador está sem aceleração 3D. Abra no Chrome ou Edge atualizado.'; throw new Error('sem WebGL2'); }

const NIVEL = [
  { nome: 'Leve', dpr: 1, sombra: 0, carros: 22, ped: 22 },
  { nome: 'Médio', dpr: 1.5, sombra: 1024, carros: 30, ped: 30 },
  { nome: 'Alto (1080p)', dpr: 2.5, sombra: 2048, carros: 48, ped: 52 },
  { nome: 'Extrema (4K)', dpr: 4, ss: 1.35, sombra: 4096, carros: 60, ped: 52 },
];
const cel = matchMedia('(pointer: coarse)').matches;
export const est = { modo: localStorage.getItem('aicity-qualidade') ?? 'auto', nivel: fraca ? 0 : 3, escala: 1, hora: null, dia: false, clima: 'sol', temp: 24, fonte: 'teste', corte: null, foco: null, andando: false, fps: 0, vendo: 'Pablo' };
if (est.modo !== 'auto') est.nivel = Math.min(3, Number(est.modo));

await abre(.1); if (NO_SISTEMA) await ler(); est.vendo = dados.socio ?? (new URLSearchParams(location.search).get('dono') === 'Matheus' ? 'Matheus' : 'Pablo'); const meu = est.vendo === 'Matheus' ? 1 : 0;
const render = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' }); render.toneMapping = THREE.ACESFilmicToneMapping; render.toneMappingExposure = 1.02; render.shadowMap.type = THREE.PCFSoftShadowMap;
const cena = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, .4, 800);
const ceu = new Ceu(cena, render); await abre(.25);
const predios = montarPredios(cena, ceu, meu); await abre(.5);
const cidade = new Cidade(cena, ceu, meu); await abre(.75);
{ const l = verdes.filter((v) => v[0] === meu && v[1] === 0).map((v) => v.slice(2)); if (l.length) cidade.jardim(predios.andares[meu][0], l); }
const elev = [new Elevador(0, cena, predios.mats), new Elevador(1, cena, predios.mats)];
const portas = new Portas(cena, predios.mats, meu), fumaca = new Fumaca(cena); let elenco = null; const povo = new Povo(cena), rua = new Rua(), pedes = new Pedestres(cidade, 52);
const sim = new Simulacao(elev, () => ({ chuva: ceu.chuva, temp: est.temp }), () => ({ h: hora() }), est.vendo); const som = new Som(); await abre(.9);

const ctl = new OrbitControls(cam, cv); Object.assign(ctl, { enableDamping: true, dampingFactor: .085, minDistance: 2.2, maxDistance: 165, maxPolarAngle: 1.53, zoomToCursor: false, screenSpacePanning: false, zoomSpeed: 1.15, rotateSpeed: .85, panSpeed: .95 }); ctl.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }; ctl.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
/* ---------- câmera ---------- */
let voo = null;
function vista() { const a = innerWidth / innerHeight, k = Math.max(1, 1.35 / a) ** (a < .8 ? .9 : .72); return [new THREE.Vector3(CX[meu] + 7 * k, 50 * k, 56 * k), new THREE.Vector3(CX[meu], 0, 1)]; }
function voar(p, q, ms = 900) { voo = { p0: cam.position.clone(), q0: ctl.target.clone(), p, q, t: 0, d: calmo ? .001 : ms / 1000 }; }
function cortar(b, f) { est.corte = b === null ? null : { b: meu, f: 0 }; predios.andares[meu][0].visible = true; ceu.sol.shadow.needsUpdate = true; tela.andar(); }
const vista0 = () => { if (est.andando) passeio(false); est.foco = null; cortar(meu, 0); voar(...vista()); tela.pintar(); };
function verAndar(b0) { const b = meu; if (est.andando) passeio(false); est.foco = null; cortar(b, 0); const k = Math.max(1, 1.25 / (innerWidth / innerHeight)) ** .8, dx = innerWidth > 1000 && tela.aberto ? 3 : 0; voar(new THREE.Vector3(CX[b] + dx + 5, Y[0] + 30 * k, 27 * k), new THREE.Vector3(CX[b] + dx, Y[0], .8)); }
function verSala(dep) { if (est.andando) passeio(false); est.foco = null; cortar(meu, 0);
  const c = dep.startsWith('Marketing') || dep === 'Criação' && false ? { x: 0, z: 1.9, lado: 0 } : CENTRO_SALA[dep.replace(/ (Pablo|Matheus)$/, '')] ?? { x: 0, z: 0, lado: 0 };
  const wx = CX[meu] + c.x * ESC, wz = c.z * ESC, k = innerWidth < 760 ? 1.25 : 1;
  voar(new THREE.Vector3(wx - c.lado * 7 * k, 13.5 * k, wz + 13 * k), new THREE.Vector3(wx, .6, wz), 950); }
function focar(f) { if (est.andando) passeio(false); est.foco = f; if (f) { const c = f.corpo; ajustarCorte(f); const s = Math.sin(c.r + .5), k = Math.cos(c.r + .5), l = c.dentro ? 4.8 : 8; voar(new THREE.Vector3(c.x + s * l, c.y + (c.dentro ? 5.7 : 3.4), c.z + k * l), new THREE.Vector3(c.x, c.y + 1, c.z), 700); } }
function ajustarCorte(f) { const a = f.anda, c = f.corpo; if (c.dentro && a.b >= 0) { if (!est.corte || est.corte.b !== a.b) cortar(a.b, 0); } else if (est.corte) cortar(null); }

/* ---------- passeio: cada sócio controla só o próprio personagem ---------- */
const eu = { corpo: pessoa(), f: null, yaw: 0, pit: 0, vx: 0, vz: 0, teclas: new Set(), mx: 0, my: 0, rota: [], preso: 0, olho: 3, dist: 0, acao: null }; eu.anda = new Andador(eu.corpo, elev); eu.anda.lado = 0;
const alvoChao = new THREE.Mesh(new THREE.RingGeometry(.2, .29, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0057FF', transparent: true, opacity: .85, depthWrite: false })); alvoChao.visible = false; alvoChao.renderOrder = 4; cena.add(alvoChao);
function passeio(on) {
  if (on === est.andando) return; const f = on ? sim.func.find((q) => q.socio && q.nome === est.vendo) : eu.f; if (!f) return; const a = f.anda, c = f.corpo;
  est.foco = null; ctl.enabled = !on; cortar(null); eu.rota = []; alvoChao.visible = false; eu.vx = eu.vz = 0;
  if (on) { tela.fechar(); if (f.cena) sim.fimCena(f.cena); f.reuniao = f.ordem = f.fala = null; if (a.ap) { elev[a.ap.b].largar(a.ap.p); a.ap = null; a.por(f.mesa); } else if (!a.chegou) { a.fila = []; a.chegou = true; a.soltar(); } Object.assign(eu, { f, corpo: c, anda: a, yaw: c.r + Math.PI, pit: -.08, dist: 0, acao: null }); f.controle = true; levantar(); if (c.dentro && !passa(c.x, c.z)) { c.z += 1.6 * ESC; c.x += (c.x < CX[meu] ? .8 : -.8); } c.gesto = c.mao = ''; voo = null; cam.fov = 58; }
  else { f.controle = false; f.tempo = 40; if (!a.ap && !a.posto) a.volta = c.dentro ? voltaDe() : []; f.ordem = f.mesa; cam.fov = 38; voar(...vista()); }
  est.andando = on; cam.updateProjectionMatrix(); $('#manche').hidden = true; soltaManche(); tela.passeio(); tela.barra(); if (on) tela.aviso(matchMedia('(pointer: coarse)').matches ? 'Toque no chão ou na cadeira para ir. Arraste para olhar.' : 'Clique no chão ou na cadeira, ou use W A S D. Arraste para olhar.');
}
const lado8 = (x, b) => CX[b] + (x < CX[b] ? -8 : 8);
const voltaDe = () => { const c = eu.corpo, b = eu.anda.b, p = lado8(c.x, b); return c.z < -3.2 ? [[p, -3.9], [p, -1.5]] : [[c.x, -1.5]]; };
function levantar() { const a = eu.anda, c = eu.corpo, p = a.posto; a.soltar(); c.sentado = false; if (p?.via?.length) { [c.x, c.z] = p.via.at(-1); } }
function subir(f) { const a = eu.anda, c = eu.corpo; if (!a.chegou || a.b < 0 || !c.dentro || a.f === f) return; eu.rota = []; if (!c.sentado && !a.posto) a.volta = voltaDe(); a.ir({ b: a.b, f, x: CX[a.b], z: -2, r: 0, via: [], tipo: 'balcao', livre: true, passagem: true }, true); tela.passeio(); }
const assento = (x, z, r) => { const a = eu.anda; let m = null; if (!eu.corpo.dentro) return null; for (const p of postos) { if (p.b !== a.b || p.f !== a.f || p === a.posto || (p.dono ? p.dono !== eu.f : !p.livre)) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < r) { r = d; m = p; } } return m; };
function sentarEm(p) { const a = eu.anda; if (!eu.corpo.sentado) a.volta = voltaDe(); eu.rota = []; a.ir(p, true); if (Math.hypot(p.x - eu.corpo.x, p.z - eu.corpo.z) < 1.4) a.fila = a.fila.slice(-1); tela.passeio(); }
// toque no chão, na cadeira, na porta ou no elevador
function tocar(ex, ey) {
  const c = eu.corpo, a = eu.anda; if (!a.chegou) return; raio.setFromCamera(new THREE.Vector2(ex / innerWidth * 2 - 1, 1 - ey / innerHeight * 2), cam); const o = raio.ray.origin, d = raio.ray.direction; if (d.y > -.015) return; const k = (c.y - o.y) / d.y, x = o.x + d.x * k, z = o.z + d.z * k; if (k > 90) return;
  const b = Math.abs(x - CX[meu]) < 12.9 * ESC && Math.abs(z) < 8.9 * ESC ? meu : undefined;
  if (c.dentro) {
    if (b === a.b) { if (Math.abs(x - CX[b]) < 1.9 && z < -4.4) { ir2([[CX[b], -4.5]]); return tela.aviso('Você já está no andar único'); } const p = assento(x, z, .95); if (p) return sentarEm(p); const sai = c.z < -3.2, vai = z < -3.2, m = lado8(c.x, b), n = lado8(x, b), r = []; if (sai !== vai || (sai && m !== n)) { if (sai) r.push([m, -3.9], [m, -1.9]); if (vai) r.push([n, -1.9], [n, -3.9]); } return ir2([...r, [x, z]]); }
    if (b !== undefined) return a.f === 4 ? ir2([...voltaDe(), [CX[a.b] + (a.b ? -10 : 10), -1.6], [CX[b] + (b ? -10 : 10), -1.6], [x, z]]) : tela.aviso('A passagem entre as áreas fica no térreo');
    return a.f ? tela.aviso('Desça ao térreo para sair') : ir2([[CX[a.b], 7.4], [CX[a.b], 11.8], [x, z]]);
  }
  ir2(b === undefined ? [[x, z]] : [[CX[b], 12], [CX[b], 7.2], [x, z]]);
}
function ir2(r) { if (eu.corpo.sentado) levantar(); eu.rota = r; eu.preso = 0; }
function acaoPerto() {
  const c = eu.corpo, a = eu.anda; if (!a.chegou) return null; if (c.sentado) return ['Levantar', () => { levantar(); }];
  const g = sim.func.find((f) => f !== eu.f && !f.corpo.fora && Math.abs(f.corpo.y - c.y) < .5 && Math.hypot(f.corpo.x - c.x, f.corpo.z - c.z) < 1.7); if (g) return [`Ver ${g.nome.split(' ')[0]}`, () => { c.r = Math.atan2(g.corpo.x - c.x, g.corpo.z - c.z); tela.ficha(g); }];
  const p = assento(c.x, c.z, 1.25); if (p) return ['Sentar', () => sentarEm(p)];
  for (const b of [meu]) if (Math.abs(c.x - CX[b]) < 3.2) { if (!c.dentro && c.z > 9 && c.z < 16) return ['Entrar', () => ir2([[CX[b], 11.6], [CX[b], 5.5]])]; if (c.dentro && a.f === 0 && c.z > 5.2) return ['Sair do prédio', () => ir2([[CX[b], 7.4], [CX[b], 12.6]])]; }
  return null;
}
const agir = () => { const q = acaoPerto(); if (q) { q[1](); eu.acao = acaoPerto(); tela.passeio(); } };
// móveis grandes também param o passo
function movel(x, z) { const a = eu.anda, b = a.b, lx = x - CX[b], ax = Math.abs(lx); for (const p of postos) { if (p.b !== b || p.f !== a.f) continue; if (p.tipo === 'mesa' && Math.abs(x - p.x) < (p.socio ? 1.35 : .9) && Math.abs(z - p.z - .8) < .48) return true; if (p.tipo === 'reuniao' && Math.abs(ax - 8) < 2.4 && Math.abs(z + 6) < .85) return true; if (p.tipo === 'balcao' && ax > 11.6 && z > .9 && z < 6.3 && lx * (p.x - CX[b]) > 0) return true; } return a.f === 0 && lx < 0 && Math.abs(ax - 8) < 2.75 && (Math.abs(z - .5) < .3 || Math.abs(z - 3.6) < .6); }
function livre(x, z) {
  const c = eu.corpo; if (c.dentro) { const f = eu.anda.f; if (f === 4 && x > -4.5 && x < 4.5 && z > PONTE.z0 + .35 && z < PONTE.z1 - .35) return true; const b = meu, lx = x - CX[b], ax = Math.abs(lx); if (f === 0 && ax < 1.3 && z > 8 && z < 10) return true; if (ax > 12.6 * ESC || Math.abs(z) > 8.6 * ESC) return f === 4 && ax < 13.6 && (b ? lx < 0 : lx > 0) && z > PONTE.z0 + .35 && z < PONTE.z1 - .35; if (ax < 2 && z < -5.6) return false; if (z < -2.95 && z > -3.45 && ax > 2.8 && Math.abs(ax - 8) > .55) return false; if (z < -3.2 && Math.abs(ax - 3.05) < .3) return false; return true; }
  if (Math.abs(x) > 148 || Math.abs(z) > 112) return false; for (const b of [CX[meu]]) if (Math.abs(x - b) < 13.4 * ESC && Math.abs(z) < 9.4 * ESC && !(Math.abs(x - b) < 1.3 && z > 8)) return false; for (const [a, d, w, h] of cidade.solidos) if (Math.abs(x - a) < w && Math.abs(z - d) < h) return false; return true;
}
const passa = (x, z) => livre(x, z) && !(eu.corpo.dentro && movel(x, z)), camLivre = (x, z) => { const c = eu.corpo, b = eu.anda.b; if (!c.dentro) return livre(x, z); const ax = Math.abs(x - CX[b]); return (ax < 12.6 * ESC && Math.abs(z) < 8.6 * ESC && !(ax < 2 && z < -5.7)) || (eu.anda.f === 4 && Math.abs(x) < 5 && z > PONTE.z0 + .3 && z < PONTE.z1 - .3); };
function passoPasseio(dt) {
  const c = eu.corpo, a = eu.anda; if (!a.chegou) { a.passo(dt, 2.4); eu.yaw += dif(c.r + Math.PI, eu.yaw) * (1 - Math.exp(-dt * 2.4)); if (a.chegou) { if (a.posto?.passagem) { a.soltar(); c.sentado = false; } else c.gesto = a.posto?.tipo === 'mesa' ? 'digitar' : a.posto?.tipo === 'balcao' ? 'cafe' : 'descansar'; c.mao = c.gesto === 'cafe' ? 'xicara' : ''; tela.passeio(); } }
  else { const k = eu.teclas, ff = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - eu.my, ll = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + eu.mx, v = (k.has('ShiftLeft') ? 5.4 : 2.7) / Math.max(1, Math.hypot(ff, ll)), s = Math.sin(eu.yaw), q = Math.cos(eu.yaw), m = 1 - Math.exp(-dt * 10); let tx = (-s * ff + q * ll) * v, tz = (-q * ff - s * ll) * v; const mandou = Math.hypot(ff, ll) > .08;
    if (mandou) { eu.rota = []; if (c.sentado) { levantar(); tela.passeio(); } c.mao = c.gesto = ''; if (a.posto) a.soltar(); }
    else if (eu.rota.length) { const [x, z] = eu.rota[0], dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz); if (a.posto) a.soltar(); c.mao = c.gesto = ''; if (d < .22) eu.rota.shift(); else { const u = Math.min(2.7, 1 + d * 2); tx = dx / d * u; tz = dz / d * u; eu.yaw += dif(Math.atan2(dx, dz) + Math.PI, eu.yaw) * (1 - Math.exp(-dt * 1.6)); } }
    eu.vx += (tx - eu.vx) * m; eu.vz += (tz - eu.vz) * m; const nx = c.x + eu.vx * dt, nz = c.z + eu.vz * dt, x0 = c.x, z0 = c.z, solto = !passa(c.x, c.z); if (!c.sentado) { if (solto ? livre(nx, c.z) : passa(nx, c.z)) c.x = nx; if (solto ? livre(c.x, nz) : passa(c.x, nz)) c.z = nz; }
    if (solto && c.x === x0 && c.z === z0 && mandou) { c.x = nx; c.z = nz; } const sp = Math.hypot(c.x - x0, c.z - z0) / Math.max(dt, .001); c.andando = sp > .25; if (c.andando) { const e = dif(Math.atan2(c.x - x0, c.z - z0), c.r); c.r += e * (1 - Math.exp(-dt * 11)); c.passada += sp * dt * 3.3; c.vel = Math.min(sp, 2.6); } if (eu.rota.length && (eu.preso = sp < .35 ? eu.preso + dt : 0) > .8) eu.rota = [];
    let b = -1; for (const i of [meu]) if (Math.abs(c.x - CX[i]) < 13.2 * ESC && c.z < 8.9 * ESC && c.z > -9 * ESC) b = i; if (c.dentro && a.f === 4 && Math.abs(c.x) < 4.5) b = c.x < 0 ? 0 : 1; const antes = `${a.b}${a.f}`; if (b < 0 && a.f === 0) { c.dentro = false; a.b = -1; } else if (b >= 0) { c.dentro = true; a.b = b; } c.y = c.dentro ? Y[a.f] : Math.abs(c.x) < 44 && c.z > -28 && c.z < 34 ? .19 : .1; if (antes !== `${a.b}${a.f}`) tela.passeio(); }
  alvoChao.visible = eu.rota.length > 0; if (eu.rota.length) { const [x, z] = eu.rota.at(-1); alvoChao.position.set(x, c.y + .05, z); }
  // câmera atrás do personagem, sem atravessar parede; de perto vira os olhos dele
  const alta = c.y + (c.sentado ? 1.22 : 1.62) * c.esc, sx = Math.sin(eu.yaw), sz = Math.cos(eu.yaw), max = eu.olho === 1 || a.ap?.p.fase === 'dentro' ? 0 : c.dentro ? 2.9 : 4.4; let r = 0; while (r < max && camLivre(c.x + sx * (r + .3), c.z + sz * (r + .3))) r += .15; eu.dist += (r - eu.dist) * (1 - Math.exp(-dt * (r < eu.dist ? 14 : 5))); const D3 = eu.dist, teto = c.dentro ? c.y + ALT(Math.max(0, a.f)) - .55 : 99;
  cam.position.set(c.x + sx * D3, lim(alta + D3 * (.16 - Math.sin(eu.pit) * .8), c.y + .4, teto), c.z + sz * D3); cam.rotation.set(eu.pit - (D3 > .6 ? .07 : 0), eu.yaw, 0, 'YXZ');
}
const dif = (a, b) => ((a - b + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
addEventListener('keydown', (e) => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.code === 'Escape') { if (tela.aberto) tela.fechar(); else if (est.andando) passeio(false); } if (est.andando) { eu.teclas.add(e.code); if (/^Arrow/.test(e.code)) e.preventDefault(); if (/^Digit[1-5]$/.test(e.code)) subir(Number(e.code[5]) - 1); if (e.code === 'KeyE' && !e.repeat) agir(); if (e.code === 'KeyV' && !e.repeat) { eu.olho = eu.olho === 1 ? 3 : 1; tela.passeio(); } } }); addEventListener('keyup', (e) => eu.teclas.delete(e.code)); addEventListener('blur', () => eu.teclas.clear());
const man = $('#manche'); let mancheId = null;
const mover = (e) => { const r = man.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2), d = Math.max(1, Math.hypot(x, y)); eu.mx = Math.abs(x / d) < .12 ? 0 : x / d; eu.my = Math.abs(y / d) < .12 ? 0 : y / d; man.firstElementChild.style.transform = `translate(${eu.mx * 36}px,${eu.my * 36}px)`; };
const soltaManche = () => { mancheId = null; eu.mx = eu.my = 0; man.firstElementChild.style.transform = ''; };
man.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); mancheId = e.pointerId; try { man.setPointerCapture(e.pointerId); } catch {} mover(e); });
man.addEventListener('pointermove', (e) => { if (e.pointerId === mancheId) { e.preventDefault(); mover(e); } });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) man.addEventListener(t, soltaManche);
addEventListener('blur', soltaManche);

/* ---------- toque e clique ---------- */
let ini = null; const raio = new THREE.Raycaster(), v = new THREE.Vector3(), caixa = new THREE.Box3();
cv.addEventListener('pointerdown', (e) => { som.iniciar(); ini = { x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, m: 0, manche: est.andando && e.clientX < innerWidth * .45 }; if (est.andando) cv.setPointerCapture(e.pointerId); else voo = null; });
cv.addEventListener('pointermove', (e) => { if (!ini) return; ini.m = Math.max(ini.m, Math.hypot(e.clientX - ini.x, e.clientY - ini.y));
  if (est.andando && ini.manche) { if (ini.m > 14) { man.hidden = false; man.style.left = `${ini.x - 58}px`; man.style.top = `${ini.y - 58}px`; man.style.bottom = 'auto'; mancheId = e.pointerId; mover(e); } }
  else if (est.andando) { eu.yaw += (e.clientX - ini.px) * .0042; eu.pit = lim(eu.pit + (e.clientY - ini.py) * .0036, -1.2, 1.2); ini.px = e.clientX; ini.py = e.clientY; }
  else if (ini.m > 8 && est.foco) est.seguir = false; });
cv.addEventListener('pointerup', (e) => { const i = ini; ini = null; if (i?.manche && i.m > 14) { soltaManche(); man.hidden = true; return; } if (!i || i.m > 7) return; const f = quem(e.clientX, e.clientY); if (f) { tela.ficha(f); return; } if (est.andando) return tocar(e.clientX, e.clientY); raio.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), cam); let m = null, d = 1e9; for (const b of [meu]) for (let k = 0; k < 1; k++) { if (est.corte && est.corte.b === b && k > est.corte.f) continue; caixa.min.set(CX[b] - W / 2, Y[k] - .3, -D / 2); caixa.max.set(CX[b] + W / 2, est.corte?.b === b && est.corte.f === k ? Y[k] + .1 : Y[k] + ALT(k) - .3, D / 2); const p = raio.ray.intersectBox(caixa, v); if (p) { const q = p.distanceTo(cam.position); if (q < d) { d = q; m = [b, k]; } } } if (m) { const pto = raio.ray.intersectBox(caixa, v); const lx = pto ? (pto.x - CX[meu]) / ESC : 0, lz = pto ? pto.z / ESC : 0;
    const dep = Math.abs(lx) < 4.6 ? (lz > .2 && lz < 3.6 ? 'Marketing e Publicação' : 'Coordenação') : lx < 0 ? (lz > 4.45 ? 'Coordenação' : lz > .05 ? 'Prospecção' : lz > -4.4 ? 'Criação' : 'Diretoria') : (lz > 4.45 ? 'Comercial' : lz > .05 ? 'Atendimento' : lz > -4.4 ? 'Financeiro' : 'Suporte');
    verSala(dep); } });
cv.addEventListener('wheel', () => { voo = null; som.iniciar(); }, { passive: true });
const visivel = (f) => { const c = f.corpo; if (c.fora) return false; if (f.controle && est.andando) return eu.dist > .75; if (!c.dentro || !est.corte) return true; const a = f.anda; const k = a.ap ? elev[a.ap.b].f : a.f; return a.b !== est.corte.b || k <= est.corte.f; };
function quem(x, y) { let m = null, d = 30; for (const f of sim.func) { if (!visivel(f) || (f.controle && est.andando) || (est.andando && (f.anda.b !== eu.anda.b || (f.corpo.dentro && f.anda.f !== eu.anda.f)))) continue; const c = f.corpo; for (const h of [.8, 1.4]) { v.set(c.x, c.y + h, c.z); if (v.distanceTo(cam.position) > 60) continue; v.project(cam); if (v.z > 1) continue; const k = Math.hypot((v.x + 1) / 2 * innerWidth - x, (1 - v.y) / 2 * innerHeight - y); if (k < d) { d = k; m = f; } } } return m; }

/* ---------- nome, cargo e balões ---------- */
const caixaEt = $('#etiquetas'), ets = new Map();
function etiquetas() {
  const l = []; for (const f of sim.func) { if (!visivel(f) || (f.controle && est.andando)) continue; const c = f.corpo; v.set(c.x, c.y + (c.sentado ? 1.62 : 2.02) * c.esc, c.z); const d = v.distanceTo(cam.position), foco = est.foco === f, lim1 = est.andando ? 9 : est.corte ? 46 : 24; if (est.andando && (eu.anda.b !== f.anda.b || (f.anda.b >= 0 && eu.anda.f !== f.anda.f))) continue; const nome = foco || (d < lim1 && (!est.corte || !c.dentro || (f.anda.b === est.corte.b && f.anda.f === est.corte.f))), fala = false; if (!nome) continue; v.project(cam); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) continue; l.push({ f, d: foco ? 0 : d, x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, nome, fala, foco }); }
  l.sort((a, b) => a.d - b.d); const vivos = new Set(); let falas = 0; const max = innerWidth < 760 ? 5 : 10, oc = [];
  for (const e of l) { if (vivos.size >= max) break; if (e.fala && !e.nome && ++falas > 3) continue; const w = 78, h = e.fala ? 92 : 52; if (!e.foco && oc.some((o) => Math.abs(o.x - e.x) < w + 34 && Math.abs(o.y - e.y) < h)) continue; oc.push(e); vivos.add(e.f); let n = ets.get(e.f); const ch = `${e.foco}|${e.f.nome}|${e.f.cargo}|${e.f.corpo.dentro}`; if (!n) { n = document.createElement('div'); n.className = 'et'; caixaEt.append(n); ets.set(e.f, n); } if (n.dataset.ch !== ch) { n.dataset.ch = ch; n.classList.toggle('foco', e.foco); n.textContent = ''; if (e.nome) { const s = document.createElement('span'); s.className = 'n'; s.textContent = e.f.nome; const k = document.createElement('small'); k.textContent = e.f.cargo; s.append(k); if (!e.f.socio && e.f.corpo.dentro && !e.f.suspenso) { const w = document.createElement('em'); w.textContent = 'trabalhando...'; s.append(w); } n.append(s); } } n.style.transform = `translate(${e.x.toFixed(1)}px,${e.y.toFixed(1)}px) translate(-50%,-100%)`; n.style.zIndex = e.foco ? 999 : Math.round(500 - e.d); }
  for (const [f, n] of ets) if (!vivos.has(f)) { n.remove(); ets.delete(f); }
}

/* ---------- qualidade ---------- */
function qualidade(n, modo) { if (modo !== undefined) { est.modo = modo; localStorage.setItem('aicity-qualidade', modo); est.escala = 1; } est.nivel = n; const q = NIVEL[n]; ceu.sol.castShadow = q.sombra > 0; render.shadowMap.enabled = q.sombra > 0; if (q.sombra && ceu.sol.shadow.mapSize.x !== q.sombra) { ceu.sol.shadow.mapSize.set(q.sombra, q.sombra); ceu.sol.shadow.map?.dispose(); ceu.sol.shadow.map = null; } ceu.sol.shadow.needsUpdate = true; cidade.nCarros = q.carros; cidade.detalhe(n); cidade.perto = [1000, 2500, 8000, 16000][n]; relevo.value = [0, .035, .05, .06][n]; tamanho(); }
function tamanho() { render.setPixelRatio(Math.min(4, devicePixelRatio * (NIVEL[est.nivel].ss ?? 1), NIVEL[est.nivel].dpr) * est.escala); render.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', tamanho);
let soma = 0, qtd = 0, espera = 0; function medir(dt) { if (document.hidden || dt > .5) return; soma += dt; if (++qtd < 45 && soma < 4) return; const m = soma / qtd; soma = qtd = 0; est.fps = Math.round(1 / m); if (est.modo !== 'auto') return; espera = Math.max(0, espera - 1); if (m > (est.nivel ? .042 : .05)) { if (est.nivel > 0 && !espera) { espera = 3; qualidade(est.nivel - 1); } else if (est.escala > .8) { est.escala -= .12; tamanho(); } } else if (m < .0165 && est.nivel < 3 && !espera) { espera = 4; qualidade(est.nivel + 1); } }

/* ---------- tempo e clima ---------- */
const horaReal = () => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: false }).formatToParts(new Date()), g = (t) => Number(p.find((x) => x.type === t).value); return g('hour') % 24 + g('minute') / 60 + g('second') / 3600; };
const hora = () => est.hora ?? horaReal();
const GUARDA_CLIMA = "aicity-clima";
const lembrado = (() => { try { return JSON.parse(localStorage.getItem(GUARDA_CLIMA)); } catch { return null; } })(); if (lembrado && CLIMAS[lembrado.clima]) Object.assign(est, lembrado, { fonte: "real" });
// A cidade acompanha São José dos Campos. Só a coordenada da cidade sai daqui.
async function climaReal(avisar) {
  est.sincro = true; tela.pintar();
  try { const r = await fetch('https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=-23.18&lon=-45.88', { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(String(r.status)); const l = (await r.json()).properties.timeseries, j = l.findLast((x) => new Date(x.time) <= Date.now()) ?? l[0], t = j.data.instant.details.air_temperature, c = j.data.next_1_hours?.summary?.symbol_code ?? ''; if (typeof t !== 'number' || !c) throw new Error('sem dado'); if (!est.sincro) return; est.falhou = false; est.clima = /thunder/.test(c) ? 'tempestade' : /^light(rain|sleet)/.test(c) ? 'garoa' : /rain|sleet|snow/.test(c) ? 'chuva' : /fog/.test(c) ? 'neblina' : /^(cloudy|partlycloudy)/.test(c) ? 'nublado' : 'sol'; est.temp = Math.round(t); est.fonte = 'real'; est.lido = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); localStorage.setItem(GUARDA_CLIMA, JSON.stringify({ clima: est.clima, temp: est.temp, lido: est.lido })); if (avisar) tela.aviso(`São José dos Campos agora: ${CLIMAS[est.clima].nome.toLowerCase()}, ${est.temp}°`); } catch { est.falhou = true; if (avisar) tela.aviso("O clima não respondeu. Mantive o último estado."); } tela.pintar(); }

const tela = new Tela({ est, sim, som, NIVEL, CLIMAS, PLANTAS, vista0, verAndar, verSala, focar, passeio, subir, agir, eu, qualidade, climaReal, lerSistema, hora, cam, elev });
let guiou = false, vendaAnterior = null, comemorandoAte = 0;
function comemorar() { comemorandoAte = performance.now() + 6000; tela.aviso('Venda comprovada! A equipe está comemorando.');
  const cv2 = document.createElement('canvas'); cv2.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:60'; cv2.width = innerWidth; cv2.height = innerHeight; document.body.append(cv2);
  const c = cv2.getContext('2d'), cores = ['#0057FF', '#0A1628', '#f59e0b', '#16a34a', '#ec4899', '#ffffff'];
  const pecas = Array.from({ length: 220 }, (_, i) => ({ x: Math.random() * cv2.width, y: -30 - Math.random() * cv2.height * .5, w: 6 + Math.random() * 7, h: 9 + Math.random() * 9, vy: 130 + Math.random() * 190, vx: -45 + Math.random() * 90, r: Math.random() * 6.3, vr: -6 + Math.random() * 12, cor: cores[i % cores.length] }));
  let ult2 = performance.now(); const passo = (agora) => { const dt = Math.min(.05, (agora - ult2) / 1000); ult2 = agora; c.clearRect(0, 0, cv2.width, cv2.height);
    for (const q of pecas) { q.y += q.vy * dt; q.x += (q.vx + Math.sin(agora / 300 + q.r) * 40) * dt; q.r += q.vr * dt; c.save(); c.translate(q.x, q.y); c.rotate(q.r); c.fillStyle = q.cor; c.fillRect(-q.w / 2, -q.h / 2, q.w, q.h); c.restore(); }
    if (agora < comemorandoAte + 2500) requestAnimationFrame(passo); else cv2.remove(); };
  requestAnimationFrame(passo); }
async function lerSistema() { await ler();
  const total = Object.values(dados.faturamentoDia?.moedas ?? {}).reduce((s, v) => s + (v.empresa ?? 0), 0);
  if (vendaAnterior !== null && total > vendaAnterior) comemorar(); if (dados.faturamentoDia) vendaAnterior = total;  tela.selo(); if (REAL && !guiou && dados.configuracao && !localStorage.getItem(`aicity-guia-${dados.socio}`)) { guiou = true; localStorage.setItem(`aicity-guia-${dados.socio}`, '1'); tela.abrir('inicio'); } else tela.pintar(); }
tela.primeiraVez(); if (REAL) { lerSistema(); setInterval(() => { if (!document.hidden) lerSistema(); }, 6e4); addEventListener('focus', () => lerSistema()); addEventListener('storage', (ev) => { if (ev.key?.startsWith('aicity-')) location.reload(); }); document.addEventListener('visibilitychange', () => { if (!document.hidden) lerSistema(); }); }
if (!REAL && NO_SISTEMA) lerSistema(); // no teste dentro do sistema, cada conta continua sendo só o próprio sócio
$('.selo').textContent = REAL ? 'Dados do sistema' : 'Teste, dados fictícios'; $('.selo').classList.toggle('real', REAL); if (self !== top) document.documentElement.classList.add('dentro');
climaReal(); setInterval(() => { if (est.sincro && !document.hidden) climaReal(); }, 6e5); document.addEventListener("visibilitychange", () => { if (!document.hidden && est.sincro) climaReal(); });
qualidade(est.nivel); est.corte = { b: meu, f: 0 }; tela.andar(); { const [p, q] = vista(); cam.position.copy(p); ctl.target.copy(q); ctl.update(); }

/* ---------- laço ---------- */
let ult = performance.now(), T = 0, et = 0;
// com o painel aberto, quem a câmera segue fica na parte livre da tela
const desvio = [0, 0]; function desviar(dt) { const on = tela.aberto && est.foco && !est.andando, a = innerWidth <= 760, m = 1 - Math.exp(-dt * 6), x = on && !a ? .16 : 0, y = on && a ? .27 : 0; if (Math.abs(x - desvio[0]) + Math.abs(y - desvio[1]) < .001) return; desvio[0] += (x - desvio[0]) * m; desvio[1] += (y - desvio[1]) * m; const W = innerWidth, H = innerHeight; if (Math.abs(desvio[0]) + Math.abs(desvio[1]) < .003) cam.clearViewOffset(); else cam.setViewOffset(W, H, desvio[0] * W, desvio[1] * H, W, H); }
function quadro(agora) {
  const bruto = (agora - ult) / 1000; ult = agora; const dt = Math.min(bruto, .1); T += dt; medir(bruto);
  if (est.dia) est.hora = (hora() + dt * .4) % 24;
  ceu.aplicar(hora(), est.clima, dt, T, cam, T === dt); const hh = hora(); ceu.acesas = Math.max(ceu.noite, .8 * lim((hh - 17) / 1.1, 0, 1), hh < 7 ? .8 * lim((7 - hh) / 1.1, 0, 1) : 0); const n = Math.max(ceu.acesas, ceu.cinza * .55);
  predios.mats.dentro.userData.brilho.value = mix(est.corte ? .36 : .22, 1.6, n); predios.mats.dentro.color.setRGB(1, mix(1, .76, n), mix(1, .46, n)); povo.luz = mix(.2, .5, n); predios.mats.lit.color.setScalar(mix(est.corte || est.andando ? 1 : .72, 1.5, n)); predios.mats.vidro.opacity = mix(est.corte || (est.andando && eu.corpo.dentro) ? .16 : .86, est.corte || (est.andando && eu.corpo.dentro) ? .12 : .82, n); predios.mats.vidro.userData.aceso.value = est.corte || (est.andando && eu.corpo.dentro) ? 0 : n; predios.mats.vidro.userData.dia.value = 1 - n; render.toneMappingExposure = mix(1.06, .92, n); { const d = cam.position.distanceTo(ctl.target), frenteCam = lim((cam.position.z - 2) / 18, 0, 1), perto = lim((72 - d) / 42, 0, 1) ** 1.35 * frenteCam, alvo = 1 - perto, k = 1 - Math.exp(-dt * 6); for (const m of predios.frente) { m.opacity += ((m === predios.frente[1] ? alvo * .16 : alvo) - m.opacity) * k; m.depthWrite = m.opacity > .55; } predios.mats.divisoria.opacity += ((.16 - perto * .12) - predios.mats.divisoria.opacity) * k; for (const q of predios.placaFrente) { q.material.opacity = alvo; q.visible = alvo > .04; } for (const m of predios.malhasFrente) m.visible = alvo > .03; } { const oco = est.nivel === 0 && !est.corte && !est.andando; if (oco !== est.oco) { est.oco = oco; predios.mats.vidro.userData.oco.value = oco ? 1 : 0; for (const p of predios.andares) if (Array.isArray(p)) for (let f = 1; f < p.length; f++) p[f].traverse((m) => { if (m.material === predios.mats.dentro || m.material === predios.mats.divisoria) m.visible = !oco; }); } }
  for (const e of elev) e.passo(dt); sim.passo(dt); cidade.passo(dt, T, cam.position); const corpos = sim.func.map((f) => f.corpo); portas.passo(dt, est.andando ? [...corpos, eu.corpo] : corpos, est.corte); pedes.passo(dt, ceu.chuva, NIVEL[est.nivel].ped * (ceu.noite > .9 && (hora() < 5 || hora() > 23) ? .35 : 1));
  if (est.andando) passoPasseio(dt); else {
    if (voo) { voo.t += dt; const k = Math.min(1, voo.t / voo.d), e = 1 - (1 - k) ** 3; cam.position.lerpVectors(voo.p0, voo.p, e); ctl.target.lerpVectors(voo.q0, voo.q, e); if (k === 1) { voo = null; est.seguir = true; } }
    else if (est.foco && est.seguir !== false) { const c = est.foco.corpo; if (c.fora) { est.foco = null; cortar(null); } else { ajustarCorte(est.foco); v.set(c.x, c.y + 1, c.z).sub(ctl.target).multiplyScalar(1 - Math.exp(-dt * 5)); ctl.target.add(v); cam.position.add(v); } }
    ctl.target.x = lim(ctl.target.x, -120, 120); ctl.target.z = lim(ctl.target.z, -95, 100); ctl.target.y = lim(ctl.target.y, .5, 45); ctl.update(); if (cam.position.y < 1.2) cam.position.y = 1.2; } desviar(dt);
  povo.abrir(cam); elenco?.zerar(); const pinta = (c, q, longe) => { if (povo.desenhar(c, dt, q, est.nivel)) return; elenco ??= new Elenco(cena, est.nivel === 0); posar(c, dt, T); elenco.desenhar(c, longe); }; const d2 = (c) => (c.x - cam.position.x) ** 2 + (c.z - cam.position.z) ** 2 + (c.y - cam.position.y) ** 2;
  const pulando = performance.now() < comemorandoAte; if (pulando) for (const f of sim.func) if (f.corpo.sentado) { f.corpo.sentado = false; f.corpo.gesto = 'acenar'; } for (const f of sim.func) f.corpo.pulo = pulando && !f.corpo.sentado ? Math.abs(Math.sin(T * 6 + f.id)) * .32 : 0;
  for (const f of sim.func) if (visivel(f) && !(est.oco && f.corpo.dentro && f.corpo.y > 5 && f.corpo.y < 21)) { const q = d2(f.corpo); pinta(f.corpo, q, q > [260, 1300, 4000, 9000][est.nivel]); }
  const frio = est.temp < 18, calor = est.temp > 25; for (let i = 0; i < pedes.n; i++) { const p = pedes.l[i], d = d2(p); if (d > 26000) continue; p.casaco = frio; p.verao = calor; pinta(p, d, d > [150, 700, 2200, 5000][est.nivel]); } rua.passo(dt, hora(), ceu.chuva); for (const a of rua.ativos) { const d = d2(a); if (d < 26000) pinta(a, d, true); } povo.fechar(); elenco?.fechar(); fumaca.passo(povo.xicaras, T, cam.position);
  render.render(cena, cam); etiquetas(); if ((et += dt) > .4) { et = 0; tela.pulso(); if (est.andando) { const q = acaoPerto(), n = `${q?.[0]}${eu.corpo.dentro}${eu.anda.f}${eu.anda.b}${!!eu.anda.ap}`; if (n !== eu.sinal) { eu.sinal = n; eu.acao = q; tela.passeio(); } } som.passo({ dentro: est.andando ? eu.corpo.dentro : !!est.corte && cam.position.distanceTo(ctl.target) < 40, noite: ceu.noite, chuva: ceu.chuva }); }
}
render.setAnimationLoop(quadro); povo.preparar([eu.corpo, ...sim.func.map((f) => f.corpo)]); pronto = true; await abre(1); setTimeout(() => $('#abrindo').classList.add('fim'), 120); setTimeout(() => $('#abrindo').remove(), 700);
window.__cidade = { est, sim, tela, lerSistema, cam, ctl, ceu, elev, render, cidade, eu, predios, povo, rua, pedes, onde, verAndar, focar, vista0, passeio, subir, tocar, agir, postos, hora, quadro };
