-- =====================================================================
-- Migración 002: Paginación y conteos del mapa
-- Proyecto: PERMUTAS-BO
-- Va después de: 20261219000100_catalog_rls_y_alias.sql (migración 001)
--
-- Descripción:
--   1) Índices para que filtrar y ordenar las permutas siga rápido
--      cuando haya miles de publicaciones (por fecha y por destinos).
--   2) Función public_counts(): cuenta las permutas activas de cada
--      departamento y devuelve solo esas filas. El mapa de Inicio la
--      usa en lugar de descargar todas las permutas, así no choca con
--      el tope de 1.000 filas de la API.
--
-- Es seguro ejecutarla más de una vez (usa "if not exists" y
-- "create or replace").
-- =====================================================================

-- 1) Índices
create index if not exists swaps_list_idx  on swaps (sector_id, status, expires_at, created_at desc);
create index if not exists swaps_wants_gin on swaps using gin (wants);

-- 2) Conteo por departamento (solo permutas activas, vigentes y de cuentas no bloqueadas)
create or replace function public_counts(p_sector text) returns table(dept_code text, n bigint)
language sql stable security definer set search_path=public as $$
select s.dept_code, count(*)
from swaps s join profiles p on p.id = s.user_id
where s.sector_id = p_sector and s.status = 'active' and s.expires_at > now() and not p.blocked
group by s.dept_code $$;

-- Permisos: la pueden llamar visitantes y usuarios, nadie más.
revoke all on function public_counts(text) from public, anon, authenticated;
grant execute on function public_counts(text) to anon, authenticated;
