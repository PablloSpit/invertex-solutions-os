// Superfícies reais (fotos CC0) aplicadas por projeção: uma única leitura de textura por ponto, leve em placa simples.
import * as THREE from 'three';
const T = 512, abre = (n) => new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error(`Falta a imagem ${n}`)); i.src = `texturas/${n}.jpg`; });
//            0 lisa, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 roupa, 11 cabelo
const FATIAS = [null, 'asfalto', 'calcada', 'concreto', 'grama', 'madeira', 'assoalho', 'granito', 'tecido', 'casca', 'tecido', 'cabelo'];
export const ESCALA = [1, .24, .3, .25, .3, .8, .5, .7, 1.4, 1.1, 5, 4.2], FORCA = [0, .9, .9, .75, .85, 1, 1, .7, .8, 1, .75, .8];
const porCor = (n, l) => l.map((c) => [c, n]);
export const CAMADA = Object.fromEntries([
  ...porCor(5, ['#a87a4f', '#6d4a30', '#c9b18c', '#2b2320', '#3b2d24', '#c9a678', '#b98f60', '#4a4038', '#5c4a38']), ...porCor(6, ['#8a6a4a', '#c8b496', '#c9bda8']),
  ...porCor(8, ['#8d95a1', '#5b6b82', '#7f8894', '#98a0aa', '#3d5a86', '#23272d', '#4a5058', '#cfc6b6', '#c5ccd6', '#4a4f57', '#48607f', '#8a5a36']), ...porCor(7, ['#d8d6d0', '#dcd8cf', '#a9a295', '#c9c4ba']),
  ...porCor(3, ['#d9dde2', '#e6e8ea', '#c3cad1', '#b9b4a9', '#8f969d', '#aab1b8', '#98a1aa', '#87909a', '#d9cfc0', '#c7b8a4', '#e6e1d8', '#b7a18a', '#8f877b', '#ddd8cd', '#d8d3ca']),
  ...porCor(2, ['#b9b6af', '#a5a49e', '#c6c1b6', '#d7d2c7', '#cbbfa8']), ...porCor(1, ['#50565e']), ...porCor(4, ['#6f9459', '#74844f', '#7c8a56', '#5d8a4b', '#7a6a55', '#4f8a4c', '#3f7441']), ...porCor(9, ['#6b5440'])]);
const nomes = ['asfalto', 'calcada', 'concreto', 'grama', 'madeira', 'assoalho', 'granito', 'tecido', 'casca', 'fachada1', 'fachada2', 'fachada3', 'folhas', 'folhas-corte'];
const I = Object.fromEntries((await Promise.all(nomes.map(abre))).map((im, k) => [nomes[k], im]));
const quadro = (w = T, h = T) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
const dados = new Uint8Array(T * T * 4 * FATIAS.length).fill(128);
{ const [, x] = quadro(); FATIAS.forEach((n, k) => { if (!n) return; if (n === 'cabelo') { x.fillStyle = '#808080'; x.fillRect(0, 0, T, T); for (let i = 0; i < 2600; i++) { const v = 60 + Math.random() * 150; x.strokeStyle = `rgba(${v},${v},${v},.5)`; x.lineWidth = 1 + Math.random() * 2; const a = Math.random() * T, b = Math.random() * T; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + 10 * Math.sin(i), b + 40, a + 14 * Math.sin(i * 1.7), b + 90); x.stroke(); } } else x.drawImage(I[n], 0, 0, T, T);
  const d = x.getImageData(0, 0, T, T).data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) m[j] += d[i + j]; for (let j = 0; j < 3; j++) m[j] /= T * T; const cor = n === 'grama' || n === 'granito', l = (m[0] + m[1] + m[2]) / 3, o = k * T * T * 4;
  for (let i = 0; i < d.length; i += 4) { const g = (d[i] + d[i + 1] + d[i + 2]) / 3 / l; for (let j = 0; j < 3; j++) dados[o + i + j] = Math.min(255, 127.5 * (cor ? d[i + j] / m[j] : g)); dados[o + i + 3] = 255; } }); }
export const superficies = new THREE.DataArrayTexture(dados, T, T, FATIAS.length); Object.assign(superficies, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
export const relevo = { value: 0 };
const nf = (l) => l.map((v) => v.toFixed(3)).join(',');
export function vestir(s) { // entra no shader do material pintado
  s.uniforms.uSup = { value: superficies }; s.uniforms.uRelevo = relevo;
  s.vertexShader = 'attribute float camada; varying float vCam; varying vec3 vSp, vSn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vCam=camada; vSp=position; vSn=normal;');
  s.fragmentShader = `uniform highp sampler2DArray uSup; uniform float uRelevo; varying float vCam; varying vec3 vSp, vSn; float gAlt=.5;
    const float ESC[${ESCALA.length}]=float[](${nf(ESCALA)}); const float FOR[${FORCA.length}]=float[](${nf(FORCA)});\n` + s.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      int cam=int(vCam+.5); vec3 sn=abs(vSn); vec2 suv=(sn.y>.6?vSp.xz:(sn.x>sn.z?vSp.zy:vSp.xy))*ESC[cam]; vec3 st=texture(uSup,vec3(suv,float(cam))).rgb*2.; gAlt=st.g*.5; diffuseColor.rgb*=mix(vec3(1.),st*st,FOR[cam]);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if(uRelevo>0.&&cam>0){ vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),r1=cross(py,normal),r2=cross(normal,px); float det=dot(px,r1); vec3 gr=sign(det)*(dFdx(gAlt)*r1+dFdy(gAlt)*r2); normal=normalize(abs(det)*normal-gr*uRelevo); }`);
}
// Fachadas de verdade e as janelas que acendem, seguindo a grade de cada foto.
export const fachadas = [['fachada1', 14, 8], ['fachada2', 16, 10], ['fachada3', 6, 6]].map(([n, cols, lin], k) => {
  const [c, x] = quadro(); x.drawImage(I[n], 0, 0, T, T); const im = x.getImageData(0, 0, T, T), d = im.data, [c2, x2] = quadro(), luz = x2.createImageData(T, T); let q = 91 + k * 37; const r = () => (q = (q * 16807) % 2147483647) / 2147483647; const gr = Array.from({ length: cols * lin }, () => { const a = r(), b = r(); return a > .34 ? null : [1, .68 + b * .2, .36 + b * .34, .45 + b * .55]; });
  for (let y = 0; y < T; y++) for (let z = 0; z < T; z++) { const i = (y * T + z) * 4, l = (d[i] + d[i + 1] + d[i + 2]) / 3, g = gr[Math.floor(y / T * lin) * cols + Math.floor(z / T * cols)], v = g && l < 168 && (d[i + 1] + d[i + 2]) / 2 >= d[i] * .99 ? g[3] * (.55 + Math.min(1, l / 110) * .45) * 255 : 0; for (let j = 0; j < 3; j++) luz.data[i + j] = v ? v * g[j] : 0; luz.data[i + 3] = 255; } x2.putImageData(luz, 0, 0);
  return [c, c2].map((e) => { const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; });
});
// Ramo: folhas fotografadas, juntadas em um cacho.
export const ramo = (() => { const [c, x] = quadro(), [a, y] = quadro(), [fl, z] = quadro(), [mk, w] = quadro(); x.fillStyle = '#4d5f22'; x.fillRect(0, 0, T, T); y.fillStyle = '#000'; y.fillRect(0, 0, T, T); z.drawImage(I.folhas, 0, 0, T, T); w.drawImage(I['folhas-corte'], 0, 0, T, T); const f = z.getImageData(0, 0, T, T), m = w.getImageData(0, 0, T, T); for (let i = 0; i < f.data.length; i += 4) f.data[i + 3] = m.data[i] > 120 ? 255 : 0; z.putImageData(f, 0, 0); const bc = quadro()[0], bx = bc.getContext('2d'); bx.drawImage(fl, 0, 0); bx.globalCompositeOperation = 'source-in'; bx.fillStyle = '#fff'; bx.fillRect(0, 0, T, T);
  let q = 77; const r = () => (q = (q * 16807) % 2147483647) / 2147483647, cw = T / 3, ch = T / 2; for (let i = 0; i < 380; i++) { const an = r() * 6.283, d = Math.sqrt(r()) * T * .43, k = Math.floor(r() * 6), e = 42 + r() * 22, lz = .5 + i / 380 * .55, m2 = [T / 2 + Math.cos(an) * d, T / 2 + Math.sin(an) * d, r() * 6.283]; for (const [g, src] of [[x, fl], [y, bc]]) { g.save(); g.translate(m2[0], m2[1]); g.rotate(m2[2]); if (g === x) g.filter = `brightness(${lz.toFixed(2)})`; g.drawImage(src, k % 3 * cw, Math.floor(k / 3) * ch, cw, ch, -e / 3, -e / 2, e / 1.5, e); g.restore(); } }
  const map = new THREE.CanvasTexture(c), alfa = new THREE.CanvasTexture(a); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = alfa.anisotropy = 4; return { map, alfa }; })();
// Carros prontos, já aliviados
const de64 = (s, K) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new K(u.buffer); };
export const carros = {}; for (const n of ['suv', 'cross', 'hatch', 'sedan', 'sedan2', 'onibus']) { const j = await (await fetch(`carros/${n}.json`)).json(), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(de64(j.p, Float32Array), 3)); g.setAttribute('normal', new THREE.BufferAttribute(de64(j.n, Int8Array), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(de64(j.u, Float32Array), 2)); g.setIndex(new THREE.BufferAttribute(de64(j.i, Uint16Array), 1)); const t = await new THREE.TextureLoader().loadAsync(`carros/${n}.jpg`); t.flipY = j.flipY; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2; const k = await (await fetch(`carros/${n}l.json`)).json(), l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.BufferAttribute(de64(k.p, Float32Array), 3)); l.setAttribute('normal', new THREE.BufferAttribute(de64(k.n, Int8Array), 3, true)); const s = de64(k.c, Uint8Array), cr = new Float32Array(s.length), C = new THREE.Color(); for (let i = 0; i < s.length; i += 3) { C.setRGB(s[i] / 255, s[i + 1] / 255, s[i + 2] / 255, THREE.SRGBColorSpace); cr.set([C.r, C.g, C.b], i); } l.setAttribute('color', new THREE.BufferAttribute(cr, 3)); l.setIndex(new THREE.BufferAttribute(de64(k.i, Uint16Array), 1)); if (n === 'onibus') for (const q of [g, l]) q.scale(.76, .8, 1); carros[n] = { g, t, l }; }
