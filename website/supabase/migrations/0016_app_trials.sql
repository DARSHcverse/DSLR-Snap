-- Free trials, one per booth computer. The app asks /api/app/trial when it starts; the first ask
-- starts the trial, and every later ask (also after reinstalling) gets the same start date back as
-- a signed ticket. `machine_hash` is the same one-way fingerprint the devices table uses: the raw
-- Windows id never leaves the computer. Only the server (service role) reads or writes this table.
create table if not exists public.app_trials (
  machine_hash text primary key check (machine_hash ~ '^[0-9a-f]{64}$'),
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  checks integer not null default 1,
  -- Set from the admin to give one computer more time (e.g. a customer testing before an event).
  extended_until timestamptz
);
create index if not exists app_trials_started_idx on public.app_trials (started_at);
alter table public.app_trials enable row level security; -- no policies: nobody but the server

-- Starts the trial on the first ask; later asks only note that the computer was seen.
create or replace function public.app_trial_check(p_machine text)
returns table (started_at timestamptz, extended_until timestamptz)
language sql
volatile
set search_path = public
as $$
  insert into public.app_trials as t (machine_hash) values (p_machine)
  on conflict (machine_hash) do update set last_seen_at = now(), checks = t.checks + 1
  returning t.started_at, t.extended_until;
$$;

revoke execute on function public.app_trial_check(text) from public, anon, authenticated;
grant execute on function public.app_trial_check(text) to service_role;
