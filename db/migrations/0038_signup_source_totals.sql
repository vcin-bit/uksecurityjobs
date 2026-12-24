-- Weekly totals of where new officers heard about the site.
-- Totals only: no candidate id and no exact time, so a source is never saved against a person.
create table if not exists public.signup_source_totals (
  week_start date    not null,
  source     text    not null,
  total      integer not null default 0,
  primary key (week_start, source)
);

alter table public.signup_source_totals enable row level security;
revoke all on public.signup_source_totals from anon, authenticated;

create or replace function public.count_signup_source(p_source text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into signup_source_totals (week_start, source, total)
  values (date_trunc('week', now() at time zone 'Europe/London')::date, p_source, 1)
  on conflict (week_start, source) do update set total = signup_source_totals.total + 1;
$$;

revoke all on function public.count_signup_source(text) from public, anon, authenticated;
grant execute on function public.count_signup_source(text) to service_role;
