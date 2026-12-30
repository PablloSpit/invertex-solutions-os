import * as THREE from 'three';
import { CAMADA, vestir } from './texturas.js';
export { THREE };

// Semente fixa: a cidade nasce igual em toda abertura.
let semente = 20261229;
export const rnd = () => { semente = (semente * 1664525 + 1013904223) >>> 0; return semente / 4294967296; };
export const entre = (a, b) => a + (b - a) * rnd();
export const um = (l) => l[Math.floor(rnd() * l.length)];
export const mix = (a, b, t) => a + (b - a) * t;
export const lim = (v, a, b) => Math.max(a, Math.min(b, v));
export const suave = (a, b, v) => { const t = lim((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const unit = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
  cil6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cone: new THREE.ConeGeometry(0.5, 1, 14),
  sph: new THREE.SphereGeometry(0.5, 14, 10),
  ico: new THREE.IcosahedronGeometry(0.5, 1),
  plano: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
};
export { unit };

const M = new THREE.Matrix4(), N = new THREE.Matrix3(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), C = new THREE.Color();

// Junta muitas peças pintadas em uma malha só (uma chamada de desenho).
export class Obra {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.t = []; this.camada = null; this.i = []; this.base = new THREE.Matrix4(); }
  em(x, y, z, ry = 0) { this.base.makeRotationY(ry).setPosition(x, y, z); return this; }
  add(g, x, y, z, sx, sy, sz, cor, ry = 0, rx = 0, rz = 0, uv = null) {
    M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz)).premultiply(this.base);
    N.getNormalMatrix(M);
    const o = this.p.length / 3, P = g.attributes.position, G = g.attributes.normal, K = g.attributes.color, U = g.attributes.uv;
    C.set(cor); const cam = this.camada ?? CAMADA[cor] ?? 0;
    for (let k = 0; k < P.count; k++) {
      V.fromBufferAttribute(P, k).applyMatrix4(M); this.p.push(V.x, V.y, V.z);
      V.fromBufferAttribute(G, k).applyMatrix3(N).normalize(); this.n.push(V.x, V.y, V.z);
      if (K) this.c.push(C.r * K.getX(k), C.g * K.getY(k), C.b * K.getZ(k)); else this.c.push(C.r, C.g, C.b);
      this.t.push(cam);
      if (Array.isArray(uv)) { const nx = Math.abs(G.getX(k)), ny = Math.abs(G.getY(k)); this.u.push(ny > .5 ? .002 : U.getX(k) * (nx > .5 ? uv[1] : uv[0]) + (uv[3] ?? 0), ny > .5 ? .98 : U.getY(k) * uv[2]); }
      else if (uv) { const nx = Math.abs(G.getX(k)), ny = Math.abs(G.getY(k)); this.u.push(ny > .5 ? 0 : U.getX(k) * Math.round((nx > .5 ? sz : sx) / uv), ny > .5 ? 0 : U.getY(k) * Math.round(sy / uv)); }
      else this.u.push(U ? U.getX(k) : 0, U ? U.getY(k) : 0);
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(o + g.index.getX(k));
    else for (let k = 0; k < P.count; k++) this.i.push(o + k);
    return this;
  }
  // caixa apoiada em y
  cx(x, y, z, w, h, d, cor, ry = 0) { return this.add(unit.box, x, y + h / 2, z, w, h, d, cor, ry); }
  cil(x, y, z, r, h, cor) { return this.add(unit.cyl, x, y + h / 2, z, r * 2, h, r * 2, cor); }
  tubo(x, y, z, r, h, cor) { return this.add(unit.cil6, x, y + h / 2, z, r * 2, h, r * 2, cor); }
  bola(x, y, z, r, cor, sy = 1) { return this.add(unit.sph, x, y, z, r * 2, r * 2 * sy, r * 2, cor); }
  chao(x, y, z, w, d, cor, ry = 0) { return this.add(unit.plano, x, y, z, w, 1, d, cor, ry); }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('camada', new THREE.Float32BufferAttribute(this.t, 1));
    g.setIndex(this.i); return g;
  }
  malha(mat, sombra = true) { const m = new THREE.Mesh(this.geo(), mat); m.castShadow = sombra; m.receiveShadow = true; m.matrixAutoUpdate = false; return m; }
}

// Material pintado por vértice com brilho próprio regulável (luz interna sem lâmpada real).
export function pintado(brilho = 0, extra = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...extra });
  m.userData.brilho = { value: brilho };
  m.onBeforeCompile = (s) => {
    vestir(s);
    s.uniforms.uBrilho = m.userData.brilho;
    s.fragmentShader = 'uniform float uBrilho;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uBrilho;');
  };
  return m;
}

export function tela(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export const texBrilho = tela(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.42)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
