-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.
-- The quiz server is the only thing that talks to these tables (using the service role key),
-- so row level security is switched on with no policies: nobody using the public anon key can read or write them.

create table if not exists public.app_state (
  id          text primary key,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);

create table if not exists public.session_archive (
  code      text primary key,
  ended_at  timestamptz not null default now(),
  data      jsonb not null
);

create index if not exists session_archive_ended_at_idx on public.session_archive (ended_at desc);

alter table public.app_state       enable row level security;
alter table public.session_archive enable row level security;

revoke all on public.app_state       from anon, authenticated;
revoke all on public.session_archive from anon, authenticated;
