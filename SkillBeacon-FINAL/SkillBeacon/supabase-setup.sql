-- SkillBeacon Supabase PostgreSQL schema.
-- In Supabase Dashboard: SQL Editor -> New query -> paste all of this file -> Run.

create extension if not exists pgcrypto;

create table if not exists public.users (
  _id uuid primary key default gen_random_uuid(),
  usn text not null unique,
  name text not null,
  email text not null unique,
  password text not null,
  branch text not null default 'CSE',
  year integer not null default 4 check (year between 1 and 6),
  can_teach jsonb not null default '[]'::jsonb,
  wants_to_learn jsonb not null default '[]'::jsonb,
  rating numeric not null default 0 check (rating >= 0 and rating <= 5),
  rating_count integer not null default 0 check (rating_count >= 0),
  total_sessions integer not null default 0 check (total_sessions >= 0),
  skill_coins integer not null default 50,
  current_zone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen timestamptz
);

create table if not exists public.zones (
  name text primary key,
  display_name text not null,
  uuid text not null,
  active boolean not null default true
);

create index if not exists users_usn_idx on public.users (usn);
create index if not exists users_current_zone_idx on public.users (current_zone);

insert into public.zones (name, display_name, uuid, active)
values
  ('LIBRARY_ZONE', 'Library', 'LIBRARY_ZONE', true),
  ('LAB_ZONE', 'Computer Lab', 'LAB_ZONE', true),
  ('CANTEEN_ZONE', 'Cafeteria', 'CANTEEN_ZONE', true)
on conflict (name) do update set
  display_name = excluded.display_name,
  uuid = excluded.uuid,
  active = excluded.active;

-- The app talks to these tables only through the trusted Node/Express backend.
-- Enable RLS as a safety default; the server-side Supabase secret key must remain private.
alter table public.users enable row level security;
alter table public.zones enable row level security;

-- Explicit server role access. The backend secret key is stored only in .env.
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.users, public.zones to service_role;

-- No public browser policies are created. Do not expose SUPABASE_SECRET_KEY in React.
