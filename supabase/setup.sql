-- XFT Att göra – databas
-- Kör hela filen i Supabase: SQL Editor -> New query -> klistra in -> Run.
-- Filen går att köra flera gånger utan att något förstörs.

-- 1. Teamet: vilka mejladresser som får logga in, och vilket namn de har i verktyget
create table if not exists public.team (
  email text primary key,
  name  text not null
);
alter table public.team drop constraint if exists team_name_check;
alter table public.team add constraint team_name_check check (name in ('Natalie','Kevin','Martin','Jakob','Petrus'));

-- 2. Allt innehåll: uppgifter, logg, datum att spika och utkast
create table if not exists public.docs (
  col        text not null,
  id         text not null,
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
create index if not exists docs_col_updated on public.docs (col, updated_at desc);

-- 3. Hjälpfunktioner
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.team
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- Slår ihop ändringar i ett dokument. Värdet null tar bort fältet.
create or replace function public.jsonb_merge_deep(a jsonb, b jsonb) returns jsonb
language plpgsql immutable as $$
declare k text; v jsonb; r jsonb;
begin
  if b is null or jsonb_typeof(b) <> 'object' then return b; end if;
  r := case when a is not null and jsonb_typeof(a) = 'object' then a else '{}'::jsonb end;
  for k, v in select * from jsonb_each(b) loop
    if v = 'null'::jsonb then
      r := r - k;
    elsif jsonb_typeof(v) = 'object' then
      r := jsonb_set(r, array[k], public.jsonb_merge_deep(r -> k, v));
    else
      r := jsonb_set(r, array[k], v);
    end if;
  end loop;
  return r;
end $$;

create or replace function public.doc_update(p_col text, p_id text, p_patch jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_member() then raise exception 'Ingen behörighet'; end if;
  insert into public.docs (col, id, data) values (p_col, p_id, public.jsonb_merge_deep('{}'::jsonb, p_patch))
  on conflict (col, id) do update
    set data = public.jsonb_merge_deep(public.docs.data, p_patch), updated_at = now();
end $$;

create or replace function public.doc_set(p_col text, p_id text, p_data jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_member() then raise exception 'Ingen behörighet'; end if;
  insert into public.docs (col, id, data) values (p_col, p_id, public.jsonb_merge_deep('{}'::jsonb, p_data))
  on conflict (col, id) do update
    set data = public.jsonb_merge_deep('{}'::jsonb, p_data), updated_at = now();
end $$;

-- Automatisk flytt till nästa arbetsdag. Flyttar bara om uppgiften fortfarande har det gamla datumet,
-- så att den aldrig flyttas två gånger även om flera har sidan öppen samtidigt.
create or replace function public.doc_roll(p_id text, p_from text, p_to text) returns boolean
language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  if not public.is_member() then raise exception 'Ingen behörighet'; end if;
  update public.docs
     set data = data || jsonb_build_object(
           'due', p_to,
           'moves', coalesce((data->>'moves')::int, 0) + 1,
           'firstDue', coalesce(data->>'firstDue', p_from),
           'updated', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
           'updatedBy', 'Automatiskt'),
         updated_at = now()
   where col = 'uppg' and id = p_id and data->>'due' = p_from;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.doc_roll(text, text, text) from anon;
grant execute on function public.doc_roll(text, text, text) to authenticated;

revoke all on function public.doc_update(text, text, jsonb) from anon;
revoke all on function public.doc_set(text, text, jsonb) from anon;
grant execute on function public.doc_update(text, text, jsonb) to authenticated;
grant execute on function public.doc_set(text, text, jsonb) to authenticated;
grant execute on function public.is_member() to authenticated;
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant select on public.team to authenticated;

-- 4. Behörighet: bara de fyra i teamet kan läsa och ändra
alter table public.team enable row level security;
alter table public.docs enable row level security;

drop policy if exists team_read on public.team;
create policy team_read on public.team for select to authenticated using (public.is_member());

drop policy if exists docs_read   on public.docs;
drop policy if exists docs_insert on public.docs;
drop policy if exists docs_update on public.docs;
drop policy if exists docs_delete on public.docs;
create policy docs_read   on public.docs for select to authenticated using (public.is_member());
create policy docs_insert on public.docs for insert to authenticated with check (public.is_member());
create policy docs_update on public.docs for update to authenticated using (public.is_member()) with check (public.is_member());
create policy docs_delete on public.docs for delete to authenticated using (public.is_member());

-- 5. Live-uppdatering: ändringar syns direkt hos alla
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null;
end $$;

-- 6. Teamet. Byt ut de fyra mejladresserna nedan till era riktiga, kör sedan filen.
insert into public.team (email, name) values
  (lower('NATALIES-MEJL'), 'Natalie'),
  (lower('MARTINS-MEJL'),  'Martin'),
  (lower('JAKOBS-MEJL'),   'Jakob'),
  (lower('KEVINS-MEJL'),   'Kevin'),
  (lower('PETRUS-MEJL'),   'Petrus')
on conflict (email) do update set name = excluded.name;
