# Cotação de câmbio real + fechamento diário

Decisão de Pabllo (26/12/2026): cotação real, **não editável**. A taxa
registrada/editável e os padrões inventados saíram do Dashboard/Financeiro.

## Fonte (gratuita, sem chave)

1. **ExchangeRate-API aberta** — `https://open.er-api.com/v6/latest/BRL`
   (~160 moedas, atualiza 1x/dia por volta de 00h02 UTC = 21h02 Brasília).
   Os termos pedem crédito visível: o seletor de moeda mostra o link
   "Rates By Exchange Rate API" quando a cotação vem dela.
2. **Reserva Frankfurter/BCE** — `https://api.frankfurter.dev/v1/latest?base=BRL&symbols=<código>`
   (~30 moedas principais), usada se a principal falhar ou não tiver a moeda.

## Como funciona

- `GET /api/cotacao?code=USD` (sessão + permissão Dashboard ou Financeiro):
  devolve `{ quote, status }` com `rateBrl` (BRL por 1 unidade), fonte e
  data/hora da cotação. Cache no servidor até a próxima atualização
  anunciada (teto 6h) + cache de fetch do Next; no aparelho, 1h.
- Fonte fora do ar: vale o **último valor conhecido**, rotulado na tela com
  fonte e data/hora ("Fonte fora do ar agora: vale este último valor
  conhecido"). O aparelho também guarda a última cotação real por moeda.
- Moeda sem cotação nas fontes: `quote: null`, tela mostra **Indisponível**
  e não converte. Nunca taxa 1 nem valor inventado.
- Registros continuam em BRL; a troca de moeda converte só a exibição
  (KPIs, gráfico e rankings juntos).

## Fechamento diário (fim da noite) + histórico

- Cron da Vercel em `vercel.json`: `/api/cron/cambio-fechamento`,
  `30 2 * * *` UTC = **23h30 America/Sao_Paulo**, todo dia.
  A Vercel envia `Authorization: Bearer <CRON_SECRET>` sozinha
  (mesmo segredo dos outros crons; sem ele a rota responde 503).
- Grava em `exchange_rate_closings` (migration 044) o fechamento do dia de
  todas as moedas do seletor que a fonte cotou: data (SP), moeda,
  `rate_brl`, fonte, `quoted_at`, `recorded_at`. Rodar de novo no mesmo
  dia atualiza aquele dia (upsert por data+moeda).
- Fonte fora do ar/sem snapshot fresco: **nada é gravado** (502) — o
  histórico nunca ganha valor inventado nem repetido como se fosse do dia.
- Consulta: `GET /api/cotacao?code=USD&historico=7` (até 90) e o bloco
  "Fechamentos diários" no seletor de moeda do Dashboard/Financeiro.
  Leitura por RLS para quem vê Dashboard ou Financeiro; escrita só do
  servidor (service role).

## Ordem de publicação

1. Aplicar a migration `202612260044_cambio_fechamento_diario.sql` no
   Supabase (cópia literal, com backup/exportação antes).
2. Merge + deploy (o cron do `vercel.json` só passa a valer no deploy).
3. Conferir no dia seguinte se o fechamento gravou (seletor de moeda →
   "Fechamentos diários") ou chamar a rota manualmente com o CRON_SECRET.

Se o plano da Vercel limitar a quantidade de crons, alternativa sem mudar
código: um agendador externo (ex.: cron-job.org) chamando
`GET https://invertex-solutions-os.vercel.app/api/cron/cambio-fechamento`
às 23h30 (America/Sao_Paulo) com o header `Authorization: Bearer <CRON_SECRET>`.
