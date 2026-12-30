// Corpo, rosto, cabelo e roupa dos personagens. Tudo modelado em código, com o rosto pintado em alta definição.
import { THREE, Obra, unit, lim, mix, suave } from './base.js';

const BR = '#ffffff';
// anéis empilhados: [y, meiaLargura, meiaProfundidade, z]
export function lofte(aneis, seg = 16, achata = 2.5) {
  if (aneis[0][0] > aneis[aneis.length - 1][0]) aneis = [...aneis].reverse();
  const p = [], i = []; for (const [y, a, b, z = 0] of aneis) for (let k = 0; k < seg; k++) { const t = k / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / achata; p.push(Math.sign(c) * Math.abs(c) ** e * a, y, Math.sign(s) * Math.abs(s) ** e * b + z); }
  for (let j = 0; j < aneis.length - 1; j++) for (let k = 0; k < seg; k++) { const a = j * seg + k, b = j * seg + (k + 1) % seg; i.push(a, a + seg, b, b, a + seg, b + seg); }
  for (const [j, inv] of [[0, 0], [aneis.length - 1, 1]]) { const c = p.length / 3; p.push(0, aneis[j][0], aneis[j][3] ?? 0); for (let k = 0; k < seg; k++) { const a = j * seg + k, b = j * seg + (k + 1) % seg; inv ? i.push(c, b, a) : i.push(c, a, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); return g;
}

/* ---------- cabeça esculpida ---------- */
const HX = .1, HY = .152, HZ = .118, LARG = 3.5, ALTU = .32;
const mon = (x, y, a, b, sx, sy, k) => k * Math.exp(-(((x - a) / sx) ** 2) - ((y - b) / sy) ** 2);
function cranio(az, el, fora = 0, queixo = 1) {
  const ny = Math.sin(el), q = Math.max(0, -ny), c = Math.max(0, Math.cos(el)) ** (ny < 0 ? .74 : .92), nx = Math.sin(az) * c, nz = Math.cos(az) * c;
  let x = nx * HX * (1 - .27 * q ** 1.8), y = ny * HY, z = nz * (nz > 0 ? HZ * (1 - .07 * q * q) : HZ * 1.02 * (1 - .32 * q));
  if (nz > 0) { const w = suave(0, .45, nz), X = Math.abs(x);
    z += w * (mon(X, y, .037, .015, .021, .013, -.0095) + mon(X, y, .034, .043, .03, .01, .0035) + mon(x, y, 0, .008, .009, .026, .012) + mon(x, y, 0, -.024, .0125, .0125, .021) + mon(X, y, .0145, -.029, .007, .0075, .007) + mon(x, y, 0, -.062, .033, .02, .005) + mon(x, y, 0, -.0545, .02, .0045, .003) + mon(x, y, 0, -.071, .017, .0055, .0042) + mon(x, y, 0, -.121, .025, .018, .009 * queixo) + mon(X, y, .054, -.026, .021, .024, .005)); }
  const n = Math.hypot(x / HX ** 2, y / HY ** 2, z / HZ ** 2) || 1; return [x + x / HX ** 2 / n * fora, y + y / HY ** 2 / n * fora, z + z / HZ ** 2 / n * fora];
}
// malha sobre a cabeça; fn devolve quanto a superfície sai da pele
function casca(cols, lins, fn, { azMax = Math.PI, frente = .6, uv = 0, elMin = -Math.PI / 2, elMax = Math.PI / 2 } = {}) {
  const p = [], u = [], i = []; for (let j = 0; j <= lins; j++) for (let k = 0; k <= cols; k++) { const s = k / cols * 2 - 1, az = azMax * s - frente * azMax / Math.PI * Math.sin(Math.PI * s), el = mix(elMin, elMax, j / lins), r = cranio(az, el, fn(az, Math.sin(el) * HY, el)); p.push(...r); u.push(uv ? az / uv + .5 : 0, uv ? Math.sin(el) * HY / ALTU + .5 : 0); }
  for (let j = 0; j < lins; j++) for (let k = 0; k < cols; k++) { const a = j * (cols + 1) + k, b = a + 1, c = a + cols + 1, d = c + 1; i.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(i); g.computeVertexNormals(); return g;
}
const linha = (l) => (az) => { const a = Math.abs(az); for (let k = 1; k < l.length; k++) if (a <= l[k][0]) return mix(l[k - 1][1], l[k][1], (a - l[k - 1][0]) / (l[k][0] - l[k - 1][0])); return l[l.length - 1][1]; };
const RAIZ = linha([[0, .094], [.5, .092], [.85, .075], [1.06, .058], [1.17, .004], [1.33, 0], [1.44, .04], [1.74, .04], [1.92, -.02], [2.3, -.072], [3.2, -.092]]);
const TOPO = linha([[0, .094], [.55, .093], [.9, .085], [1.2, .082], [1.8, .082], [2.4, .078], [3.2, .07]]);
const cachos = (az, y, K, f = 0) => { const c = Math.sqrt(Math.max(0, 1 - (y / HY) ** 2)), a = Math.sin(az) * c * HX * K, b = Math.cos(az) * c * HZ * K, d = y * K; return (Math.sin(a + Math.sin(d * .8 + f) * 1.3) * Math.sin(b + Math.sin(a * .7 + f) * 1.4) + .5 * Math.sin(a * 1.9 + d * 1.3 + f) * Math.sin(b * 1.7 - d)) * .66; };
const cabelo = (raiz, fn, c = 56, l = 34) => casca(c, l, (az, y, el) => { const m = suave(raiz(az) - .003, raiz(az) + .011, y); return m <= 0 ? -.01 : mix(-.004, fn(az, y, el), m); }, { elMin: -.75, frente: .3 });

/* ---------- pintura do rosto, da barba e do degradê ---------- */
const gerador = (q) => () => (q = (q * 16807) % 2147483647) / 2147483647;
function pano(S, fn, volta = LARG) { const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), kx = S / volta / HX, ky = S / ALTU; fn(x, (v) => S / 2 + v * kx, (v) => S / 2 - v * ky, ky, kx); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function rosto(S, o) {
  return pano(S, (x, X, Y, k) => {
    const r = gerador(o.sem ?? 7), sombra = (a, b, ra, rb, cor) => { x.save(); x.translate(X(a), Y(b)); x.scale(1, rb / ra); const g = x.createRadialGradient(0, 0, 0, 0, 0, ra * k); g.addColorStop(0, cor); g.addColorStop(1, cor.replace(/[\d.]+\)$/, '0)')); x.fillStyle = g; x.beginPath(); x.arc(0, 0, ra * k, 0, 7); x.fill(); x.restore(); };
    for (const s of [-1, 1]) { sombra(s * .037, .016, .033, .021, 'rgba(98,44,28,.3)'); sombra(s * .054, -.03, .03, .024, 'rgba(205,84,64,.15)'); sombra(s * .0185, -.02, .008, .024, 'rgba(110,52,36,.18)'); }
    sombra(0, -.041, .02, .008, 'rgba(92,40,28,.32)'); sombra(0, -.085, .024, .006, 'rgba(98,44,30,.24)');
    for (const s of [-1, 1]) {
      const cx = X(s * .0375), cy = Y(.0135), w = (o.olho ?? .0165) * k, h = (o.alto ?? .0078) * k, m = (v) => cx + s * v * w, amend = () => { x.beginPath(); x.moveTo(m(-1), cy + h * .3); x.bezierCurveTo(m(-.55), cy - h * 1.35, m(.45), cy - h * 1.45, m(1), cy - h * .12); x.bezierCurveTo(m(.5), cy + h * 1.05, m(-.45), cy + h * 1.15, m(-1), cy + h * .3); };
      x.save(); amend(); x.fillStyle = '#f3ebe4'; x.fill(); x.clip(); const ix = cx - s * w * .02, iy = cy - h * .1, ir = .0079 * k; const g = x.createRadialGradient(ix, iy + ir * .3, ir * .15, ix, iy, ir); g.addColorStop(0, o.iris?.[1] ?? '#6a4226'); g.addColorStop(.75, o.iris?.[0] ?? '#3a2214'); g.addColorStop(1, '#170d08'); x.fillStyle = g; x.beginPath(); x.arc(ix, iy, ir, 0, 7); x.fill(); x.fillStyle = '#080504'; x.beginPath(); x.arc(ix, iy, ir * .45, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.arc(ix + ir * .34, iy - ir * .38, ir * .2, 0, 7); x.fill(); const sb = x.createLinearGradient(0, cy - h * 1.2, 0, cy + h * .2); sb.addColorStop(0, 'rgba(50,22,14,.6)'); sb.addColorStop(1, 'rgba(50,22,14,0)'); x.fillStyle = sb; x.fillRect(cx - w * 1.2, cy - h * 1.6, w * 2.4, h * 2); x.restore();
      x.lineCap = 'round'; x.strokeStyle = '#1d110c'; x.lineWidth = (o.cilio ?? .0017) * k; x.beginPath(); x.moveTo(m(-1.0), cy + h * .25); x.bezierCurveTo(m(-.55), cy - h * 1.35, m(.45), cy - h * 1.45, m(1.04), cy - h * .18); if (o.cilio) x.lineTo(m(1.22), cy - h * .62); x.stroke();
      x.strokeStyle = 'rgba(94,46,32,.5)'; x.lineWidth = .0011 * k; x.beginPath(); x.moveTo(m(-.9), cy - h * .75); x.bezierCurveTo(m(-.4), cy - h * 1.95, m(.5), cy - h * 1.95, m(1.05), cy - h * .75); x.stroke(); x.strokeStyle = 'rgba(112,58,44,.42)'; x.lineWidth = .0009 * k; x.beginPath(); x.moveTo(m(-.9), cy + h * .5); x.bezierCurveTo(m(-.4), cy + h * 1.25, m(.5), cy + h * 1.15, m(.98), cy); x.stroke();
      const b = o.sobr; for (let n = 0; n < 190; n++) { const t = r(), e = b.esp * (t < .15 ? .55 + t * 3 : 1 - (t - .15) * .85), px = mix(b.x0 ?? .0155, b.x1 ?? .0605, t), py = (b.y ?? .0345) + b.arco * Math.sin(Math.min(1, t / .68) * Math.PI / 2) - (t > .68 ? (t - .68) * b.queda : 0) + (r() - .5) * e, a = mix(1.15, .12, Math.min(1, t * 1.5)), L = mix(.0045, .0065, r()) * k; x.strokeStyle = `rgba(${b.cor},${.5 + r() * .4})`; x.lineWidth = .00085 * k; x.beginPath(); x.moveTo(X(s * px), Y(py)); x.lineTo(X(s * px) + s * Math.cos(a) * L, Y(py) - Math.sin(a) * L * .8); x.stroke(); }
      x.fillStyle = 'rgba(70,28,20,.62)'; x.beginPath(); x.ellipse(X(s * .0083), Y(-.0352), .0036 * k, .0019 * k, s * -.3, 0, 7); x.fill(); x.strokeStyle = 'rgba(120,62,46,.4)'; x.lineWidth = .0012 * k; x.beginPath(); x.arc(X(s * .0165), Y(-.0295), .0055 * k, s > 0 ? -1.1 : Math.PI - 1.2, s > 0 ? 1.2 : Math.PI + 1.1); x.stroke();
      x.strokeStyle = 'rgba(126,66,48,.3)'; x.lineWidth = .0014 * k; x.beginPath(); x.moveTo(X(s * .022), Y(-.034)); x.quadraticCurveTo(X(s * .038), Y(-.044), X(s * .039), Y(-.062)); x.stroke();
    }
    const B = o.boca, w = B.w, y0 = -.0615, sobe = B.sobe ?? .0055, ab = B.dentes ?? 0, P = (a, b) => [X(a), Y(b)], cv = (l) => { x.beginPath(); x.moveTo(...P(l[0][0], l[0][1])); for (let i = 1; i < l.length; i += 2) x.quadraticCurveTo(...P(...l[i]), ...P(...l[i + 1])); };
    if (ab) { cv([[-w, y0 + sobe], [0, y0 - .0045], [w, y0 + sobe], [0, y0 - ab * 2 - .003], [-w, y0 + sobe]]); x.fillStyle = '#4a1a18'; x.fill(); x.save(); x.clip(); x.fillStyle = '#faf5ee'; cv([[-w * .86, y0 + sobe], [0, y0 - .002], [w * .86, y0 + sobe], [0, y0 - ab * 1.7 - .001], [-w * .86, y0 + sobe]]); x.fill(); x.strokeStyle = 'rgba(150,120,105,.28)'; x.lineWidth = .0005 * k; for (let i = -4; i <= 4; i++) { x.beginPath(); x.moveTo(...P(i * .0046, y0 + .004)); x.lineTo(...P(i * .0045, y0 - .016)); x.stroke(); } x.restore(); }
    x.fillStyle = B.cor; cv([[-w * 1.05, y0 + sobe + .0004], [-w * .45, y0 + .0062], [-.0045, y0 + .0072], [0, y0 + .0052], [.0045, y0 + .0072], [w * .45, y0 + .0062], [w * 1.05, y0 + sobe + .0004], [0, y0 - .0052], [-w * 1.05, y0 + sobe + .0004]]); x.fill();
    const yb = y0 - ab; cv([[-w * .97, y0 + sobe - .0004], [0, yb * 1 - ab - .0036], [w * .97, y0 + sobe - .0004], [w * .5, yb - ab * .6 - .0118], [0, yb - ab * .6 - .0108], [-w * .5, yb - ab * .6 - .0118], [-w * .97, y0 + sobe - .0004]]); x.fillStyle = B.cor2 ?? B.cor; x.fill(); x.fillStyle = 'rgba(255,225,215,.25)'; x.beginPath(); x.ellipse(X(0), Y(yb - ab * .6 - .0068), .009 * k, .0014 * k, 0, 0, 7); x.fill();
    if (!ab) { x.strokeStyle = 'rgba(84,28,26,.85)'; x.lineWidth = .0012 * k; cv([[-w, y0 + sobe], [0, y0 - .0045], [w, y0 + sobe]]); x.stroke(); }
  });
}
function pelo(S, n, dens, comp, volta) { return pano(S, (x, X, Y, k, kx) => { const r = gerador(41), N = 128, W = volta ?? LARG, b = document.createElement('canvas'); b.width = b.height = N; const bx = b.getContext('2d'); // base lisa por baixo dos fios
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = ((i + .5) / N - .5) * W, d = dens(Math.abs(a), Math.abs(a * HX), (.5 - (j + .5) / N) * ALTU); if (d > .02) { bx.fillStyle = `rgba(165,165,165,${d * .62})`; bx.fillRect(i, j, 1, 1); } }
    x.imageSmoothingEnabled = true; x.drawImage(b, 0, 0, S, S); x.lineCap = 'round'; for (let i = 0; i < n; i++) { const a = (r() - .5) * (volta ?? LARG), px = a * HX, py = (r() - .5) * ALTU, d = dens(Math.abs(a), Math.abs(px), py); if (r() > d) continue; const v = 120 + r() * 135, an = 1.57 + Math.sign(px) * -.35 + (r() - .5) * .9, L = comp * (.6 + r() * .7) * k; x.strokeStyle = `rgba(${v},${v},${v},${Math.min(.86, .12 + d * .95)})`; x.lineWidth = .0011 * k; x.beginPath(); x.moveTo(X(px), Y(py)); x.lineTo(X(px) + Math.cos(an) * L * kx / k, Y(py) + Math.sin(an) * L); x.stroke(); } }, volta); }
const bigode = (X, y, e) => X < .036 && Math.abs(y - (-.0452 - (X / .036) ** 2 * .0085)) < e * (1.1 - .45 * X / .036) && !(X < .0025 && y < -.045);
const DENS = {
  pablo: (a, X, y) => bigode(X, y, .0047) ? .95 : X > .0315 && X < .0405 && y < -.051 && y > -.1 ? .82 : X < .042 - Math.max(0, -.128 - y) * .3 && y < -.093 && y > -.151 ? .97 : X < .0065 && y < -.081 && y > -.094 ? .8 : a > .4 && a < 1.3 && y < mix(-.07, -.03, (a - .4) / .9) && y > -.15 ? 0 : bigode(X, y, .009) ? .16 : 0,
  matheus: (a, X, y) => { if (bigode(X, y, .0056)) return .96; if (X > .0325 && X < .043 && y < -.05 && y > -.1) return .92; if (X < .044 && y < -.0925 && y > -.152) return .97; if (X < .007 && y < -.081 && y > -.094) return .85; if (a < .38 || a > 1.42) return 0; const t = a < 1.08 ? mix(-.09, -.05, (a - .38) / .7) : mix(-.05, .03, (a - 1.08) / .3); return y < t - .006 ? .96 : y < t + .004 ? .4 : y < t + .014 ? .06 : 0; },
};

/* ---------- paletó: lapela, camisa e gravata acompanham o corpo ---------- */
const TRONCO = [[-.14, .163, .114], [-.03, .15, .104], [.1, .149, .102], [.24, .17, .113], [.34, .186, .115], [.4, .186, .108], [.445, .158, .094], [.485, .1, .077], [.51, .06, .058]];
const TRONCOM = TRONCO.map(([y, a, b], k) => [y, a * [.97, .86, .84, .9, .9, .9, .9, .92, .92][k], b * [1, .92, .92, 1.05, 1.04, .98, .96, .96, .96][k]]);
const pele = (T) => (x, y) => { let k = 1; while (k < T.length - 1 && y > T[k][0]) k++; const f = lim((y - T[k - 1][0]) / (T[k][0] - T[k - 1][0]), 0, 1), a = mix(T[k - 1][1], T[k][1], f), b = mix(T[k - 1][2], T[k][2], f); return b * Math.max(0, 1 - Math.min(1, Math.abs(x) / a) ** 2.5) ** (1 / 2.5); };
function faixa(z, y0, y1, xa, xb, fora, lin = 9, col = 4) { const p = [], i = []; for (let j = 0; j <= lin; j++) for (let k = 0; k <= col; k++) { const y = mix(y0, y1, j / lin), x = mix(xa(y), xb(y), k / col); p.push(x, y, z(x, y) + fora); } for (let j = 0; j < lin; j++) for (let k = 0; k < col; k++) { const a = j * (col + 1) + k, c = a + col + 1; i.push(a, a + 1, c, a + 1, c + 1, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); return g; }
const decote = (y) => .068 * lim((y - .15) / .32, 0, 1) ** .85;

export const CAMADAS = { rosto: .4, fade: .45, barba: .5 }; // ordem das pinturas sobre a pele
export function pecas(leve) {
  const G = leve ? 512 : 1024;
  const P = {}, T = {}, obra = (fn) => { const o = new Obra(); o.camada = 0; fn(o); return o.geo(); }, um = (g, cor = BR) => obra((o) => o.add(g, 0, 0, 0, 1, 1, 1, cor));
  const orelha = (o) => { for (const s of [-1, 1]) { o.add(unit.sph, s * .1005, -.002, -.008, .018, .056, .034, '#f6e2d8', s * -.35, 0, s * -.12); o.add(unit.sph, s * .1075, -.001, -.004, .008, .034, .017, '#d9a894', s * -.35); } };
  const pescoco = (o) => o.add(lofte([[-.235, .066, .062, -.018], [-.17, .053, .054, -.016], [-.09, .054, .058, -.014]], 14, 2), 0, 0, 0, 1, 1, 1, '#ecd9cf');
  P.cabeca = obra((o) => { o.add(casca(46, 38, () => 0), 0, 0, 0, 1, 1, 1, BR); orelha(o); pescoco(o); });
  P.cabecaL = obra((o) => { o.add(casca(12, 9, () => 0, { frente: .2 }), 0, 0, 0, 1, 1, 1, BR); o.add(unit.cil6, 0, -.17, -.015, .11, .14, .11, '#ecd9cf'); });
  const frente = (fora) => casca(30, 30, () => fora, { azMax: LARG / 2, frente: .5, uv: LARG });
  const pint = (n, t, fora) => { P[n] = um(frente(fora)); T[n] = t; };
  pint('rostoPablo', rosto(G, { sem: 5, olho: .0158, alto: .0068, iris: ['#2c1a10', '#573520'], sobr: { esp: .0062, arco: .0062, queda: .022, cor: '30,19,13' }, boca: { w: .0275, dentes: .0034, sobe: .0068, cor: '#b0685c', cor2: '#bd776a' } }), .0012);
  pint('rostoMatheus', rosto(G, { sem: 9, olho: .0166, alto: .0078, iris: ['#2b1b12', '#51331f'], sobr: { esp: .0078, arco: .0052, queda: .016, x0: .0135, cor: '32,21,15' }, boca: { w: .029, dentes: .0044, sobe: .0074, cor: '#c0706a', cor2: '#cf827b' } }), .0012);
  pint('rostoH', rosto(G / 2, { sem: 3, sobr: { esp: .0072, arco: .005, queda: .016, cor: '38,25,17' }, boca: { w: .0245, sobe: .0035, cor: '#b06c5e', cor2: '#bb796b' } }), .0012);
  pint('rostoM', rosto(G / 2, { sem: 4, olho: .0176, alto: .0088, cilio: .0025, sobr: { esp: .0046, arco: .0078, queda: .026, cor: '44,28,19' }, boca: { w: .0225, sobe: .0045, cor: '#b2514f', cor2: '#c26461' } }), .0012);
  const barba = (n, t, fora) => { P[n] = um(casca(32, 26, (az, y) => fora * suave(-.02, -.06, y), { azMax: LARG / 2, frente: .5, uv: LARG, elMax: .35 })); T[n] = t; };
  barba('barbaPablo', pelo(G, 26000, DENS.pablo, .0062), .0035); barba('barbaMatheus', pelo(G, 34000, DENS.matheus, .0058), .0038);
  P.fade = um(casca(48, 22, () => .0018, { frente: 0, uv: Math.PI * 2, elMin: -.7 })); T.fade = pelo(G, 42000, (a, X, y) => { const L = RAIZ(a); return y < L ? 0 : a < 1 ? (y > TOPO(a) - .004 ? 1 : 0) : lim(.06 + (y - Math.max(L, -.03)) / .085, 0, 1) ** 1.25; }, .005, Math.PI * 2);
  // cabelos
  const alto = (az) => .5 + .5 * Math.cos(az);
  P.cabPablo = um(cabelo(TOPO, (az, y) => { const t = suave(.08, .15, y); return .010 + .013 * alto(az) + .009 * t + .0062 * cachos(az, y, 205) + .003 * cachos(az, y, 330, 2); }, 92, 54));
  P.cabMatheus = um(cabelo(TOPO, (az, y) => .0085 + .0095 * alto(az - .35) + .005 * suave(.09, .15, y) + .0036 * cachos(az + y * 3, y, 130, 1) + .0016 * cachos(az, y, 260), 84, 48));
  P.cab0 = um(cabelo(RAIZ, (az, y) => .0055 + .012 * suave(.03, .13, y) * (.6 + .4 * alto(az)) + .0016 * cachos(az, y, 150)));
  P.cab2 = um(cabelo(RAIZ, (az, y) => { const risca = Math.exp(-(((Math.sin(az) * HX - .042) / .006) ** 2)) * suave(.085, .1, y) * suave(-.3, .3, Math.cos(az)); return .006 + .017 * suave(.03, .12, y) * (.65 + .35 * alto(az + .5)) - .009 * risca + .0012 * cachos(az, y * .3, 170); }));
  const lisa = cabelo(RAIZ, (az, y) => .009 + .009 * suave(.02, .12, y) + .0008 * cachos(az * 2, y * .2, 190));
  P.cab3 = obra((o) => { o.add(lisa, 0, 0, 0, 1, 1, 1, BR); o.add(lofte([[.075, .1, .085, -.035], [.02, .113, .086, -.043], [-.06, .119, .084, -.05], [-.14, .117, .072, -.056], [-.2, .1, .052, -.058], [-.222, .072, .03, -.058]], 20, 2.3), 0, 0, 0, 1, 1, 1, BR); });
  P.cab4 = obra((o) => { o.add(lisa, 0, 0, 0, 1, 1, 1, BR); o.add(unit.sph, 0, .085, -.13, .1, .095, .085, BR); o.add(unit.cyl, 0, .075, -.1, .06, .03, .06, '#8a8a8a', 0, 1.2); });
  P.cab5 = obra((o) => { o.add(cabelo(RAIZ, (az, y) => .014 + .016 * suave(0, .12, y) + .006 * cachos(az, y, 170), 72, 42), 0, 0, 0, 1, 1, 1, BR); o.add(lofte([[.06, .108, .09, -.03], [0, .124, .09, -.04], [-.07, .126, .082, -.046], [-.12, .1, .06, -.05]], 18, 2.2), 0, 0, 0, 1, 1, 1, '#ececec'); });
  P.cabL = um(casca(12, 7, (az, y) => y > RAIZ(az) ? .012 : -.008, { elMin: -.6, frente: 0 }));
  P.oculos = obra((o) => { for (const s of [-1, 1]) { const x = s * .0375; for (const [a, b, w, h] of [[0, .0175, .053, .0032], [0, -.0155, .046, .0018], [.0262, .002, .0022, .034], [-.0262, .001, .0022, .033]]) o.add(unit.box, x + a, .014 + b, .1215 - Math.max(0, Math.abs(x + a) - .03) * .32, w, h, .0028, '#4a4f56', s * .16); o.add(unit.box, s * .0855, .026, .05, .0024, .0036, .13, '#4a4f56', s * -.27); } o.add(unit.box, 0, .021, .1275, .018, .0024, .0024, '#8a8f96'); });
  // roupas
  for (const [suf, Tr] of [['', TRONCO], ['M', TRONCOM]]) { const z = pele(Tr); P['paleto' + suf] = obra((o) => { o.add(lofte(Tr, 26), 0, 0, 0, 1, 1, 1, BR);
      for (const s of [-1, 1]) { const lap = (y) => decote(y) + (y < .38 ? .05 * suave(.15, .36, y) : y < .395 ? .03 : .04 * (1 - suave(.42, .5, y) * .5)); s > 0 ? o.add(faixa(z, .15, .492, decote, lap, .0075, 14, 3), 0, 0, 0, 1, 1, 1, '#e2e2e2') : o.add(faixa(z, .15, .492, (y) => -lap(y), (y) => -decote(y), .0075, 14, 3), 0, 0, 0, 1, 1, 1, '#e2e2e2'); o.add(faixa(z, .012, .034, () => s * .095 - .034, () => s * .095 + .034, .004, 2, 4), 0, 0, 0, 1, 1, 1, '#d2d2d2'); }
      o.add(faixa(z, -.135, .152, () => -.0016, () => .0016, .002, 12, 1), 0, 0, 0, 1, 1, 1, '#7d7d7d'); o.add(faixa(z, .285, .298, () => .07, () => .112, .003, 1, 3), 0, 0, 0, 1, 1, 1, '#cfcfcf'); for (const y of [.128, .05]) o.add(unit.sph, .008, y, z(.008, y) + .004, .013, .013, .007, '#5a5a5a'); });
    P['camisa' + suf] = obra((o) => { o.add(faixa(z, .148, .5, (y) => -decote(y) - .006, (y) => decote(y) + .006, .0045, 14, 8), 0, 0, 0, 1, 1, 1, BR); });
    P['gravata' + suf] = obra((o) => { o.add(faixa(z, .16, .452, (y) => -.021 + .009 * suave(.2, .45, y), (y) => .021 - .009 * suave(.2, .45, y), .009, 10, 3), 0, 0, 0, 1, 1, 1, BR); o.add(unit.box, 0, .462, z(0, .462) + .009, .03, .03, .018, '#e0e0e0', 0, -.35); }); }
  P.colarinho = obra((o) => { o.add(lofte([[.47, .07, .058], [.5, .064, .057], [.527, .062, .06]], 26, 2.3), 0, 0, 0, 1, 1, 1, '#f4f4f4'); for (const s of [-1, 1]) o.add(unit.box, s * .03, .478, .072, .038, .042, .006, BR, s * .35, -.5, s * .5); });
  P.gola = obra((o) => { o.add(lofte([[.46, .088, .08], [.49, .07, .068], [.52, .064, .062], [.548, .063, .062, -.004], [.555, .058, .058, -.004]], 20, 2.1), 0, 0, 0, 1, 1, 1, BR); o.add(lofte([[.519, .0655, .0635], [.522, .0655, .0635]], 20, 2.1), 0, 0, 0, 1, 1, 1, '#bdbdbd'); });
  P.casaco = obra((o) => { for (let k = 0; k < 7; k++) { const y = -.27 + k * .105; o.add(lofte([[0, .178 + (k > 3 ? .012 : 0), .124], [.03, .202 + (k > 3 ? .008 : 0), .142], [.075, .202 + (k > 3 ? .008 : 0), .142], [.108, .178 + (k > 3 ? .008 : 0), .124]], 16), 0, y, 0, 1, 1, 1, k % 2 ? BR : '#ececec'); } o.add(lofte([[.43, .14, .105], [.48, .1, .092], [.54, .083, .082]], 16), 0, 0, 0, 1, 1, 1, '#dcdcdc'); o.add(unit.box, 0, .1, .146, .012, .72, .012, '#9a9a9a'); });
  P.cachecol = obra((o) => { o.add(lofte([[.475, .088, .084], [.51, .098, .094], [.55, .084, .082]], 18), 0, 0, 0, 1, 1, 1, BR); o.add(unit.box, .045, .37, .135, .066, .24, .026, '#eeeeee', 0, -.05); });
  P.gorro = obra((o) => { o.add(casca(28, 14, (az, y) => y > .04 ? .017 : -.01, { elMin: .1, frente: 0 }), 0, 0, 0, 1, 1, 1, BR); o.add(new THREE.TorusGeometry(.107, .014, 6, 24).rotateX(Math.PI / 2), 0, .052, 0, 1, 1, 1.14, '#e2e2e2'); });
  P.quadril = um(lofte([[-.1, .138, .1], [-.07, .14, .1], [0, .126, .09], [.07, .11, .084]], 20));
  const memb = (l) => um(lofte(l, 16, 2.1));
  P.coxa = memb([[.07, .02, .02], [.055, .055, .06], [.01, .08, .087], [-.2, .072, .077], [-.41, .06, .064], [-.445, .046, .05], [-.465, .015, .02]]);
  P.canela = memb([[.055, .02, .02], [.035, .046, .05], [0, .06, .064], [-.2, .055, .061], [-.4, .056, .066], [-.412, .05, .06]]);
  P.sapato = obra((o) => { o.add(lofte([[-.452, .046, .118, .045], [-.43, .05, .124, .045], [-.405, .046, .1, .03], [-.38, .038, .055, -.005]], 18, 2.3), 0, 0, 0, 1, 1, 1, BR); o.add(lofte([[-.464, .047, .122, .045], [-.45, .05, .126, .045]], 18, 2.3), 0, 0, 0, 1, 1, 1, '#5e4f42'); });
  P.braco = memb([[.05, .01, .012], [.043, .026, .032], [.024, .043, .05], [-.01, .053, .059], [-.07, .056, .06], [-.262, .047, .05], [-.292, .035, .038], [-.304, .012, .012]]);
  P.ante = memb([[.042, .014, .014], [.03, .035, .038], [0, .047, .05], [-.12, .043, .045], [-.225, .038, .04], [-.227, .034, .036]]);
  P.punho = memb([[-.21, .034, .036], [-.238, .036, .038]]);
  P.mao = obra((o) => { o.add(unit.sph, 0, -.268, .003, .034, .088, .064, BR); for (let k = 0; k < 4; k++) o.add(unit.sph, .002, -.312 + Math.abs(k - 1.4) * .004, -.022 + k * .0155, .017, .056, .0165, BR, 0, (k - 1.5) * -.05); o.add(unit.sph, -.004, -.268, .036, .018, .056, .019, BR, 0, -.45); });
  P.maoL = obra((o) => o.add(unit.ico, 0, -.28, .004, .045, .12, .062, BR));
  P.relogio = obra((o) => { o.add(new THREE.TorusGeometry(.04, .006, 6, 18).rotateX(Math.PI / 2), 0, -.226, 0, 1, 1.6, 1, '#b8bfc6'); o.add(unit.cyl, .042, -.226, 0, .036, .01, .036, '#c9d0d6', 0, 0, Math.PI / 2); o.add(unit.cyl, .048, -.226, 0, .028, .004, .028, '#11151a', 0, 0, Math.PI / 2); });
  P.xicara = obra((o) => { o.cil(0, -.36, .07, .036, .085, '#ffffff'); o.cil(0, -.278, .07, .03, .006, '#4a2c18'); });
  P.guarda = obra((o) => { const g = new THREE.SphereGeometry(.62, 16, 5, 0, Math.PI * 2, 0, 1.05); o.add(g, 0, .28, 0, 1, .8, 1, BR); o.cil(0, -.35, 0, .012, 1.1, '#3a4149'); });
  P.tablet = obra((o) => { o.add(unit.box, 0, -.3, .1, .2, .015, .27, '#20262d'); o.add(unit.box, 0, -.291, .1, .18, .004, .245, '#a9c8ff'); });
  for (const k in P) { const c = /^cab(?!eca)/.test(k) ? 11 : /^(paletoM?|camisaM?|gravataM?|colarinho|gola|casaco|cachecol|gorro|quadril|coxa|canela|braco|ante|punho)$/.test(k) ? 10 : 0; P[k].attributes.camada.array.fill(c); }
  P.sombra = new THREE.CircleGeometry(.36, 14).rotateX(-Math.PI / 2);
  return { P, T };
}
