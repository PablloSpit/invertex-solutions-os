# Aba WhatsApp Auto — estado em 27/12/2026

Especificação aprovada por Pabllo (100 ideias, 4 reprovadas fora):
`~/memory/topics/whatsapp-auto.md` na memória da Muse.

## Pronto no código

- Fase 1: aba `/whatsapp-auto` no menu Comercial, painel com zeros
  reais, conversas (busca, etiquetas, temperatura 0–10, resumo
  dor/orçamento/objeção/próximo passo), Assumir conversa, emergência
  pausar tudo, fila de aprovação do piloto, banco de áudios com
  "Adicionar áudio" em modal, configurações (piloto, atraso, limite,
  teto da IA, tom), teste simulado local, texto no tour guiado.
- Migration `202612270056_whatsapp_auto_fase1.sql`: 6 tabelas, RLS
  por dono, piloto ligado por padrão. **Não aplicada.**
- Fase 2: worker em `worker/whatsapp-auto/` (Baileys, package.json
  próprio): QR no terminal, sessão por dono com reconexão em 90
  dias, reconexão automática, grupos ignorados, só quem chamou
  primeiro, recebimento gravando conversa/mensagem, áudio com
  transcrição preparada, fila de aprovadas com atraso humano e
  limite/hora, emergência/assumir, transferir humano, desconfiou de
  robô notifica o dono, pediu para parar bloqueia.
- IA preparada por variável de ambiente com regras da casa no prompt
  (abordagem nome do comércio/dor real/print, sem preço/link na
  abertura, Fideliza/NFC só São José dos Campos e Jacareí, desconto
  fora da regra exige aprovação, nunca inventar preço/prazo).
  Diagnóstico Maps/Instagram e PDF preparados e rotulados pendentes
  de credencial. Sem chave, nada simulado.
- Notificações: worker grava na central `notifications` do sistema
  (interessado novo, pediu humano/robô, sessão caiu, aprovação
  pendente) e manda push se VAPID estiver no servidor do worker.

## Depende de Pabllo

1. Aplicar a migration 056 no Supabase por cópia literal (backup
   manual antes), depois merge/deploy do PR.
2. Servidor sempre ligado para o worker (VPS ou computador) e
   preencher `.env` lá: service role só no servidor.
3. Número secundário para o piloto de 7 dias aprovando cada resposta.
4. Chave e modelo de IA (e transcrição) com teto de gasto.
5. Credencial Google Places e modelo de PDF para diagnóstico/PDF.

## Risco registrado

Automação por QR sem API oficial pode bloquear o número. Por isso
piloto em número secundário, limite por hora, atraso humano e nada
de disparo frio em massa.
