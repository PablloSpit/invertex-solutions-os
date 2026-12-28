"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { approvalSummary, buildReferenceSearches, REFERENCE_QUESTION, type ClientReference } from "@/lib/domain/client-references";

export function ClientReferencesModule() {
  const [refs, setRefs] = useState<ClientReference[]>([]);
  const [clientName, setClientName] = useState("");
  const [niche, setNiche] = useState("");
  const [wish, setWish] = useState("");
  const [msg, setMsg] = useState("");
  const db = useMemo(() => createClient(), []);
  async function load() {
    if (!db) return;
    const { data } = await db.from("client_references").select("*").order("created_at", { ascending: false }).limit(500);
    setRefs((data ?? []) as ClientReference[]);
  }
  useEffect(() => { load(); }, []);
  async function search() {
    const items = buildReferenceSearches(niche, wish).map(i => ({ ...i, client_name: clientName || "Cliente", status: "pendente" }));
    if (db) await db.from("client_references").insert(items);
    setMsg("Buscas criadas. Aprove ou reprove cada referência.");
    load();
  }
  async function setStatus(ids: string[], status: string) {
    if (!db) return;
    await db.from("client_references").update({ status }).in("id", ids);
    load();
  }
  const groups = useMemo(() => {
    const m = new Map<string, ClientReference[]>();
    refs.forEach(r => m.set(r.client_name || "Cliente", [...(m.get(r.client_name || "Cliente") ?? []), r]));
    return [...m.entries()];
  }, [refs]);
  return <section className="card">
    <div className="card-head"><h2>Referências de cliente</h2><span className="badge">{refs.length} referências</span></div>
    <p className="card-sub">{REFERENCE_QUESTION}</p>
    {msg && <p className="alert alert-ok">{msg}</p>}
    <div className="form-grid">
      <label className="field">Cliente<input value={clientName} onChange={e => setClientName(e.target.value)} /></label>
      <label className="field">Nicho<input value={niche} onChange={e => setNiche(e.target.value)} placeholder="assistência técnica" /></label>
      <label className="field">O que ele quer<input value={wish} onChange={e => setWish(e.target.value)} placeholder="escuro, animação 3D" /></label>
    </div>
    <button className="btn btn-primary" onClick={search}>Buscar referências</button>
    {groups.map(([name, items]) => { const s = approvalSummary(items); return <div key={name} className="card">
      <div className="card-head"><h3>{name}</h3><span className="badge">{s.approved}/{s.total} aprovadas</span></div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button className="btn btn-ghost btn-sm" onClick={() => setStatus(items.map(i=>i.id),"aprovada")}>Aprovar tudo</button>
        <button className="btn btn-ghost btn-sm" onClick={() => setStatus(items.map(i=>i.id),"reprovada")}>Reprovar tudo</button>
        {s.ready && <a className="btn btn-primary btn-sm" href="/studio">Iniciar no Studio</a>}
      </div>
      <ul className="rows">{items.map(r => <li key={r.id} className="row"><span><strong>{r.title}</strong><small> · {r.status} · <a href={r.url} target="_blank" rel="noreferrer">abrir</a></small></span>
        <span style={{display:"flex",gap:6}}><button className="btn btn-ghost btn-sm" onClick={() => setStatus([r.id],"aprovada")}>Aprovar</button><button className="btn btn-ghost btn-sm" onClick={() => setStatus([r.id],"reprovada")}>Reprovar</button></span></li>)}</ul>
    </div>; })}
    {refs.length === 0 && <p className="note">Nenhuma referência ainda. Após pagamento, as buscas aparecem aqui.</p>}
  </section>;
}
