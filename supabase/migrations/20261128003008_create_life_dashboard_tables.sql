-- 適用済み（2026-11-28, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- LifeDashboard（ld_ プレフィックス）: LifeLog（tb_）と同じアカウントで相互参照する
create table public.ld_profile (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null default '',
  birthday date,
  life_expectancy int not null default 90 check (life_expectancy between 40 and 130),
  retire_age int not null default 65 check (retire_age between 30 and 100),
  vision text not null default '',
  mission text not null default '',
  annual_theme text not null default '',
  core_values text[] not null default '{}',
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
comment on table public.ld_profile is 'LifeDashboard: 本人プロフィール・ビジョン・設定';

create table public.ld_people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  relation text not null default 'child' check (relation in ('partner','child','parent','sibling','other')),
  birthday date,
  color text not null default '#2a78d6',
  position double precision not null default 0,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
comment on table public.ld_people is 'LifeDashboard: 家族・大切な人（未来年表・残り時間・教育費に使う）';

create table public.ld_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  date date not null,
  category text not null default 'life',
  person_id uuid references public.ld_people(id) on delete set null,
  score int check (score between -5 and 5),
  cost numeric,
  note text not null default '',
  prep jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_events is 'LifeDashboard: 人生の出来事（過去=振り返り年表/人生曲線, 未来=未来年表/カウントダウン）。cost は万円（未来の支出はキャッシュフローに反映）';

create table public.ld_career (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  start_date date not null,
  end_date date,
  org text not null default '',
  role text not null default '',
  summary text not null default '',
  achievements text not null default '',
  learnings text not null default '',
  skills text[] not null default '{}',
  satisfaction int check (satisfaction between 1 and 10),
  created_at timestamptz not null default now()
);
comment on table public.ld_career is 'LifeDashboard: キャリア棚卸（職歴・役割・成果・学び）';

create table public.ld_skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  category text not null default '',
  level int not null default 1 check (level between 0 and 5),
  target_level int not null default 3 check (target_level between 0 and 5),
  note text not null default '',
  position double precision not null default 0,
  created_at timestamptz not null default now()
);
comment on table public.ld_skills is 'LifeDashboard: スキルの棚卸（現在レベルと目標）';

create table public.ld_list_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  list text not null check (list in ('bucket','book','watch','place','other')),
  title text not null,
  subtitle text not null default '',
  category text not null default '',
  status text not null default 'todo' check (status in ('todo','doing','done','dropped')),
  priority int not null default 2 check (priority between 1 and 3),
  target_date date,
  done_at date,
  rating int check (rating between 1 and 5),
  note text not null default '',
  url text not null default '',
  data jsonb not null default '{}'::jsonb,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_list_items is 'LifeDashboard: やりたいこと・読みたい本などのリスト（list で種類を区別）';

create table public.ld_quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null default 'quote' check (kind in ('quote','principle')),
  text text not null,
  author text not null default '',
  source text not null default '',
  category text not null default '',
  pinned boolean not null default false,
  note text not null default '',
  created_at timestamptz not null default now()
);
comment on table public.ld_quotes is 'LifeDashboard: 名言集（quote）と自分の心得（principle）';

create table public.ld_risks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  category text not null default 'other',
  likelihood int not null default 3 check (likelihood between 1 and 5),
  impact int not null default 3 check (impact between 1 and 5),
  status text not null default 'open' check (status in ('open','mitigating','done','accepted')),
  mitigation text not null default '',
  indicator text not null default '',
  note text not null default '',
  review_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_risks is 'LifeDashboard: リスク台帳（発生可能性×影響度、対策、早期警戒指標）';

create table public.ld_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  area text not null default 'growth',
  horizon text not null default '1y' check (horizon in ('life','10y','3y','1y','q')),
  target_date date,
  progress int not null default 0 check (progress between 0 and 100),
  status text not null default 'active' check (status in ('active','done','paused','dropped')),
  why text not null default '',
  next_action text not null default '',
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_goals is 'LifeDashboard: 目標（人生・10年・3年・今年・四半期）';

create table public.ld_wheel (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null default current_date,
  scores jsonb not null default '{}'::jsonb,
  note text not null default '',
  created_at timestamptz not null default now()
);
comment on table public.ld_wheel is 'LifeDashboard: ライフバランス（人生の輪）の自己評価スナップショット';

create table public.ld_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  kind text not null default 'cash' check (kind in ('cash','invest','pension','realestate','insurance','other','loan','debt')),
  position double precision not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
comment on table public.ld_accounts is 'LifeDashboard: 個人バランスシートの科目（資産・負債）';

create table public.ld_balances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid not null references public.ld_accounts(id) on delete cascade,
  as_of date not null,
  amount numeric not null,
  created_at timestamptz not null default now(),
  unique (account_id, as_of)
);
comment on table public.ld_balances is 'LifeDashboard: 科目ごとの残高（万円）の記録';

create table public.ld_cf_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null default '基本プラン',
  params jsonb not null default '{}'::jsonb,
  is_default boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_cf_plans is 'LifeDashboard: 将来キャッシュフロー計画の前提（収入・支出・運用・イベント）';

-- iPhone ヘルスケアなどの日次データ（LifeLog / 取り込み用 Edge Function が書き、LifeDashboard が読む）
create table public.health_metrics_daily (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  metric text not null,
  value numeric not null,
  unit text not null default '',
  source text not null default 'manual',
  updated_at timestamptz not null default now(),
  unique (user_id, day, metric)
);
comment on table public.health_metrics_daily is '日次の健康指標（steps, sleep_hours, weight_kg, resting_hr, active_kcal など）。iPhone ヘルスケアから取り込む想定';

create table public.health_ingest_tokens (
  token_hash text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null default 'iPhone',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
comment on table public.health_ingest_tokens is 'ヘルスケア取り込み用トークン（SHA-256 ハッシュのみ保存）';

-- インデックス
create index ld_people_user_idx on public.ld_people(user_id);
create index ld_events_user_date_idx on public.ld_events(user_id, date);
create index ld_events_person_idx on public.ld_events(person_id);
create index ld_career_user_idx on public.ld_career(user_id);
create index ld_skills_user_idx on public.ld_skills(user_id);
create index ld_list_items_user_list_idx on public.ld_list_items(user_id, list);
create index ld_quotes_user_idx on public.ld_quotes(user_id);
create index ld_risks_user_idx on public.ld_risks(user_id);
create index ld_goals_user_idx on public.ld_goals(user_id);
create index ld_wheel_user_day_idx on public.ld_wheel(user_id, day);
create index ld_accounts_user_idx on public.ld_accounts(user_id);
create index ld_balances_user_idx on public.ld_balances(user_id, as_of);
create index ld_cf_plans_user_idx on public.ld_cf_plans(user_id);
create index health_metrics_daily_user_day_idx on public.health_metrics_daily(user_id, day);
create index health_ingest_tokens_user_idx on public.health_ingest_tokens(user_id);

-- RLS: 自分の行だけ（LifeLog の tb_ テーブルと同じ方針）
do $$
declare t text;
begin
  foreach t in array array['ld_profile','ld_people','ld_events','ld_career','ld_skills','ld_list_items','ld_quotes','ld_risks','ld_goals','ld_wheel','ld_accounts','ld_balances','ld_cf_plans','health_metrics_daily','health_ingest_tokens']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;
