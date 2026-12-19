-- 週次レビュー（夢・目標 → 週次レビュー）。GTD の週次レビューと『7つの習慣』の週ごとの計画を1つに。
-- 1行＝1週（week_start は月曜）。checks は手順ごとの済み、rocks は役割ごとの「次の1週間の大きな石」（role・text・done）、
-- notes はふり返り（good・learn・next）、done_at はレビューを終えた時刻（空はまだ途中）
create table public.ld_weekly_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_start date not null,
  checks jsonb not null default '{}'::jsonb,
  rocks jsonb not null default '[]'::jsonb,
  notes jsonb not null default '{}'::jsonb,
  score smallint check (score between 1 and 5),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week_start)
);
comment on table public.ld_weekly_reviews is 'LifeDashboard: 週次レビュー。1行＝1週（week_start は月曜）。checks＝手順の済み、rocks＝役割ごとの次の1週間の大きな石 [{role,text,done}]、notes＝ふり返り {good,learn,next}、score＝ミッションに沿えたか 1〜5、done_at＝レビューを終えた時刻';
alter table public.ld_weekly_reviews enable row level security;
create policy "own rows" on public.ld_weekly_reviews for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
