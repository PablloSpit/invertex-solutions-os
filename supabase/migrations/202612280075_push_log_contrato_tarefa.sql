-- 28/12/2026 — Central de Notificações com tipo: contrato e tarefa
-- entram na lista de tipos do log (ícone/som por tipo no aparelho).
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
        'whatsapp_ia', 'whatsapp_autorizacao', 'contrato', 'tarefa', 'aviso'
      ));
  end if;
end $$;
