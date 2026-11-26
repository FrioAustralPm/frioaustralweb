-- Frío Austral: textos, horario y datos de contacto del sitio editables desde el panel del equipo (equipo.html › Páginas del sitio).
-- Migración ADITIVA. NO APLICADA EN PRODUCCIÓN: requiere el OK de Mathias para correrla en kgxwjywupnnvceyziymj.
-- No borra ni modifica tablas, políticas ni datos existentes.
-- Mismo criterio que site_media: el HTML del sitio es el valor por defecto. Sin filas en esta tabla, el sitio se ve igual que hoy.
--   id   = clave del catálogo assets/fa-textos.js (p. ej. 'taller.012', 'comun.pie-a-tienda')
--          o un ajuste: 'ajustes.horario' (JSON del horario) y 'ajustes.contacto' (JSON con teléfonos y dirección).
--   body = texto plano (el sitio lo pinta con textContent, nunca como HTML).
-- Lectura pública (son textos que ya ve cualquier visitante). Escritura: solo el equipo (fila en public.admins).
-- /api/admin escribe con la service role después de comprobar que la cuenta es del equipo; las políticas de abajo
-- además impiden que cualquier otra cuenta escriba directo con su token.

create table if not exists public.site_texts (
  id text primary key check (id ~ '^[a-z]+\.[a-z0-9-]{1,60}$'),
  body text not null check (char_length(body) between 1 and 4000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.site_texts enable row level security;

drop policy if exists "site_texts_select_publico" on public.site_texts;
create policy "site_texts_select_publico" on public.site_texts
  for select to anon, authenticated using (true);

drop policy if exists "site_texts_insert_equipo" on public.site_texts;
create policy "site_texts_insert_equipo" on public.site_texts
  for insert to authenticated
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

drop policy if exists "site_texts_update_equipo" on public.site_texts;
create policy "site_texts_update_equipo" on public.site_texts
  for update to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

drop policy if exists "site_texts_delete_equipo" on public.site_texts;
create policy "site_texts_delete_equipo" on public.site_texts
  for delete to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

-- Privilegios mínimos: el visitante solo lee; las cuentas solo pueden escribir si las políticas lo permiten (equipo).
revoke all on public.site_texts from anon, authenticated;
grant select on public.site_texts to anon, authenticated;
grant insert, update, delete on public.site_texts to authenticated;
grant select, insert, update, delete on public.site_texts to service_role;
