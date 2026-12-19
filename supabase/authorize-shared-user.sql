-- Reemplazar OWNER_EMAIL y MEMBER_EMAIL. Ejecutar después de shared-workspace.sql.
-- Da acceso de lectura y gestión al mismo espacio, incluidos liquidaciones y pagos.
do $$
declare owner_uid uuid; member_uid uuid; workspace_uid uuid;
begin
 select id into owner_uid from auth.users where lower(email)=lower('OWNER_EMAIL') and email_confirmed_at is not null;
 select id into member_uid from auth.users where lower(email)=lower('MEMBER_EMAIL') and email_confirmed_at is not null;
 if owner_uid is null or member_uid is null then raise exception 'Ambas cuentas deben existir y tener el correo confirmado en Authentication > Users.';end if;
 select coalesce(workspace_owner_id,user_id) into workspace_uid from private.ronda_operators where user_id=owner_uid;
 if workspace_uid is null then raise exception 'La cuenta propietaria todavía no está autorizada en Ronda.';end if;
 if member_uid=workspace_uid then raise exception 'No se puede reasignar la cuenta propietaria como colaboradora.';end if;
 -- Evita ocultar datos previos si la colaboradora ya trabajó en un espacio propio.
 if exists(select 1 from private.ronda_versions where owner_id=member_uid) then raise exception 'La colaboradora ya tiene datos propios. Revisalos antes de asignarla a otro espacio.';end if;
 insert into private.ronda_operators(user_id,workspace_owner_id) values(member_uid,workspace_uid)
 on conflict(user_id) do update set workspace_owner_id=excluded.workspace_owner_id;
end;
$$;
-- Verificación: ambas cuentas deben mostrar el mismo espacio y autorizada=true.
select u.email,u.email_confirmed_at is not null as correo_confirmado,
 o.user_id is not null as autorizada,coalesce(o.workspace_owner_id,o.user_id) as espacio
from auth.users u left join private.ronda_operators o on o.user_id=u.id
where lower(u.email) in (lower('OWNER_EMAIL'),lower('MEMBER_EMAIL')) order by u.email;
