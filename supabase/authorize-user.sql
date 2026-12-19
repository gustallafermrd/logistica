-- Reemplazar OPERADOR_EMAIL por el correo de la cuenta creada y confirmada en Authentication > Users.
do $$
declare operator_id uuid;
begin
 select id into operator_id from auth.users where lower(email)=lower('OPERADOR_EMAIL') and email_confirmed_at is not null;
 if operator_id is null then raise exception 'Creá y confirmá primero la cuenta de la persona operadora en Authentication > Users.'; end if;
 insert into private.ronda_operators(user_id) values(operator_id) on conflict do nothing;
end;
$$;
