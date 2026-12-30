// Movimentos: braços e pernas por cinemática inversa, mão com orientação própria, dedos articulados
// e passagem suave de um movimento para o outro. O pé de apoio fica preso ao chão.
import * as T from 'three';
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Q = () => new T.Quaternion(), TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t, lim = (v, a, b) => Math.min(b, Math.max(a, v)), liso = t => { t = lim(t, 0, 1); return t * t * (3 - 2 * t); };
const LADOS = ['D', 'E'], DED = ['ind', 'med', 'ane', 'min'];
const SOLTO = { c: [.22, .3, .38, .46], op: .35, fl: .25 };

function duas(a, alvo, l1, l2, polo) { const d = alvo.clone().sub(a), D = Math.min((l1 + l2) * .995, Math.max(Math.abs(l1 - l2) + .02, d.length())); d.normalize(); const p = polo.clone().addScaledVector(d, -polo.dot(d)).normalize(), c = (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), s = Math.sqrt(Math.max(0, 1 - c * c)); const j = d.clone().multiplyScalar(c).addScaledVector(p, s); return [j, d.clone().multiplyScalar(D).addScaledVector(j, -l1).normalize()]; }
function corpo(p) { if (p.mov) return p.mov; const w = p.w, m = { L: {}, alt: w.quadril.y, esc: w.quadril.y / .9 }; for (const l of LADOS) m.L[l] = { sg: l === 'D' ? -1 : 1, br: w['antebraco' + l].distanceTo(w['braco' + l]), an: w['mao' + l].distanceTo(w['antebraco' + l]), cx: w['canela' + l].distanceTo(w['coxa' + l]), cn: w['pe' + l].distanceTo(w['canela' + l]), ch: w['pe' + l].y, xc: w['coxa' + l].x };
  m.comp = m.L.D.br + m.L.D.an; m.bocaRel = p.boca.clone().sub(w.cabeca); return p.mov = m; }
const base3 = (f, n) => { const y = f.clone().normalize(), z = n.clone().addScaledVector(y, -n.dot(y)).normalize(), x = V().crossVectors(y, z); return new T.Matrix4().makeBasis(x, y, z); };
const giraMao = (F, f, n) => Q().setFromRotationMatrix(base3(f, n).multiply(base3(F.f, F.n).transpose()));
// polegar para onde aponta "pol" e palma para "n"
const porPolegar = (F, n, pol) => { const s = F.sx, f = V().crossVectors(n, pol).multiplyScalar(s); return f; };

export function pose(p, nome, t, op = {}) {
  const m = corpo(p), o = p.o, w = p.w, e = m.esc, k = p.cfg.leva, g = {}, giro = (b, x = 0, y = 0, z = 0) => o[b].quaternion.setFromEuler(new T.Euler(x, y, z));
  for (const b in o) { o[b].quaternion.identity(); o[b].scale.set(1, 1, 1); } o.quadril.position.copy(w.quadril);
  const res = Math.sin(t * 1.7), osc = Math.sin(t * .8), pe = {}, alvo = {}, polo = {}, passoPe = { D: 0, E: 0 }, ori = {}, ded = { D: { ...SOLTO }, E: { ...SOLTO } }; let giroQ = [0, 0, 0], baixa = null, fala = 0, sobeOmbro = { D: 0, E: 0 };
  const cx = w.quadril.x, ombroY = w.bracoD.y, ALC = m.comp, ponto = (l, x, y, z) => V(cx + m.L[l].sg * x * ALC, ombroY + y * ALC, w.bracoD.z + z * ALC);
  for (const l of LADOS) pe[l] = V(w['pe' + l].x * .94, m.L[l].ch, w['pe' + l].z);
  const solta = (l, f = 0, ab = .11, cot = .2) => { ab = Math.max(ab, p.cfg.abre || 0); const s = m.L[l].sg; g[l] = [V(s * Math.sin(ab), -Math.cos(ab) * Math.cos(f), Math.sin(f)).normalize(), V(-s * .05, -Math.cos(f + cot), Math.sin(f + cot)).normalize()]; };
  solta('D', .02 + res * .008); solta('E', .0 - res * .008); giro('peito', res * .012); giro('cabeca', .01 + osc * .015, Math.sin(t * .42) * .14 + Math.sin(t * .23) * .06, osc * .015);
  if (nome === 'parado') { const c = Math.sin(t * .5); o.quadril.position.x += c * .012 * e; giroQ = [0, c * .015, -c * .018]; giro('cintura', 0, 0, c * .014); }

  if (nome === 'andar' || nome === 'pressa') {
    const r = nome === 'pressa', T0 = r ? .82 : 1.06, pas = (r ? .74 : .56) * e, ap = r ? .57 : .61, f0 = t / T0, c = .125 * e; let H = 9;
    for (const l of LADOS) { let f = (f0 + (l === 'E' ? .5 : 0)) % 1; if (f < 0) f += 1; const L = m.L[l]; let z, y = 0, pt;
      if (f < ap) { const u = f / ap; z = pas / 2 - pas * u; pt = u < .16 ? mix(-.32, 0, liso(u / .16)) : u > .6 ? .72 * ((u - .6) / .4) ** 1.7 : 0; }
      else { const u = (f - ap) / (1 - ap), s = u * u * u * (u * (6 * u - 15) + 10); z = -pas / 2 + pas * mix(u, s, .75); y = (Math.sin(Math.PI * Math.min(1, u * 1.12)) ** 1.3 * .05 + Math.sin(Math.PI * u) * .02) * e; pt = u < .55 ? mix(.72, -.1, liso(u / .55)) : mix(-.1, -.32, liso((u - .55) / .45)); }
      // calcanhar ou ponta como pivô
      const piv = pt > 0 ? c : -c * .45; y += piv > 0 ? Math.sin(pt) * c : Math.sin(-pt) * c * .45; z += piv > 0 ? (1 - Math.cos(pt)) * c : 0;
      pe[l] = V(L.xc * .5, L.ch + y, z + w.quadril.z + .005); passoPe[l] = pt;
      const max = (L.cx + L.cn) * .992, dz = pe[l].z - w['coxa' + l].z, h = pe[l].y + Math.sqrt(Math.max(.01, max * max - dz * dz)) + (w.quadril.y - w['coxa' + l].y); if (f < ap * .96) H = Math.min(H, h); }
    const a = f0 * TAU, media = w.quadril.y - .016 * e; baixa = Math.min(H, mix(media, H, .55)) - .004 * e;
    p._hy = p._hy === undefined || p._nome !== nome ? baixa : mix(p._hy, baixa, .4); if (!op.fixo) baixa = p._hy;
    o.quadril.position.x += Math.cos(a - .9) * -.016 * e * -1; giroQ = [r ? .06 : .025, Math.sin(a + .35) * .1, Math.cos(a - .6) * .035]; giro('cintura', .01, -Math.sin(a + .35) * .08, -Math.cos(a - .6) * .03); giro('peito', .015, -Math.sin(a + .35) * .13, -Math.cos(a - .6) * .02); giro('cabeca', -.01 + Math.cos(a * 2) * .012, Math.sin(a + .35) * .1 + osc * .04, Math.cos(a - .6) * .015);
    const br = r ? .52 : .4, s1 = -Math.cos(a - .22), s2 = -s1; solta('D', s1 * br - .02, .1, .16 + (s1 + 1) * .5 * (r ? .75 : .34)); solta('E', s2 * br - .02, .1, .16 + (s2 + 1) * .5 * (r ? .75 : .34)); p.passo = pas / (ap * T0);
  } else p.passo = 0;

  if (nome === 'conversar') {
    // frases: uma mão conduz, a outra acompanha, com pausas
    const fr = t * .42, i = Math.floor(fr), u = fr - i, env = liso(u * 4) * liso((1 - u) * 4), h = i % 3, bt = Math.sin(t * 5.1) * .5 + Math.sin(t * 3.3 + 1) * .5, d = h === 1 ? .35 : 1, q = h === 0 ? .3 : 1, livreD = k !== 'borrifador' && !p.vassoura, livreE = k !== 'saco';
    const mao = (l, a) => { const s = m.L[l].sg, x = a * env; alvo[l] = ponto(l, .3 + .12 * x + bt * .025 * x, -.66 + .24 * x + bt * .045 * x, .5 + .12 * x); polo[l] = V(s * .5, -1, -.45); ori[l] = [V(-s * mix(.45, .05, x), .12 + .18 * x, 1), V(-s * mix(.95, .35, x), mix(.15, .95, x), .1)]; ded[l] = { c: [.16, .26, .34, .42].map((v, n) => v + (1 - x) * .22 + Math.sin(t * 2.1 + n) * .04), op: .25, fl: .18 }; };
    if (livreD) mao('D', d); if (livreE) mao('E', q); giro('cabeca', .02 + bt * .035 * env, Math.sin(fr * 2.1) * .16, Math.sin(t * 1.1) * .035); giro('peito', .015 + env * .015, Math.sin(fr * 2.1) * .05, 0); fala = env > .15 ? Math.max(0, Math.sin(t * 13) * .55 + Math.sin(t * 8.3 + 1) * .45 + .15) * Math.min(1, env * 1.4) : 0; giroQ = [0, Math.sin(fr * 1.3) * .02, Math.sin(t * .5) * .015];
  }
  if (nome === 'acenar') {
    const l = k === 'borrifador' ? 'E' : 'D', s = m.L[l].sg, a = Math.sin(t * 6.2), c = .3 * a; const br = V(s * .86, -.32, .4).normalize(), an = V(s * (.16 + c), 1, .2).normalize(); g[l] = [br, an]; ori[l] = [V(s * (.02 + c * 1.35), 1, .06), V(-s * .08, -.05, 1)]; ded[l] = { c: [.05, .04, .07, .12], op: .02, fl: .02 }; sobeOmbro[l] = .55; giro('cabeca', -.01, s * .1, s * .07); giro('peito', 0, 0, -s * .025); fala = Math.max(0, Math.sin(t * 2.2)) * .25;
  }
  if (nome === 'celular') {
    const l = 'E', F = p.maoF[l], W = V(cx + .12 * ALC, ombroY - .4 * ALC, w.bracoE.z + .56 * ALC + .02 * e), olho = p.boca.clone().add(V(0, .08 * e, 0)), n = olho.sub(W).normalize(); alvo[l] = W; polo[l] = V(.45, -1, -.2); ori[l] = [V(-.28, 1, .28), n]; const ro = Math.max(0, Math.sin(t * 2.6)) ** 2; ded[l] = { c: [.3, .3, .34, .42], op: .8, fl: .25 + ro * .35 }; giro('pescoco', .14, 0, 0); giro('cabeca', .2 + ro * .015, .1 + osc * .02, 0); giro('peito', .02);
  }
  let taca = null, desce = 0;
  if (nome === 'cafe') {
    // ciclo de 7 s: segura, leva à boca, bebe, abaixa
    const u = (t / 7) % 1, c = u < .32 ? 0 : u < .47 ? liso((u - .32) / .15) : u < .66 ? 1 : u < .82 ? 1 - liso((u - .66) / .16) : 0, vira = u > .45 && u < .68 ? liso((u - .45) / .06) * liso((.68 - u) / .06) : 0, th = .1 * c + .62 * vira; taca = { c, th }; giro('cabeca', mix(.02, .04, c) - vira * .16, mix(Math.sin(t * .5) * .16, 0, c), 0); giro('pescoco', -vira * .04); fala = vira * .15;
  }
  if (nome === 'varrer') { const a = Math.sin(t * 2.2), b = Math.cos(t * 2.2); giroQ = [.05, a * .1, 0]; giro('peito', .15, a * .2, 0); giro('cintura', .05, a * .05, 0); giro('cabeca', .14, -a * .12, 0); p.cerda = V((.1 + a * .3) * e, Math.max(0, -b) * .035 * e, .74 * e); pe.D.z += .11 * e; pe.E.z -= .09 * e; baixa = w.quadril.y - .035 * e; }
  if (op.senta && nome !== 'digitar' && nome !== 'sentar') { baixa = .56 * e + (op.assento || 0); for (const l of LADOS) pe[l] = V(m.L[l].xc * 1.05, m.L[l].ch, .42 * e); giroQ = [0, giroQ[1] * .5, 0]; desce = w.quadril.y - baixa; for (const l of LADOS) if (alvo[l]) alvo[l].y -= desce; for (const l of LADOS) if (!alvo[l] && !(nome === 'cafe' && l === 'D')) { const s = m.L[l].sg; alvo[l] = V(s * .13 * e, .69 * e, .26 * e); polo[l] = V(s * .5, -1, -.4); ori[l] = [V(-s * .12, -.12, 1), V(-s * .12, -1, 0)]; } }
  if (nome === 'digitar' || nome === 'sentar') { baixa = .56 * e + (op.assento || 0); for (const l of LADOS) pe[l] = V(m.L[l].xc * 1.05, m.L[l].ch, .42 * e); const kk = nome === 'digitar'; giro('peito', kk ? .17 : -.03); giro('cabeca', kk ? .1 : .02, Math.sin(t * .4) * .12, 0); for (const l of LADOS) { const s = m.L[l].sg; alvo[l] = kk ? V(s * (.13 + Math.sin(t * 2.7 + s) * .012) * e, Math.max(.8 * e, .85), .52 * e) : V(s * .13 * e, .69 * e, .26 * e); polo[l] = V(s * .5, -1, -.4); ori[l] = [V(-s * .12, kk ? -.05 : -.12, 1), V(-s * .12, -1, 0)]; ded[l] = kk ? { c: [0, 1, 2, 3].map(n => .42 + Math.max(0, Math.sin(t * 11 + n * 1.9 + s)) * .22), op: .3, fl: .2 } : { ...SOLTO }; } }

  if (baixa === null) baixa = w.quadril.y - .006 * e; o.quadril.position.y = baixa; giro('quadril', ...giroQ);
  p.mesh.updateMatrixWorld(true); const inv = p.mesh.matrixWorld.clone().invert(), lugar = b => o[b].getWorldPosition(V()).applyMatrix4(inv), gm = b => { const l = [], q = Q(); let x = o[b]; while (x && x.isBone) { l.push(x); x = x.parent; } for (const y of l.reverse()) q.multiply(y.quaternion); return q; };
  const aponta = (b, r, dir) => { const q = Q().setFromUnitVectors(r, dir); o[b].quaternion.copy(gm(o[b].parent.name).invert().multiply(q)); return q; }, id = Q();
  const hq = Q().setFromEuler(new T.Euler(...giroQ)), tq = gm('peito'), cq = gm('cabeca');
  // alvo da xícara: a borda encosta na boca
  if (taca) { const l = 'D', F = p.maoF[l], ka = F.esc, boca = m.bocaRel.clone().applyQuaternion(cq).add(lugar('cabeca')), up = V(0, Math.cos(taca.th), -Math.sin(taca.th)), perp = V(0, -Math.sin(taca.th), -Math.cos(taca.th)), ee = Math.min(1, p.cfg.alt ? p.cfg.alt / 1.76 : 1) * 1.05, bebe = boca.addScaledVector(up, -.036 * ee).addScaledVector(perp, -.036 * ee).add(V(0, -.002, .004)), seg = V(cx - .22 * ALC, ombroY - .42 * ALC, w.bracoD.z + .55 * ALC); seg.y -= desce; const C = seg.lerp(bebe, taca.c); C.z += Math.sin(Math.PI * taca.c) * .035 * e; const n = V(.94, 0, mix(-.12, -.34, taca.c)).normalize(), f = porPolegar(F, n, up).normalize(); ori[l] = [f, n]; alvo[l] = C.clone().addScaledVector(f, -.086 * ka).addScaledVector(n, -(.034 * ee + .012)); polo[l] = V(-mix(.55, 1.1, taca.c), -1, -.15); ded[l] = { c: [.62, .66, .7, .74], op: .8, fl: .38 }; sobeOmbro.D = taca.c * .25; }
  const larga = nome === 'acenar' || nome === 'cafe'; if (p.leva) p.leva.visible = !((k === 'saco' && nome === 'celular') || (k === 'borrifador' && (nome === 'cafe' || nome === 'varrer')) || nome === 'digitar' || nome === 'sentar'); if (p.vassoura && !larga) { const F = p.maoF.D, E = p.maoF.E, dm = .03; let a, topo; if (nome === 'varrer') { topo = V((-.06) * e, ombroY - .16 * ALC, w.bracoD.z + .5 * ALC); a = topo.clone().sub(p.cerda).normalize(); const nD = V(1, 0, -.25), nE = V(-1, 0, -.1); const h = (l, FF, C, n) => { n.addScaledVector(a, -n.dot(a)).normalize(); const f = porPolegar(FF, n, a).normalize(); ori[l] = [f, n]; alvo[l] = C.clone().addScaledVector(f, -.08 * FF.esc).addScaledVector(n, -dm * FF.esc); ded[l] = { c: [1.05, 1.08, 1.1, 1.12], op: .9, fl: .5 }; }; h('D', F, topo, nD); h('E', E, topo.clone().addScaledVector(a, -.3 * e), nE); polo.D = V(-1, -.6, -.2); polo.E = V(1, -.7, -.1); p._vas = [p.cerda.clone(), a]; }
    else { a = V(0, 1, 0); const C = V(cx - .62 * ALC, 0, w.bracoD.z + .34 * ALC); if (nome === 'andar' || nome === 'pressa') { C.y = .05; a = V(-.04, 1, .12).normalize(); } const y = ombroY - .5 * ALC, c = C.clone().addScaledVector(a, (y - C.y) / a.y), n = V(.75, 0, .5).addScaledVector(a, -V(.75, 0, .5).dot(a)).normalize(), nn = V(-.3, 0, -1); nn.set(.95, 0, -.1).addScaledVector(a, -nn.dot(a)).normalize(); const f = porPolegar(F, nn, a).normalize(); c.addScaledVector(nn, 0); ori.D = [f, nn]; alvo.D = c.clone().addScaledVector(f, -.08 * F.esc).addScaledVector(nn, -dm * F.esc); polo.D = V(-1, -.7, -.4); ded.D = { c: [1.05, 1.08, 1.1, 1.12], op: .9, fl: .5 }; p._vas = [C, a]; } }
  if (op.guarda) { const F = p.maoF.D, up = V(0, 1, .08).normalize(), n = V(.95, 0, -.1).addScaledVector(up, -V(.95, 0, -.1).dot(up)).normalize(), f = porPolegar(F, n, up).normalize(), C = ponto('D', .18, -.34, .42); C.y = ombroY - .34 * ALC; ori.D = [f, n]; alvo.D = C.clone().addScaledVector(f, -.08 * F.esc).addScaledVector(n, -.03 * F.esc); polo.D = V(-.6, -1, -.3); ded.D = { c: [1.1, 1.12, 1.14, 1.16], op: .9, fl: .5 }; p._guarda = C; }
  if ((k === 'saco') && nome !== 'nada') ded.E = { c: [1.2, 1.2, 1.2, 1.2], op: .8, fl: .6 }; if (k === 'borrifador') ded.D = { c: [.95, 1.05, 1.1, 1.1], op: .8, fl: .5 };

  for (const l of LADOS) {
    const s = m.L[l], hip = w['coxa' + l].clone().sub(w.quadril).applyQuaternion(hq).add(o.quadril.position), [a, b] = duas(hip, pe[l], s.cx, s.cn, V(s.sg * .1, 0, 1)); aponta('coxa' + l, p.desc['coxa' + l], a); const q = aponta('canela' + l, p.desc['canela' + l], b); o['pe' + l].quaternion.copy(q.invert().multiply(Q().setFromEuler(new T.Euler(passoPe[l], 0, 0)))); o['joe' + l].quaternion.copy(id).slerp(o['canela' + l].quaternion, .5); o['joe' + l].scale.setScalar(1 + .16 * lim((1 - Math.abs(o['canela' + l].quaternion.w)) / .3, 0, 1));
    // o ombro acompanha o braço que sobe
    const so = sobeOmbro[l], ps = w['braco' + l].clone().sub(w.peito); ps.y += so * .03 * e; ps.x -= s.sg * so * .02 * e; o['braco' + l].position.copy(ps); o['om' + l].position.copy(ps); o['braco' + l].updateWorldMatrix(true, false);
    let da, db; if (alvo[l]) [da, db] = duas(lugar('braco' + l), alvo[l], s.br, s.an, polo[l] || V(s.sg * .5, -1, -.35)); else { [da, db] = nome === 'acenar' && ori[l] ? g[l] : g[l].map(v => v.clone().applyQuaternion(tq)); }
    aponta('braco' + l, p.desc['braco' + l], da); const qa = aponta('antebraco' + l, p.desc['antebraco' + l], db), eixo = p.desc['antebraco' + l], F = p.maoF[l]; o['cot' + l].quaternion.copy(id).slerp(o['antebraco' + l].quaternion, .5); o['om' + l].quaternion.copy(id).slerp(o['braco' + l].quaternion, .5); { const c = 1 + .32 * (1 - Math.abs(o['antebraco' + l].quaternion.w)) / .4, d = 1 + .16 * (1 - Math.abs(o['braco' + l].quaternion.w)) / .4; o['cot' + l].scale.setScalar(lim(c, 1, 1.32)); o['om' + l].scale.setScalar(lim(d, 1, 1.16)); }
    // mão: separa giro do antebraço e dobra do punho, cada um com limite humano
    let rel = Q(); if (ori[l]) { rel = qa.clone().invert().multiply(giraMao(F, ori[l][0], ori[l][1])); if (rel.w < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w); }
    const pr = V(rel.x, rel.y, rel.z).dot(eixo); let tw = 2 * Math.atan2(pr, rel.w); if (tw > Math.PI) tw -= TAU; if (tw < -Math.PI) tw += TAU; const qt = Q().setFromAxisAngle(eixo, tw), sw = rel.clone().multiply(qt.clone().invert()); if (sw.w < 0) sw.set(-sw.x, -sw.y, -sw.z, -sw.w); const an = 2 * Math.acos(Math.min(1, sw.w)); if (an > 1.15) sw.copy(id.clone().slerp(sw, 1.15 / an));
    o['tor' + l].quaternion.setFromAxisAngle(eixo, tw * .7); o['mao' + l].quaternion.copy(sw.multiply(qt));
    const D = ded[l]; DED.forEach((d, i) => { const c = D.c[i], ab = -(1.2 - i) * (D.junta ?? .1) * F.sx; for (let f = 1; f < 4; f++) { const q2 = o[d + l + f].quaternion.setFromAxisAngle(F.eixo, c * [.85, 1.15, .75][f - 1]); if (f === 1) q2.premultiply(Q().setFromAxisAngle(F.n, -ab)); } });
    const eF = V().crossVectors(F.dirPol, F.pol.clone().multiplyScalar(-1).addScaledVector(F.n, .5)).normalize(); o['pol' + l + 1].quaternion.setFromAxisAngle(F.f, -F.sx * D.op); o['pol' + l + 2].quaternion.setFromAxisAngle(eF, D.fl); o['pol' + l + 3].quaternion.setFromAxisAngle(eF, D.fl * .9);
  }
  if (op.olhar) { o.pescoco.quaternion.premultiply(Q().setFromAxisAngle(V(0, 1, 0), op.olhar * .3)); o.cabeca.quaternion.premultiply(Q().setFromAxisAngle(V(0, 1, 0), op.olhar * .6)); }
  // passagem suave entre movimentos
  if (!op.fixo) { if (p._nome !== undefined && p._nome !== nome && p._ult) { p._de = p._ult; p._t = t; p._ult = null; } p._nome = nome; if (p._de) { const u = (t - p._t) / .45; if (u >= 1 || u < 0) p._de = null; else { const s = liso(u); for (const b in o) { const [q, v] = p._de[b]; o[b].quaternion.copy(q.clone().slerp(o[b].quaternion, s)); o[b].position.copy(v.clone().lerp(o[b].position, s)); } } } p._ult ||= {}; for (const b in o) { const r = p._ult[b] ||= [Q(), V()]; r[0].copy(o[b].quaternion); r[1].copy(o[b].position); } }
  p.mesh.updateMatrixWorld(true);
  // rosto
  const ci = (t + (p.cfg.x0 || 0) * .37) % 3.7; p.u.pisca.value = ci < .16 ? Math.sin(Math.PI * ci / .16) : 0; p.u.fala.value = p.u.fala.value * .5 + fala * .5; if (op.pisca !== undefined) p.u.pisca.value = op.pisca;
  if (p.cel) p.cel.visible = nome === 'celular'; if (p.xic) p.xic.visible = nome === 'cafe';
  if (p.vassoura) { const v = p.vassoura; v.visible = !larga && nome !== 'digitar' && nome !== 'sentar'; if (p._vas) { v.position.copy(p._vas[0]).addScaledVector(p._vas[1], .87); v.quaternion.setFromUnitVectors(V(0, 1, 0), p._vas[1]); } }
}
