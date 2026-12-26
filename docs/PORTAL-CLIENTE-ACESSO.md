# Portal do Cliente — acesso automático e envio manual

Definido pelo Pabllo em 26/12/2026. Sem cadastro público; acesso
isolado por cliente (`client_portal_users`, um `client_id` por e-mail).

## Quando o acesso nasce sozinho

1. **Pagamento Cakto confirmado e cliente identificado** (CPF/CNPJ,
   e-mail ou nome exato único, ou contrato ligado): o webhook gera o
   acesso com o e-mail da compra. Sem cliente identificado, nada é
   criado — segue na fila de não identificados (DP-13); ao vincular
   manualmente na fila, o acesso é gerado com o e-mail da compra.
2. **Contrato gerado** na tela de fechamento: gera o acesso com o
   e-mail do lead/cliente e já libera contrato, projeto e parcelas no
   portal. O restante continua liberação item a item.

Renovação/mensalidade confirmada de novo **não** reseta senha de quem
já entrou nem gera outro convite enquanto houver convite pendente
válido. E-mail de usuário interno ativo nunca tem a senha tocada.

## O que o cliente recebe

- **Link único** de convite (`/portal/convite/<token>`, uso único,
  7 dias, só o hash SHA-256 no banco), enviado por e-mail pelo
  Supabase Auth (convite ou link mágico).
- **Senha provisória** definida no Supabase Auth. Ela **não vai por
  e-mail**: o projeto não tem provedor de e-mail próprio configurado
  para isso. Na aba **Portal do Cliente > Enviar acesso** ela aparece
  uma única vez, com mensagem pronta para copiar e enviar pelo canal
  combinado (ex.: WhatsApp). Não é gravada em banco nem em log.
- No **primeiro acesso** (link ou e-mail + senha provisória em
  `/portal/login`), o portal só abre depois de criar a **senha
  definitiva** (mín. 8 caracteres, letras e números), gravada no
  Supabase Auth; a troca fica auditada (`password_changed`).

## Envio/reenvio manual

Menu **Portal do Cliente > Enviar acesso**: selecionar o cliente
(e-mail/nome preenchem do cadastro), **Gerar e enviar acesso** ou
**Reenviar acesso (novo link e senha)** — reenvio revoga o convite
pendente anterior e volta a exigir troca de senha. A lista de
convites mostra origem (manual/Cakto/contrato) e se o e-mail do link
saiu; a de acessos mostra quem ainda está com senha provisória.

## Pendente de configuração (não simulado)

- Enviar a senha provisória **por e-mail** exige provedor próprio
  (ex.: Resend/SMTP) com domínio verificado. Até lá, o e-mail real é
  só o do Supabase Auth com o link único, e a senha vai pela mensagem
  pronta copiável.
- Migration `202612260051_portal_acesso_automatico.sql` precisa ser
  aplicada (backup manual antes) para origem/status do e-mail e a
  coluna de troca obrigatória; sem ela o código degrada para o
  `user_metadata` do Auth e o convite essencial da migration 036.
