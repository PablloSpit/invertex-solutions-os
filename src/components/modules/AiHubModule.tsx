"use client";
import {useEffect,useState} from "react";
import {AI_HUB_PROVIDERS,defaultAiHub,type AiHubConfig} from "@/lib/domain/aiHub";
export function AiHubModule(){
 const [cfg,setCfg]=useState<AiHubConfig>(defaultAiHub());
 const [keys,setKeys]=useState<Record<string,string>>({});
 const [msg,setMsg]=useState("Carregando…"); const [legacy,setLegacy]=useState<any>({});
 const [prompt,setPrompt]=useState("Responda: conectado"); const [answer,setAnswer]=useState("");
 const [manual,setManual]=useState({provider:"openrouter",id:"",name:""});
 async function call(body:any){const r=await fetch("/api/ai-hub",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const j=await r.json();if(!j.ok)throw new Error(j.error);if(j.config)setCfg(j.config);return j}
 useEffect(()=>{fetch("/api/ai-hub").then(r=>r.json()).then(j=>{if(j.ok){setCfg(j.config);setLegacy(j.legacyAgents);setMsg("")}else setMsg(j.error)}).catch(()=>setMsg("Erro ao carregar"))},[]);
 const total=cfg.usage.length, errors=cfg.usage.filter(u=>!u.ok).length;
 const tokens=cfg.usage.reduce((s,u)=>s+(u.promptTokens||0)+(u.completionTokens||0),0);
 const cost=cfg.usage.reduce((s,u)=>s+(u.cost||0),0);
 return <main className="page"><p className="badge">Novo</p><h1>InVertex AI Hub</h1>
 <p>Central de provedores, modelos, roteamento com fallback e monitoramento. Chaves ficam cifradas no servidor e nunca aparecem aqui.</p>
 {msg&&<p className="alert">{msg}</p>}
 <section className="card"><h2>Monitoramento</h2><p>Requisições: {total} · Erros: {errors} · Tokens registrados: {tokens||"—"} · Custo informado pelos provedores: {cost?cost.toFixed(6):"—"}</p>
 <p className="note">Sem dado do provedor, mostra —. Nada é inventado.</p></section>
 <section className="card"><h2>Provedores</h2><div className="form-grid">
 {cfg.providers.map(p=>{const meta=AI_HUB_PROVIDERS.find(x=>x.id===p.id);return <article className="card" key={p.id}><h3>{meta?.name}</h3>
 <span className="badge">{p.hasKey?p.status:"não conectado"}</span>
 <label className="field">Base URL<input value={p.baseUrl} onChange={e=>setCfg({...cfg,providers:cfg.providers.map(x=>x.id===p.id?{...x,baseUrl:e.target.value}:x)})}/></label>
 <label className="field">Prioridade<input type="number" value={p.priority} onChange={e=>setCfg({...cfg,providers:cfg.providers.map(x=>x.id===p.id?{...x,priority:Number(e.target.value)}:x)})}/></label>
 <label><input type="checkbox" checked={p.enabled} onChange={e=>setCfg({...cfg,providers:cfg.providers.map(x=>x.id===p.id?{...x,enabled:e.target.checked}:x)})}/> Ativo</label>
 <label className="field">API Key<input type="password" autoComplete="off" value={keys[p.id]||""} onChange={e=>setKeys({...keys,[p.id]:e.target.value})} placeholder={p.hasKey?"já cadastrada — cole para trocar":"cole a chave"}/></label>
 <span className="actions"><button className="btn btn-secondary" onClick={async()=>{try{await call({action:"save",config:cfg});if(keys[p.id])await call({action:"key",provider:p.id,key:keys[p.id]});setKeys({...keys,[p.id]:""});setMsg("Salvo")}catch(e:any){setMsg(e.message)}}}>Salvar chave</button>
 <button className="btn btn-ghost" onClick={async()=>{try{const j=await call({action:"import",provider:p.id});setMsg(`Conectado. ${j.imported} modelos importados.`)}catch(e:any){setMsg(e.message)}}}>Testar e importar modelos</button></span>
 </article>})}</div>
 <span className="actions"><button className="btn btn-primary" onClick={async()=>{await call({action:"save",config:cfg});setMsg("Configuração salva")}}>Salvar provedores e roteamento</button></span></section>
 <section className="card"><h2>Roteamento e fallback</h2>
 <label className="field">Tentativas máximas<input type="number" value={cfg.maxAttempts} onChange={e=>setCfg({...cfg,maxAttempts:Number(e.target.value)})}/></label>
 <label className="field">Timeout (ms)<input type="number" value={cfg.timeoutMs} onChange={e=>setCfg({...cfg,timeoutMs:Number(e.target.value)})}/></label>
 <label className="field">Modelo padrão<select value={cfg.defaultModel} onChange={e=>setCfg({...cfg,defaultModel:e.target.value})}><option value="">Automático por prioridade</option>{cfg.models.map(m=><option key={m.provider+m.id} value={`${m.provider}:${m.id}`}>{m.provider} · {m.name} {m.free===true?"(grátis)":m.free===false?"(pago)":"(preço não informado)"}</option>)}</select></label>
 {["whatsapp","conteudo","codigo","atendimento"].map(purpose=><label className="field" key={purpose}>Modelo para {purpose}<select value={cfg.purposeModels[purpose]||""} onChange={e=>setCfg({...cfg,purposeModels:{...cfg.purposeModels,[purpose]:e.target.value}})}><option value="">Padrão</option>{cfg.models.map(m=><option key={purpose+m.provider+m.id} value={`${m.provider}:${m.id}`}>{m.provider} · {m.name}</option>)}</select></label>)}
 </section>
 <section className="card"><h2>Modelos ({cfg.models.length})</h2>
 <div className="form-grid"><label className="field">Provedor<select value={manual.provider} onChange={e=>setManual({...manual,provider:e.target.value})}>{AI_HUB_PROVIDERS.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label className="field">ID do modelo<input value={manual.id} onChange={e=>setManual({...manual,id:e.target.value})}/></label></div>
 <button className="btn btn-secondary" onClick={()=>manual.id&&setCfg({...cfg,models:[...cfg.models,{id:manual.id,provider:manual.provider,name:manual.id,free:null,promptPrice:null,completionPrice:null,enabled:true,purpose:""}]})}>Adicionar modelo manual</button>
 <ul>{cfg.models.slice(0,100).map(m=><li key={m.provider+m.id}><label><input type="checkbox" checked={m.enabled} onChange={e=>setCfg({...cfg,models:cfg.models.map(x=>x===m?{...x,enabled:e.target.checked}:x)})}/> {m.provider} · {m.name} — {m.free===true?"grátis":m.free===false?"pago":"preço não informado"}</label></li>)}</ul></section>
 <section className="card"><h2>Testar roteamento</h2><label className="field">Mensagem<input value={prompt} onChange={e=>setPrompt(e.target.value)}/></label>
 <button className="btn btn-primary" onClick={async()=>{try{const j=await call({action:"chat",prompt});setAnswer(`${j.provider} · ${j.model}: ${j.text}`)}catch(e:any){setMsg(e.message)}}}>Enviar com fallback</button>
 {answer&&<p className="alert alert-ok">{answer}</p>}</section>
 <section className="card"><h2>Muse e Claude Code (preservados)</h2><p className="note">Conexões existentes não foram alteradas. Registro atual: {Object.keys(legacy).length?Object.entries(legacy).map(([k,v]:any)=>`${k}: ${v.status||""}`).join(" · "):"sem registro"}. Chaves de agente continuam no fluxo atual.</p></section>
 <section className="card"><h2>Histórico</h2><ul>{cfg.usage.slice(0,30).map((u,i)=><li key={i}>{new Date(u.at).toLocaleString("pt-BR")} · {u.provider} · {u.model} · {u.ok?"ok":u.error} · {u.latencyMs}ms</li>)}</ul></section>
 </main>
}
