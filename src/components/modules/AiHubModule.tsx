"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AI_HUB_AGENTS,
  AI_HUB_PROVIDERS,
  AI_HUB_PURPOSES,
  agentLabel,
  defaultAiHub,
  isAgentRef,
  modelRef,
  scoreFreeModel,
  type AiHubConfig,
} from "@/lib/domain/aiHub";

function PurposePicker({
  label,
  selected,
  models,
  onChange,
}: {
  label: string;
  selected: string[];
  models: AiHubConfig["models"];
  onChange: (refs: string[]) => void;
}) {
  const labelOf = (ref: string) => {
    if (isAgentRef(ref)) return agentLabel(ref);
    const m = models.find((x) => modelRef(x) === ref);
    return m ? `${m.provider} · ${m.name}` : ref;
  };
  const toggle = (ref: string, checked: boolean) =>
    onChange(checked ? [...selected, ref] : selected.filter((r) => r !== ref));
  const move = (index: number, delta: number) => {
    const next = [...selected];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  return (
    <article className="card">
      <h3>{label} <span className="badge">{selected.length || "automático"}</span></h3>
      <p className="note">
        Selecione vários. A ordem é a ordem de tentativa do fallback.
      </p>
      {selected.length ? (
        <ol>
          {selected.map((ref, i) => (
            <li key={ref}>
              <strong>{i + 1}. {labelOf(ref)}</strong>{" "}
              <span className="badge">{isAgentRef(ref) ? "agente" : "grátis"}</span>{" "}
              <button type="button" className="btn btn-ghost" onClick={() => move(i, -1)} aria-label="Subir">↑</button>
              <button type="button" className="btn btn-ghost" onClick={() => move(i, 1)} aria-label="Descer">↓</button>
              <button type="button" className="btn btn-ghost" onClick={() => toggle(ref, false)}>Remover</button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="note">Nada selecionado: usa os melhores grátis automaticamente.</p>
      )}
      <details>
        <summary>Escolher agentes e modelos grátis</summary>
        <h4>Agentes do sistema</h4>
        <ul>
          {AI_HUB_AGENTS.map((agent) => (
            <li key={agent.id}>
              <label>
                <input
                  type="checkbox"
                  checked={selected.includes(agent.id)}
                  onChange={(e) => toggle(agent.id, e.target.checked)}
                />{" "}
                <strong>{agent.name}</strong> — {agent.role}
              </label>
            </li>
          ))}
        </ul>
        <h4>Modelos grátis</h4>
        {models.length ? (
          <ul>
            {models.map((m) => {
              const ref = modelRef(m);
              return (
                <li key={ref}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.includes(ref)}
                      onChange={(e) => toggle(ref, e.target.checked)}
                    />{" "}
                    {m.provider} · {m.name}{" "}
                    <span className="badge badge-ok">
                      {m.free === true ? "grátis" : "plano gratuito"}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="note">Conecte um provedor e importe para ver os modelos grátis.</p>
        )}
      </details>
    </article>
  );
}

export function AiHubModule() {
  const [cfg, setCfg] = useState<AiHubConfig>(defaultAiHub());
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("Carregando…");
  const [legacy, setLegacy] = useState<Record<string, { status?: string }>>({});
  const [prompt, setPrompt] = useState("Responda: conectado");
  const [purpose, setPurpose] = useState("whatsapp");
  const [answer, setAnswer] = useState("");
  const [tab, setTab] = useState("resumo");
  const [modelSearch, setModelSearch] = useState("");

  async function call(body: Record<string, unknown>) {
    const r = await fetch("/api/ai-hub", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error);
    if (j.config) setCfg(j.config);
    return j;
  }

  useEffect(() => {
    fetch("/api/ai-hub")
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setCfg(j.config);
          setLegacy(j.legacyAgents);
          setMsg("");
        } else setMsg(j.error);
      })
      .catch(() => setMsg("Erro ao carregar"));
  }, []);

  const total = cfg.usage.length;
  const errors = cfg.usage.filter((u) => !u.ok).length;
  const tokens = cfg.usage.reduce((s, u) => s + (u.promptTokens || 0) + (u.completionTokens || 0), 0);
  const cost = cfg.usage.reduce((s, u) => s + (u.cost || 0), 0);

  const sortedModels = useMemo(
    () =>
      [...cfg.models]
        .filter((m) => m.enabled)
        .sort((a, b) => scoreFreeModel(b, "padrao") - scoreFreeModel(a, "padrao")),
    [cfg.models],
  );

  const save = async (next: AiHubConfig = cfg) => {
    await call({ action: "save", config: next });
    setMsg("Configuração salva. Só modelos grátis ficam no Hub.");
  };

  return (
    <main className="page">
      <header className="page-head">
        <h1>InVertex AI Hub</h1>
        <p>Só modelos grátis, com fallback por finalidade.</p>
      </header>
      {msg && <p className="alert">{msg}</p>}
      <div className="tabs" role="tablist" aria-label="InVertex AI Hub">
        {[["resumo","Resumo"],["provedores","Provedores"],["roteamento","Roteamento"],["modelos",`Modelos (${cfg.models.length})`],["testar","Testar"],["historico","Histórico"]].map(([id,label])=>(
          <button key={id} type="button" role="tab" aria-selected={tab===id} className={tab===id?"tab active":"tab"} onClick={()=>setTab(id)}>{label}</button>
        ))}
      </div>

      {tab === "resumo" && (<>
      <section className="card">
        <h2>Monitoramento</h2>
        <p>
          Requisições: {total} · Erros: {errors} · Tokens registrados: {tokens || "—"} ·
          Custo informado pelos provedores: {cost ? cost.toFixed(6) : "—"}
        </p>
        <p className="note">Sem dado do provedor, mostra —. Nada é inventado.</p>
      </section>
      <section className="card">
        <h2>Provedores</h2>
        <ul>
          {cfg.providers.map((p)=>{const meta=AI_HUB_PROVIDERS.find((x)=>x.id===p.id);return <li key={p.id}><strong>{meta?.name}</strong> <span className="badge">{p.hasKey?p.status:"não conectado"}</span></li>;})}
        </ul>
        <p className="note">{cfg.models.filter((m)=>m.enabled).length} modelos grátis ativos de {cfg.models.length}. Configure nas abas acima.</p>
      </section>

      </>)}
      {tab === "provedores" && (
      <section className="card">
        <h2>Provedores gratuitos</h2>
        <p className="note">
          Ao importar, só entram modelos de preço zero ou da cota do plano gratuito
          (Groq, Gemini e Cloudflare). Os pagos são descartados na importação.
        </p>
        <div className="form-grid">
          {cfg.providers.map((p) => {
            const meta = AI_HUB_PROVIDERS.find((x) => x.id === p.id);
            return (
              <article className="card" key={p.id}>
                <h3>{meta?.name}</h3>
                <span className="badge">{p.hasKey ? p.status : "não conectado"}</span>
                <details>
                <summary>Configurar provedor</summary>
                {p.id === "cloudflare" ? (
                  <label className="field">
                    Account ID da Cloudflare
                    <input
                      value={p.accountId || ""}
                      autoComplete="off"
                      placeholder="cole o Account ID (Workers AI → Use REST API)"
                      onChange={(e) =>
                        setCfg({
                          ...cfg,
                          providers: cfg.providers.map((x) =>
                            x.id === p.id ? { ...x, accountId: e.target.value.trim() } : x,
                          ),
                        })
                      }
                    />
                    <span className="note">A URL é montada sozinha a partir dele. Salve antes de testar.</span>
                  </label>
                ) : (
                  <label className="field">
                    Base URL
                    <input
                      value={p.baseUrl}
                      onChange={(e) =>
                        setCfg({
                          ...cfg,
                          providers: cfg.providers.map((x) =>
                            x.id === p.id ? { ...x, baseUrl: e.target.value } : x,
                          ),
                        })
                      }
                    />
                  </label>
                )}
                <label className="field">
                  Prioridade
                  <input
                    type="number"
                    value={p.priority}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        providers: cfg.providers.map((x) =>
                          x.id === p.id ? { ...x, priority: Number(e.target.value) } : x,
                        ),
                      })
                    }
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={p.enabled}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        providers: cfg.providers.map((x) =>
                          x.id === p.id ? { ...x, enabled: e.target.checked } : x,
                        ),
                      })
                    }
                  />{" "}
                  Ativo
                </label>
                <label className="field">
                  API Key
                  <input
                    type="password"
                    autoComplete="off"
                    value={keys[p.id] || ""}
                    onChange={(e) => setKeys({ ...keys, [p.id]: e.target.value })}
                    placeholder={p.hasKey ? "já cadastrada — cole para trocar" : "cole a chave"}
                  />
                </label>
                </details>
                <span className="actions">
                  <button
                    className="btn btn-secondary"
                    onClick={async () => {
                      try {
                        await call({ action: "save", config: cfg });
                        if (keys[p.id]) await call({ action: "key", provider: p.id, key: keys[p.id] });
                        setKeys({ ...keys, [p.id]: "" });
                        setMsg("Salvo");
                      } catch (e) {
                        setMsg(e instanceof Error ? e.message : "Erro");
                      }
                    }}
                  >
                    Salvar chave
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={async () => {
                      try {
                        // Salva antes (ex.: Account ID da Cloudflare) para o teste usar o valor da tela.
                        await call({ action: "save", config: cfg });
                        if (keys[p.id]) {
                          await call({ action: "key", provider: p.id, key: keys[p.id] });
                          setKeys({ ...keys, [p.id]: "" });
                        }
                        const j = await call({ action: "import", provider: p.id });
                        setMsg(`Conectado. ${j.imported} modelos grátis importados; pagos ficaram fora.`);
                      } catch (e) {
                        setMsg(e instanceof Error ? e.message : "Erro");
                      }
                    }}
                  >
                    Testar e importar grátis
                  </button>
                </span>
              </article>
            );
          })}
        </div>
      </section>

      )}
      {tab === "roteamento" && (
      <section className="card">
        <h2>Roteamento e fallback por finalidade</h2>
        <p className="note">
          Muse, Claude Code e Codex são opções em todas as finalidades. Conteúdo e código
          já vêm com Claude na frente; WhatsApp e atendimento usam os melhores grátis rápidos.
          Na chamada automática, o fallback tenta os modelos grátis na ordem escolhida.
        </p>
        <div className="form-grid">
          <label className="field">
            Tentativas máximas
            <input
              type="number"
              min={5}
              max={12}
              value={cfg.maxAttempts}
              onChange={(e) => setCfg({ ...cfg, maxAttempts: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            Timeout (ms)
            <input
              type="number"
              value={cfg.timeoutMs}
              onChange={(e) => setCfg({ ...cfg, timeoutMs: Number(e.target.value) })}
            />
          </label>
        </div>
        <span className="actions">
          <button
            className="btn btn-secondary"
            onClick={async () => {
              try {
                await call({ action: "recommend" });
                setMsg("Melhores grátis selecionados por finalidade, com Muse, Claude Code e Codex nas opções.");
              } catch (e) {
                setMsg(e instanceof Error ? e.message : "Erro");
              }
            }}
          >
            Selecionar melhores grátis
          </button>
          <button
            className="btn btn-primary"
            onClick={async () => {
              try {
                await save();
              } catch (e) {
                setMsg(e instanceof Error ? e.message : "Erro");
              }
            }}
          >
            Salvar roteamento
          </button>
        </span>
        <div className="form-grid">
          {AI_HUB_PURPOSES.map(({ id, label }) => (
            <PurposePicker
              key={id}
              label={id === "padrao" ? "Modelo padrão" : `Modelos para ${label}`}
              selected={id === "padrao" ? cfg.defaultModels : cfg.purposeModels[id] || []}
              models={sortedModels}
              onChange={(refs) =>
                id === "padrao"
                  ? setCfg({ ...cfg, defaultModels: refs })
                  : setCfg({ ...cfg, purposeModels: { ...cfg.purposeModels, [id]: refs } })
              }
            />
          ))}
        </div>
      </section>

      )}
      {tab === "modelos" && (
      <section className="card">
        <h2>Modelos grátis ({cfg.models.length})</h2>
        <p className="note">
          Só preço zero ou cota do plano gratuito. Desmarcar tira o modelo do fallback.
        </p>
        <label className="field">Buscar modelo
          <input value={modelSearch} onChange={(e)=>setModelSearch(e.target.value)} placeholder="Nome ou provedor" />
        </label>
        {cfg.models.length ? (
          <ul style={{maxHeight:420,overflowY:"auto"}}>
            {sortedModels.concat(cfg.models.filter((m) => !m.enabled)).filter((m)=>`${m.provider} ${m.name}`.toLowerCase().includes(modelSearch.toLowerCase())).map((m) => (
              <li key={modelRef(m)}>
                <label>
                  <input
                    type="checkbox"
                    checked={m.enabled}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        models: cfg.models.map((x) =>
                          modelRef(x) === modelRef(m) ? { ...x, enabled: e.target.checked } : x,
                        ),
                      })
                    }
                  />{" "}
                  {m.provider} · {m.name}{" "}
                  <span className="badge badge-ok">
                    {m.free === true ? "grátis" : "plano gratuito"}
                  </span>
                  {m.contextLength ? (
                    <span className="note"> · contexto {m.contextLength.toLocaleString("pt-BR")}</span>
                  ) : null}
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="note">Nenhum modelo grátis importado ainda.</p>
        )}
        <span className="actions">
          <button
            className="btn btn-primary"
            onClick={async () => {
              try {
                await save();
              } catch (e) {
                setMsg(e instanceof Error ? e.message : "Erro");
              }
            }}
          >
            Salvar modelos
          </button>
        </span>
      </section>

      )}
      {tab === "testar" && (
      <section className="card">
        <h2>Testar roteamento</h2>
        <div className="form-grid">
          <label className="field">
            Finalidade
            <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
              {AI_HUB_PURPOSES.map((p) => (
                <option key={p.id} value={p.id === "padrao" ? "" : p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Mensagem
            <input value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          </label>
        </div>
        <button
          className="btn btn-primary"
          onClick={async () => {
            try {
              await save();
              const j = await call({ action: "chat", prompt, purpose });
              setAnswer(`${j.provider} · ${j.model}: ${j.text}`);
            } catch (e) {
              setMsg(e instanceof Error ? e.message : "Erro");
            }
          }}
        >
          Enviar com fallback grátis
        </button>
        {answer && <p className="alert alert-ok">{answer}</p>}
      </section>

      )}
      {tab === "historico" && (<>
      <section className="card">
        <h2>Muse, Claude Code e Codex (preservados)</h2>
        <p className="note">
          Conexões existentes não foram alteradas e os três aparecem como opção em cada
          finalidade acima. Registro atual:{" "}
          {Object.keys(legacy).length
            ? Object.entries(legacy)
                .map(([k, v]) => `${k}: ${v.status || ""}`)
                .join(" · ")
            : "sem registro"}
          . Chaves de agente continuam no fluxo atual, em Usuários.
        </p>
      </section>

      <section className="card">
        <h2>Histórico</h2>
        <ul>
          {cfg.usage.slice(0, 30).map((u, i) => (
            <li key={i}>
              {new Date(u.at).toLocaleString("pt-BR")} · {u.provider} · {u.model} ·{" "}
              {u.ok ? "ok" : u.error} · {u.latencyMs}ms
            </li>
          ))}
        </ul>
      </section>
      </>)}
    </main>
  );
}
