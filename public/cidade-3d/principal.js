import { THREE, lim, mix } from './base.js';
import { OrbitControls } from './lib/OrbitControls.js';
import { Ceu, CLIMAS } from './ceu.js';
import { montarPredios, Elevador, CX, Y, TOPO, W, D, PLANTAS, ALT, PONTE } from './predios.js?v=padrao-aprovado2';
import { Cidade } from './cidade.js?v=padrao-aprovado2';
import { Elenco, Pedestres, Andador, posar, pessoa } from './gente.js?v=padrao-aprovado2';
import { Simulacao, onde } from './simul.js?v=padrao-aprovado2';
import { Som } from './som.js';
import { relevo } from './texturas.js';
import { Portas, Fumaca } from './vida.js';
import { Tela } from './telas.js';
import { PacoteCidade } from './modelos.js?v=padrao-aprovado2';
import { REAL, dados, ler } from './dados.js';

const $ = (s) => document.querySelector(s), calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
const abre = (v) => { $('#abrindo i').style.transform = `scaleX(${v})`; return new Promise((r) => setTimeout(r, 16)); };
const cv = $('#cena');
const teste = document.createElement('canvas').getContext('webgl2'); const placa = teste ? (teste.getExtension('WEBGL_debug_renderer_info') ? teste.getParameter(teste.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) : '') : '';
teste?.getExtension('WEBGL_lose_context')?.loseContext();
const fraca = /SwiftShader|Basic Render|Mali-[4T]|Adreno \(TM\) [1-5]\d\d|Intel\(R\) HD Graphics(?: [2-5]\d\d)?[ ,)]/i.test(placa) || (navigator.hardwareConcurrency ?? 4) <= 2 || (navigator.deviceMemory ?? 8) <= 2;
if (!teste) { $('#abrindo p').textContent = 'Este navegador está sem aceleração 3D. Abra no Chrome ou Edge atualizado.'; throw new Error('sem WebGL2'); }

const NIVEL = [
  { nome: 'Leve', dpr: .8, sombra: 0, carros: 22, ped: 22 },
  { nome: 'Médio', dpr: 1, sombra: 1024, carros: 30, ped: 30 },
  { nome: 'Alto', dpr: 2, sombra: 2048, carros: 48, ped: 50 },
];
const cel = matchMedia('(pointer: coarse)').matches;
export const est = { modo: localStorage.getItem('aicity-qualidade') ?? 'auto', nivel: fraca ? 0 : cel ? 1 : 2, escala: 1, hora: null, dia: false, clima: 'sol', temp: 24, fonte: 'teste', corte: null, foco: null, andando: false, fps: 0, vendo: 'Pablo' };
if (est.modo !== 'auto') est.nivel = Number(est.modo);

await abre(.1);
const render = new THREE.WebGLRenderer({ canvas: cv, antialias: new URLSearchParams(location.search).has('aa') || !fraca, powerPreference: 'high-performance' }); render.toneMapping = THREE.ACESFilmicToneMapping; render.toneMappingExposure = 1.02; render.shadowMap.type = THREE.PCFShadowMap;
const cena = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, .4, 620);
const ceu = new Ceu(cena, render); await abre(.25);
const predios = montarPredios(cena, ceu); await abre(.5);
const cidade = new Cidade(cena, ceu); await abre(.75);
const elev = [new Elevador(0, cena, predios.mats), new Elevador(1, cena, predios.mats)];
const portas = new Portas(cena, predios.mats), fumaca = new Fumaca(cena); const elenco = new Elenco(cena), pedes = new Pedestres(cidade, 50);
const pacote = new PacoteCidade(cena);
const sim = new Simulacao(elev, () => ({ chuva: ceu.chuva, temp: est.temp }), () => ({ h: hora() })); const som = new Som(); await abre(.9);

const ctl = new OrbitControls(cam, cv); Object.assign(ctl, { enableDamping: true, dampingFactor: .09, minDistance: 3, maxDistance: 190, maxPolarAngle: 1.53, zoomToCursor: true, screenSpacePanning: false, zoomSpeed: .9, rotateSpeed: .7 }); ctl.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
/* ---------- câmera ---------- */
let voo = null;
function vista() { const a = innerWidth / innerHeight, k = Math.max(1, 1.3 / a) ** (a < .8 ? .98 : .78); return [new THREE.Vector3(27 * k * (a < .8 ? .55 : 1), 21 * k + 3, 74 * k), new THREE.Vector3(0, a < .8 ? 8 : 10.5, 0)]; }
function voar(p, q, ms = 900) { voo = { p0: cam.position.clone(), q0: ctl.target.clone(), p, q, t: 0, d: calmo ? .001 : ms / 1000 }; }
function cortar(b, f) { est.corte = b === null ? null : { b, f }; for (let i = 0; i < 2; i++) for (let k = 0; k <= 5; k++) predios.andares[i][k].visible = !est.corte || i !== b || k <= f; for (let i = 0; i < 2; i++) for (let k = 0; k < 5; k++) { const c = est.corte?.b === i && est.corte.f === k, a = predios.andares[i][k], m = a.children.filter((q) => q.material === predios.mats.fora || q.material === predios.mats.vidro); for (const q of m) { q.scale.y = c ? .1 : 1; q.updateMatrix(); } } predios.ponte.visible = !est.corte || f === 4; for (let i = 0; i < 2; i++) elev[i].vis = [0, 1, 2, 3, 4].map((k) => (!est.corte || i !== b || k <= f ? 1 : 0)); ceu.sol.shadow.needsUpdate = true; tela.andar(); }
const vista0 = () => { if (est.andando) passeio(false); est.foco = null; cortar(null); voar(...vista()); tela.pintar(); };
function verAndar(b, f) { if (est.andando) passeio(false); est.foco = null; cortar(b, f); const k = Math.max(1, 1.25 / (innerWidth / innerHeight)) ** .8, dx = innerWidth > 1000 && tela.aberto ? 3 : 0; voar(new THREE.Vector3(CX[b] + dx + 4, Y[f] + 24 * k, 21 * k), new THREE.Vector3(CX[b] + dx, Y[f], .8)); }
function focar(f) { if (est.andando) passeio(false); est.foco = f; if (f) { const c = f.corpo; ajustarCorte(f); const s = Math.sin(c.r + .5), k = Math.cos(c.r + .5), l = c.dentro ? 4.8 : 8; voar(new THREE.Vector3(c.x + s * l, c.y + (c.dentro ? 5.7 : 3.4), c.z + k * l), new THREE.Vector3(c.x, c.y + 1, c.z), 700); } }
function ajustarCorte(f) { const a = f.anda, c = f.corpo; if (c.dentro && a.b >= 0) { const k = a.ap ? Math.round(lim(elev[a.ap.b].f, 0, 4)) : a.f; if (!est.corte || est.corte.b !== a.b || est.corte.f !== k) cortar(a.b, k); } else if (est.corte) cortar(null); }

/* ---------- passeio em primeira pessoa ---------- */
const eu = { corpo: pessoa(), yaw: 0, pit: 0, vx: 0, vz: 0, teclas: new Set(), mx: 0, my: 0 }; eu.anda = new Andador(eu.corpo, elev); eu.anda.lado = 0;
function passeio(on) { if (on === est.andando) return; est.andando = on; est.foco = null; ctl.enabled = !on; cortar(null); if (on) { Object.assign(eu.corpo, { x: CX[0], y: .19, z: 21, dentro: false }); eu.anda.b = -1; eu.anda.f = 0; eu.anda.chegou = true; eu.yaw = 0; eu.pit = .04; voo = null; cam.fov = 62; tela.fechar(); } else { cam.fov = 38; voar(...vista()); } cam.updateProjectionMatrix(); $('#manche').hidden = !(on && cel); tela.passeio(); }
function subir(f) { const a = eu.anda, c = eu.corpo; if (!a.chegou || a.b < 0) return; if (a.f === f) return; const lx = c.x - CX[a.b]; a.volta = c.z < -3.2 ? [[CX[a.b] + Math.sign(lx) * 8, -3.8], [CX[a.b] + Math.sign(lx) * 8, -1.5]] : []; a.ir({ b: a.b, f, x: CX[a.b], z: -2, r: 0, via: [], tipo: 'balcao', livre: true }, true); }
function livre(x, z) {
  const c = eu.corpo; if (c.dentro) { const f = eu.anda.f; if (f === 4 && x > -4.5 && x < 4.5 && z > PONTE.z0 + .35 && z < PONTE.z1 - .35) return true; const b = x < 0 ? 0 : 1, lx = x - CX[b], ax = Math.abs(lx); if (f === 0 && ax < 1.3 && z > 8 && z < 10) return true; if (ax > 12.6 || Math.abs(z) > 8.6) return f === 4 && ax < 13.6 && (b ? lx < 0 : lx > 0) && z > PONTE.z0 + .35 && z < PONTE.z1 - .35; if (ax < 2 && z < -5.6) return false; if (z < -2.95 && z > -3.45 && ax > 2.8 && Math.abs(ax - 8) > .55) return false; if (z < -3.2 && Math.abs(ax - 3.05) < .3) return false; return true; }
  if (Math.abs(x) > 148 || Math.abs(z) > 112) return false; for (const b of CX) if (Math.abs(x - b) < 13.4 && Math.abs(z) < 9.4 && !(Math.abs(x - b) < 1.3 && z > 8)) return false; for (const [a, d, w, h] of cidade.solidos) if (Math.abs(x - a) < w && Math.abs(z - d) < h) return false; return true;
}
function passoPasseio(dt) {
  const c = eu.corpo, a = eu.anda; if (!a.chegou) { a.passo(dt, 2.7); c.andando = false; if (a.ap && a.ap.p.fase === 'dentro') eu.yaw += dif(0, eu.yaw) * Math.min(1, dt * 3); if (a.chegou) { a.soltar(); eu.yaw = 0; tela.passeio(); } }
  else { const k = eu.teclas, ff = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - eu.my, ll = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + eu.mx, v = (k.has('ShiftLeft') ? 7 : 3.6) / Math.max(1, Math.hypot(ff, ll)), s = Math.sin(eu.yaw), q = Math.cos(eu.yaw), tx = (-s * ff + q * ll) * v, tz = (-q * ff - s * ll) * v, m = 1 - Math.exp(-dt * 10); eu.vx += (tx - eu.vx) * m; eu.vz += (tz - eu.vz) * m; const nx = c.x + eu.vx * dt, nz = c.z + eu.vz * dt; if (livre(nx, c.z)) c.x = nx; if (livre(c.x, nz)) c.z = nz;
    let b = -1; for (const i of [0, 1]) if (Math.abs(c.x - CX[i]) < 13.2 && c.z < 8.9 && c.z > -9) b = i; if (c.dentro && a.f === 4 && Math.abs(c.x) < 4.5) b = c.x < 0 ? 0 : 1; const antes = `${a.b}${a.f}`; if (b < 0 && a.f === 0) { c.dentro = false; a.b = -1; } else if (b >= 0) { c.dentro = true; a.b = b; } c.y = c.dentro ? Y[a.f] : Math.abs(c.x) < 44 && c.z > -28 && c.z < 34 ? .19 : .1; if (antes !== `${a.b}${a.f}`) tela.passeio(); }
  cam.position.set(c.x, c.y + 1.66, c.z); cam.rotation.set(eu.pit, eu.yaw, 0, 'YXZ');
}
const dif = (a, b) => ((a - b + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
addEventListener('keydown', (e) => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.code === 'Escape') { if (tela.aberto) tela.fechar(); else if (est.andando) passeio(false); } if (est.andando) { eu.teclas.add(e.code); if (/^Arrow/.test(e.code)) e.preventDefault(); if (/^Digit[1-5]$/.test(e.code)) subir(Number(e.code[5]) - 1); } }); addEventListener('keyup', (e) => eu.teclas.delete(e.code)); addEventListener('blur', () => eu.teclas.clear());
const man = $('#manche'); const mover = (e) => { const r = man.getBoundingClientRect(), x = (e.clientX - r.left - 58) / 46, y = (e.clientY - r.top - 58) / 46, d = Math.max(1, Math.hypot(x, y)); eu.mx = x / d; eu.my = y / d; man.firstElementChild.style.transform = `translate(${eu.mx * 34}px,${eu.my * 34}px)`; }; man.onpointerdown = (e) => { man.setPointerCapture(e.pointerId); mover(e); man.onpointermove = mover; }; man.onpointerup = man.onpointercancel = () => { man.onpointermove = null; eu.mx = eu.my = 0; man.firstElementChild.style.transform = ''; };

/* ---------- toque e clique ---------- */
let ini = null; const raio = new THREE.Raycaster(), v = new THREE.Vector3(), caixa = new THREE.Box3();
cv.addEventListener('pointerdown', (e) => { som.iniciar(); ini = { x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, m: 0 }; if (est.andando) cv.setPointerCapture(e.pointerId); else voo = null; });
cv.addEventListener('pointermove', (e) => { if (!ini) return; ini.m = Math.max(ini.m, Math.hypot(e.clientX - ini.x, e.clientY - ini.y)); if (est.andando) { eu.yaw += (e.clientX - ini.px) * .0042; eu.pit = lim(eu.pit + (e.clientY - ini.py) * .0036, -1.2, 1.2); ini.px = e.clientX; ini.py = e.clientY; } else if (ini.m > 8 && est.foco) est.seguir = false; });
cv.addEventListener('pointerup', (e) => { const i = ini; ini = null; if (!i || i.m > 7) return; const f = quem(e.clientX, e.clientY); if (f) { tela.ficha(f); return; } if (est.andando) return; raio.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), cam); let m = null, d = 1e9; for (const b of [0, 1]) for (let k = 0; k < 5; k++) { if (est.corte && est.corte.b === b && k > est.corte.f) continue; caixa.min.set(CX[b] - W / 2, Y[k] - .3, -D / 2); caixa.max.set(CX[b] + W / 2, est.corte?.b === b && est.corte.f === k ? Y[k] + .1 : Y[k] + ALT(k) - .3, D / 2); const p = raio.ray.intersectBox(caixa, v); if (p) { const q = p.distanceTo(cam.position); if (q < d) { d = q; m = [b, k]; } } } if (m && !(est.corte && est.corte.b === m[0] && est.corte.f === m[1])) verAndar(...m); });
cv.addEventListener('wheel', () => { voo = null; som.iniciar(); }, { passive: true });
const visivel = (f) => { const c = f.corpo; if (c.fora) return false; if (!c.dentro || !est.corte) return true; const a = f.anda; const k = a.ap ? elev[a.ap.b].f : a.f; return a.b !== est.corte.b || k <= est.corte.f; };
function quem(x, y) { let m = null, d = 30; for (const f of sim.func) { if (!visivel(f)) continue; const c = f.corpo; for (const h of [.8, 1.4]) { v.set(c.x, c.y + h, c.z); if (v.distanceTo(cam.position) > 60) continue; v.project(cam); if (v.z > 1) continue; const k = Math.hypot((v.x + 1) / 2 * innerWidth - x, (1 - v.y) / 2 * innerHeight - y); if (k < d) { d = k; m = f; } } } return m; }

/* ---------- nome, cargo e balões ---------- */
const caixaEt = $('#etiquetas'), ets = new Map();
function etiquetas() {
  const l = []; for (const f of sim.func) { if (!visivel(f)) continue; const c = f.corpo; v.set(c.x, c.y + (c.sentado ? 1.62 : 2.02) * c.esc, c.z); const d = v.distanceTo(cam.position), foco = est.foco === f, lim1 = est.andando ? 9 : est.corte ? 46 : 24; if (est.andando && (eu.anda.b !== f.anda.b || (f.anda.b >= 0 && eu.anda.f !== f.anda.f))) continue; const nome = foco || (d < lim1 && (!est.corte || !c.dentro || (f.anda.b === est.corte.b && f.anda.f === est.corte.f))), fala = f.fala && (nome || (d < 105 && !est.corte && !est.andando)); if (!nome && !fala) continue; v.project(cam); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) continue; l.push({ f, d: foco ? 0 : d, x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, nome, fala, foco }); }
  l.sort((a, b) => a.d - b.d); const vivos = new Set(); let falas = 0; const max = innerWidth < 760 ? 7 : 14, oc = [];
  for (const e of l) { if (vivos.size >= max) break; if (e.fala && !e.nome && ++falas > 3) continue; const w = 58, h = e.fala ? 70 : 34; if (!e.foco && oc.some((o) => Math.abs(o.x - e.x) < w + 34 && Math.abs(o.y - e.y) < h)) continue; oc.push(e); vivos.add(e.f); let n = ets.get(e.f); const ch = `${e.nome}|${e.fala ? e.f.fala.txt : ''}|${e.foco}|${e.f.nome}${e.f.cargo}`; if (!n) { n = document.createElement('div'); n.className = 'et'; caixaEt.append(n); ets.set(e.f, n); } if (n.dataset.ch !== ch) { n.dataset.ch = ch; n.classList.toggle('foco', e.foco); n.textContent = ''; if (e.fala) { const s = document.createElement('span'); s.className = `f ${e.f.fala.tipo}`; s.textContent = e.f.fala.txt; const k = document.createElement('small'); k.textContent = e.f.fala.tipo === 'rotina' ? 'conversa de rotina' : e.f.fala.tipo === 'tarefa' ? 'tarefa do teste' : 'equipe'; s.append(k); n.append(s); } if (e.nome) { const s = document.createElement('span'); s.className = 'n'; s.textContent = e.f.nome; const k = document.createElement('small'); k.textContent = e.f.cargo; s.append(k); n.append(s); } } n.style.transform = `translate(${e.x.toFixed(1)}px,${e.y.toFixed(1)}px) translate(-50%,-100%)`; n.style.zIndex = e.foco ? 999 : Math.round(500 - e.d); }
  for (const [f, n] of ets) if (!vivos.has(f)) { n.remove(); ets.delete(f); }
}

/* ---------- qualidade ---------- */
function qualidade(n, modo) { if (modo !== undefined) { est.modo = modo; localStorage.setItem('aicity-qualidade', modo); est.escala = 1; } est.nivel = n; const q = NIVEL[n]; ceu.sol.castShadow = q.sombra > 0; render.shadowMap.enabled = q.sombra > 0; if (q.sombra && ceu.sol.shadow.mapSize.x !== q.sombra) { ceu.sol.shadow.mapSize.set(q.sombra, q.sombra); ceu.sol.shadow.map?.dispose(); ceu.sol.shadow.map = null; } ceu.sol.shadow.needsUpdate = true; cidade.nCarros = q.carros; cidade.perto = [1000, 2500, 8000][n]; relevo.value = [0, .035, .05][n]; tamanho(); }
function tamanho() { render.setPixelRatio(Math.min(devicePixelRatio, NIVEL[est.nivel].dpr) * est.escala); render.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', tamanho);
let soma = 0, qtd = 0, subiu = false; function medir(dt) { if (document.hidden || dt > .5) return; soma += dt; if (++qtd < 45 && soma < 4) return; const m = soma / qtd; soma = qtd = 0; est.fps = Math.round(1 / m); if (est.modo !== 'auto') return; if (m > (est.nivel ? .042 : .05)) { if (est.nivel > 0) { subiu = true; qualidade(est.nivel - 1); } else if (est.escala > .8) { est.escala -= .12; tamanho(); } } else if (m < .0185 && est.nivel < 2 && !subiu) { subiu = true; qualidade(est.nivel + 1); } }

/* ---------- tempo e clima ---------- */
const horaReal = () => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: false }).formatToParts(new Date()), g = (t) => Number(p.find((x) => x.type === t).value); return g('hour') % 24 + g('minute') / 60 + g('second') / 3600; };
const hora = () => est.hora ?? horaReal();
const GUARDA_CLIMA = "aicity-clima";
const lembrado = (() => { try { return JSON.parse(localStorage.getItem(GUARDA_CLIMA)); } catch { return null; } })(); if (lembrado && CLIMAS[lembrado.clima]) Object.assign(est, lembrado, { fonte: "real" });
// A cidade acompanha São José dos Campos. Só a coordenada da cidade sai daqui.
async function climaReal(avisar) {
  est.sincro = true; tela.pintar();
  try { const r = await fetch('https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=-23.18&lon=-45.88', { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(String(r.status)); const l = (await r.json()).properties.timeseries, j = l.findLast((x) => new Date(x.time) <= Date.now()) ?? l[0], t = j.data.instant.details.air_temperature, c = j.data.next_1_hours?.summary?.symbol_code ?? ''; if (typeof t !== 'number' || !c) throw new Error('sem dado'); if (!est.sincro) return; est.falhou = false; est.clima = /thunder/.test(c) ? 'tempestade' : /^light(rain|sleet)/.test(c) ? 'garoa' : /rain|sleet|snow/.test(c) ? 'chuva' : /fog/.test(c) ? 'neblina' : /^(cloudy|partlycloudy)/.test(c) ? 'nublado' : 'sol'; est.temp = Math.round(t); est.fonte = 'real'; est.lido = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); localStorage.setItem(GUARDA_CLIMA, JSON.stringify({ clima: est.clima, temp: est.temp, lido: est.lido })); if (avisar) tela.aviso(`São José dos Campos agora: ${CLIMAS[est.clima].nome.toLowerCase()}, ${est.temp}°`); } catch { est.falhou = true; if (avisar) tela.aviso("O clima não respondeu. Mantive o último estado."); } tela.pintar(); }

const tela = new Tela({ est, sim, som, NIVEL, CLIMAS, PLANTAS, vista0, verAndar, focar, passeio, subir, eu, qualidade, climaReal, lerSistema, hora, cam, elev });
async function lerSistema() { await ler(); if (dados.socio) est.vendo = dados.socio; tela.selo(); tela.pintar(); }
if (REAL) { lerSistema(); setInterval(() => { if (!document.hidden) lerSistema(); }, 18e4); document.addEventListener('visibilitychange', () => { if (!document.hidden) lerSistema(); }); }
$('.selo').textContent = REAL ? 'Dados do sistema' : 'Teste, dados fictícios'; $('.selo').classList.toggle('real', REAL); if (self !== top) document.documentElement.classList.add('dentro');
climaReal(); setInterval(() => { if (est.sincro && !document.hidden) climaReal(); }, 6e5); document.addEventListener("visibilitychange", () => { if (!document.hidden && est.sincro) climaReal(); });
qualidade(est.nivel); { const [p, q] = vista(); cam.position.copy(p); ctl.target.copy(q); ctl.update(); }

/* ---------- laço ---------- */
let ult = performance.now(), T = 0, et = 0;
function quadro(agora) {
  const bruto = (agora - ult) / 1000; ult = agora; const dt = Math.min(bruto, .1); T += dt; medir(bruto);
  if (est.dia) est.hora = (hora() + dt * .4) % 24;
  ceu.aplicar(hora(), est.clima, dt, T, cam, T === dt); const hh = hora(); ceu.acesas = Math.max(ceu.noite, .8 * lim((hh - 17) / 1.1, 0, 1), hh < 7 ? .8 * lim((7 - hh) / 1.1, 0, 1) : 0); const n = Math.max(ceu.acesas, ceu.cinza * .55);
  predios.mats.dentro.userData.brilho.value = mix(est.corte ? .36 : .22, 1.25, n); predios.mats.dentro.color.setRGB(1, mix(1, .76, n), mix(1, .46, n)); elenco.mat.userData.brilho.value = mix(.12, .3, n); elenco.luz.value = mix(.46, 1.1, n); predios.mats.lit.color.setScalar(mix(est.corte || est.andando ? 1 : .72, 1.5, n)); predios.mats.vidro.opacity = mix(est.corte ? .22 : .56, .15, n); predios.mats.vidro.reflectivity = mix(.62, .45, n);
  pacote.passo(dt); for (const e of elev) e.passo(dt); sim.passo(dt); cidade.passo(dt, T, cam.position); const corpos = sim.func.map((f) => f.corpo); portas.passo(dt, est.andando ? [...corpos, eu.corpo] : corpos, est.corte); pedes.passo(dt, ceu.chuva, NIVEL[est.nivel].ped * (ceu.noite > .9 && (hora() < 5 || hora() > 23) ? .35 : 1));
  if (est.andando) passoPasseio(dt); else {
    if (voo) { voo.t += dt; const k = Math.min(1, voo.t / voo.d), e = 1 - (1 - k) ** 3; cam.position.lerpVectors(voo.p0, voo.p, e); ctl.target.lerpVectors(voo.q0, voo.q, e); if (k === 1) { voo = null; est.seguir = true; } }
    else if (est.foco && est.seguir !== false) { const c = est.foco.corpo; if (c.fora) { est.foco = null; cortar(null); } else { ajustarCorte(est.foco); v.set(c.x, c.y + 1, c.z).sub(ctl.target).multiplyScalar(1 - Math.exp(-dt * 5)); ctl.target.add(v); cam.position.add(v); } }
    ctl.target.x = lim(ctl.target.x, -120, 120); ctl.target.z = lim(ctl.target.z, -95, 100); ctl.target.y = lim(ctl.target.y, .5, 45); ctl.update(); if (cam.position.y < 1.2) cam.position.y = 1.2; }
  elenco.zerar(); const d2 = (c) => (c.x - cam.position.x) ** 2 + (c.z - cam.position.z) ** 2 + (c.y - cam.position.y) ** 2;
  for (const f of sim.func) if (visivel(f)) { posar(f.corpo, dt, T); elenco.desenhar(f.corpo, d2(f.corpo) > [900, 2600, 5000][est.nivel]); }
  const frio = est.temp < 18, calor = est.temp > 25; for (let i = 0; i < pedes.n; i++) { const p = pedes.l[i], d = d2(p); if (d > 26000) continue; p.casaco = frio; p.verao = calor; posar(p, dt, T); elenco.desenhar(p, d > [700, 1600, 3000][est.nivel]); } elenco.fechar(); fumaca.passo(elenco.xicaras, T, cam.position);
  render.render(cena, cam); etiquetas(); if ((et += dt) > .4) { et = 0; tela.pulso(); som.passo({ dentro: est.andando ? eu.corpo.dentro : !!est.corte && cam.position.distanceTo(ctl.target) < 40, noite: ceu.noite, chuva: ceu.chuva }); }
}
render.setAnimationLoop(quadro); await abre(1); setTimeout(() => $('#abrindo').classList.add('fim'), 120); setTimeout(() => $('#abrindo').remove(), 700);
window.__cidade = { est, sim, tela, lerSistema, cam, ctl, ceu, elev, render, cidade, eu, predios, elenco, pedes, onde, verAndar, focar, vista0, passeio, subir, hora, quadro };
