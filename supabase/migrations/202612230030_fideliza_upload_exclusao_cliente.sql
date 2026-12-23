-- Comércio Fideliza: upload de imagem da marca + apagar cliente (lógico).
-- Bucket público só para logo/faixa (o Google Wallet busca a imagem sem
-- login). Enviar/trocar/apagar arquivo: só dono do comércio ou ADM Master
-- (loyalty_can_configure), caminho <merchant_id>/<arquivo>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fideliza-brand', 'fideliza-brand', true, 2097152,
        array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 2097152,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists fideliza_brand_read on storage.objects;
create policy fideliza_brand_read on storage.objects for select to public
  using (bucket_id = 'fideliza-brand');

drop policy if exists fideliza_brand_insert on storage.objects;
create policy fideliza_brand_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'fideliza-brand'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.loyalty_can_configure(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists fideliza_brand_update on storage.objects;
create policy fideliza_brand_update on storage.objects for update to authenticated
  using (
    bucket_id = 'fideliza-brand'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.loyalty_can_configure(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'fideliza-brand'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.loyalty_can_configure(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists fideliza_brand_delete on storage.objects;
create policy fideliza_brand_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'fideliza-brand'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.loyalty_can_configure(((storage.foldername(name))[1])::uuid)
  );

-- Apagar cliente é exclusão lógica: some do painel e o cartão para de
-- valer, mas o ledger imutável e a auditoria ficam preservados.
alter table public.loyalty_members
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references public.profiles (id) on delete set null;
comment on column public.loyalty_members.deleted_at is
  'Cliente apagado do painel (exclusão lógica; ledger preservado).';
create index if not exists loyalty_members_deleted_idx
  on public.loyalty_members (merchant_id, deleted_at);

-- Demonstração Padaria Teste: logo/faixa claras sobre o fundo azul-marinho
-- (as versões escuras ficavam ilegíveis no cartão). Só troca se ainda forem
-- os arquivos de demonstração atuais; depois é salvar/sincronizar no painel.
update public.merchants
set logo_url = 'https://invertex-solutions-os.vercel.app/brand/icon-dark.png'
where slug = 'padaria-teste-invertex'
  and logo_url = 'https://invertex-solutions-os.vercel.app/brand/icon.png';
update public.merchants
set hero_image_url = 'https://invertex-solutions-os.vercel.app/brand/wordmark-dark.png'
where slug = 'padaria-teste-invertex'
  and hero_image_url = 'https://invertex-solutions-os.vercel.app/brand/wordmark.png';
