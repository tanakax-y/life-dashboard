-- 適用済み（2026-11-28, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- LifeDashboard「学び」: 学習ロードマップ（年月 × テーマ）。日々の記録は LifeLog（tb_）を読むだけ
create table public.ld_learn_subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#2a78d6',
  keywords text[] not null default '{}',
  target_days int check (target_days between 0 and 31),
  target_hours numeric check (target_hours >= 0),
  archived boolean not null default false,
  note text not null default '',
  position double precision not null default 0,
  created_at timestamptz not null default now()
);
comment on table public.ld_learn_subjects is 'LifeDashboard: 学びのテーマ（ロードマップの列）。keywords に合う LifeLog の項目・アクションを自動で集計。target_days / target_hours は月の目標';

create table public.ld_learn_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subject_id uuid not null references public.ld_learn_subjects(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  day date,
  kind text not null default 'plan' check (kind in ('plan','exam','book','result','note')),
  title text not null,
  status text not null default 'planned' check (status in ('planned','done','skipped')),
  important boolean not null default false,
  score numeric,
  passed boolean,
  detail text not null default '',
  goal_id uuid references public.ld_goals(id) on delete set null,
  list_item_id uuid references public.ld_list_items(id) on delete set null,
  note text not null default '',
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_learn_entries is 'LifeDashboard: ロードマップのマス（予定・受験・本・結果・メモ）。month は月初。exam は score（点数）と passed（合否）';

create table public.ld_learn_memos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  start_month date not null check (extract(day from start_month) = 1),
  end_month date check (end_month is null or (extract(day from end_month) = 1 and end_month >= start_month)),
  subject_id uuid references public.ld_learn_subjects(id) on delete set null,
  title text not null default '',
  body text not null default '',
  important boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_learn_memos is 'LifeDashboard: 期間ごとの方針メモ（学び方・戦略）';

create index ld_learn_subjects_user_idx on public.ld_learn_subjects(user_id);
create index ld_learn_entries_user_month_idx on public.ld_learn_entries(user_id, month);
create index ld_learn_entries_subject_idx on public.ld_learn_entries(subject_id);
create index ld_learn_entries_goal_idx on public.ld_learn_entries(goal_id);
create index ld_learn_entries_list_item_idx on public.ld_learn_entries(list_item_id);
create index ld_learn_memos_user_idx on public.ld_learn_memos(user_id, start_month);
create index ld_learn_memos_subject_idx on public.ld_learn_memos(subject_id);

-- RLS: 自分の行だけ（ほかの ld_ テーブルと同じ）
do $$
declare t text;
begin
  foreach t in array array['ld_learn_subjects','ld_learn_entries','ld_learn_memos']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;
