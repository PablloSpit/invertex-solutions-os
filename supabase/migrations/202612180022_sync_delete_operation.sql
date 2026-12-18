-- Libera operation='delete' na fila de sincronização (limpeza de leads).
alter table public.sheet_sync_queue
  drop constraint if exists sheet_sync_queue_operation_check;
alter table public.sheet_sync_queue
  add constraint sheet_sync_queue_operation_check
  check (operation in ('upsert','update','check','delete'));
