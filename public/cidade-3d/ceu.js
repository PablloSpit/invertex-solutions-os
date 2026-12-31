import { THREE, mix, lim, suave } from './base.js';

// Paletas por altura do sol (graus): sol quente e sombra azul na hora dourada, noite com luz fria.
const P = [
  [-14, '#060b18', '#0d1730', '#16233f', '#8fa9dc', .55, '#3a4f82', '#3a4152', 2.3],
  [-5, '#152650', '#4d5488', '#d68a7c', '#93a5d6', .4, '#566cab', '#363848', 1.5],
  [1, '#24427c', '#b97f96', '#ff9460', '#ff8748', 1.5, '#7389c0', '#5c4c4a', 1.55],
  [9, '#3570b4', '#9fbcd6', '#ffd3a0', '#ffc584', 2.7, '#9db6dc', '#7d7062', 1.75],
  [35, '#1f6cc4', '#66aeea', '#cfe6f5', '#fff0d8', 3.6, '#bcd6f2', '#958d7c', 1.45],
].map((l) => l.map((v) => typeof v === 'string' ? new THREE.Color(v) : v));

export const CLIMAS = {
  sol: { nome: 'Sol', nuvem: .4, chuva: 0, nev: 1, cinza: 0 },
  nublado: { nome: 'Nublado', nuvem: .8, chuva: 0, nev: .8, cinza: .6 },
  garoa: { nome: 'Garoa', nuvem: .85, chuva: .3, nev: .6, cinza: .7 },
  chuva: { nome: 'Chuva', nuvem: .95, chuva: .75, nev: .5, cinza: .82 },
  tempestade: { nome: 'Tempestade', nuvem: 1, chuva: 1, nev: .42, cinza: .95 },
  neblina: { nome: 'Neblina', nuvem: .7, chuva: 0, nev: .2, cinza: .75 },
};

export function alturaSol(hora, data = new Date()) {
  const dia = Math.floor((data - new Date(data.getFullYear(), 0, 0)) / 864e5), dec = -23.44 * Math.cos(2 * Math.PI * (dia + 10) / 365) * Math.PI / 180;
  const lat = -23.2 * Math.PI / 180, H = (hora - 12.05) * 15 * Math.PI / 180;
  return { el: Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H)) * 180 / Math.PI, H };
}

export class Ceu {
  constructor(cena, render) {
    this.cena = cena; this.render = render; this.noite = 0; this.molhado = 0; this.chuva = 0; this.cinza = 0; this.clima = 'sol'; this.v = { nuvem: .22, chuva: 0, nev: 1, cinza: 0 };
    this.u = { uTopo: { value: new THREE.Color() }, uMeio: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSol: { value: new THREE.Vector3() }, uCorSol: { value: new THREE.Color() }, uNuvem: { value: .2 }, uT: { value: 0 }, uNoite: { value: 0 }, uRaio: { value: 0 } };
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.u,
      vertexShader: 'varying vec3 d; void main(){ d=normalize(position); vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 uTopo,uMeio,uHor,uSol,uCorSol; uniform float uNuvem,uT,uNoite,uRaio;
        float h(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*n(p);p=p*2.07+vec2(3.1,1.7);a*=.5;}return s;}
        void main(){ vec3 r=normalize(d); float y=max(r.y,0.);
          vec3 c=mix(uHor,uMeio,smoothstep(0.,.2,y)); c=mix(c,uTopo,smoothstep(.12,.7,y));
          float s=max(dot(r,uSol),0.); c+=uCorSol*(pow(s,350.)*3.*(1.-uNuvem)+pow(s,10.)*.32*(1.-uNoite));
          if(uNoite>.3){ vec2 q=floor(r.xz/(r.y+.25)*130.); float e=step(.9965,h(q)); c+=e*h(q+3.)*uNoite*(1.-uNuvem)*smoothstep(.08,.3,y); }
          if(r.y>.01){ vec2 q=r.xz/(r.y+.2)*1.15+uT*.005; vec2 w=vec2(n(q*1.3+7.),n(q*1.3+19.))*.7; float f=fb(q+w); vec2 so=normalize(uSol.xz+vec2(.001))*.16; float f2=fb(q+w+so);
            float a=smoothstep(.66-uNuvem*.42,.84-uNuvem*.34,f)*smoothstep(.012,.12,r.y); float sombra=clamp(.5+(f-f2)*3.2,0.,1.), baixo=smoothstep(1.,.25,uSol.y*2.);
            vec3 luzN=mix(vec3(1.)*(.55+.55*uCorSol),uCorSol*1.15+uHor*.2,baixo)*(1.-uNoite*.86), esc=mix(uMeio*.72+uHor*.18,uTopo*.55+uHor*.34,baixo); vec3 k=mix(esc,luzN,sombra*(1.-uNuvem*.55)); k=mix(k,uMeio*.8+uHor*.1,smoothstep(.6,1.,uNuvem)*.75); k+=uCorSol*pow(s,8.)*.25*(1.-uNoite); c=mix(c,k,a*.93); }
          c+=uRaio*.6; gl_FragColor=vec4(c,1.); 
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    this.dom = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), mat); this.dom.frustumCulled = false; this.dom.renderOrder = -10; cena.add(this.dom);
    this.sol = new THREE.DirectionalLight(0xffffff, 3); this.sol.target.position.set(0, 0, 0); cena.add(this.sol, this.sol.target);
    const s = this.sol.shadow; s.camera.left = s.camera.bottom = -78; s.camera.right = s.camera.top = 78; s.camera.near = 20; s.camera.far = 330; s.bias = -.0012; s.normalBias = .25; s.autoUpdate = false;
    this.amb = new THREE.HemisphereLight(0xffffff, 0x888888, 1.5); cena.add(this.amb);
    cena.fog = new THREE.Fog(0xffffff, 120, 420);
    this.alvoCubo = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); this.camCubo = new THREE.CubeCamera(1, 500, this.alvoCubo);
    this.cenaCubo = new THREE.Scene(); this.ultimo = -99; this.raio = 0;
    // chuva: riscos presos à câmera, calculados na placa de vídeo
    const N = 2600, p = new Float32Array(N * 6), e = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { const x = Math.random() * 60, y = Math.random() * 40, z = Math.random() * 60; p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('ponta', new THREE.BufferAttribute(e, 1));
    this.uC = { uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uA: { value: 0 } };
    this.riscos = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.uC,
      vertexShader: 'attribute float ponta; uniform float uT; uniform vec3 uCam; varying float a; void main(){ vec3 b=vec3(60.,40.,60.); vec3 p=position; p.y-=uT*26.; p.x-=uT*2.; vec3 q=mod(p-uCam,b)-b*.5+uCam; q.y+=ponta*.75; q.x+=ponta*.06; a=ponta; if(q.y<0.) q.y=-5.; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }',
      fragmentShader: 'uniform float uA; varying float a; void main(){ gl_FragColor=vec4(.78,.85,.95,uA*(.25+a*.55)); }' }));
    this.riscos.frustumCulled = false; this.riscos.visible = false; cena.add(this.riscos);
  }
  aplicar(hora, clima, dt, t, cam, agora) {
    const alvo = CLIMAS[clima], k = agora ? 1 : 1 - Math.exp(-dt * .8), v = this.v;
    for (const c in v) v[c] = mix(v[c], alvo[c], k);
    const { el, H } = alturaSol(hora); this.el = el;
    let i = 0; while (i < P.length - 2 && el > P[i + 1][0]) i++;
    const a = P[i], b = P[i + 1], f = lim((el - a[0]) / (b[0] - a[0]), 0, 1), u = this.u;
    this.noite = 1 - suave(-6, 6, el); this.cinza = v.cinza; this.chuva = v.chuva;
    this.molhado = mix(this.molhado, v.chuva > .1 ? 1 : 0, agora ? 1 : 1 - Math.exp(-dt * (v.chuva > .1 ? .35 : .05)));
    const g = this.tmp ??= new THREE.Color(), cz = this.tmp2 ??= new THREE.Color();
    const luz = mix(.2, .62, 1 - this.noite);
    const pinta = (dst, j, q) => { dst.copy(a[j]).lerp(b[j], f); cz.setRGB(luz * .82, luz * .9, luz); dst.lerp(cz, v.cinza * q); return dst; };
    pinta(u.uTopo.value, 1, .75); pinta(u.uMeio.value, 2, .8); pinta(u.uHor.value, 3, .75);
    const dir = u.uSol.value; const e = Math.max(el, -3) * Math.PI / 180;
    dir.set(Math.sin(H) * Math.cos(e) * 1.05, Math.sin(e) + .02, mix(-.42, .62, suave(4, 45, el))).normalize();
    pinta(u.uCorSol.value, 4, .8); u.uNoite.value = this.noite; u.uNuvem.value = v.nuvem; u.uT.value = t;
    const lua = el < -4; if (lua) this.sol.position.set(-90, 130, 80); else this.sol.position.copy(dir).multiplyScalar(170), this.sol.position.y = Math.max(this.sol.position.y, 26);
    this.sol.color.copy(u.uCorSol.value); this.sol.intensity = mix(a[5], b[5], f) * (1 - v.cinza * .82);
    pinta(this.amb.color, 6, .55); this.amb.groundColor.copy(a[7]).lerp(b[7], f); this.amb.intensity = mix(a[8], b[8], f) * (1 + v.cinza * .35);
    g.copy(u.uHor.value).lerp(u.uMeio.value, .35); this.cena.fog.color.copy(g);
    this.cena.fog.near = mix(12, 300, v.nev * v.nev); this.cena.fog.far = mix(110, 980, v.nev); // tempo limpo: sem véu branco lavando os prédios atrás do topo
    // relâmpago só na tempestade
    if (v.chuva > .92 && Math.random() < dt * .12) this.raio = 1; this.raio = Math.max(0, this.raio - dt * 3.2); u.uRaio.value = this.raio * (Math.sin(t * 60) > 0 ? 1 : .3); this.amb.intensity += u.uRaio.value * 1.5;
    this.riscos.visible = v.chuva > .04; this.uC.uA.value = v.chuva * .55; this.uC.uT.value = t % 1000; this.uC.uCam.value.copy(cam.position);
    this.riscos.geometry.setDrawRange(0, Math.floor(2600 * lim(v.chuva, .2, 1)) * 2);
    const marca = el * 1.5 + v.cinza * 20 + v.nuvem * 5;
    if (Math.abs(marca - this.ultimo) > 1.2 || agora) { this.ultimo = marca; this.sol.shadow.needsUpdate = true; this.cenaCubo.add(this.dom); this.camCubo.update(this.render, this.cenaCubo); this.cena.add(this.dom); return true; }
    return false;
  }
}
