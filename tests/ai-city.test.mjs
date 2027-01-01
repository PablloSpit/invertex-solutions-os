import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { buildCityRevenue, buildCitySetup, buildCityView, CITY_COUNTS, CITY_ROOMS } from "../src/lib/domain/ai-city.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const all = new Set(CITY_COUNTS.map((count) => count.module));

test("número que falhou vira indisponível, nunca zero", () => {
  const view = buildCityView({ tarefasAbertas: 0, tarefasAtrasadas: null }, all, {});
  const [aberta, atrasada] = view.salas[0].numeros;
  assert.equal(aberta.valor, 0);
  assert.equal(atrasada.valor, null);
  assert.deepEqual(view.decidir, []);
});

test("sala sem permissão some e pendência não vaza", () => {
  const view = buildCityView({ cobrancas: 4, chamados: 2 }, new Set(["atendimento"]), {});
  assert.deepEqual(view.salas.map((room) => room.sala), ["Atendimento", "Suporte"]);
  assert.deepEqual(view.decidir, [{ rotulo: "Chamados abertos", valor: 2, href: "/atendimento" }]);
});

test("toda sala tem número, consulta e link para aba que existe", () => {
  const route = read("src/app/api/ai-city/route.ts");
  for (const room of CITY_ROOMS) assert.ok(CITY_COUNTS.some((count) => count.room === room), room);
  for (const count of CITY_COUNTS) {
    assert.ok(NAV_ITEMS.some((item) => item.href === count.href), count.href);
    assert.match(route, new RegExp(`\\b${count.key}: \\(\\) =>`), count.key);
  }
});

test("a cidade só lê: nenhuma escrita na rota e WhatsApp só da própria conta", () => {
  const route = read("src/app/api/ai-city/route.ts");
  assert.doesNotMatch(route, /\.(insert|update|upsert|delete|rpc)\(/);
  assert.doesNotMatch(route, /export (async function|const) (POST|PUT|PATCH|DELETE)/);
  for (const table of ["whatsapp_conversations", "whatsapp_messages"]) {
    const uses = route.split(`"${table}"`).slice(1);
    assert.ok(uses.length > 0);
    for (const use of uses) assert.match(use.slice(0, 160), /owner_profile_id", profile\.id/);
  }
});

test("arquivos da cidade existem e os nomes das salas batem", () => {
  for (const file of ["index.html", "principal.js", "lib/three.module.min.js", "lib/LICENSE-three.txt"]) {
    assert.ok(existsSync(new URL(`../public/cidade-3d/${file}`, import.meta.url)), file);
  }
  const simul = read("public/cidade-3d/simul.js");
  for (const room of CITY_ROOMS) assert.ok(simul.includes(`['${room}', [`), room);
});

test("moldura liberada só para o próprio sistema", () => {
  const config = read("next.config.ts");
  assert.match(config, /cidadeCsp = \[\.\.\.cspBase, "frame-ancestors 'self'"\]/);
  assert.match(config, /source: "\/cidade-3d\/index\.html"/);
});

test("faturamento do dia soma Pablo e Matheus sem converter moeda", () => {
  const r = buildCityRevenue([
    { amount: 100, net_amount: 90, currency: "BRL", seller: "Pablo Victor" },
    { amount: 50, net_amount: null, currency: "BRL", seller: "Matheus" },
    { amount: 20, net_amount: 20, currency: "USD", seller: "Pabllo" },
  ]);
  assert.deepEqual(r.moedas.BRL, { empresa: 140, pablo: 90, matheus: 50, semVendedor: 0 });
  assert.equal(r.moedas.USD.empresa, 20);
});
test("primeira abertura lista o que falta configurar", () => {
  assert.deepEqual(buildCitySetup({ whatsapp: false, ia: true, agentes: false }).faltas.map((f) => f.chave), ["whatsapp", "agentes"]);
  assert.equal(buildCitySetup({ whatsapp: true, ia: true, agentes: true }).completa, true);
});

test("City cobre todas as funções do sistema e agentes Makers", async () => {
  const { NAV_ITEMS } = await import("../src/lib/navigation.ts");
  const simul = readFileSync("public/cidade-3d/simul.js", "utf8");
  for (const item of NAV_ITEMS) {
    assert.ok(simul.includes(`'${item.label}'`), `falta na City: ${item.label}`);
  }
  for (const cargo of ["Produtor de Vídeo", "Designer de Carrossel",
    "Calendário e Publicação", "Captador Social"]) {
    assert.ok(simul.includes(cargo), `falta agente: ${cargo}`);
  }
  assert.match(simul, /\['Produtor de Vídeo', 'claude'\]/);
  assert.match(simul, /\['Designer de Carrossel', 'codex'\]/);
  assert.match(simul, /\['Calendário e Publicação', 'muse'\]/);
});

test("City tem equipe de 3 a 5 por função e ficha completa", () => {
  const simul = readFileSync("public/cidade-3d/simul.js", "utf8");
  const telas = readFileSync("public/cidade-3d/telas.js", "utf8");
  const equipes = [...simul.matchAll(/^  \['([^']+)', '([^']+)', \[(.*)\]\],$/gm)];
  assert.ok(equipes.length >= 14, `equipes: ${equipes.length}`);
  for (const [, nome, , cargos] of equipes) {
    const n = (cargos.match(/\['/g) || []).length;
    assert.ok(n >= 3 && n <= 5, `${nome} tem ${n}`);
  }
  for (const funcao of ["Marketing", "Vendas", "WhatsApp", "Manutenção", "Orçamentos", "Roteirista", "Vídeos", "Edição", "Carrossel"])
    assert.ok(simul.includes(funcao), `falta equipe/função: ${funcao}`);
  for (const campo of ["Nome", "Idade", "Função", "Equipe", "Forma de trabalho", "Características", "divertido", "espontâneo", "profissional"])
    assert.ok(telas.includes(campo) || simul.includes(campo), `ficha sem: ${campo}`);
});

test("ficha tem foto, IA responsável, traços sem sobrepor e gesto natural", () => {
  const telas = readFileSync("public/cidade-3d/telas.js", "utf8");
  const css = readFileSync("public/cidade-3d/estilo.css", "utf8");
  const principal = readFileSync("public/cidade-3d/principal.js", "utf8");
  assert.ok(telas.includes("IA que cuida") && telas.includes("Qual IA cuida dele"));
  assert.ok(telas.includes("cabecalhoFicha") && telas.includes("Foto do funcionário"));
  assert.ok(!telas.includes('<fieldset class="cores"><legend>Características'));
  assert.match(css, /\.tracos \.ck\{[^}]*width:auto/);
  assert.match(principal, /zoomSpeed: 1.15, rotateSpeed: \.85/);
  assert.ok(principal.includes("ONE: THREE.TOUCH.ROTATE")); // arrastar gira o escritório
});

test("som ambiente suave, sem pulso repetitivo irritante", () => {
  const som = readFileSync("public/cidade-3d/som.js", "utf8");
  assert.ok(!som.includes("'square'"));
  assert.match(som, /vol \* \.55/);
  assert.match(som, /t \+ 2\.5 \+ Math\.random\(\) \* 7/);
  assert.match(som, /sampleRate \* 14/);
});

test("escritório ampliado, sala por equipe, principal do dono e parede da frente some", () => {
  const predios = readFileSync("public/cidade-3d/predios.js", "utf8");
  const principal = readFileSync("public/cidade-3d/principal.js", "utf8");
  assert.match(predios, /ESC = 1;/);
  for (const eq of ["Automação e IA", "Vídeos e Edição", "Carrossel e Sites", "Marketing e Publicação", "CEO", "img/wordmark.png"])
    assert.ok(predios.includes(eq), `falta placa: ${eq}`);
  assert.match(principal, /perto = lim\(\(72 - d\) \/ 42/);
  assert.ok(principal.includes("malhasFrente"));
});

test("configuração inicial não trava a abertura (método dono sem sombreamento)", () => {
  const telas = readFileSync("public/cidade-3d/telas.js", "utf8");
  // this.dono = 'Pablo' no construtor sombreava o método dono() e a cidade
  // morria em 90% ao abrir a configuração inicial (31/12/2026).
  assert.doesNotMatch(telas, /this\.dono\s*=/);
  assert.match(telas, /dono\(\) \{ return this\.x\.sim\.func\.find/);
  assert.ok(telas.includes("this.abrir('configdono'); } catch"));
});

test("foto circular com rosto gerado, permissões sem ponte, salas grandes, trabalhando", () => {
  const telas = readFileSync("public/cidade-3d/telas.js", "utf8");
  const css = readFileSync("public/cidade-3d/estilo.css", "utf8");
  const predios = readFileSync("public/cidade-3d/predios.js", "utf8");
  const principal = readFileSync("public/cidade-3d/principal.js", "utf8");
  assert.ok(telas.includes("img/funcionarios/${slug(f.dono)}-${slug(f.nome)}.svg"));
  assert.match(css, /\.lista span:not\(\.av,\.st,\.foto\)/);
  assert.match(css, /\.foto\{[^}]*flex:0 0 48px!important[^}]*width:48px;height:48px/);
  assert.ok(!telas.includes("Atravessar a ponte"));
  for (const p of ["Circular pelas outras salas", "Usar a sala de reunião", "Receber clientes"])
    assert.ok(telas.includes(p), `permissão faltando: ${p}`);
  assert.ok(!telas.includes("prédio ${") && !telas.includes("º andar, prédio"));
  assert.ok(predios.includes("x0: -42, x1: -26.25, z0: -26.25, z1: -13.125") && predios.includes("W = 84, D = 52.5"));
  assert.ok(principal.includes("'trabalhando...'"));
});

test("pausa e jogos: sinuca, pebolim, bebedouro, banheiro, limpeza e permissões", () => {
  const predios = readFileSync("public/cidade-3d/predios.js", "utf8");
  const telas = readFileSync("public/cidade-3d/telas.js", "utf8");
  const simul = readFileSync("public/cidade-3d/simul.js", "utf8");
  for (const q of ["sinuca", "pebolim", "bebedouro", "Banheiro", "Limpeza", "'jogo'"])
    assert.ok(predios.includes(q), `falta na cidade: ${q}`);
  for (const q of ["perm_jogos", "perm_bebedouro", "perm_banheiro", "perm_limpeza"])
    assert.ok(telas.includes(q) && simul.includes(q), `permissão sem ligar: ${q}`);
  assert.ok(simul.includes("podePausa"));
});

test("sem caminhar: sem botão, sem joystick e sem controle do personagem", () => {
  const telas = readFileSync("public/cidade-3d/telas.js", "utf8");
  const principal = readFileSync("public/cidade-3d/principal.js", "utf8");
  const index = readFileSync("public/cidade-3d/index.html", "utf8");
  const css = readFileSync("public/cidade-3d/estilo.css", "utf8");
  for (const q of ["Caminhar", "data-painel=\"andar\"", "passeio"])
    assert.ok(!telas.includes(q), `telas ainda tem: ${q}`);
  for (const q of ["manche", "passoPasseio", "est.andando", "KeyW"])
    assert.ok(!principal.includes(q), `principal ainda tem: ${q}`);
  assert.ok(!index.includes('id="manche"') && !index.includes('id="passeio"'));
  assert.ok(!css.includes("#manche") && !css.includes("#passeio"));
  // câmera livre continua: girar/zoom e clicar na sala aproxima
  assert.ok(principal.includes("verSala(dep)"));
});

test("planta da referência: topo só logo e botão, telão do dia e menu no canto", () => {
  const index = readFileSync("public/cidade-3d/index.html", "utf8");
  const css = readFileSync("public/cidade-3d/estilo.css", "utf8");
  const predios = readFileSync("public/cidade-3d/predios.js", "utf8");
  const route = readFileSync("src/app/api/ai-city/route.ts", "utf8");
  for (const q of ['id="menu-canto"', 'id="barra" aria-label="Cidade" hidden', 'class="marca"'])
    assert.ok(index.includes(q), `falta no topo/menu: ${q}`);
  assert.ok(css.includes("#kpis{display:flex!important}") && css.includes(".marca,.selo,.agora{display:none!important}") && !css.includes("backdrop-filter") && !css.includes("-webkit-"));
  for (const q of ["Faturamento do Dia · Real (BRL)", "Faturamento do Dia · Dólar (USD)", "branca(t.textoImg)"])
    assert.ok(predios.includes(q), `falta no telão: ${q}`);
  // salas na ordem da referência
  assert.ok(predios.indexOf("zona: 'coordenacao'") < predios.indexOf("zona: 'suporte'"));
  assert.ok(predios.includes("nome: 'Sala do CEO'"));
  for (const q of ["resumoDia", "resumoMes", "buildCityPerformance"])
    assert.ok(route.includes(q), `API sem resumo real: ${q}`);
  // correção 31/12: KPI sem blur do shell por cima, sem card Área, menu em linha no horizontal
  const globals = readFileSync("src/app/globals.css", "utf8");
  const principal = readFileSync("public/cidade-3d/principal.js", "utf8");
  assert.ok(globals.includes(".shell:has(.ai-city) .topbar") && globals.includes("backdrop-filter:none"));
  assert.ok(css.includes("#andar{display:none!important}"));
  assert.ok(css.includes("@media(max-height:460px){#barra{display:flex;flex-direction:row"));
  assert.ok(principal.includes("orientationchange") && principal.includes("new THREE.Vector3(CX[meu], 58 * k"));
  assert.ok(predios.includes("h = 3.3") && predios.includes("HP = 4.8")); // paredes brancas sólidas altas
});

test("prints 11:46: barra cabe, menu com respiro, sem soltos, escritório maior", () => {
  const css = readFileSync("public/cidade-3d/estilo.css", "utf8");
  const telas = readFileSync("public/cidade-3d/telas.js", "utf8");
  const principal = readFileSync("public/cidade-3d/principal.js", "utf8");
  assert.ok(css.includes("#kpis{display:flex!important}"));
  assert.ok(css.includes(".marca,.selo,.agora{display:none!important}"));
  assert.ok(css.includes("#barra button{font-size:9.5px}"));
  assert.ok(telas.includes("a.innerHTML = ''"));
  assert.ok(principal.includes("a >= 1.4 ? .82"));
});

test("planta vista de cima igual à referência: colunas, centro e fileira inferior", () => {
  const predios = readFileSync("public/cidade-3d/predios.js", "utf8");
  for (const q of ["nome: 'Sala de Jogos'", "nome: 'Sala de Atendimento'", "nome: 'Sala Jurídico'", "sinuca(o, lit, sala.cx"])
    assert.ok(predios.includes(q), `planta sem ${q}`);
  assert.ok(predios.indexOf("zona: 'coordenacao'") < predios.indexOf("zona: 'suporte'"));
  assert.ok(predios.indexOf("nome: 'Sala de Design'") < predios.indexOf("nome: 'Sala de Suporte'"));
});

test("organização: painel centro, banheiros, reunião, CEO, portas e quarteirão", () => {
  const predios = readFileSync("public/cidade-3d/predios.js", "utf8");
  for (const q of ["Painel do dia", "Banheiros", "Sala de Reuniões", "CEO ${dono}", "quarteirão inteiro"])
    assert.ok(predios.includes(q), `falta: ${q}`);
  assert.ok((predios.match(/'banheiro'/g) ?? []).length >= 1);
});

test("reconstrução do zero: 15 salas, logo no telão, parede sólida sem vidro, sem blur", () => {
  const predios = readFileSync("public/cidade-3d/predios.js", "utf8");
  const cidade = readFileSync("public/cidade-3d/cidade.js", "utf8");
  const css = readFileSync("public/cidade-3d/estilo.css", "utf8");
  const globals = readFileSync("src/app/globals.css", "utf8");
  assert.ok(predios.includes("drawImage(branca(t.logoImg)") && predios.includes("branca(t.logoImg)") && predios.includes("branca(t.textoImg)") && predios.includes("img/icon.png") && predios.includes("img/wordmark.png")); // logo no painel do fundo
  assert.ok(predios.includes("perímetro: parede branca alta sólida") && !predios.includes("mats.vidro") && !predios.includes("MeshLambertMaterial({ color: '#cfe0ee'"));
  assert.ok(predios.includes("verga da porta") && predios.includes("Banheiros (M/F)") && predios.includes("(4 x 5 m)"));
  for (const sala of ["Sala de Jogos", "Sala de TI", "Sala Financeira", "Sala de Marketing", "Sala do CEO", "Sala de Projetos", "Sala de Design", "Sala de Suporte", "Sala de Reuniões", "Sala de Inovação", "Sala de Atendimento", "Sala de Vendas", "Sala de Operações", "Sala de Estratégia", "Sala Jurídico"])
    assert.ok(predios.includes(`nome: '${sala}'`), `planta sem ${sala}`);
  assert.ok(predios.includes("Faturamento do Dia · Real (BRL)") && predios.includes("Faturamento do Dia · Dólar (USD)"));
  assert.ok(cidade.includes("if (q.i === 1) continue;"));
  assert.ok(!css.includes("backdrop-filter"));
  assert.ok(globals.includes(".shell:has(.ai-city) .topbar-logo{background:transparent!important"));
});

test("prints 13:42: painel abre, topo com KPIs do mês, telão só do dia, sem pontinhos", () => {
  const css = readFileSync("public/cidade-3d/estilo.css", "utf8");
  const predios = readFileSync("public/cidade-3d/predios.js", "utf8");
  const telas = readFileSync("public/cidade-3d/telas.js", "utf8");
  const globals = readFileSync("src/app/globals.css", "utf8");
  const page = readFileSync("src/app/(app)/ai-city/page.tsx", "utf8");
  // painel fixo de verdade (propriedade corrompida derrubava Equipe/Área)
  assert.ok(css.includes("#painel{position:fixed") && !css.includes("-webkit-"));
  assert.ok(css.includes("#painel{left:10px;right:10px;top:74px")); // card padrão no celular
  // topo: sem escrita cortada, KPIs do mês visíveis e ligados aos dados reais
  assert.ok(css.includes(".marca,.selo,.agora{display:none!important}"));
  assert.ok(css.includes("#kpis{display:flex!important}"));
  assert.ok(telas.includes("dados.resumoMes") && telas.includes("set('fat'") && telas.includes("set('cli'") && telas.includes("set('perf'"));
  assert.ok(globals.includes(".shell:has(.ai-city) .topbar-logo{background:transparent!important"));
  // telão do fundo: só logo no canto + faturamento do dia BRL/USD grande
  assert.ok(!predios.includes("Clientes Ativos") && !predios.includes("'Performance'"));
  assert.ok(predios.includes("c.font = '800 104px"));
  // sem anel de pontinhos na recepção/lounge; recepção com wordmark claro
  assert.ok(!predios.includes("anelLuz(o, lit, 0, -6.2") && !predios.includes("anelLuz(o, lit, 0, 3.4"));
  assert.ok(predios.includes("branca(t.textoImg)"));
  // entrada com placa branca e logo
  assert.ok(predios.includes("foF.cx(0, 3.55, HZ + .38, 11.4, 1.85, .1, '#ffffff')")); // placa grande da entrada
  assert.ok(page.includes("city20"));
  // barra: todos os botões têm tela própria
  for (const q of ["v_inicio", "v_predios", "v_equipe", "v_tarefas", "v_tempo", "v_ajustes", "v_ficha"])
    assert.ok(telas.includes(q), `botão sem tela: ${q}`);
});

test("print 16:06: topo flutuante, logo grande na entrada, pendências reais", () => {
  const css = readFileSync("public/cidade-3d/estilo.css", "utf8");
  const predios = readFileSync("public/cidade-3d/predios.js", "utf8");
  const telas = readFileSync("public/cidade-3d/telas.js", "utf8");
  const globals = readFileSync("src/app/globals.css", "utf8");
  // menu e logo flutuantes: sem caixa/fundo/blur/sombra
  assert.ok(globals.includes(".shell:has(.ai-city) .topbar .menu-button{background:#fff!important")); // só o botão quadradinho branco
  assert.ok(globals.includes(".shell:has(.ai-city) .topbar-logo{background:transparent!important;border:0!important"));
  assert.ok(!globals.includes(".shell:has(.ai-city) .topbar-logo{background:#fff"));
  // KPIs ao lado, sem cobrir logo/valor
  assert.ok(css.includes("#topo{left:116px;right:6px;top:6px}"));
  // entrada: placa branca grande com símbolo + wordmark oficiais
  assert.ok(predios.includes("11.4, 1.85") && predios.includes("PlaneGeometry(1.55, 1.55)") && predios.includes("PlaneGeometry(7.6,"));
  // pendências: badge e lista da mesma fonte real; relê ao abrir; vazio honesto
  assert.ok(telas.includes("(dados.decidir ?? []).reduce("));
  assert.ok(telas.includes("if (REAL && d.painel === 'tarefas') x.lerSistema()"));
  assert.ok(telas.includes("Nada esperando você agora."));
  assert.ok(telas.includes("const pend = dados.decidir ?? [];"));
});

test("print 16:22: nenhum véu/blur/gradiente atrás de menu e logo no topo", () => {
  const globals = readFileSync("src/app/globals.css", "utf8");
  const ceu = readFileSync("public/cidade-3d/ceu.js", "utf8");
  const css = readFileSync("public/cidade-3d/estilo.css", "utf8");
  // topbar do shell não pinta nada atrás de menu/logo na City
  assert.ok(globals.includes(".shell:has(.ai-city) .topbar{background:transparent!important;background-image:none!important;border:0!important;box-shadow:none!important;backdrop-filter:none!important"));
  assert.ok(globals.includes("html:has(.ai-city) body,.shell:has(.ai-city),.shell:has(.ai-city) .shell-main,.shell:has(.ai-city) .content{background:none!important;background-image:none!important}"));
  assert.ok(globals.includes(".shell:has(.ai-city) .sidebar-overlay{display:none!important"));
  // só o botão do menu é branco; a logo flutua sem fundo
  assert.ok(globals.includes(".shell:has(.ai-city) .topbar .menu-button{background:#fff!important"));
  assert.ok(globals.includes(".shell:has(.ai-city) .topbar-logo,.shell:has(.ai-city) .topbar-logo *{background:transparent!important"));
  // cena sem blur de CSS e sem véu de neblina no tempo limpo
  assert.ok(!css.includes("backdrop-filter") && !css.includes("blur("));
  assert.ok(ceu.includes("mix(12, 300, v.nev * v.nev)") && ceu.includes("mix(110, 980, v.nev)"));
});

test("desktop 01/01: CSS da City balanceado, sem ícones gigantes nem caixas soltas", () => {
  const css = readFileSync("public/cidade-3d/estilo.css", "utf8");
  const globals = readFileSync("src/app/globals.css", "utf8");
  // causa raiz: @media(max-width:760px) sem fechar engolia tudo depois
  // dele; no desktop (>760px) marca/selo/clima voltavam, o SVG dos KPIs
  // ficava gigante e a barra inferior sumia. Chaves têm que balancear.
  let depth = 0;
  for (const c of css) { if (c === "{") depth++; else if (c === "}") depth--; assert.ok(depth >= 0); }
  assert.equal(depth, 0);
  // regras que valem no desktop também: sem marca/selo/clima soltos,
  // KPI com ícone em tamanho normal e barra inferior em linha
  assert.ok(css.includes(".marca,.selo,.agora{display:none!important}"));
  assert.ok(css.includes("#kpis svg{width:20px!important;height:20px!important}"));
  assert.ok(css.includes("#barra{left:62px;right:6px;bottom:8px"));
  // bolinha do WhatsApp fora da cena da City, normal nas outras abas
  assert.ok(globals.includes(".shell:has(.ai-city) .wa-fab,.shell:has(.ai-city) .wa-float{display:none!important}"));
});
