-- Permutas BO: esquema inicial. Ejecutar UNA sola vez (SQL Editor o supabase db push).
create table sectors(id text primary key, name text not null, active boolean not null default false);
insert into sectors values ('magisterio','Magisterio',true),('salud','Salud',false);

create table departments(code text primary key, name text not null);
insert into departments values ('LP','La Paz'),('CB','Cochabamba'),('SC','Santa Cruz'),('OR','Oruro'),('PT','Potosí'),('CH','Chuquisaca'),('TJ','Tarija'),('BN','Beni'),('PD','Pando');

-- Campos por sector: el formulario y la validación salen de aquí (sin texto libre).
create table sector_fields(sector_id text references sectors(id), key text, label text not null, options text[], int_min int, int_max int, primary key(sector_id,key));
insert into sector_fields values
('magisterio','level','Nivel',array['Inicial','Primaria','Secundaria','Especial'],null,null),
('magisterio','subject','Materia o área',array['Matemática','Lenguaje','Ciencias Naturales','Ciencias Sociales','Educación Física','Artes Plásticas','Música','Técnica Tecnológica','Inglés','Religión','Educación Inicial','Primaria Comunitaria','Otra'],null,null),
('magisterio','shift','Turno',array['Mañana','Tarde','Noche'],null,null),
('magisterio','hours','Horas',null,1,200);

create table profiles(id uuid primary key references auth.users(id) on delete cascade, alias text not null, color text not null,
 role text not null default 'user' check (role in ('user','moderator','superadmin')), blocked boolean not null default false,
 terms_version text, terms_at timestamptz, created_at timestamptz not null default now());

create function gen_alias() returns text language sql volatile as $$
select (array['Colibrí','Zorro','Cóndor','Vicuña','Llama','Puma','Tucán','Jaguar','Alpaca','Chinchilla'])[1+floor(random()*10)::int]
 ||' '||(array['Valiente','Sereno','Atento','Firme','Claro','Paciente','Ágil','Sabio','Noble','Leal'])[1+floor(random()*10)::int]
 ||' #'||lpad((floor(random()*9000)+1000)::int::text,4,'0') $$;

create function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into profiles(id,alias,color) values (new.id, gen_alias(), (array['#1E4D45','#B3402F','#2F5D8A','#7A5C12','#5B4B8A','#3F6B3A'])[1+floor(random()*6)::int]); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function is_staff() returns boolean language sql stable security definer set search_path=public as $$
select exists(select 1 from profiles where id=auth.uid() and role in ('moderator','superadmin') and not blocked) $$;
create function is_super() returns boolean language sql stable security definer set search_path=public as $$
select exists(select 1 from profiles where id=auth.uid() and role='superadmin' and not blocked) $$;

create table swaps(id uuid primary key default gen_random_uuid(), user_id uuid not null references profiles(id) on delete cascade,
 sector_id text not null references sectors(id), dept_code text not null references departments(code),
 zone text not null check (zone in ('Urbano','Rural')), attrs jsonb not null,
 wants text[] not null check (cardinality(wants) between 1 and 9),
 status text not null default 'active' check (status in ('active','hidden','closed')),
 expires_at timestamptz not null default now()+interval '60 days', created_at timestamptz not null default now());
create index on swaps(status,sector_id,dept_code); create index on swaps(user_id);

create function validate_swap() returns trigger language plpgsql security definer set search_path=public as $$
declare f record; v text; n int;
begin
 if tg_op='INSERT' then
  if not exists(select 1 from sectors where id=new.sector_id and active) then raise exception 'Sector no disponible'; end if;
  if not exists(select 1 from profiles where id=new.user_id and terms_version is not null and not blocked) then raise exception 'Debes aceptar las condiciones'; end if;
  select count(*) into n from swaps where user_id=new.user_id and status in ('active','hidden') and expires_at>now();
  if n>=2 then raise exception 'Máximo 2 permutas activas'; end if;
  new.status:='active'; new.expires_at:=now()+interval '60 days';
 elsif new.user_id<>old.user_id or new.sector_id<>old.sector_id then raise exception 'No permitido'; end if;
 if exists(select 1 from unnest(new.wants) w where w not in (select code from departments)) then raise exception 'Destino inválido'; end if;
 if jsonb_typeof(new.attrs)<>'object' or (select count(*) from jsonb_object_keys(new.attrs))<>(select count(*) from sector_fields where sector_id=new.sector_id) then raise exception 'Campos incompletos'; end if;
 for f in select * from sector_fields where sector_id=new.sector_id loop
  v:=new.attrs->>f.key;
  if v is null then raise exception 'Falta %',f.label; end if;
  if f.options is not null and not (v=any(f.options)) then raise exception 'Valor inválido en %',f.label; end if;
  if f.options is null and (v !~ '^\d{1,3}$' or v::int not between f.int_min and f.int_max) then raise exception 'Número inválido en %',f.label; end if;
 end loop;
 return new;
end $$;
create trigger swaps_validate before insert or update on swaps for each row execute function validate_swap();

-- Invoker: bloquea que el usuario cambie estado/vencimiento desde el navegador.
create function swap_guard() returns trigger language plpgsql as $$
begin
 if current_user in ('authenticated','anon') then
  if old.status='hidden' then raise exception 'Permuta en revisión'; end if;
  if new.status is distinct from old.status and new.status<>'closed' then raise exception 'No permitido'; end if;
  if new.expires_at is distinct from old.expires_at then raise exception 'Usa renovar'; end if;
 end if; return new; end $$;
create trigger swaps_guard before update on swaps for each row execute function swap_guard();

alter table profiles enable row level security;
create policy profiles_own on profiles for select to authenticated using (id=auth.uid());
alter table swaps enable row level security;
create policy swaps_sel on swaps for select to authenticated using (user_id=auth.uid());
create policy swaps_ins on swaps for insert to authenticated with check (user_id=auth.uid());
create policy swaps_upd on swaps for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());

-- Vista pública: sin user_id ni contactos.
create view swaps_public as
select s.id,s.sector_id,s.dept_code,s.zone,s.attrs,s.wants,s.created_at,s.expires_at,p.alias,p.color,p.created_at as member_since
from swaps s join profiles p on p.id=s.user_id where s.status='active' and s.expires_at>now() and not p.blocked;

create table requests(id uuid primary key default gen_random_uuid(), from_swap uuid not null references swaps(id) on delete cascade, to_swap uuid not null references swaps(id) on delete cascade,
 from_user uuid not null references profiles(id), to_user uuid not null references profiles(id),
 status text not null default 'pending' check (status in ('pending','accepted','rejected')), created_at timestamptz not null default now(),
 unique(from_swap,to_swap), check(from_user<>to_user));
create table request_contacts(request_id uuid references requests(id) on delete cascade, user_id uuid references profiles(id),
 channel text not null check (channel in ('whatsapp','email')), value text not null, primary key(request_id,user_id));
create table reports(id uuid primary key default gen_random_uuid(), reporter uuid not null references profiles(id), reported uuid not null references profiles(id),
 request_id uuid references requests(id), reason text not null check (reason in ('dinero','falsa','otro')), created_at timestamptz not null default now(), unique(reporter,reported));
create table invites(code text primary key, created_by uuid not null references profiles(id), expires_at timestamptz not null, used_by uuid, used_at timestamptz);
create table audit_log(id bigserial primary key, actor uuid, action text not null, target text, created_at timestamptz not null default now());
-- Sin políticas: nadie accede directo. Solo vía funciones.
alter table requests enable row level security; alter table request_contacts enable row level security;
alter table reports enable row level security; alter table invites enable row level security; alter table audit_log enable row level security;

create function check_contact(ch text, v text) returns text language plpgsql immutable as $$
begin
 if ch='whatsapp' then v:=regexp_replace(v,'[\s\-\(\)]','','g'); if v !~ '^\+?\d{8,15}$' then raise exception 'Número inválido'; end if;
 elsif ch='email' then v:=lower(trim(v)); if v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v)>120 then raise exception 'Correo inválido'; end if;
 else raise exception 'Medio inválido'; end if; return v; end $$;

create function accept_terms(v text) returns void language sql security definer set search_path=public as $$
update profiles set terms_version=v, terms_at=now() where id=auth.uid() $$;

create function renew_swap(p_id uuid) returns void language sql security definer set search_path=public as $$
update swaps set expires_at=now()+interval '60 days' where id=p_id and user_id=auth.uid() and status='active' $$;

create function request_contact(p_from uuid, p_to uuid, p_ch text, p_v text) returns uuid language plpgsql security definer set search_path=public as $$
declare a swaps; b swaps; rid uuid;
begin
 select * into a from swaps where id=p_from and user_id=auth.uid() and status='active' and expires_at>now();
 select * into b from swaps where id=p_to and status='active' and expires_at>now();
 if a.id is null or b.id is null or a.user_id=b.user_id then raise exception 'Solicitud no válida'; end if;
 if not exists(select 1 from profiles where id=auth.uid() and terms_version is not null and not blocked) then raise exception 'Debes aceptar las condiciones'; end if;
 if (select count(*) from requests where from_user=auth.uid() and created_at>now()-interval '1 day')>=10 then raise exception 'Límite diario de solicitudes'; end if;
 insert into requests(from_swap,to_swap,from_user,to_user) values(p_from,p_to,auth.uid(),b.user_id) returning id into rid;
 insert into request_contacts values(rid,auth.uid(),p_ch,check_contact(p_ch,p_v));
 return rid; end $$;

create function respond_request(p_id uuid, p_accept boolean, p_ch text default null, p_v text default null) returns void language plpgsql security definer set search_path=public as $$
begin
 update requests set status=case when p_accept then 'accepted' else 'rejected' end where id=p_id and to_user=auth.uid() and status='pending';
 if not found then raise exception 'Solicitud no encontrada'; end if;
 if p_accept then insert into request_contacts values(p_id,auth.uid(),p_ch,check_contact(p_ch,p_v)); end if; end $$;

create function get_contact(p_id uuid) returns table(alias text, channel text, value text) language sql stable security definer set search_path=public as $$
select p.alias,c.channel,c.value from requests r join request_contacts c on c.request_id=r.id and c.user_id<>auth.uid()
join profiles p on p.id=c.user_id where r.id=p_id and r.status='accepted' and auth.uid() in (r.from_user,r.to_user) $$;

create function my_requests() returns table(id uuid, direction text, status text, created_at timestamptz, alias text, color text, dept_code text, zone text, attrs jsonb, wants text[])
language sql stable security definer set search_path=public as $$
select r.id, case when r.from_user=auth.uid() then 'sent' else 'received' end, r.status, r.created_at, p.alias, p.color, s.dept_code, s.zone, s.attrs, s.wants
from requests r join profiles p on p.id=case when r.from_user=auth.uid() then r.to_user else r.from_user end
join swaps s on s.id=case when r.from_user=auth.uid() then r.to_swap else r.from_swap end
where auth.uid() in (r.from_user,r.to_user) order by r.created_at desc $$;

create function matches_for(p_id uuid) returns table(id uuid, dept_code text, zone text, attrs jsonb, wants text[], alias text, color text, score int, reasons text[])
language sql stable security definer set search_path=public as $$
with me as (select * from swaps where id=p_id and user_id=auth.uid())
select o.id,o.dept_code,o.zone,o.attrs,o.wants,p.alias,p.color,
 (round(80.0*coalesce(e.n,0)/e.t)+case when o.zone=me.zone then 20 else 0 end)::int,
 coalesce(e.labels,'{}'::text[])||case when o.zone=me.zone then array['Zona'] else '{}'::text[] end
from me join swaps o on o.sector_id=me.sector_id and o.id<>me.id and o.user_id<>me.user_id and o.status='active' and o.expires_at>now()
 and o.dept_code=any(me.wants) and me.dept_code=any(o.wants)
join profiles p on p.id=o.user_id and not p.blocked
cross join lateral (select count(*) filter (where o.attrs->>f.key=me.attrs->>f.key) n, count(*) t,
 array_agg(f.label) filter (where o.attrs->>f.key=me.attrs->>f.key) labels from sector_fields f where f.sector_id=me.sector_id) e
order by 8 desc limit 50 $$;

-- 3 reportes de personas distintas ocultan sus permutas hasta revisión.
create function report_user(p_req uuid, p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare r requests; tgt uuid; n int;
begin
 select * into r from requests where id=p_req and status='accepted' and auth.uid() in (from_user,to_user);
 if r.id is null then raise exception 'No permitido'; end if;
 if (select count(*) from reports where reporter=auth.uid() and created_at>now()-interval '1 day')>=5 then raise exception 'Límite diario de reportes'; end if;
 tgt:=case when r.from_user=auth.uid() then r.to_user else r.from_user end;
 insert into reports(reporter,reported,request_id,reason) values(auth.uid(),tgt,p_req,p_reason) on conflict do nothing;
 select count(distinct reporter) into n from reports where reported=tgt;
 if n>=3 then update swaps set status='hidden' where user_id=tgt and status='active'; end if; end $$;

-- Administración (solo staff). Cada acción queda en audit_log.
create function hide_swap(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin if not is_staff() then raise exception 'No autorizado'; end if;
 update swaps set status='hidden' where id=p_id; insert into audit_log(actor,action,target) values(auth.uid(),'hide_swap',p_id::text); end $$;
create function restore_swap(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin if not is_staff() then raise exception 'No autorizado'; end if;
 update swaps set status='active' where id=p_id and status='hidden'; insert into audit_log(actor,action,target) values(auth.uid(),'restore_swap',p_id::text); end $$;
create function block_user(p_id uuid, p_block boolean) returns void language plpgsql security definer set search_path=public as $$
begin if not is_staff() then raise exception 'No autorizado'; end if;
 update profiles set blocked=p_block where id=p_id and role='user';
 if p_block then update swaps set status='hidden' where user_id=p_id and status='active'; end if;
 insert into audit_log(actor,action,target) values(auth.uid(),'block_user',p_id::text); end $$;
create function create_invite() returns text language plpgsql security definer set search_path=public as $$
declare c text:=substr(replace(gen_random_uuid()::text,'-',''),1,16);
begin if not is_super() then raise exception 'No autorizado'; end if;
 insert into invites values(c,auth.uid(),now()+interval '48 hours'); insert into audit_log(actor,action,target) values(auth.uid(),'create_invite',c); return c; end $$;
create function redeem_invite(p_code text) returns void language plpgsql security definer set search_path=public as $$
begin update invites set used_by=auth.uid(), used_at=now() where code=p_code and used_by is null and expires_at>now();
 if not found then raise exception 'Código inválido o vencido'; end if;
 update profiles set role='moderator' where id=auth.uid() and role='user'; insert into audit_log(actor,action,target) values(auth.uid(),'redeem_invite',p_code); end $$;
create function revoke_moderator(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin if not is_super() then raise exception 'No autorizado'; end if;
 update profiles set role='user' where id=p_id and role='moderator'; insert into audit_log(actor,action,target) values(auth.uid(),'revoke_moderator',p_id::text); end $$;

-- Permisos mínimos: todo cerrado salvo lo listado.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;
grant select on swaps_public, sectors, departments, sector_fields to anon, authenticated;
grant select, insert, update on swaps to authenticated;
grant select on profiles to authenticated;
grant execute on function accept_terms(text), renew_swap(uuid), request_contact(uuid,uuid,text,text), respond_request(uuid,boolean,text,text),
 get_contact(uuid), my_requests(), matches_for(uuid), report_user(uuid,text), hide_swap(uuid), restore_swap(uuid), block_user(uuid,boolean),
 create_invite(), redeem_invite(text), revoke_moderator(uuid) to authenticated;
