-- =====================================================================
-- Migración 001: RLS de catálogos y alias de usuario
-- Proyecto: PERMUTAS-BO
-- Va después de: 20261219000000_init.sql (migración 000)
--
-- Estado: ya se aplicó a mano en el SQL Editor de Supabase.
-- Este archivo solo deja el registro en la carpeta del proyecto.
-- NO lo vuelvas a ejecutar en esa base: daría error porque las
-- políticas y la restricción ya existen.
--
-- Contenido:
--   1) Activa RLS en los catálogos públicos (sectors, departments,
--      sector_fields) con una política de solo lectura.
--   2) Cambia el formato del alias de usuario a "Usuario #123456"
--      (6 cifras, único) y agrega la restricción de unicidad.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1) RLS en catálogos
-- Los catálogos son datos públicos de solo lectura. El init ya les quitó
-- todos los permisos salvo select; aquí se activa RLS y se declara de
-- forma explícita que cualquiera (anon o autenticado) puede leerlos.
-- ---------------------------------------------------------------------
alter table sectors       enable row level security;
alter table departments   enable row level security;
alter table sector_fields enable row level security;

create policy cat_read on sectors       for select to anon, authenticated using (true);
create policy cat_read on departments   for select to anon, authenticated using (true);
create policy cat_read on sector_fields for select to anon, authenticated using (true);


-- ---------------------------------------------------------------------
-- 2) Alias de usuario: "Usuario #" + 6 cifras
-- Reemplaza el generador original (animal + adjetivo + número).
-- El bucle repite el sorteo hasta encontrar un alias que no exista, así
-- nunca se duplican. Se usa al crear el perfil (trigger handle_new_user).
-- ---------------------------------------------------------------------
create or replace function gen_alias() returns text language plpgsql volatile as $$
declare a text;
begin
  loop
    a := 'Usuario #' || (floor(random()*900000)+100000)::int::text;
    exit when not exists (select 1 from profiles where alias = a);
  end loop;
  return a;
end $$;

-- Renombra los perfiles que ya existían con el formato anterior.
update profiles set alias = gen_alias();

-- La base rechaza cualquier alias repetido.
alter table profiles add constraint profiles_alias_key unique (alias);
