-- 適用済み（2026-12-19, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- LifeDashboard「学び → 毎日の記録」の手入力。LifeLog（tb_）には書かないので、学びの記録はここに残す
create table public.ld_learn_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  subject_id uuid references public.ld_learn_subjects(id) on delete set null,
  minutes numeric check (minutes is null or minutes >= 0),
  title text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_learn_logs is 'LifeDashboard: 学びの手入力（日・テーマ・分・やったこと）。ロードマップの月の実績にも合算';
create index ld_learn_logs_user_day on public.ld_learn_logs(user_id, day);
create index ld_learn_logs_subject on public.ld_learn_logs(subject_id);
alter table public.ld_learn_logs enable row level security;
create policy "own rows" on public.ld_learn_logs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.ld_learn_logs from anon;
grant select, insert, update, delete on public.ld_learn_logs to authenticated;
