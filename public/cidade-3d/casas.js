// Fachadas residenciais desenhadas em código: tijolo, reboco claro, concreto, azul acinzentado e areia. Cada quadro tem 4 vãos por 4 andares.
import * as THREE from 'three';
const L = 768, V = L / 4;
const ESTILO = [
  { p: '#a9573d', m: '#f0ece4', tipo: 'tijolo', laje: '#e4dfd5' }, { p: '#ece9e2', m: '#4b535c', tipo: 'liso', laje: '#ffffff' }, { p: '#b9bab7', m: '#2f363e', tipo: 'placa', laje: '#d5d6d3' },
  { p: '#7f94a6', m: '#f2f3f3', tipo: 'liso', laje: '#e6e9ec' }, { p: '#d6c3a5', m: '#5a4636', tipo: 'liso', laje: '#f1e7d6' },
];
export const casas = ESTILO.map((e, k) => {
  const nova = () => { const c = document.createElement('canvas'); c.width = c.height = L; return [c, c.getContext('2d')]; }, [c, x] = nova(), [d, y] = nova(); let q = 311 + k * 97; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
  x.fillStyle = e.p; x.fillRect(0, 0, L, L); y.fillStyle = '#000'; y.fillRect(0, 0, L, L);
  if (e.tipo === 'tijolo') for (let j = 0; j < L / 8; j++) for (let i = -1; i < L / 20; i++) { const l = (r() - .5) * 34; x.fillStyle = `rgb(${165 + l},${86 + l * .7},${62 + l * .6})`; x.fillRect(i * 20 + (j % 2) * 10 + 1, j * 8 + 1, 18, 6.4); }
  else { for (let i = 0; i < 5200; i++) { const s = r() > .5; x.fillStyle = s ? 'rgba(255,255,255,.05)' : 'rgba(40,40,40,.045)'; x.fillRect(r() * L, r() * L, 2 + r() * 7, 1 + r() * 4); } if (e.tipo === 'placa') { x.strokeStyle = 'rgba(50,54,58,.34)'; x.lineWidth = 1.6; for (let i = 0; i <= 8; i++) { x.strokeRect(-4, i * V / 2, L + 8, .1); x.strokeRect(i * V / 2, -4, .1, L + 8); } } }
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const X = i * V, Y = j * V, porta = (i + k) % 2 === 0, w = V * (porta ? .66 : .5), h = V * (porta ? .72 : .5), a = X + (V - w) / 2, b = porta ? Y + V - h : Y + V * .24;
    let g = x.createLinearGradient(0, Y, 0, Y + V * .16); g.addColorStop(0, 'rgba(20,24,30,.34)'); g.addColorStop(1, 'rgba(20,24,30,0)'); x.fillStyle = g; x.fillRect(X, Y, V, V * .16);
    x.fillStyle = 'rgba(20,22,26,.5)'; x.fillRect(a - 5, b - 6, w + 10, h + 8); x.fillStyle = e.m; x.fillRect(a - 3, b - 3, w + 6, h + 6);
    g = x.createLinearGradient(a, b, a + w * .7, b + h); const cl = r(); g.addColorStop(0, cl > .5 ? '#9fb9cc' : '#6c8598'); g.addColorStop(.45, '#40566a'); g.addColorStop(1, '#22303d'); x.fillStyle = g; x.fillRect(a, b, w, h);
    const cort = r(), luz = r() < .48; if (cort > .3) { x.fillStyle = `rgba(238,232,220,${.35 + r() * .4})`; const cw = w * (.14 + r() * .2); x.fillRect(a, b, cw, h); x.fillRect(a + w - cw, b, cw, h); for (let n = 0; n < 7; n++) { x.fillStyle = 'rgba(90,86,78,.18)'; x.fillRect(a + n * cw / 7, b, 1.4, h); x.fillRect(a + w - n * cw / 7, b, 1.4, h); } }
    if (luz) { const f = .5 + r() * .5; g = y.createLinearGradient(0, b, 0, b + h); g.addColorStop(0, `rgba(255,${196 + r() * 30 | 0},${118 + r() * 60 | 0},${f})`); g.addColorStop(1, `rgba(214,130,60,${f * .8})`); y.fillStyle = g; y.fillRect(a, b, w, h); y.fillStyle = 'rgba(60,34,16,.55)'; if (r() > .4) y.fillRect(a + w * (.15 + r() * .5), b + h * .55, w * .22, h * .45); }
    for (const z of [x, y]) { z.fillStyle = z === x ? e.m : '#000'; const n = porta ? 3 : 2; for (let s = 1; s < n; s++) z.fillRect(a + w * s / n - 2, b, 4, h); if (porta) z.fillRect(a, b + h * .2, w, 3); }
    x.fillStyle = 'rgba(255,255,255,.16)'; x.beginPath(); x.moveTo(a + w * .1, b + h); x.lineTo(a + w * .42, b); x.lineTo(a + w * .56, b); x.lineTo(a + w * .24, b + h); x.fill();
    if (!porta) { x.fillStyle = e.laje; x.fillRect(a - 8, b + h + 2, w + 16, 6); x.fillStyle = 'rgba(20,22,26,.28)'; x.fillRect(a - 8, b + h + 8, w + 16, 5); }
  }
  return { ...e, mapa: [c, d].map((v) => { const t = new THREE.CanvasTexture(v); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }) };
});
