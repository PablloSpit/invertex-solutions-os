# Aba WhatsApp Auto — Fase 1 (fundação)

Autorizada por Pabllo em 27/12/2026: "Pode começar a criar a aba de
WhatsApp auto. Aqui por vc msm". Especificação completa em
`~/memory/topics/whatsapp-auto.md` (100 ideias aprovadas; 4 reprovadas
fora: avaliação no Google, aviso de 7 dias da reconexão, lista de
contatos bloqueados e indicação registrada).

## O que ficou pronto

- Rota `/whatsapp-auto` no menu Comercial, ícone próprio e texto no
  tour guiado.
- Migration `202612270056_whatsapp_auto_fase1.sql` (arquivo criado,
  **não aplicada**): `whatsapp_sessions` (dono, status, telefone,
  conectado em, vencimento em 90 dias), `whatsapp_conversations`
  (contato, etapa, temperatura 0–10, etiquetas, assumida por humano,
  resolvida, resumo dor/orçamento/objeção/próximo passo, lead/cliente
  opcionais), `whatsapp_messages` (direção, tipo, corpo, transcrição,
  status, enviada por IA/humano/cliente, aprovação), `whatsapp_settings`
  por dono (piloto com aprovação prévia ligado por padrão, emergência,
  atraso ~60s, limite por hora, teto mensal da IA, tom),
  `whatsapp_audio_bank` e `whatsapp_audit`. RLS: cada sócio só vê e
  mexe no que é dele.
- Tela no padrão Atlas: painel com zeros reais (conversas ativas,
  aguardando você, aguardando cliente, vendas do dia), botão Conectar
  WhatsApp com estado honesto "aguardando conexão", botão de emergência
  pausar tudo, lista de conversas com busca, etiquetas e temperatura,
  conversa com resumo e botão Assumir conversa, fila de aprovação do
  piloto (aprovar/editar/recusar), banco de áudios com "Adicionar áudio"
  em caixa/modal, configurações e teste de conversa simulada local.
- Regras da casa na tela: abordagem sem "oi, tudo bem" (nome do
  comércio, dor real, print circulado, sem preço/link na abertura),
  Fideliza/NFC só São José dos Campos e Jacareí, desconto fora da regra
  só com aprovação, nunca inventar preço.
- Testes de domínio em `tests/whatsapp-auto.test.mjs`.

## O que falta (fases seguintes, sem simular)

1. **Worker do WhatsApp (QR real e envio/recebimento):** automação via
   WhatsApp Web (ex.: Baileys) exige processo contínuo fora da Vercel
   serverless (servidor/VPS ou serviço equivalente), com sessão por
   sócio, reconexão em 90 dias e risco de bloqueio do número registrado
   na especificação. Piloto em número secundário por 7 dias aprovando
   cada resposta.
2. **IA de atendimento:** provedor e chave com limite de custo, leitura
   de áudio (transcrição), diagnóstico Maps/Instagram, PDF de
   apresentação, link de pagamento da aba Links, contrato/assinatura e
   atualização do CRM.
3. **Notificações e presença:** push aos dois sócios nos eventos de
   venda/interessado/humano, presença online para transferência e fila
   compartilhada.
4. Upload direto do arquivo de áudio (hoje o cadastro guarda o link).

## Passo a passo para aplicar a migration 056 (cópia literal)

1. Faça a exportação manual de backup do banco antes.
2. Abra o Supabase do projeto `invertex-solutions-os` (login via
   GitHub) e entre em **SQL Editor**.
3. Abra o arquivo
   `supabase/migrations/202612270056_whatsapp_auto_fase1.sql` deste
   repositório, copie o conteúdo **inteiro, sem traduzir nem redigitar**
   e cole no editor.
4. Clique em **Run** e confira a mensagem de sucesso.
5. Só depois disso, merge e deploy do código (com autorização do
   Pabllo). Sem a migration, a aba mostra aviso curto de que ainda não
   foi liberada no banco — nenhum dado é inventado.
