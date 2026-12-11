-- Free AI session sign-ups from centriai.com. Run once in the Supabase SQL editor.
create table if not exists public.session_signups (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  email       text not null,
  industry    text not null,
  areas       text[] not null default '{}',
  goals       text,
  problems    text,
  source      text,
  user_agent  text
);

create index if not exists session_signups_created_at_idx on public.session_signups (created_at desc);

-- Only the server (service role key) can read or write. No public access.
alter table public.session_signups enable row level security;

-- If the table already exists without it:
alter table public.session_signups add column if not exists goals text;
alter table public.session_signups add column if not exists problems text;
