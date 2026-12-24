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
4. **Fila da IA conectada**: cada comércio vira uma tarefa
   `site_generation` na ponte de agentes, pedida pelo dono
   (`requested_by`). A chave de cada pessoa só vê a própria fila:
   `GET /api/agent/tasks?type=site_generation` (o padrão sem `type`
   continua sendo só busca, para os vigias atuais não mudarem).
   Claim marca a geração como "Gerando"; a IA devolve o site em
   `POST /api/agent/tasks/:id/site` com HTML autocontido.
   Muse agora; Codex/Claude Code quando conectados na tela Conexões IA
   (nenhuma chave foi gerada nem conexão feita por esta entrega).
5. **Briefing só com dado real** do lead/cliente. A IA cria o visual
   livremente, com qualidade premium e os 9 detalhes profissionais
   (navbar retrátil, scroll personalizado, scroll suave, logo clicável,
   favicon completo, imagem do link OG, animações fluidas, hover nos
   botões, footer criativo). Serviço, preço, depoimento, avaliação ou
   foto que não esteja no cadastro não pode ser inventado.
   A devolução é validada por código (documento, viewport, título,
   favicon, OG, footer, scroll suave, reduced-motion); a qualidade
   visual é conferência humana na aprovação.
6. **Aprovação do preview**: estados por comércio — na fila, gerando,
   aguardando aprovação, aprovado/publicado, rejeitado, bloqueado/apagado,
   falhou, cancelado. Rejeitado guarda feedback e regenera dentro da aba
   (nova versão, histórico preservado). Nada publica sem aprovação.
7. **Um endereço só**: preview aprovado é servido pelo próprio sistema em
   `/preview/<nome-do-comercio>` (o sistema já está publicado na Vercel).
   Não existe projeto Vercel por comércio e nenhuma credencial nova é
   necessária. Em revisão/rejeitado/apagado responde 404; demonstrativo
   leva `noindex`.
8. **Ver mensagem**: com o preview publicado, a mensagem personalizada já
   sai com o link, só com dado real e assinatura com o primeiro nome de
   quem chama. Copiar ou abrir o WhatsApp com o texto; **envio 100%
   manual** pelo canal de origem, em horário comercial. Nada automático,
   nada em massa.
9. **"Não quis"**: segue o ciclo de 3 tentativas existente. Na 3ª recusa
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
- **Codex/Claude Code**: preparados na tela Conexões IA, não conectados.
  Quando Pabllo conectar, a mesma fila `site_generation` serve para eles
  pela chave de agente do provedor.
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
