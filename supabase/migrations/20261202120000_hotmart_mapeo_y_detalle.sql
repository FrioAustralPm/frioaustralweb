-- Frío Austral: compras de Hotmart que no coinciden con ningún plan.
-- Migración ADITIVA: agrega columnas a hotmart_events y crea una tabla nueva. No borra ni modifica filas existentes.
-- Solo se usa desde /api con la service role (RLS activado y sin políticas para anon/authenticated).

-- Datos del aviso que sirven para identificar el producto y, si hace falta, volver a procesarlo. Sin datos personales extra.
alter table public.hotmart_events add column if not exists product_name text;
alter table public.hotmart_events add column if not exists price_value numeric;
alter table public.hotmart_events add column if not exists price_currency text;
alter table public.hotmart_events add column if not exists approved_at timestamptz;
alter table public.hotmart_events add column if not exists next_charge_at timestamptz;
alter table public.hotmart_events add column if not exists subscriber_code text;
create index if not exists hotmart_events_outcome_idx on public.hotmart_events (outcome);
create index if not exists hotmart_events_transaction_idx on public.hotmart_events (transaction);

-- Qué plan es cada producto u oferta de Hotmart (lo asigna el equipo desde el panel; evita tocar variables del servidor).
create table if not exists public.hotmart_plan_map (
  code text primary key check (length(code) between 1 and 80),
  plan text not null check (plan in ('basico', 'pro', 'premium')),
  created_at timestamptz not null default now(),
  created_by uuid
);
alter table public.hotmart_plan_map enable row level security;
grant select, insert, update, delete on public.hotmart_plan_map to service_role;
revoke all on public.hotmart_plan_map from anon, authenticated;
