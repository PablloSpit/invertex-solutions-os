-- push_notification_log nasceu (011) aceitando só 4 tipos de evento.
-- O código passou a notificar follow-up, ofertas, Cakto, cobrança,
-- WhatsApp IA e avisos da Central (tipo "aviso"), e o insert do log
-- passou a violar a check constraint ANTES do envio — o push (Web e
-- Firebase) nunca saía e a tela mostrava erro genérico.
-- Amplia a lista para todos os tipos que o código usa hoje.
do $$
begin
  if to_regclass('public.push_notification_log') is not null then
    alter table public.push_notification_log
      drop constraint if exists push_notification_log_event_type_check;
    alter table public.push_notification_log
      add constraint push_notification_log_event_type_check
      check (event_type in (
        'busca_pronta', 'venda', 'lead_respondeu', 'lead_interessado',
        'lead_followup', 'oferta_escalando', 'oferta_parou',
        'oferta_preco', 'pagamento_cakto', 'cobranca_mensalidade',
        'whatsapp_ia', 'whatsapp_autorizacao', 'aviso'
      ));
  end if;
end $$;
