// Porta automática das entradas e fumaça do café.
import { THREE, Obra, mix } from './base.js';
import { CX } from './predios.js';
const m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Vector3();
export class Portas {
  constructor(cena, mats, meu = 0) { this.meu = meu;
    const f = new Obra(), g = new Obra(), L = 1.24; g.cx(0, 0, 0, L, 2.42, .06, '#2b3a4a'); g.cx(0, .5, .04, L - .24, 1.5, .02, '#3d5069'); for (const s of [-1, 1]) f.cx(s * (L / 2 - .03), 0, 0, .06, 2.42, .08, '#0A1628'); for (const y of [0, 2.36]) f.cx(0, y, 0, L, .06, .08, '#0A1628'); f.cx(0, 1.02, .05, .05, .5, .05, '#c3cad1');
    this.a = [0, 0]; this.l = [new THREE.InstancedMesh(f.geo(), mats.fora, 2), new THREE.InstancedMesh(g.geo(), mats.dentro, 2)]; this.l[1].renderOrder = 3; for (const i of this.l) { i.frustumCulled = false; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); cena.add(i); }
  }
  // abre quando alguém chega perto, espera passar e fecha
  passo(dt, gente, corte) {
    for (const b of [this.meu]) {
      const perto = gente.some((c) => Math.abs(c.x - CX[b]) < 2.2 && Math.abs(c.z - 26.2) < 2.9 && c.y < 1.5); this.a[b] = Math.max(0, Math.min(1, this.a[b] + (perto ? dt * 2.4 : -dt * 1.1)));
      const k = this.a[b] * this.a[b] * (3 - 2 * this.a[b]), y = corte?.b === b && corte.f === 0 ? .1 : 1; for (const s of [0, 1]) for (const i of this.l) i.setMatrixAt(s, m.compose(v.set(CX[b] + (s ? 1 : -1) * mix(.62, 1.9, k), .02, 26.32), q, e.set(1, y, 1)));
    }
    for (const i of this.l) i.instanceMatrix.needsUpdate = true;
  }
}
export class Fumaca {
  constructor(cena, n = 160) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), r = x.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(.5, 'rgba(255,255,255,.3)'); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64);
    this.p = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.c = new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4); this.n = n; this.g = new THREE.BufferGeometry().setAttribute('position', this.p).setAttribute('color', this.c);
    this.o = new THREE.Points(this.g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: .2, color: "#dde5ec", vertexColors: true, transparent: true, depthWrite: false })); this.o.frustumCulled = false; this.o.renderOrder = 4; cena.add(this.o);
  }
  // cada xícara solta cinco fiapos que sobem, balançam e somem
  passo(xicaras, t, cam) {
    let i = 0; for (const [x, y, z] of xicaras) { if (i + 5 > this.n) break; if ((x - cam.x) ** 2 + (y - cam.y) ** 2 + (z - cam.z) ** 2 > 1600) continue; for (let k = 0; k < 5; k++) { const u = ((t * .42 + k / 5 + x * .37) % 1 + 1) % 1; this.p.setXYZ(i, x + Math.sin(t * 1.7 + k * 2 + u * 5) * .035 * u, y + .05 + u * .42, z + Math.cos(t * 1.3 + k + u * 4) * .03 * u); this.c.setW(i++, Math.sin(u * Math.PI) * .62); } }
    this.g.setDrawRange(0, i); this.o.visible = i > 0; this.p.needsUpdate = this.c.needsUpdate = true;
  }
}
