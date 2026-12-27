# Studio — geração de sites em massa

Decisões de Pabllo em 24/12/2026. Implementado dentro da aba **Studio**
existente, sem aba nova e sem mudar a paleta InVertex
(#0A1628, #0057FF, #5B6B82, branco). Nome exibido: só InVertex Solutions.

## Como funciona

1. **Dois modos**: demonstrativo (prospecção, comércio sem site) e final
   (cliente fechado: cliente cadastrado ou lead fechado).
2. **Origem dos comércios, dos dois jeitos**:
   - seleção do lote aprovado/Frios (leads aprovados sem site, com contato);
   - busca nova nicho+cidade dentro do Studio (até 10, só sem site).
     Os leads voltam **aguardando aprovação manual**, como toda busca;
     depois de aprovados, aparecem como candidatos no Studio.
     Anti-repetição e regras de lead vigentes intactas.
3. **Até 10 por vez**, sem repetir comércio e sem duplicar geração ativa.
4. **Fila por executor** (decisão de Pabllo em 26/12/2026): cada
   comércio vira uma tarefa `site_generation` na ponte de agentes,
   pedida pelo dono (`requested_by`). **Site demonstrativo quem cria é
   a Muse**, modelando o pensamento das skills do kit (sem fingir que
   ativou skill instalada). **Site final de cliente quem executa é o
   Claude Code**, com as 43 skills do kit instaladas por Pabllo. A
   tarefa carrega `executor`, especificações, plano de skills e o
   **comando oficial deste site**; só a chave daquele provedor
   enxerga/assume/devolve (listagem filtra, claim e devolução
   respondem 403 em português para provedor errado). A chave de cada
   pessoa só vê a própria fila:
   `GET /api/agent/tasks?type=site_generation` (o padrão sem `type`
   continua sendo só busca, para os vigias atuais não mudarem).
   Claim marca a geração como "Gerando"; a entrega volta em
   `POST /api/agent/tasks/:id/site` com HTML autocontido — no Claude
   Code, pelo MCP `submit_site`, que chama essa rota.
5. **Comando oficial por site final**: montado das especificações do
   cliente (campos da tela da geração mesclados com o briefing do
   projeto no Studio, `projects.brief`; campo vazio vira pendência
   registrada, nunca chute) e das skills selecionadas para aquele
   site, em passo a passo: `writing-plans` → `design-taste-frontend`
   → `avoid-ai-writing` → `find-animation-opportunities` →
   `gsap-core` → `gsap-scrolltrigger` → `gsap-performance` →
   `emil-design-eng` → `impeccable` → `review-animations` →
   `systematic-debugging` → `verification-before-completion`.
   Condicionais só quando a especificação pede: `prototype` (opções),
   `logo-designer` (logo nova), `apple-design` (gesto mobile),
   `pick-ui-library` (funcionalidade com biblioteca), `gsap-timeline`
   (sequência), `threejs-animation` (3D), `shader-glsl` (efeito
   único). Fora sempre: `using-superpowers`, `indie-payment-kit`
   (pagamento é Cakto/Pix) e skills de scraping/reverse-engineering.
   Não é arquivo MD: o comando viaja na tarefa e executa direto no
   Claude Code; na tela da geração dá para ver/copiar o comando de
   cada site. Regenerar preserva especificações e leva o feedback.
6. **Briefing só com dado real** do lead/cliente. A IA cria o visual
   livremente, com qualidade premium e os 9 detalhes profissionais
   (navbar retrátil, scroll personalizado, scroll suave, logo clicável,
   favicon completo, imagem do link OG, animações fluidas, hover nos
   botões, footer criativo). Serviço, preço, depoimento, avaliação ou
   foto que não esteja no cadastro não pode ser inventado.
   A devolução é validada por código (documento, viewport, título,
   favicon, OG, footer, scroll suave, reduced-motion); a qualidade
   visual é conferência humana na aprovação.
7. **Aprovação do preview**: estados por comércio — na fila, gerando,
   aguardando aprovação, aprovado/publicado, rejeitado, bloqueado/apagado,
   falhou, cancelado. Rejeitado guarda feedback e regenera dentro da aba
   (nova versão, histórico preservado). Nada publica sem aprovação.
8. **Um endereço só**: preview aprovado é servido pelo próprio sistema em
   `/preview/<nome-do-comercio>` (o sistema já está publicado na Vercel).
   Não existe projeto Vercel por comércio e nenhuma credencial nova é
   necessária. Em revisão/rejeitado/apagado responde 404; demonstrativo
   leva `noindex`.
9. **Ver mensagem**: com o preview publicado, a mensagem personalizada já
   sai com o link, só com dado real e assinatura com o primeiro nome de
   quem chama. Copiar ou abrir o WhatsApp com o texto; **envio 100%
   manual** pelo canal de origem, em horário comercial. Nada automático,
   nada em massa.
10. **"Não quis"**: segue o ciclo de 3 tentativas existente. Na 3ª recusa
   o lead bloqueia e um trigger no banco apaga automaticamente o preview
   demonstrativo (HTML zerado, versão apagada, tarefa cancelada, link
   404). Site final de cliente fechado não é tocado por recusa.

Permissões: módulo `studio` granular (view/create/edit/delete) nas rotas
e nas policies RLS das tabelas novas. Busca dentro do Studio exige também
`buscar.create`.

## Pendente de configuração (honesto, sem simulação)

- **Domínio próprio do cliente / deploy final fora do sistema**: o modo
  final entrega o site aprovado no endereço único do sistema. Publicar
  no domínio do cliente continua sendo etapa manual/contratual (domínio
  Registro.br incluso por 1 ano nas regras vigentes); nenhum token de
  Vercel foi criado ou usado, e nenhum deploy automático é fingido.
- **Claude Code**: conectado em 26/12/2026 pelo MCP do sistema
  (conector personalizado, chave do provedor Claude Code). As 43
  skills do kit quem instala no notebook é o Pabllo — o sistema não
  instala skill nem executa script do kit; ele manda o comando
  oficial com as skills selecionadas. Codex segue só preparado.
- **Imagens/fotos reais do comércio**: o briefing só leva o que está no
  cadastro. Sem foto real registrada, a IA não inventa foto do comércio;
  material visual real entra quando for cadastrado/enviado.

## Publicação (ordem exata)

1. Backup/exportação manual do banco.
2. Aplicar a migration `202612240041_studio_geracao_sites.sql` no
   Supabase (SQL Editor, cópia literal do arquivo, conferindo linha a
   linha; identificadores em inglês como no arquivo).
3. Merge do PR para `main`.
4. Deploy na Vercel e aguardar Ready.
5. Conferência ao vivo: Studio abre, seleção até 10, busca nicho+cidade
   enfileira, geração aparece na fila, preview em revisão não abre em
   `/preview/<nome>`, aprovado abre, "ver mensagem" traz o link, e lead
   bloqueado apaga o preview (testar com registro de teste rotulado,
   sem tocar em lead real).
