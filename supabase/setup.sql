-- Ronda: ejecutar en SQL Editor como administrador. No contiene claves ni datos de clientes.
begin;
create schema if not exists private;
create table if not exists private.ronda_operators (
 user_id uuid primary key references auth.users(id), added_at timestamptz not null default now()
);
alter table private.ronda_operators add column if not exists workspace_owner_id uuid references auth.users(id);
create table if not exists private.ronda_versions (
 owner_id uuid primary key references auth.users(id), revision bigint not null default 0,
 metadata jsonb not null default '{"version":2}'::jsonb,
 last_request_id uuid, last_request_hash text, updated_at timestamptz not null default now()
);
create table if not exists public.ronda_zones (
 owner_id uuid not null references auth.users(id), id text not null, name text not null check(length(trim(name))>0),
 payload jsonb not null, position integer not null, primary key(owner_id,id), check(payload->>'id'=id)
);
create table if not exists public.ronda_localities (
 owner_id uuid not null, zone_id text not null, name text not null check(length(trim(name))>0), position integer not null,
 primary key(owner_id,zone_id,name), foreign key(owner_id,zone_id) references public.ronda_zones(owner_id,id)
);
create table if not exists public.ronda_companies (
 owner_id uuid not null references auth.users(id), id text not null, name text not null check(length(trim(name))>0),
 phone text not null default '', billing_cycle text not null default 'fortnightly' check(billing_cycle in ('weekly','fortnightly','monthly')),
 payload jsonb not null, position integer not null, primary key(owner_id,id), check(payload->>'id'=id)
);
create table if not exists public.ronda_tariffs (
 owner_id uuid not null, company_id text not null, zone_id text not null,
 amount numeric check(amount>=0 and amount<'Infinity'::numeric), primary key(owner_id,company_id,zone_id),
 foreign key(owner_id,company_id) references public.ronda_companies(owner_id,id),
 foreign key(owner_id,zone_id) references public.ronda_zones(owner_id,id)
);
create table if not exists public.ronda_shipments (
 owner_id uuid not null references auth.users(id), id text not null, company_id text not null, shipping_date date not null,
 zone_id text, zone_name text not null, quantity numeric not null check(quantity>0 and quantity<'Infinity'::numeric),
 mode text not null check(mode in ('fixed','kg','km')), rate numeric not null check(rate>=0 and rate<'Infinity'::numeric),
 total numeric not null check(total>=0 and total<'Infinity'::numeric and total=round(total,2)),
 source text not null check(source in ('mercadolibre','other','unspecified')), legacy boolean not null default false,
 payload jsonb not null, position integer not null, primary key(owner_id,id), check(payload->>'id'=id),
 foreign key(owner_id,company_id) references public.ronda_companies(owner_id,id),
 foreign key(owner_id,zone_id) references public.ronda_zones(owner_id,id),
 check(legacy or (mode='fixed' and quantity=trunc(quantity))),
 check(total=round(case when legacy and mode='fixed' then rate else rate*quantity end,2))
);
create table if not exists public.ronda_settlements (
 owner_id uuid not null references auth.users(id), id text not null, company_id text not null,
 number text not null, sequence bigint not null check(sequence>0), status text not null check(status in ('pending','sent','paid','void')),
 date_from date not null, date_to date not null, amount numeric not null check(amount>=0 and amount<'Infinity'::numeric),
 packages bigint not null check(packages>0), payload jsonb not null, position integer not null,
 primary key(owner_id,id), unique(owner_id,number), unique(owner_id,sequence), check(payload->>'id'=id),check(date_from<=date_to),
 foreign key(owner_id,company_id) references public.ronda_companies(owner_id,id)
);
create table if not exists public.ronda_settlement_items (
 owner_id uuid not null, settlement_id text not null, shipment_id text not null, active boolean not null,
 payload jsonb not null, position integer not null, primary key(owner_id,settlement_id,shipment_id),
 foreign key(owner_id,settlement_id) references public.ronda_settlements(owner_id,id)
);
create unique index if not exists ronda_one_active_charge_per_shipment on public.ronda_settlement_items(owner_id,shipment_id) where active;
create table if not exists public.ronda_payments (
 owner_id uuid not null, id text not null, settlement_id text not null, paid_date date not null,
 amount numeric not null check(amount>=0 and amount<'Infinity'::numeric), reference text not null default '',
 primary key(owner_id,id), unique(owner_id,settlement_id),
 foreign key(owner_id,settlement_id) references public.ronda_settlements(owner_id,id)
);
create index if not exists ronda_shipments_company_date on public.ronda_shipments(owner_id,company_id,shipping_date);
create index if not exists ronda_settlements_company_status on public.ronda_settlements(owner_id,company_id,status);
create index if not exists ronda_localities_name on public.ronda_localities(owner_id,name);

create or replace function private.ronda_is_operator() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.ronda_operators o join auth.users u on u.id=o.user_id
 where o.user_id=(select auth.uid()) and u.email_confirmed_at is not null);
$$;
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

-- No se conceden escrituras directas a la web; la función transaccional valida el conjunto completo.
do $$ declare t text; begin
 foreach t in array array['ronda_zones','ronda_localities','ronda_companies','ronda_tariffs','ronda_shipments','ronda_settlements','ronda_settlement_items','ronda_payments'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('drop policy if exists ronda_owner_read on public.%I',t);
  execute format('create policy ronda_owner_read on public.%I for select to authenticated using (owner_id=(select private.ronda_workspace_owner()))',t);
 end loop;
end $$;
revoke all on private.ronda_operators,private.ronda_versions from public,anon,authenticated;
grant usage on schema public,private to authenticated;
revoke all on function private.ronda_is_operator(),private.ronda_workspace_owner(),private.ronda_require_operator() from public,anon;
grant execute on function private.ronda_is_operator(),private.ronda_workspace_owner(),private.ronda_require_operator() to authenticated;

create or replace function private.ronda_load_state() returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=private.ronda_require_operator(); v private.ronda_versions%rowtype; result jsonb;
begin
 select * into v from private.ronda_versions where owner_id=u;
 if not found then return jsonb_build_object('revision',0,'state',null); end if;
 result:=v.metadata || jsonb_build_object('version',2,
  'zones',coalesce((select jsonb_agg(z.payload||jsonb_build_object('communes',coalesce((select jsonb_agg(l.name order by l.position) from public.ronda_localities l where l.owner_id=u and l.zone_id=z.id),'[]'::jsonb)) order by z.position) from public.ronda_zones z where z.owner_id=u),'[]'::jsonb),
  'clients',coalesce((select jsonb_agg(c.payload||jsonb_build_object('rates',coalesce((select jsonb_object_agg(t.zone_id,t.amount) from public.ronda_tariffs t where t.owner_id=u and t.company_id=c.id),'{}'::jsonb)) order by c.position) from public.ronda_companies c where c.owner_id=u),'[]'::jsonb),
  'shipments',coalesce((select jsonb_agg(s.payload order by s.position) from public.ronda_shipments s where s.owner_id=u),'[]'::jsonb),
  'bills',coalesce((select jsonb_agg(b.payload||jsonb_build_object('items',coalesce((select jsonb_agg(i.payload order by i.position) from public.ronda_settlement_items i where i.owner_id=u and i.settlement_id=b.id),'[]'::jsonb)) order by b.position) from public.ronda_settlements b where b.owner_id=u),'[]'::jsonb));
 return jsonb_build_object('revision',v.revision,'state',result);
end;
$$;

create or replace function private.ronda_save_state(p_state jsonb,p_expected_revision bigint,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=private.ronda_require_operator(); v private.ronda_versions%rowtype; k text; b jsonb; item jsonb; existing record; incoming jsonb; previous jsonb;
 rowpos bigint; itempos bigint; expected numeric; package_total numeric; money_total numeric; day_created date; day_sent date; day_paid date;
 mutable_fields text[]:=array['status','sentAt','paidAt','paymentReference','voidAt','voidReason'];
begin
 if p_request_id is null or p_expected_revision is null or p_expected_revision<0 then raise exception 'Solicitud inválida.' using errcode='22023';end if;
 if jsonb_typeof(p_state)<>'object' or p_state->>'version'<>'2' or coalesce((p_state->>'demo')::boolean,false) then raise exception 'El estado debe ser real y de versión 2.' using errcode='22023';end if;
 foreach k in array array['zones','clients','shipments','bills'] loop
  if jsonb_typeof(p_state->k) is distinct from 'array' or jsonb_array_length(p_state->k)>=50000 then raise exception 'Lista inválida: %',k using errcode='22023';end if;
  if exists(select 1 from jsonb_array_elements(p_state->k) a where jsonb_typeof(a)<>'object' or coalesce(a->>'id','') !~ '^[a-zA-Z0-9_-]+$' or coalesce((a->>'demo')::boolean,false)) then raise exception 'Identificador o dato demo inválido en %',k using errcode='22023';end if;
 end loop;
 -- Una revisión por usuario serializa dispositivos y evita que una pestaña antigua sobrescriba pagos.
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 insert into private.ronda_versions(owner_id) values(u) on conflict do nothing;
 select * into v from private.ronda_versions where owner_id=u for update;
 if v.last_request_id=p_request_id then
  if v.last_request_hash<>md5(p_state::text) then raise exception 'La solicitud repetida tiene otro contenido.' using errcode='22023';end if;
  return jsonb_build_object('revision',v.revision);
 end if;
 if v.revision<>p_expected_revision then raise exception 'RONDA_REVISION_CONFLICT: actualizá los datos antes de guardar.' using errcode='40001';end if;

 -- Los recibos existentes conservan su detalle; solo se permiten transiciones de estado válidas.
 for existing in select * from public.ronda_settlements where owner_id=u loop
  select a into incoming from jsonb_array_elements(p_state->'bills') a where a->>'id'=existing.id;
  if incoming is null then raise exception 'No se puede borrar el historial de liquidaciones.' using errcode='22023';end if;
  previous:=existing.payload||jsonb_build_object('items',(select jsonb_agg(i.payload order by i.position) from public.ronda_settlement_items i where i.owner_id=u and i.settlement_id=existing.id));
  if (incoming-mutable_fields) is distinct from (previous-mutable_fields) then raise exception 'No se puede modificar el detalle de un cobro ya generado.' using errcode='22023';end if;
  if incoming->>'status'=existing.status then
   if incoming is distinct from previous then raise exception 'El cobro solo admite cambios de estado.' using errcode='22023';end if;
  elsif not ((existing.status='pending' and incoming->>'status' in ('sent','paid','void')) or (existing.status='sent' and incoming->>'status' in ('paid','void'))) then
   raise exception 'Transición de cobro inválida.' using errcode='22023';
  end if;
  if existing.status='sent' and incoming->'sentAt' is distinct from previous->'sentAt' then raise exception 'No se puede cambiar la fecha de envío ya registrada.' using errcode='22023';end if;
 end loop;
 for existing in select s.id,s.payload from public.ronda_shipments s where s.owner_id=u and exists(select 1 from public.ronda_settlement_items i where i.owner_id=u and i.shipment_id=s.id and i.active) loop
  select a into incoming from jsonb_array_elements(p_state->'shipments') a where a->>'id'=existing.id;
  -- Anular permite corregir o quitar el envío en una operación posterior.
  if exists(select 1 from jsonb_array_elements(p_state->'bills') bill_doc cross join lateral jsonb_array_elements(bill_doc->'items') item_doc where bill_doc->>'status'<>'void' and item_doc->>'id'=existing.id) and incoming is distinct from existing.payload then raise exception 'No se puede modificar o borrar un envío liquidado.' using errcode='22023';end if;
 end loop;

 -- Reemplazo transaccional del catálogo y registros del propietario, sin afectar a otros usuarios.
 delete from public.ronda_payments where owner_id=u;
 delete from public.ronda_settlement_items where owner_id=u;
 delete from public.ronda_settlements where owner_id=u;
 delete from public.ronda_shipments where owner_id=u;
 delete from public.ronda_tariffs where owner_id=u;
 delete from public.ronda_localities where owner_id=u;
 delete from public.ronda_companies where owner_id=u;
 delete from public.ronda_zones where owner_id=u;
 for b,rowpos in select value,ordinality from jsonb_array_elements(p_state->'zones') with ordinality loop
  if jsonb_typeof(b->'communes') is distinct from 'array' then raise exception 'Comunas inválidas.' using errcode='22023';end if;
  insert into public.ronda_zones values(u,b->>'id',b->>'name',b-'communes',rowpos);
  insert into public.ronda_localities select u,b->>'id',value,ordinality from jsonb_array_elements_text(b->'communes') with ordinality;
 end loop;
 for b,rowpos in select value,ordinality from jsonb_array_elements(p_state->'clients') with ordinality loop
  if jsonb_typeof(b->'rates') is distinct from 'object' then raise exception 'Tarifas inválidas.' using errcode='22023';end if;
  insert into public.ronda_companies values(u,b->>'id',b->>'name',coalesce(b->>'phone',''),coalesce(b->>'billingCycle','fortnightly'),b-'rates',rowpos);
  insert into public.ronda_tariffs select u,b->>'id',key,(value#>>'{}')::numeric from jsonb_each(b->'rates');
 end loop;
 for b,rowpos in select value,ordinality from jsonb_array_elements(p_state->'shipments') with ordinality loop
  insert into public.ronda_shipments values(u,b->>'id',b->>'clientId',(b->>'date')::date,b->>'zoneId',b->>'zone',(b->>'quantity')::numeric,b->>'mode',(b->>'rate')::numeric,(b->>'total')::numeric,coalesce(b->>'source','unspecified'),coalesce((b->>'legacy')::boolean,false),b,rowpos);
 end loop;
 for b,rowpos in select value,ordinality from jsonb_array_elements(p_state->'bills') with ordinality loop
  if jsonb_typeof(b->'items') is distinct from 'array' or jsonb_array_length(b->'items')=0 then raise exception 'La liquidación no tiene envíos.' using errcode='22023';end if;
  if b->>'number'<>'R-'||lpad(b->>'sequence',greatest(5,length(b->>'sequence')),'0') then raise exception 'Número de liquidación inválido.' using errcode='22023';end if;
  day_created:=coalesce(b->>'createdOn',left(b->>'createdAt',10))::date;
  if day_created is null or (b->>'createdAt')::timestamptz is null then raise exception 'Fecha de generación inválida.' using errcode='22023';end if;
  day_sent:=left(b->>'sentAt',10)::date;day_paid:=left(b->>'paidAt',10)::date;
  if day_sent<day_created or day_paid<day_created or day_paid<day_sent or (b->>'status'='pending' and day_sent is not null) or (b->>'status'<>'paid' and day_paid is not null) or (b->>'status'='sent' and day_sent is null) or (b->>'status'='paid' and day_paid is null) or (b->>'status'='void' and (length(trim(coalesce(b->>'voidReason','')))=0 or left(b->>'voidAt',10)::date is null or left(b->>'voidAt',10)::date<day_created)) then raise exception 'Fechas o estado de cobro inválidos.' using errcode='22023';end if;
  insert into public.ronda_settlements values(u,b->>'id',b->>'clientId',b->>'number',(b->>'sequence')::bigint,b->>'status',(b->>'from')::date,(b->>'to')::date,(b->>'total')::numeric,(b->>'packages')::bigint,b-'items',rowpos);
  package_total:=0;money_total:=0;
  for item,itempos in select value,ordinality from jsonb_array_elements(b->'items') with ordinality loop
   if item->>'clientId' is distinct from b->>'clientId' or (item->>'date')::date<(b->>'from')::date or (item->>'date')::date>(b->>'to')::date or coalesce(item->>'mode','') not in ('fixed','kg','km') or coalesce(item->>'source','unspecified') not in ('mercadolibre','other','unspecified') or coalesce((item->>'quantity')::numeric,0)<=0 or coalesce((item->>'rate')::numeric,-1)<0 then raise exception 'Detalle de cobro inválido.' using errcode='22023';end if;
   expected:=round(case when coalesce((item->>'legacy')::boolean,false) and item->>'mode'='fixed' then (item->>'rate')::numeric else (item->>'rate')::numeric*(item->>'quantity')::numeric end,2);
   if (item->>'total')::numeric is distinct from expected or (not coalesce((item->>'legacy')::boolean,false) and (item->>'mode'<>'fixed' or (item->>'quantity')::numeric<>trunc((item->>'quantity')::numeric))) then raise exception 'Subtotal inválido.' using errcode='22023';end if;
   if b->>'status'<>'void' and not exists(select 1 from public.ronda_shipments s where s.owner_id=u and s.id=item->>'id' and s.company_id=b->>'clientId' and s.shipping_date=(item->>'date')::date and s.zone_name=item->>'zone' and s.total=(item->>'total')::numeric and s.rate=(item->>'rate')::numeric and s.quantity=(item->>'quantity')::numeric and s.mode=item->>'mode' and s.source=coalesce(item->>'source','unspecified')) then raise exception 'Falta un envío liquidado o su detalle fue modificado.' using errcode='22023';end if;
   insert into public.ronda_settlement_items values(u,b->>'id',item->>'id',b->>'status'<>'void',item,itempos);
   package_total:=package_total+case when coalesce((item->>'legacy')::boolean,false) and item->>'mode'<>'fixed' then 1 else (item->>'quantity')::numeric end;
   money_total:=money_total+(item->>'total')::numeric;
  end loop;
  if (b->>'packages')::numeric is distinct from package_total or (b->>'total')::numeric is distinct from money_total then raise exception 'Los totales del cobro no coinciden.' using errcode='22023';end if;
  if b->>'status'='paid' then insert into public.ronda_payments values(u,(b->>'id')||'-payment',b->>'id',day_paid,(b->>'total')::numeric,coalesce(b->>'paymentReference',''));end if;
 end loop;
 update private.ronda_versions set revision=v.revision+1,metadata=p_state-array['zones','clients','shipments','bills'],last_request_id=p_request_id,last_request_hash=md5(p_state::text),updated_at=now() where owner_id=u;
 return jsonb_build_object('revision',v.revision+1);
end;
$$;

-- Entradas públicas sin privilegios elevados; las funciones privilegiadas quedan en private.
create or replace function public.ronda_load_state() returns jsonb
language sql security invoker set search_path='' as $$select private.ronda_load_state();$$;
create or replace function public.ronda_save_state(p_state jsonb,p_expected_revision bigint,p_request_id uuid) returns jsonb
language sql security invoker set search_path='' as $$select private.ronda_save_state(p_state,p_expected_revision,p_request_id);$$;
revoke all on function public.ronda_load_state(),public.ronda_save_state(jsonb,bigint,uuid),private.ronda_load_state(),private.ronda_save_state(jsonb,bigint,uuid) from public,anon;
grant execute on function public.ronda_load_state(),public.ronda_save_state(jsonb,bigint,uuid),private.ronda_load_state(),private.ronda_save_state(jsonb,bigint,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
