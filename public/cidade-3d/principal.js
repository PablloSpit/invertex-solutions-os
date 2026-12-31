import { THREE, lim, mix } from './base.js';
import { OrbitControls } from './lib/OrbitControls.js';
import { Ceu, CLIMAS } from './ceu.js';
import { verdes, montarPredios, Elevador, CX, Y, TOPO, W, D, ESC, PLANTAS, ALT, PONTE, CENTRO_SALA } from './predios.js';
import { Cidade } from './cidade.js';
import { Elenco, Pedestres, posar, postos } from './gente.js';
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
export const est = { modo: localStorage.getItem('aicity-qualidade') ?? 'auto', nivel: fraca ? 0 : 3, escala: 1, hora: null, dia: false, clima: 'sol', temp: 24, fonte: 'teste', corte: null, foco: null, fps: 0, vendo: 'Pablo' };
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
function vista() { const a = innerWidth / innerHeight, k = a >= 1.4 ? .70 : a >= 1 ? .88 : Math.max(1.05, 1.30 / a); return [new THREE.Vector3(CX[meu], 47 * k, 54 * k), new THREE.Vector3(CX[meu], 0, .4)]; }
function voar(p, q, ms = 900) { voo = { p0: cam.position.clone(), q0: ctl.target.clone(), p, q, t: 0, d: calmo ? .001 : ms / 1000 }; }
function cortar(b, f) { est.corte = b === null ? null : { b: meu, f: 0 }; predios.andares[meu][0].visible = true; ceu.sol.shadow.needsUpdate = true; tela.andar(); }
const vista0 = () => { est.foco = null; cortar(meu, 0); voar(...vista()); tela.pintar(); };
function verAndar(b0) { const b = meu; est.foco = null; cortar(b, 0); const k = Math.max(1, 1.25 / (innerWidth / innerHeight)) ** .8, dx = innerWidth > 1000 && tela.aberto ? 3 : 0; voar(new THREE.Vector3(CX[b] + dx + 5, Y[0] + 30 * k, 27 * k), new THREE.Vector3(CX[b] + dx, Y[0], .8)); }
function verSala(dep) { est.foco = null; cortar(meu, 0);
  const c = dep.startsWith('Marketing') || dep === 'Criação' && false ? { x: 0, z: 1.9, lado: 0 } : CENTRO_SALA[dep.replace(/ (Pablo|Matheus)$/, '')] ?? { x: 0, z: 0, lado: 0 };
  const wx = CX[meu] + c.x * ESC, wz = c.z * ESC, k = innerWidth < 760 ? 1.25 : 1;
  voar(new THREE.Vector3(wx - c.lado * 7 * k, 13.5 * k, wz + 13 * k), new THREE.Vector3(wx, .6, wz), 950); }
function focar(f) { est.foco = f; if (f) { const c = f.corpo; ajustarCorte(f); const s = Math.sin(c.r + .5), k = Math.cos(c.r + .5), l = c.dentro ? 4.8 : 8; voar(new THREE.Vector3(c.x + s * l, c.y + (c.dentro ? 5.7 : 3.4), c.z + k * l), new THREE.Vector3(c.x, c.y + 1, c.z), 700); } }
function ajustarCorte(f) { const a = f.anda, c = f.corpo; if (c.dentro && a.b >= 0) { if (!est.corte || est.corte.b !== a.b) cortar(a.b, 0); } else if (est.corte) cortar(null); }

addEventListener('keydown', (e) => { if (e.code === 'Escape' && tela.aberto) tela.fechar(); });

/* ---------- toque e clique ---------- */
let ini = null; const raio = new THREE.Raycaster(), v = new THREE.Vector3(), caixa = new THREE.Box3();
cv.addEventListener('pointerdown', (e) => { som.iniciar(); ini = { x: e.clientX, y: e.clientY, m: 0 }; voo = null; });
cv.addEventListener('pointermove', (e) => { if (!ini) return; ini.m = Math.max(ini.m, Math.hypot(e.clientX - ini.x, e.clientY - ini.y)); if (ini.m > 8 && est.foco) est.seguir = false; });
cv.addEventListener('pointerup', (e) => { const i = ini; ini = null; if (!i || i.m > 7) return; const f = quem(e.clientX, e.clientY); if (f) { tela.ficha(f); return; } raio.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), cam); let m = null, d = 1e9; for (const b of [meu]) for (let k = 0; k < 1; k++) { if (est.corte && est.corte.b === b && k > est.corte.f) continue; caixa.min.set(CX[b] - W / 2, Y[k] - .3, -D / 2); caixa.max.set(CX[b] + W / 2, est.corte?.b === b && est.corte.f === k ? Y[k] + .1 : Y[k] + ALT(k) - .3, D / 2); const p = raio.ray.intersectBox(caixa, v); if (p) { const q = p.distanceTo(cam.position); if (q < d) { d = q; m = [b, k]; } } } if (m) { const pto = raio.ray.intersectBox(caixa, v); const lx = pto ? (pto.x - CX[meu]) / ESC : 0, lz = pto ? pto.z / ESC : 0;
    const dep = lz > 4.9 && Math.abs(lx) >= 4.6 ? (lx < 0 ? 'Criação' : 'Atendimento') : Math.abs(lx) < 4.6 ? (lz > .15 && lz < 4.9 ? 'Marketing e Publicação' : 'Coordenação') : lx < 0 ? (lz > 0.31 ? 'Suporte' : lz > -4.27 ? 'Prospecção' : 'Coordenação') : (lz > 0.31 ? 'Comercial' : lz > -4.27 ? 'Financeiro' : 'Diretoria');
    verSala(dep); } });
cv.addEventListener('wheel', () => { voo = null; som.iniciar(); }, { passive: true });
const visivel = (f) => { const c = f.corpo; if (c.fora) return false; if (!c.dentro || !est.corte) return true; const a = f.anda; const k = a.ap ? elev[a.ap.b].f : a.f; return a.b !== est.corte.b || k <= est.corte.f; };
function quem(x, y) { let m = null, d = 30; for (const f of sim.func) { if (!visivel(f)) continue; const c = f.corpo; for (const h of [.8, 1.4]) { v.set(c.x, c.y + h, c.z); if (v.distanceTo(cam.position) > 60) continue; v.project(cam); if (v.z > 1) continue; const k = Math.hypot((v.x + 1) / 2 * innerWidth - x, (1 - v.y) / 2 * innerHeight - y); if (k < d) { d = k; m = f; } } } return m; }

/* ---------- nome, cargo e balões ---------- */
const caixaEt = $('#etiquetas'), ets = new Map();
function etiquetas() {
  const l = []; for (const f of sim.func) { if (!visivel(f)) continue; const c = f.corpo; v.set(c.x, c.y + (c.sentado ? 1.62 : 2.02) * c.esc, c.z); const d = v.distanceTo(cam.position), foco = est.foco === f, lim1 = est.corte ? 46 : 24; const nome = foco || (d < lim1 && (!est.corte || !c.dentro || (f.anda.b === est.corte.b && f.anda.f === est.corte.f))), fala = false; if (!nome) continue; v.project(cam); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) continue; l.push({ f, d: foco ? 0 : d, x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, nome, fala, foco }); }
  l.sort((a, b) => a.d - b.d); const vivos = new Set(); let falas = 0; const max = innerWidth < 760 ? 5 : 10, oc = [];
  for (const e of l) { if (vivos.size >= max) break; if (e.fala && !e.nome && ++falas > 3) continue; const w = 78, h = e.fala ? 92 : 52; if (!e.foco && oc.some((o) => Math.abs(o.x - e.x) < w + 34 && Math.abs(o.y - e.y) < h)) continue; oc.push(e); vivos.add(e.f); let n = ets.get(e.f); const ch = `${e.foco}|${e.f.nome}|${e.f.cargo}|${e.f.corpo.dentro}`; if (!n) { n = document.createElement('div'); n.className = 'et'; caixaEt.append(n); ets.set(e.f, n); } if (n.dataset.ch !== ch) { n.dataset.ch = ch; n.classList.toggle('foco', e.foco); n.textContent = ''; if (e.nome) { const s = document.createElement('span'); s.className = 'n'; s.textContent = e.f.nome; const k = document.createElement('small'); k.textContent = e.f.cargo; s.append(k); if (!e.f.socio && e.f.corpo.dentro && !e.f.suspenso) { const w = document.createElement('em'); w.textContent = 'trabalhando...'; s.append(w); } n.append(s); } } n.style.transform = `translate(${e.x.toFixed(1)}px,${e.y.toFixed(1)}px) translate(-50%,-100%)`; n.style.zIndex = e.foco ? 999 : Math.round(500 - e.d); }
  for (const [f, n] of ets) if (!vivos.has(f)) { n.remove(); ets.delete(f); }
}

/* ---------- qualidade ---------- */
function qualidade(n, modo) { if (modo !== undefined) { est.modo = modo; localStorage.setItem('aicity-qualidade', modo); est.escala = 1; } est.nivel = n; const q = NIVEL[n]; ceu.sol.castShadow = q.sombra > 0; render.shadowMap.enabled = q.sombra > 0; if (q.sombra && ceu.sol.shadow.mapSize.x !== q.sombra) { ceu.sol.shadow.mapSize.set(q.sombra, q.sombra); ceu.sol.shadow.map?.dispose(); ceu.sol.shadow.map = null; } ceu.sol.shadow.needsUpdate = true; cidade.nCarros = q.carros; cidade.detalhe(n); cidade.perto = [1000, 2500, 8000, 16000][n]; relevo.value = [0, .035, .05, .06][n]; tamanho(); }
function tamanho() { render.setPixelRatio(Math.min(4, devicePixelRatio * (NIVEL[est.nivel].ss ?? 1), NIVEL[est.nivel].dpr) * est.escala); render.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', tamanho); addEventListener('orientationchange', () => setTimeout(() => { tamanho(); if (!est.foco) vista0(); }, 250));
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

const tela = new Tela({ est, sim, som, NIVEL, CLIMAS, PLANTAS, vista0, verAndar, verSala, focar, qualidade, climaReal, lerSistema, hora, cam, elev });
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
const desvio = [0, 0]; function desviar(dt) { const on = tela.aberto && est.foco, a = innerWidth <= 760, m = 1 - Math.exp(-dt * 6), x = on && !a ? .16 : 0, y = on && a ? .27 : 0; if (Math.abs(x - desvio[0]) + Math.abs(y - desvio[1]) < .001) return; desvio[0] += (x - desvio[0]) * m; desvio[1] += (y - desvio[1]) * m; const W = innerWidth, H = innerHeight; if (Math.abs(desvio[0]) + Math.abs(desvio[1]) < .003) cam.clearViewOffset(); else cam.setViewOffset(W, H, desvio[0] * W, desvio[1] * H, W, H); }
function quadro(agora) {
  const bruto = (agora - ult) / 1000; ult = agora; const dt = Math.min(bruto, .1); T += dt; medir(bruto);
  if (est.dia) est.hora = (hora() + dt * .4) % 24;
  ceu.aplicar(hora(), est.clima, dt, T, cam, T === dt); const hh = hora(); ceu.acesas = Math.max(ceu.noite, .8 * lim((hh - 17) / 1.1, 0, 1), hh < 7 ? .8 * lim((7 - hh) / 1.1, 0, 1) : 0); const n = Math.max(ceu.acesas, ceu.cinza * .55);
  predios.mats.dentro.userData.brilho.value = mix(est.corte ? .36 : .22, 1.6, n); predios.mats.dentro.color.setRGB(1, mix(1, .76, n), mix(1, .46, n)); povo.luz = mix(.2, .5, n); predios.mats.lit.color.setScalar(mix(est.corte ? 1 : .72, 1.5, n)); predios.mats.vidro.opacity = mix(est.corte ? .16 : .86, est.corte ? .12 : .82, n); predios.mats.vidro.userData.aceso.value = est.corte ? 0 : n; predios.mats.vidro.userData.dia.value = 1 - n; render.toneMappingExposure = mix(1.06, .92, n); { const d = cam.position.distanceTo(ctl.target), frenteCam = lim((cam.position.z - 2) / 18, 0, 1), perto = lim((72 - d) / 42, 0, 1) ** 1.35 * frenteCam, alvo = 1 - perto, k = 1 - Math.exp(-dt * 6); for (const m of predios.frente) { m.opacity += ((m === predios.frente[1] ? alvo * .16 : alvo) - m.opacity) * k; m.depthWrite = m.opacity > .55; } predios.mats.divisoria.opacity += ((.16 - perto * .12) - predios.mats.divisoria.opacity) * k; for (const q of predios.placaFrente) { q.material.opacity = alvo; q.visible = alvo > .04; } for (const m of predios.malhasFrente) m.visible = alvo > .03; } { const oco = est.nivel === 0 && !est.corte; if (oco !== est.oco) { est.oco = oco; predios.mats.vidro.userData.oco.value = oco ? 1 : 0; for (const p of predios.andares) if (Array.isArray(p)) for (let f = 1; f < p.length; f++) p[f].traverse((m) => { if (m.material === predios.mats.dentro || m.material === predios.mats.divisoria) m.visible = !oco; }); } }
  for (const e of elev) e.passo(dt); sim.passo(dt); cidade.passo(dt, T, cam.position); const corpos = sim.func.map((f) => f.corpo); portas.passo(dt, corpos, est.corte); pedes.passo(dt, ceu.chuva, NIVEL[est.nivel].ped * (ceu.noite > .9 && (hora() < 5 || hora() > 23) ? .35 : 1));
  {
    if (voo) { voo.t += dt; const k = Math.min(1, voo.t / voo.d), e = 1 - (1 - k) ** 3; cam.position.lerpVectors(voo.p0, voo.p, e); ctl.target.lerpVectors(voo.q0, voo.q, e); if (k === 1) { voo = null; est.seguir = true; } }
    else if (est.foco && est.seguir !== false) { const c = est.foco.corpo; if (c.fora) { est.foco = null; cortar(null); } else { ajustarCorte(est.foco); v.set(c.x, c.y + 1, c.z).sub(ctl.target).multiplyScalar(1 - Math.exp(-dt * 5)); ctl.target.add(v); cam.position.add(v); } }
    ctl.target.x = lim(ctl.target.x, -120, 120); ctl.target.z = lim(ctl.target.z, -95, 100); ctl.target.y = lim(ctl.target.y, .5, 45); ctl.update(); if (cam.position.y < 1.2) cam.position.y = 1.2; } desviar(dt);
  povo.abrir(cam); elenco?.zerar(); const pinta = (c, q, longe) => { if (povo.desenhar(c, dt, q, est.nivel)) return; elenco ??= new Elenco(cena, est.nivel === 0); posar(c, dt, T); elenco.desenhar(c, longe); }; const d2 = (c) => (c.x - cam.position.x) ** 2 + (c.z - cam.position.z) ** 2 + (c.y - cam.position.y) ** 2;
  const pulando = performance.now() < comemorandoAte; if (pulando) for (const f of sim.func) if (f.corpo.sentado) { f.corpo.sentado = false; f.corpo.gesto = 'acenar'; } for (const f of sim.func) f.corpo.pulo = pulando && !f.corpo.sentado ? Math.abs(Math.sin(T * 6 + f.id)) * .32 : 0;
  for (const f of sim.func) if (visivel(f) && !(est.oco && f.corpo.dentro && f.corpo.y > 5 && f.corpo.y < 21)) { const q = d2(f.corpo); pinta(f.corpo, q, q > [260, 1300, 4000, 9000][est.nivel]); }
  const frio = est.temp < 18, calor = est.temp > 25; for (let i = 0; i < pedes.n; i++) { const p = pedes.l[i], d = d2(p); if (d > 26000) continue; p.casaco = frio; p.verao = calor; pinta(p, d, d > [150, 700, 2200, 5000][est.nivel]); } rua.passo(dt, hora(), ceu.chuva); for (const a of rua.ativos) { const d = d2(a); if (d < 26000) pinta(a, d, true); } povo.fechar(); elenco?.fechar(); fumaca.passo(povo.xicaras, T, cam.position);
  render.render(cena, cam); etiquetas(); if ((et += dt) > .4) { et = 0; tela.pulso(); som.passo({ dentro: !!est.corte && cam.position.distanceTo(ctl.target) < 40, noite: ceu.noite, chuva: ceu.chuva }); }
}
render.setAnimationLoop(quadro); povo.preparar(sim.func.map((f) => f.corpo)); pronto = true; await abre(1); setTimeout(() => $('#abrindo').classList.add('fim'), 120); setTimeout(() => $('#abrindo').remove(), 700);
window.__cidade = { est, sim, tela, lerSistema, cam, ctl, ceu, elev, render, cidade, predios, povo, rua, pedes, onde, verAndar, verSala, focar, vista0, postos, hora, quadro };
