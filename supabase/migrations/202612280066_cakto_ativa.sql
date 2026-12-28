-- Cakto conectada em 26/12/2026 (webhook ativo): corrigir status.
update public.feature_flags
set enabled = true, pending_reason = null
where module = 'cakto';
