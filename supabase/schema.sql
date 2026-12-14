-- Registro de Horas: estrutura do banco no Supabase.
-- Cole tudo no SQL Editor do projeto e clique em Run. Pode rodar de novo sem problema.

-- Dias (batidas, justificativa, serviços...). Um registro por usuário e dia.
create table if not exists public.dias (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dia date not null,
  dados jsonb not null,
  updated_at bigint not null default 0,
  alterado_em timestamptz not null default now(),
  primary key (user_id, dia)
);
create index if not exists dias_alterado_em on public.dias (user_id, alterado_em);

-- Ajustes (salário, valores, municípios). Um registro por usuário.
create table if not exists public.ajustes (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  dados jsonb not null,
  updated_at bigint not null default 0,
  alterado_em timestamptz not null default now()
);

-- Marca a hora do servidor em cada gravação (o app busca só o que mudou).
create or replace function public.marcar_alterado_em() returns trigger
language plpgsql as $$
begin
  new.alterado_em := clock_timestamp();
  return new;
end $$;

drop trigger if exists dias_alterado_em on public.dias;
create trigger dias_alterado_em before insert or update on public.dias
  for each row execute function public.marcar_alterado_em();
drop trigger if exists ajustes_alterado_em on public.ajustes;
create trigger ajustes_alterado_em before insert or update on public.ajustes
  for each row execute function public.marcar_alterado_em();

-- Libera as tabelas para usuários logados (projetos novos do Supabase não liberam sozinhos).
-- Quem pode ver o quê continua definido pelas regras RLS logo abaixo.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.dias, public.ajustes to authenticated;
revoke all on public.dias, public.ajustes from anon;

-- Cada usuário só enxerga e altera os próprios dados.
alter table public.dias enable row level security;
alter table public.ajustes enable row level security;

drop policy if exists "dias do proprio usuario" on public.dias;
create policy "dias do proprio usuario" on public.dias
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "ajustes do proprio usuario" on public.ajustes;
create policy "ajustes do proprio usuario" on public.ajustes
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Fotos: pasta privada; cada usuário só acessa a própria subpasta (<id do usuário>/...).
insert into storage.buckets (id, name, public)
values ('fotos', 'fotos', false)
on conflict (id) do nothing;

drop policy if exists "fotos: ler as proprias" on storage.objects;
create policy "fotos: ler as proprias" on storage.objects
  for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "fotos: enviar as proprias" on storage.objects;
create policy "fotos: enviar as proprias" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "fotos: atualizar as proprias" on storage.objects;
create policy "fotos: atualizar as proprias" on storage.objects
  for update to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "fotos: apagar as proprias" on storage.objects;
create policy "fotos: apagar as proprias" on storage.objects
  for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
