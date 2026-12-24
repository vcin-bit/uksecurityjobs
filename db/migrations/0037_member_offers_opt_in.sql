-- Member offers and news emails: off unless the officer ticks the box in the app.
alter table public.candidates
  add column if not exists member_offers_opt_in boolean not null default false,
  add column if not exists member_offers_opt_in_at timestamptz,
  add column if not exists member_offers_wording_version text;
