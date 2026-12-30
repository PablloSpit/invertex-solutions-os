// Integração do pacote AI City: personagens/cenário GLB articulados (rig nomeado,
// animações idle/walk/sit_typing/talk/phone/coffee/wave) sobre a cidade atual.
// Loader mínimo p/ GLB gerado pelo pacote (nós TRS + meshes + materiais PBR simples).
import { THREE } from './base.js';
import { MODELOS_GLB } from './modelos-dados.js?v=personagens2';

function bytes(b64){const s=atob(b64),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u.buffer;}
function parse(buf){
  const dv=new DataView(buf),jl=dv.getUint32(12,true);
  const j=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,jl)));
  let off=20+jl; const bl=dv.getUint32(off,true); const bin=new Uint8Array(buf,off+8,bl);
  const acc=(i)=>{const a=j.accessors[i],v=j.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
    const T={5126:Float32Array,5123:Uint16Array,5125:Uint32Array,5121:Uint8Array}[a.componentType];
    return new T(bin.buffer,bin.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),a.count*n);};
  const mats=(j.materials||[]).map(m=>{const p=m.pbrMetallicRoughness||{},c=p.baseColorFactor||[1,1,1,1];
    return new THREE.MeshStandardMaterial({color:new THREE.Color(c[0],c[1],c[2]),roughness:p.roughnessFactor??.8,metalness:p.metallicFactor??0,transparent:c[3]<1,opacity:c[3]});});
  const geos=j.meshes.map(m=>m.primitives.map(pr=>{
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(acc(pr.attributes.POSITION),3));
    if(pr.attributes.NORMAL!==undefined)g.setAttribute('normal',new THREE.BufferAttribute(acc(pr.attributes.NORMAL),3));
    if(pr.indices!==undefined)g.setIndex(new THREE.BufferAttribute(acc(pr.indices),1));
    if(pr.attributes.NORMAL===undefined)g.computeVertexNormals();
    return {g,mat:mats[pr.material??0]};}));
  const nodes=j.nodes.map(n=>{const o=new THREE.Group();o.name=n.name||'';
    if(n.translation)o.position.fromArray(n.translation);
    if(n.rotation)o.quaternion.fromArray(n.rotation);
    if(n.scale)o.scale.fromArray(n.scale);
    if(n.mesh!==undefined)for(const p of geos[n.mesh]){const ms=new THREE.Mesh(p.g,p.mat);ms.castShadow=true;o.add(ms);}
    return o;});
  j.nodes.forEach((n,i)=>{for(const c of n.children||[])nodes[i].add(nodes[c]);});
  const root=new THREE.Group();
  for(const r of j.scenes[j.scene||0].nodes)root.add(nodes[r]);
  const clips=(j.animations||[]).map(a=>{
    const tracks=a.channels.map(ch=>{const s=a.samplers[ch.sampler],node=j.nodes[ch.target.node].name,path=ch.target.path;
      const times=acc(s.input),vals=acc(s.output);
      const K=path==='rotation'?THREE.QuaternionKeyframeTrack:path==='scale'?THREE.VectorKeyframeTrack:THREE.VectorKeyframeTrack;
      return new K(`${node}.${path==='translation'?'position':path}`,Array.from(times),Array.from(vals));});
    return new THREE.AnimationClip(a.name,-1,tracks);});
  return {root,clips};
}
const cache=new Map();
export function modelo(nome){
  if(!cache.has(nome))cache.set(nome,parse(bytes(MODELOS_GLB[nome])));
  const src=cache.get(nome),root=src.root.clone(true);
  const mixer=new THREE.AnimationMixer(root),acoes={};
  for(const c of src.clips)acoes[c.name]=mixer.clipAction(c);
  return {root,mixer,acoes,tocar(n,fade=.35){const a=acoes[n];if(!a||this.atual===n)return;
    if(this.atual&&acoes[this.atual])acoes[this.atual].fadeOut(fade);
    a.reset().fadeIn(fade).play();this.atual=n;},atual:null};
}

// Elenco GLB na praça/entrada + cenário vivo (árvores ao vento, veículos, mesa 2 telas).
// Rotina ambiental rotulada: não finge tarefa de agente (estado real segue no elenco da simulação).
export class PacoteCidade{
  constructor(cena){
    this.itens=[];
    const por=(nome,x,z,ry=0,anim='idle',esc=1)=>{const m=modelo(nome);m.root.position.set(x,0.19,z);m.root.rotation.y=ry;m.root.scale.setScalar(esc);cena.add(m.root);m.tocar(anim);this.itens.push(m);return m;};
    // Fundadores em destaque na entrada, funcionários conversando/trabalhando, limpeza.
    // Fundadores v2 (padrao aprovado) em destaque na entrada, de frente p/ camera.
    por('pablo',-2.1,17.2,.38,'talk'); por('matheus',2.1,17.2,-.38,'talk');
    por('funcionario-homem-1',-6.4,18.4,.9,'phone'); por('funcionaria-mulher-1',6.4,18.4,-.9,'coffee');
    por('funcionaria-mulher-2',-9.6,16.2,.6,'wave'); por('funcionario-homem-2',9.6,16.2,-.6,'idle');
    por('funcionaria-mulher-3',-12.6,18.8,1.1,'talk');
    por('funcionario-homem-3-limpeza',12.8,14.6,-2.0,'walk');
    // Cenário: mesa 2 telas na praça (vitrine), árvores, ponto/poste/lixo, veículos parados na rua.
    por('mesa-2-telas',0,20,Math.PI,'idle');
    for(const x of[-16,-8,8,16])por('arvore-vento',x,22,0,'idle',1.15);
    por('rua-poste-ponto-lixo',13,25.5,Math.PI,'idle');
    por('carro-preto-uber',-6,29,Math.PI/2,'idle'); por('onibus',10,31,-Math.PI/2,'idle');
    por('caminhao-lixo-moto',-16,31,Math.PI/2,'idle');
  }
  passo(dt){for(const m of this.itens)m.mixer.update(dt);}
}
