// Quem aparece na cidade: cada pessoa ganha um personagem das imagens aprovadas, com cores próprias.
import { THREE, Obra, pintado } from './base.js';
import { Molde, Boneco } from './boneco.js';

const claro = (c) => c.r * .3 + c.g * .59 + c.b * .11;
// o cadastro escolhe corpo, cabelo, barba e pele; daqui sai o personagem mais próximo
export function moldeDe(a) {
  if (a.molde) return a.casaco && a.frioMolde ? a.frioMolde : a.molde;
  const escura = claro(a.cor.pele) < .25;
  if (a.mulher) return a.cabelo === 'cab4' ? 'presa' : a.cabelo === 'cab5' ? (escura ? 'crespa' : claro(a.cor.cabelo) > .1 ? 'loira' : 'mulher') : escura ? 'mulher' : 'ruiva';
  if (escura) return a.cabelo === 'cabPablo' || !a.barba || claro(a.cor.cabelo) > .035 ? 'crespo' : 'homem';
  if (!a.barba) return a.cabelo === 'cab0' || a.cabelo === 'cabPablo' ? 'oriental' : 'loiro';
  return a.oculos ? 'topete' : claro(a.cor.cabelo) > .035 ? 'ruivo' : 'castanho';
}
function movimento(a, tg) {
  if (a.andando) return [a.vel > 1.2 ? 'pressa' : 'andar'];
  if (a.faz) return [a.faz];
  const g = a.gesto;
  if (a.sentado) return g === 'digitar' ? ['digitar'] : g === 'telefone' || g === 'ler' ? ['celular', 1] : g === 'falar' ? ['conversar', 1] : g === 'cafe' ? ['cafe', 1] : ['sentar'];
  return g === 'cafe' ? ['cafe'] : g === 'ler' || g === 'telefone' ? ['celular'] : g === 'falar' ? [tg < 2.4 ? 'acenar' : 'conversar'] : ['parado'];
}
const m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4(), esfera = new THREE.Sphere(), v = new THREE.Vector3(), PRETO = new THREE.Color('#fff'), MAX = 110;
const atualiza = THREE.Skeleton.prototype.update;

export class Povo {
  constructor(cena) {
    this.g = new THREE.Group(); this.g.updateMatrixWorld = () => {}; cena.add(this.g); this.luz = .3; this.xicaras = []; this.quadro = 0; this.tela = new THREE.Frustum(); this.novos = 0; this.vivos = new Set(); this.desenhados = 0;
    const inst = (g, m) => { const i = new THREE.InstancedMesh(g, m, MAX); i.frustumCulled = false; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); i.setColorAt(0, PRETO); i.count = 0; cena.add(i); return i; };
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), d = x.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, 'rgba(0,0,0,.62)'); d.addColorStop(.45, 'rgba(0,0,0,.34)'); d.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = d; x.fillRect(0, 0, 64, 64);
    this.sombra = inst(new THREE.PlaneGeometry(.95, .95).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); this.sombra.renderOrder = 1;
    const o = new Obra(); o.add(new THREE.SphereGeometry(.62, 24, 7, 0, Math.PI * 2, 0, 1.05), 0, .42, 0, 1, .8, 1, '#ffffff'); o.cil(0, -.12, 0, .012, 1.02, '#3a4149'); o.cil(0, -.17, 0, .018, .12, '#2b2320'); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; o.add(new THREE.CylinderGeometry(.004, .004, .5, 5), Math.cos(a) * .24, .79, Math.sin(a) * .24, 1, 1, 1, '#c3cad1', -a, 0, 1.25); }
    this.chuva = inst(o.geo(), pintado(.08, { side: THREE.DoubleSide }));
  }
  abrir(cam) { this.quadro++; this.novos = 0; this.desenhados = 0; this.xicaras.length = 0; this.sombra.count = this.chuva.count = 0; for (const p of this.vivos) p.b.mesh.visible = false; cam.updateMatrixWorld(); this.tela.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); }
  fechar() { for (const i of [this.sombra, this.chuva]) { i.visible = i.count > 0; if (i.visible) { i.instanceMatrix.needsUpdate = true; i.instanceColor.needsUpdate = true; } } }
  por(i, m, c) { if (i.count >= MAX) return; i.setMatrixAt(i.count, m); i.setColorAt(i.count++, c); }
  vestir(a, p) {
    const c = a.cor, b = p.b, terno = a.casaco && c.casaco ? c.casaco : c.paleto, s = `${c.pele.getHex()}${terno.getHex()}${c.cabelo.getHex()}${c.camisa.getHex()}${a.oculos}${a.gravata}${c.gravata.getHex()}`; if (s === p.cor) return; p.cor = s;
    b.cores({ terno, pele: c.pele, cabelo: c.cabelo, camisa: c.camisa }); if (b.molde.m) { b.oculos(!!a.oculos); b.gravata(a.gravata && !a.mulher ? c.gravata : null); }
  }
  // baixa antes os modelos de quem ainda não apareceu, um de cada vez, para não faltar gente ao abrir um andar
  async preparar(l) { for (const n of new Set(l.map(moldeDe))) try { const M = Molde.de(n); await M.pronto; await M.nivel(2); await M.nivel(1); } catch { /* fica com o desenho simples */ } }
  // devolve falso só quando o personagem não pôde ser carregado
  desenhar(a, dt, d2, nivel) {
    const n = moldeDe(a), M = Molde.de(n); if (!M.ouve) { M.ouve = 1; M.pronto.then(() => { M.ok = 1; }, () => { M.erro = 1; }); } if (M.erro) return false;
    let p = a._p; if (p && p.n !== n && M.ok) { this.vivos.delete(p); p.b.solta(); p = a._p = null; }
    if (!p) { if (!M.ok || this.novos >= 2) return true; this.novos++; const b = new Boneco(M); b.mesh.castShadow = false; b.mesh.matrixAutoUpdate = false; b.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.5); b.mesh.skeleton.update = function () { if (p.suja) { atualiza.call(this); p.suja = false; } }; p = a._p = { n, b, t: a.fasePose ?? Math.random() * 20, tg: 0, g: '', k: 0, suja: true, vez: this.vivos.size }; this.vivos.add(p); this.g.add(b.mesh); }
    const b = p.b, e = b.mesh, passo = a.andando ? Math.min(2.4, Math.max(.4, a.vel / (b.passo || a.vel || 1))) : 1; p.t += dt * passo; if (p.g !== a.gesto) { p.g = a.gesto; p.tg = 0; } p.tg += dt;
    esfera.center.set(a.x, a.y + .9, a.z); esfera.radius = 1.5; if (!this.tela.intersectsSphere(esfera)) return true;
    this.desenhados++; e.visible = true; e.position.set(a.x, a.y + (a.pulo ?? 0), a.z); e.rotation.y = a.r; e.updateMatrix(); this.vestir(a, p);
    const perto = d2 < 420; b.perto(nivel === 0 ? (d2 < 16 ? 0 : d2 < 200 ? 1 : d2 < 1400 ? 2 : 3) : d2 < (nivel === 2 ? 130 : 60) ? 0 : d2 < (nivel === 2 ? 1300 : 700) ? 1 : d2 < (nivel === 2 ? 7000 : 3200) ? 2 : 3); if (b._oc) b._oc.visible = perto && !!a.oculos; if (b.rel) b.rel.visible = perto;
    b.u.luzD.value = a.dentro ? this.luz : .06; const cada = d2 < 500 ? 1 : d2 < 2200 ? 2 : d2 < 7000 ? (nivel ? 4 : 6) : nivel ? 8 : 12;
    // de longe o corpo desliza entre uma pose e outra sem refazer o esqueleto
    if (!p.k || (this.quadro + p.vez) % cada === 0) { p.k = 1; const [nome, senta] = movimento(a, p.tg), op = p.op ||= {}; op.senta = !!senta; op.assento = a.sentado ? .56 - .56 * b.w.quadril.y / .9 : 0; op.guarda = !!a.guarda && !a.dentro; op.olhar = a.olha != null && !a.andando ? Math.max(-1, Math.min(1, ((a.olha - a.r + Math.PI) % 6.2832 + 6.2832) % 6.2832 - Math.PI)) : 0; b.pose(nome, p.t, op); p.suja = true;
      if (nome === 'cafe' && b.xic && perto) { v.setFromMatrixPosition(b.xic.matrixWorld); p.fumo = [v.x, v.y, v.z]; } else p.fumo = null; } else e.matrixWorld.copy(e.matrix);
    if (p.fumo && perto) this.xicaras.push(p.fumo);
    this.por(this.sombra, m4.makeTranslation(a.x, a.y + .035, a.z), PRETO);
    if (a.guarda && !a.dentro && b._guarda) { m5.makeTranslation(b._guarda.x, b._guarda.y, b._guarda.z).premultiply(e.matrix); this.por(this.chuva, m5, a.cor.gravata); }
    return true;
  }
}

// rotina da rua pelo relógio real: só ambiente, nunca tarefa de funcionário
const DEZ = [
  { molde: 'gari', faz: 'varrer', h: [6, 18], via: [[-34, 31.6], [-24, 31.6]] }, { molde: 'gari', faz: 'varrer', h: [6, 18], via: [[52, 57.5], [70, 57.5]], },
  { molde: 'lixeiro', faz: 'parado', h: [18, 23], via: [[-41.4, 12], [-41.4, 27]] }, { molde: 'lixeiro', faz: 'parado', h: [4, 8], via: [[41.4, 26], [41.4, 10]] },
  { molde: 'limpeza', faz: 'parado', h: [16, 23], via: [[-22, 11.2], [-27, 11.2]] }, { molde: 'limpeza', faz: 'parado', h: [6, 10], via: [[22, 11.2], [27, 11.2]] },
];
export class Rua {
  constructor() { const C = (c) => new THREE.Color(c); this.l = DEZ.map((d, i) => ({ ...d, x: d.via[0][0], y: .19, z: d.via[0][1], r: 0, k: 1, para: 6 + i * 2, faz0: d.faz, vel: .8, andando: false, sentado: false, gesto: '', dentro: false, fasePose: i * 3.1, cor: { pele: C('#fff'), cabelo: C('#fff'), paleto: C('#fff'), camisa: C('#fff'), gravata: C('#23324d') } })); }
  passo(dt, hora, chuva) { this.ativos = this.l.filter((a) => hora >= a.h[0] && hora < a.h[1] && chuva < .5); for (const a of this.ativos) { const [x, z] = a.via[a.k], dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz); if (a.para > 0) { a.para -= dt; a.andando = false; a.faz = a.faz0; continue; } if (d < .1) { a.k = 1 - a.k; a.para = 14; a.andando = false; continue; } const r = Math.atan2(dx, dz); a.r += (((r - a.r + Math.PI) % 6.2832 + 6.2832) % 6.2832 - Math.PI) * Math.min(1, dt * 5); a.x += dx / d * a.vel * dt; a.z += dz / d * a.vel * dt; a.andando = true; a.passeio = (a.passeio ?? 0) + a.vel * dt; if (a.passeio > 2.4) { a.passeio = 0; a.para = 9; } } }
}
