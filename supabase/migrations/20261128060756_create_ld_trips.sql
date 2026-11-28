-- LifeDashboard: 旅の記録（行った・行く予定・いつか行きたい）。世界地図・都道府県マップと年表に出す
create table public.ld_trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '',
  status text not null default 'done' check (status in ('done','plan','wish')),
  start_date date,
  end_date date,
  date_precision text not null default 'day' check (date_precision in ('day','month','year')),
  places jsonb not null default '[]'::jsonb,
  people_ids jsonb not null default '[]'::jsonb,
  companions text not null default '',
  kind text not null default 'family',
  rating int check (rating between 1 and 5),
  impression text not null default '',
  note text not null default '',
  cost numeric,
  photo_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
comment on table public.ld_trips is 'LifeDashboard: 旅の記録。places は [{name, country(ISO 3166-1 alpha-2), pref(都道府県コード 01〜47 or null), lat, lng}]。cost は万円（行く予定の旅はキャッシュフローに入る）';
create index ld_trips_user_start_idx on public.ld_trips(user_id, start_date);
alter table public.ld_trips enable row level security;
create policy "own rows" on public.ld_trips for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
