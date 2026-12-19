-- Actualización opcional: varias cuentas pueden trabajar en un mismo espacio.
-- Ejecutar como administrador en SQL Editor. No mueve ni copia envíos o cobros.
begin;
alter table private.ronda_operators add column if not exists workspace_owner_id uuid references auth.users(id);
create or replace function private.ronda_workspace_owner() returns uuid
language sql stable security definer set search_path='' as $$
 select coalesce(o.workspace_owner_id,o.user_id)
 from private.ronda_operators o join auth.users u on u.id=o.user_id
 where o.user_id=(select auth.uid()) and u.email_confirmed_at is not null;
$$;
create or replace function private.ronda_require_operator() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare workspace_id uuid:=private.ronda_workspace_owner();
begin
 if workspace_id is null then raise exception 'Acceso no autorizado a Ronda.' using errcode='42501';end if;
 return workspace_id;
end;
$$;
revoke all on function private.ronda_workspace_owner(),private.ronda_require_operator() from public,anon;
grant execute on function private.ronda_workspace_owner(),private.ronda_require_operator() to authenticated;
do $$ declare t text;begin
 foreach t in array array['ronda_zones','ronda_localities','ronda_companies','ronda_tariffs','ronda_shipments','ronda_settlements','ronda_settlement_items','ronda_payments'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('drop policy if exists ronda_owner_read on public.%I',t);
  execute format('create policy ronda_owner_read on public.%I for select to authenticated using (owner_id=(select private.ronda_workspace_owner()))',t);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
