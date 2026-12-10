-- NOEVO STUDIO — schema v2
-- Agendamentos com disponibilidade real, papéis (cliente / barbeiro / admin),
-- regras de acesso (RLS) e bloqueio de conflitos de horário no banco.

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------
-- Perfis
-- ---------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  phone text,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists role text not null default 'client';
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('client','barber','admin'));

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema='public' and table_name='profiles' and column_name='is_admin') then
    update public.profiles set role = 'admin' where is_admin = true;
    alter table public.profiles drop column is_admin cascade;
  end if;
end $$;

-- celulares antigos sem formato válido são descartados antes da regra nova
update public.profiles set phone = null where phone is not null and phone !~ '^\+55[1-9][0-9]9?[0-9]{8}$';
alter table public.profiles drop constraint if exists profiles_phone_format;
alter table public.profiles add constraint profiles_phone_format check (phone is null or phone ~ '^\+55[1-9][0-9]9?[0-9]{8}$');
create unique index if not exists profiles_phone_unique on public.profiles(phone) where phone is not null;
create unique index if not exists profiles_email_unique on public.profiles(lower(email)) where email is not null;

alter table public.profiles enable row level security;
drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists profiles_read on public.profiles;
drop policy if exists profiles_update_self on public.profiles;

-- Cliente só pode alterar nome e celular. Papel nunca é alterável pelo próprio usuário.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create or replace function public.normalize_phone(p text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p is null then null
    when length(regexp_replace(p, '\D', '', 'g')) in (10, 11) then '+55' || regexp_replace(p, '\D', '', 'g')
    when length(regexp_replace(p, '\D', '', 'g')) in (12, 13) and regexp_replace(p, '\D', '', 'g') like '55%' then '+' || regexp_replace(p, '\D', '', 'g')
    else null end
$$;

create or replace function public.current_role_name()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'anon')
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('barber','admin'))
$$;

-- ---------------------------------------------------------------
-- Barbeiros e serviços
-- ---------------------------------------------------------------
create table if not exists public.barbers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 60),
  specialty text,
  bio text,
  photo_url text,
  sort_order int not null default 0,
  active boolean not null default true,
  user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.my_barber_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.barbers where user_id = auth.uid()
$$;

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 60),
  description text,
  duration_min int not null check (duration_min between 10 and 240),
  price_cents int not null check (price_cents >= 0),
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.barbers enable row level security;
alter table public.services enable row level security;

drop policy if exists barbers_read on public.barbers;
create policy barbers_read on public.barbers for select using (active or public.is_staff());
drop policy if exists barbers_admin_write on public.barbers;
create policy barbers_admin_write on public.barbers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists services_read on public.services;
create policy services_read on public.services for select using (active or public.is_staff());
drop policy if exists services_admin_write on public.services;
create policy services_admin_write on public.services for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.barbers, public.services from anon, authenticated;
grant select on public.barbers, public.services to anon, authenticated;
grant insert, update, delete on public.services to authenticated;
-- o vínculo de conta do barbeiro (user_id) é feito só pela função set_staff_role
grant delete on public.barbers to authenticated;
grant insert (name, specialty, bio, photo_url, sort_order, active) on public.barbers to authenticated;
grant update (name, specialty, bio, photo_url, sort_order, active) on public.barbers to authenticated;

-- ---------------------------------------------------------------
-- Horário de funcionamento (0 = domingo … 6 = sábado)
-- ---------------------------------------------------------------
create table if not exists public.business_hours (
  weekday int primary key check (weekday between 0 and 6),
  opens time,
  closes time,
  break_start time,
  break_end time
);
alter table public.business_hours enable row level security;
drop policy if exists hours_read on public.business_hours;
create policy hours_read on public.business_hours for select using (true);
drop policy if exists hours_admin on public.business_hours;
create policy hours_admin on public.business_hours for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.business_hours from anon, authenticated;
grant select on public.business_hours to anon, authenticated;
grant update on public.business_hours to authenticated;

insert into public.business_hours (weekday, opens, closes, break_start, break_end) values
  (0, null, null, null, null),
  (1, '09:00', '19:00', '12:00', '13:00'),
  (2, '09:00', '19:00', '12:00', '13:00'),
  (3, '09:00', '19:00', '12:00', '13:00'),
  (4, '09:00', '19:00', '12:00', '13:00'),
  (5, '09:00', '19:00', '12:00', '13:00'),
  (6, '09:00', '19:00', '12:00', '13:00')
on conflict (weekday) do nothing;

-- ---------------------------------------------------------------
-- Agendamentos e bloqueios de agenda
-- ---------------------------------------------------------------
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references auth.users(id) on delete cascade,
  barber_id uuid not null references public.barbers(id) on delete restrict,
  service_id uuid not null references public.services(id) on delete restrict,
  service_name text not null,
  price_cents int not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'confirmed'
    check (status in ('confirmed','completed','no_show','cancelled')),
  client_name text not null,
  client_phone text,
  notes text check (notes is null or length(notes) <= 280),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  constraint appointments_no_overlap exclude using gist (
    barber_id with =, tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status <> 'cancelled')
);
create index if not exists appointments_client_idx on public.appointments(client_id, starts_at);
create index if not exists appointments_day_idx on public.appointments(starts_at);

create table if not exists public.schedule_blocks (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text check (reason is null or length(reason) <= 120),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

alter table public.appointments enable row level security;
alter table public.schedule_blocks enable row level security;

drop policy if exists appointments_read on public.appointments;
create policy appointments_read on public.appointments for select to authenticated using (
  client_id = auth.uid() or public.is_admin() or barber_id = public.my_barber_id()
);

drop policy if exists blocks_read on public.schedule_blocks;
create policy blocks_read on public.schedule_blocks for select to authenticated using (public.is_staff());
drop policy if exists blocks_write on public.schedule_blocks;
create policy blocks_write on public.schedule_blocks for insert to authenticated
  with check (public.is_admin() or barber_id = public.my_barber_id());
drop policy if exists blocks_delete on public.schedule_blocks;
create policy blocks_delete on public.schedule_blocks for delete to authenticated
  using (public.is_admin() or barber_id = public.my_barber_id());

-- Agendamentos só mudam pelas funções abaixo (regras de negócio no servidor)
revoke all on public.appointments from anon, authenticated;
grant select on public.appointments to authenticated;
revoke all on public.schedule_blocks from anon, authenticated;
grant select, insert, delete on public.schedule_blocks to authenticated;

-- ---------------------------------------------------------------
-- Novo usuário → perfil
-- ---------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare ph text := public.normalize_phone(new.raw_user_meta_data->>'phone');
begin
  -- cadastro que nunca confirmou o e-mail não segura o celular de ninguém
  if ph is not null then
    update public.profiles p set phone = null
      from auth.users u
     where u.id = p.id and p.phone = ph and u.email_confirmed_at is null;
  end if;

  insert into public.profiles (id, email, phone, full_name)
  values (
    new.id,
    lower(new.email),
    ph,
    nullif(trim(new.raw_user_meta_data->>'full_name'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Verifica se o celular já tem conta (usado no cadastro)
create or replace function public.phone_available(p_phone text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.normalize_phone(p_phone) is not null
     and not exists (
       select 1 from public.profiles p join auth.users u on u.id = p.id
        where p.phone = public.normalize_phone(p_phone) and u.email_confirmed_at is not null)
$$;

-- ---------------------------------------------------------------
-- Disponibilidade
-- ---------------------------------------------------------------
create or replace function public.get_available_slots(p_barber uuid, p_service uuid, p_date date)
returns table (slot text)
language plpgsql stable security definer set search_path = '' as $$
declare
  tz constant text := 'America/Sao_Paulo';
  h record;
  dur int;
  t time;
  s timestamptz;
  e timestamptz;
begin
  select duration_min into dur from public.services where id = p_service and active;
  if dur is null then return; end if;
  if not exists (select 1 from public.barbers where id = p_barber and active) then return; end if;
  if p_date < (now() at time zone tz)::date or p_date > (now() at time zone tz)::date + 60 then return; end if;

  select * into h from public.business_hours where weekday = extract(dow from p_date)::int;
  if h.opens is null then return; end if;

  t := h.opens;
  while t + make_interval(mins => dur) <= h.closes loop
    s := (p_date + t) at time zone tz;
    e := s + make_interval(mins => dur);
    if s > now() + interval '30 minutes'
       and not (h.break_start is not null and t < h.break_end and t + make_interval(mins => dur) > h.break_start)
       and not exists (
         select 1 from public.appointments a
         where a.barber_id = p_barber and a.status <> 'cancelled'
           and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(s, e, '[)'))
       and not exists (
         select 1 from public.schedule_blocks b
         where b.barber_id = p_barber
           and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(s, e, '[)'))
    then
      slot := to_char(t, 'HH24:MI');
      return next;
    end if;
    t := t + interval '30 minutes';
  end loop;
end;
$$;

-- ---------------------------------------------------------------
-- Agendar / cancelar / mudar status
-- ---------------------------------------------------------------
create or replace function public.book_appointment(p_barber uuid, p_service uuid, p_date date, p_time text, p_notes text default null)
returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare
  tz constant text := 'America/Sao_Paulo';
  svc public.services;
  prof public.profiles;
  s timestamptz;
  result public.appointments;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta para agendar.' using errcode = 'P0001';
  end if;

  select * into prof from public.profiles where id = auth.uid();
  if prof.full_name is null or prof.phone is null then
    raise exception 'Complete seu nome e celular em Minha conta antes de agendar.' using errcode = 'P0001';
  end if;

  select * into svc from public.services where id = p_service and active;
  if svc.id is null then
    raise exception 'Serviço indisponível.' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.get_available_slots(p_barber, p_service, p_date) x where x.slot = p_time) then
    raise exception 'Esse horário não está mais disponível. Escolha outro.' using errcode = 'P0001';
  end if;

  if (select count(*) from public.appointments
      where client_id = auth.uid() and status = 'confirmed' and starts_at > now()) >= 3 then
    raise exception 'Você já tem 3 horários marcados. Cancele um para marcar outro.' using errcode = 'P0001';
  end if;

  s := (p_date + p_time::time) at time zone tz;

  begin
    insert into public.appointments
      (client_id, barber_id, service_id, service_name, price_cents, starts_at, ends_at, client_name, client_phone, notes)
    values
      (auth.uid(), p_barber, svc.id, svc.name, svc.price_cents, s, s + make_interval(mins => svc.duration_min),
       prof.full_name, prof.phone, nullif(trim(p_notes), ''))
    returning * into result;
  exception when exclusion_violation then
    raise exception 'Esse horário acabou de ser ocupado. Escolha outro.' using errcode = 'P0001';
  end;

  return result;
end;
$$;

create or replace function public.cancel_appointment(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  select * into a from public.appointments where id = p_id;
  if a.id is null then raise exception 'Agendamento não encontrado.' using errcode = 'P0001'; end if;
  if a.status <> 'confirmed' then raise exception 'Esse agendamento não pode mais ser cancelado.' using errcode = 'P0001'; end if;

  if public.is_admin() or coalesce(a.barber_id = public.my_barber_id(), false) then
    null;
  elsif a.client_id = auth.uid() then
    if a.starts_at < now() + interval '2 hours' then
      raise exception 'Cancelamentos online só até 2 horas antes. Fale com a barbearia.' using errcode = 'P0001';
    end if;
  else
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;

  update public.appointments set status = 'cancelled', cancelled_at = now() where id = p_id;
end;
$$;

create or replace function public.set_appointment_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  if p_status not in ('confirmed','completed','no_show','cancelled') then
    raise exception 'Status inválido.' using errcode = 'P0001';
  end if;
  select * into a from public.appointments where id = p_id;
  if a.id is null then raise exception 'Agendamento não encontrado.' using errcode = 'P0001'; end if;
  if not (public.is_admin() or coalesce(a.barber_id = public.my_barber_id(), false)) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  update public.appointments
     set status = p_status,
         cancelled_at = case when p_status = 'cancelled' then now() else null end
   where id = p_id;
end;
$$;

-- ---------------------------------------------------------------
-- Equipe (somente admin)
-- ---------------------------------------------------------------
create or replace function public.list_staff()
returns table (id uuid, email text, phone text, full_name text, role text, barber_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  return query
    select p.id, p.email, p.phone, p.full_name, p.role, b.id
    from public.profiles p left join public.barbers b on b.user_id = p.id
    where p.role in ('barber','admin')
    order by p.role, p.full_name;
end;
$$;

create or replace function public.set_staff_role(p_login text, p_role text, p_barber uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if not public.is_admin() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if p_role not in ('client','barber','admin') then raise exception 'Papel inválido.' using errcode = 'P0001'; end if;

  select id into uid from public.profiles
   where lower(email) = lower(trim(p_login)) or phone = public.normalize_phone(p_login)
   limit 1;
  if uid is null then
    raise exception 'Nenhuma conta com esse e-mail ou celular. A pessoa precisa criar a conta no site primeiro.' using errcode = 'P0001';
  end if;
  if uid = auth.uid() and p_role <> 'admin' then
    raise exception 'Você não pode remover o próprio acesso de administrador.' using errcode = 'P0001';
  end if;

  update public.profiles set role = p_role where id = uid;
  update public.barbers set user_id = null where user_id = uid;
  if p_barber is not null then
    update public.barbers set user_id = uid where id = p_barber;
  end if;
end;
$$;

-- ---------------------------------------------------------------
-- Login com celular + senha
-- Confere a senha no próprio banco e só devolve o e-mail da conta
-- se a senha estiver certa. O navegador então entra normalmente com e-mail + senha.
-- 5 senhas erradas seguidas bloqueiam o número por 15 minutos.
-- ---------------------------------------------------------------
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.login_attempts (
  key text primary key,
  failures int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from anon, authenticated;

create or replace function public.phone_login_email(p_phone text, p_password text)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  ph text := public.normalize_phone(p_phone);
  k text;
  att public.login_attempts;
  u record;
begin
  if ph is null or p_password is null or length(p_password) > 128 then return null; end if;
  k := 'phone:' || ph;

  select * into att from public.login_attempts where key = k;
  if att.locked_until is not null and att.locked_until > now() then
    return 'locked';
  end if;

  select au.email, au.encrypted_password into u
    from public.profiles p join auth.users au on au.id = p.id
   where p.phone = ph;

  if u.email is not null and u.encrypted_password is not null
     and extensions.crypt(p_password, u.encrypted_password) = u.encrypted_password then
    delete from public.login_attempts where key = k;
    return u.email;
  end if;

  insert into public.login_attempts as la (key, failures, locked_until, updated_at)
  values (k, 1, null, now())
  on conflict (key) do update set
    failures = case when la.locked_until is not null then 1 else la.failures + 1 end,
    locked_until = case when (case when la.locked_until is not null then 1 else la.failures + 1 end) >= 5
                        then now() + interval '15 minutes' else null end,
    updated_at = now();
  -- zera o contador depois de travar, para começar de novo quando liberar
  update public.login_attempts set failures = 0 where key = k and locked_until is not null;
  return null;
end;
$$;

-- ---------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function public.get_available_slots(uuid, uuid, date) to anon, authenticated;
grant execute on function public.phone_available(text) to anon, authenticated;
grant execute on function public.phone_login_email(text, text) to anon, authenticated;
grant execute on function public.normalize_phone(text) to anon, authenticated;
grant execute on function public.book_appointment(uuid, uuid, date, text, text) to authenticated;
grant execute on function public.cancel_appointment(uuid) to authenticated;
grant execute on function public.set_appointment_status(uuid, text) to authenticated;
grant execute on function public.list_staff() to authenticated;
grant execute on function public.set_staff_role(text, text, uuid) to authenticated;
grant execute on function public.current_role_name() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_staff() to anon, authenticated;
grant execute on function public.my_barber_id() to authenticated;

-- ---------------------------------------------------------------
-- Conteúdo inicial
-- ---------------------------------------------------------------
insert into public.services (name, description, duration_min, price_cents, sort_order)
select * from (values
  ('Corte', 'Tesoura ou máquina, lavagem e finalização.', 45, 5000, 1),
  ('Barba', 'Desenho, navalha e toalha quente.', 30, 3500, 2),
  ('Corte + barba', 'O serviço completo.', 75, 7500, 3)
) v(name, description, duration_min, price_cents, sort_order)
where not exists (select 1 from public.services);

insert into public.barbers (name, specialty, bio, photo_url, sort_order)
select * from (values
  ('João Bicca', 'Degradê e cortes modernos', 'Referência em estilo urbano e acabamento preciso.', 'assets/img/lucas.png', 1),
  ('Andre Cruz', 'Cortes autorais', 'Texturas, desenhos e tendências de fora.', 'assets/img/isaias.png', 2),
  ('Luis Eduardo', 'Degradê', 'Transições limpas e acabamento na navalha.', 'assets/img/matheus.png', 3),
  ('Bruno Nunes', 'Clássico e barba', 'Técnica tradicional com leitura de streetwear.', 'assets/img/caio.png', 4)
) v(name, specialty, bio, photo_url, sort_order)
where not exists (select 1 from public.barbers);
