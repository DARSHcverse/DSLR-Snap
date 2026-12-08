-- "Email me before my trial ends": an address the operator typed into the app, with when they asked.
-- At most two emails go to it (3 days left, then ended); email_log's once-keys enforce that.
alter table public.app_trials add column if not exists reminder_email text
  check (reminder_email is null or (length(reminder_email) <= 254 and reminder_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));
alter table public.app_trials add column if not exists reminder_at timestamptz;
create index if not exists app_trials_reminder_idx on public.app_trials (started_at) where reminder_email is not null;
