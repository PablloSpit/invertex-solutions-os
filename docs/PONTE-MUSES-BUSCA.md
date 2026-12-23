# Ponte das Muses — busca, anti-repetição e recusas

Regras obrigatórias para qualquer Muse que execute buscas (a de Pabllo e a
de Matheus, cada uma na fila do seu dono). Valem para as 5 fontes
(Google Maps, Instagram, Threads, Facebook, Google), até 30 por fonte.

## Chave de agente por pessoa

Cada pessoa tem a própria chave, gerada na tela **Usuários** (só ADM
Master gera/revoga, para si ou para a outra pessoa). A chave aparece
**uma única vez**; no banco fica só o hash SHA-256 (`agent_keys`,
migration `202612160006`). Formato: `invx_` + 43 caracteres. Revogar
corta o acesso na hora. A chave só enxerga e executa tarefas pedidas
pelo dono dela (`requested_by`): a Muse do Matheus nunca pega busca do
Pabllo, e vice-versa. Tarefa de outra pessoa responde 404.

Autenticação em todos os endpoints: `Authorization: Bearer <chave>`.
Sem chave válida: 401. Dono inativo: 403. Servidor sem
`SUPABASE_SERVICE_ROLE_KEY`: 503 (ponte não configurada, nada é fingido).

## Contrato da ponte

Base: URL do sistema (ex.: `https://invertex-solutions-os.vercel.app`).

1. **Pegar a fila** — `GET /api/agent/tasks`
   → `{ ok, owner, tasks: [{ id, batchId, source, niche, country, state,
   city, quantity, filters, status, createdAt }] }` — só `queued` do dono.
2. **Assumir** — `POST /api/agent/tasks/:id/claim`
   → `{ ok, task }`. Trava atômica; já assumida/fora da fila: 409.
3. **Conferir repetidos** — `POST /api/agent/check-leads` (ver abaixo).
4. **Devolver leads** — `POST /api/agent/tasks/:id/leads`
   Body `{ leads: [{ companyName, niche, city, state, country, address,
   phone, email, website, instagramUrl, otherLinks, lastActivityAt,
   score, pain, notes, externalLeadId }] }`, no máximo a quantidade da
   tarefa. Entram `aguardando_aprovacao` no lote, com
   `prospected_by` = dono da chave. Repetido (já existe, qualquer
   status) e inválido (sem empresa/contato, atividade >7 dias ou
   Facebook >48h) são descartados e reportados:
   `{ ok, inserted, leadIds, duplicatesDiscarded, invalidDiscarded }`.
   Nada entra aprovado nem vai à planilha antes da aprovação manual.
5. **Concluir** — `POST /api/agent/tasks/:id/complete`
   Body opcional `{ resultCount }`; sem ele, conta os leads devolvidos
   da fonte no lote. Menos que o pedido = `partial`. Lote sem fonte
   ativa passa a `aguardando_aprovacao` para o dono aprovar.
6. **Falhar** — `POST /api/agent/tasks/:id/fail` com `{ error: "..." }`;
   o motivo aparece na tela Buscar do dono.

Devolver/concluir/falhar exige tarefa do dono assumida por esta chave
(claim antes); senão, 409.

## Anti-repetição: quem já existe nunca volta

Lead que já existe no sistema **nunca** volta em busca nova — mesma cidade,
mesmo nicho, uma semana depois, tanto faz. Vale para qualquer status:
frio, enviado, respondeu, interessado, fechado, sem interesse, **bloqueado,
nunca abordar e arquivado**. Quem já foi prospectado, chamado, recusou ou
foi descartado não reaparece, para ninguém chamar os mesmos leads sempre.

A comparação é por chaves de identidade normalizadas; bater qualquer uma
significa "já existe":

- telefone (só DDD + número, sem +55);
- e-mail (minúsculas);
- Instagram (handle, com ou sem URL/@);
- domínio do site (sem www; domínios compartilhados como instagram.com,
  facebook.com e linktr.ee não contam);
- empresa + cidade (sem acento/pontuação/sufixo jurídico);
- `external_lead_id`.

### Obrigação da Muse antes de devolver leads

1. Montar a lista de candidatos da busca.
2. Consultar `POST /api/agent/check-leads` (autenticado pela chave de
   agente do dono da fila, ou pela sessão dele) com os candidatos —
   máximo 200 por consulta:

   ```json
   { "candidates": [
     { "companyName": "...", "city": "...", "phone": "...", "email": "...",
       "instagramUrl": "...", "website": "...", "externalLeadId": "..." }
   ] }
   ```

   Resposta por candidato: `duplicate`, `matchedKeyTypes` (telefone,
   e-mail, Instagram, domínio, empresa+cidade ou ID — sem expor dados do
   lead existente) e `existingBlocked`.
3. **Descartar todo candidato com `duplicate: true`** e buscar outros até
   completar a quantidade pedida, se houver. Repetido nunca é devolvido
   para o lote aguardando aprovação.
4. Repetido dentro da própria lista também é descartado (a consulta marca).

Defesa em profundidade: mesmo se um repetido escapar, a aprovação do lote
barra de novo — a camada de dados arquiva duplicados antes e a função
`approve_batch` no banco repete a checagem, arquivando como
`duplicate_discarded`. Nada repetido entra no CRM nem na planilha.

As tarefas de busca já nascem com `anti_repeticao`,
`excluir_ja_existentes` e `consultar_chaves_antes_de_devolver` nos filtros.

## Estratégia das fontes sociais (`filters.estrategia_busca`)

Toda tarefa manual e programada de **Instagram, Threads, Facebook e
Google** nasce com `filters.estrategia_busca` (Google Maps não). Motivo:
nicho com pouca presença social ativa no Vale (ex.: assistência técnica)
voltava só do Maps porque a busca social usava termo único e ficava presa
à cidade prioritária. A Muse executa a estratégia inteira:

- **Sinônimos do nicho** (`termos_busca`): assistência técnica também é
  conserto de celular, troca de tela, manutenção de celular/notebook etc.
  Combinar cada termo com cada cidade antes de concluir que não há lead.
- **Todas as cidades da região** (`abrangencia.cidades`): começar pela
  `cidade_prioritaria`, mas varrer a região inteira (Vale = 39 cidades),
  registrando a cidade real de cada lead.
- **Contato válido inclui direct/perfil da rede**: sem telefone/e-mail,
  entra com `otherLinks.perfil_url`/`direct_url` (e `instagramUrl` no
  Instagram/Threads do mesmo usuário). O servidor aceita esse contato na
  devolução e na aprovação (migration `202612210026`).
- **Cidade comprovada** por bio, endereço, DDD do telefone ou localização
  do post (`otherLinks.cidade_evidencia`); sem evidência, descarta. DDD
  sozinho comprova a região, não inventa cidade específica.
- **Atividade pelo post/reel mais recente** em `lastActivityAt`, sem
  afrouxar: **≤7 dias**; **Facebook ≤48h** e só post do próprio dono.
- **Exclusões de Pabllo**: quem tem site, link de agendamento ou
  `wa.me` na bio (inclusive atrás de agregador) é excluído.
- **Reposição sem duplicar**: descartado (duplicado, já existente,
  exclusão, inativo, sem contato, cidade não comprovada) não conta —
  continuar varrendo termos × cidades até completar a quantidade, com
  `check-leads` antes de devolver. Parcial só se esgotar a varredura.

## Recusas: "cliente não quis"

- Marcar **Não quis** conta recusa (`refusal_count`, visível na tela como
  "Não quis (x/3)").
- **1ª e 2ª recusa:** status sem interesse, reativação em **60 dias**.
  Vencido o prazo, o lead pode ser reativado (volta frio e puxável; as
  recusas e o histórico permanecem).
- **3ª recusa:** status **bloqueado permanente**. Some do Puxar leads para
  Pabllo e Matheus, não pode ser assumido nem chamado e **nunca mais
  aparece em busca** — a anti-repetição barra o retorno porque ele continua
  existindo no sistema (aba Leads Bloqueados na planilha).
- "Nunca abordar" continua sendo o bloqueio imediato, sem contar recusas.

## Puxar leads × Buscar

Puxar leads não chamados é separado do Buscar: não cria busca nova e não
interfere no limite de 30 por fonte. Bloqueado (inclusive 3 recusas) nunca
é puxável. A reserva de quem puxou dura até a meia-noite do dia
(America/Sao_Paulo); virou o dia sem chamar, volta para a piscina.

## NFC Buscar (plaquinha de avaliação)

Tarefa com `filters.nfc_placa = true` é da aba **NFC Buscar**: somente
Google Maps (`source = google_maps`), Brasil inteiro, máximo 30 leads,
mirando comércio com **poucas avaliações** (`filters.max_avaliacoes`).
Respeitar também `filters.bairro`, `nota_minima`/`nota_maxima`, `site`
(`qualquer|sem_site|com_site`) e `somente_com_whatsapp` (telefone/WhatsApp
visível obrigatório, para fechar pelo WhatsApp). Na devolução, registrar
`otherLinks.avaliacoes` (quantidade) e `otherLinks.nota`; o servidor recusa
lead acima do teto, sem avaliações registradas ou sem telefone quando o
filtro pede, e marca o lead com origem NFC (`other_links.origem_nfc`).
Anti-repetição, aprovação manual e envio manual valem igual.

Na devolução, registrar quando o dado existir de verdade (a mensagem
pré-pronta usa só dado real, nunca inventado): `otherLinks.avaliacoes` e
`otherLinks.nota` (Google Maps), `otherLinks.seguidores` e
`otherLinks.link_na_bio` (true/false) nas fontes sociais.

**Decisor identificado**: quando o nome de quem decide (dono/responsável)
aparecer de verdade no perfil, site ou conversa, registrar
as chaves exatas `decisor_nome`, `decisor_cargo` e `decisor_fonte`
dentro de `otherLinks`. Sem nome real registrado, não registrar nada:
a ficha mostra "decisor não identificado" e manda perguntar quem decide.
Nunca inventar nome.

**Criar lista** (`filters.criar_lista = true`): nicho + cidade de qualquer
lugar do Brasil (`filters.cidade`/`filters.uf`), filtros de qualidade em
`filters.qualidade`, nota mínima da ficha em `filters.nota_minima` (20) e
`filters.ordenar_por = "nota_desc"`. Devolver só lead com nota >= mínimo,
da maior nota para a menor, repondo quem ficar abaixo; lote volta
aguardando aprovação manual, como toda busca.

**Dossiê para criação do site** (fechou contrato, o Studio monta o dossiê
automático do contrato + origem): registrar também, só quando existir de
verdade no perfil — Google Maps: `otherLinks.google_maps_url`,
`otherLinks.horario`, `otherLinks.fotos` (quantidade) e `problemas`;
Instagram/Threads/Facebook: `otherLinks.bio`, `otherLinks.logo_url`,
`otherLinks.cores` (lista das cores predominantes do perfil/logo) e
`otherLinks.imagens` (URLs públicas de imagens do perfil). Sem dado real,
não registrar — o Studio lista como pendência para coletar com o cliente.

## Otimização Buscar (perfil do Google mal cuidado)

Tarefa com `filters.otimizacao_google = true` é da aba **Otimização
Buscar**: somente Google Maps, Brasil inteiro, máximo 30 leads, mirando
perfil mal cuidado — fotos desatualizadas/feias, sem foto ou poucas fotos
(`filters.fotos` = `qualquer|sem_foto|poucas_fotos`, `filters.max_fotos`),
informações erradas/incompletas (`somente_perfil_incompleto`), fotos
desatualizadas (`somente_fotos_desatualizadas`) e poucas avaliações
(`max_avaliacoes`, pode ser nulo = sem limite). Valem bairro, nota, site e
`somente_com_whatsapp` iguais ao NFC Buscar. Na devolução, registrar
`otherLinks.avaliacoes`, `nota`, `fotos` (quantidade), `perfil_incompleto`
(bool), `fotos_desatualizadas` (bool) e `problemas` (lista curta do que
está errado: ex. "horário errado", "sem descrição", "categoria errada").
O servidor recusa lead fora do filtro e marca origem Otimização
(`other_links.origem_otimizacao`). A mensagem pré-pronta oferece
otimização do perfil (fotos, informações, SEO local) e pode mencionar a
plaquinha NFC como complemento. Anti-repetição, aprovação manual e envio
manual valem igual.

## Low Ticket Espião (Biblioteca de Anúncios da Meta)

Tarefa `source=meta_ads_library` (lote `origin=low_ticket_espiao`, filtros
`low_ticket_espiao: true`): espionar a Biblioteca de Anúncios da Meta
(URL nos filtros), várias buscas curtas combinando as palavras dos filtros.
Entra produto digital low ticket com anúncio ativo há 15+ dias; sai físico,
serviço, clínica, mentoria, curso acima de R$ 197 e anúncio com menos de
15 dias. Preço conferido na página/checkout, nunca o do anúncio; sem preço
visível, `price: null`. Nunca inventar número.

Devolução: `POST /api/agent/tasks/:id/offers` com `{ offers: [...] }`
(campos nos filtros da tarefa, incl. `daysActive`, `activeAds`,
`sameCreativeCount`, `sameOfferAdvertisers`, `pageUrl`, `libraryUrl`,
prints e até 3 `ideas` por oferta — trocar público/ângulo/formato, preço
R$ 19,90–47). O servidor recalcula a nota 0–10, recusa fora da régua e
deduplica por link da página ou anunciante+nome, gravando histórico.

## Próximo Lead (presencial por localização)

Tarefa `source=google_maps` (lote `origin=proximo_lead`, filtros
`proximo_lead: true`, `latitude`/`longitude` da localização atual e
`raio_km` de 1 a 14): buscar o nicho no Google Maps só dentro do raio.
Devolver cada estabelecimento com coordenadas em `otherLinks.lat` e
`otherLinks.lng` (obrigatórias — o servidor recusa sem coordenadas ou
fora do raio), endereço, e o snapshot do Perfil Google quando existir de
verdade: `otherLinks.avaliacoes`, `nota`, `fotos`, `perfil_incompleto`,
`fotos_desatualizadas`, `problemas`. A tela monta a rota ordenada e o
script de abordagem: foco plaquinha NFC de avaliação; perfil precário,
NFC + Otimização Google. Anti-repetição e aprovação manual valem igual.
