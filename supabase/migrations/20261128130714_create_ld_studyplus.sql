-- 適用済み（2026-11-28, Supabase プロジェクト aowozgaddvxfrmxvhdms、migration: create_ld_studyplus）。記録用の写し。
-- 別のセッションが適用したもの。この写しは適用後のデータベースの定義（列・制約・索引・RLS・ビュー）から書き起こした。
-- LifeDashboard「学び」: Studyplus の学習記録（1行＝1回の記録）。コメントは個人的な内容を含むので、CSV はリポジトリに置かない
create table public.ld_studyplus_records (
  record_id bigint not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  start_time time,
  material_code text not null default '',
  material_title text not null default '',
  material_type text not null default '',
  duration_sec integer not null default 0,
  amount numeric,
  unit text not null default '',
  comment text not null default '',
  recorded_at timestamptz,
  imported_at timestamptz not null default now(),
  primary key (user_id, record_id)
);
comment on table public.ld_studyplus_records is 'LifeDashboard: Studyplus の学習記録（1行＝1回の記録）。record_id は Studyplus の ID。date・start_time は日本時間。duration_sec は秒。material_type は itunes_app / amazon / private など';
create index ld_studyplus_records_user_date on public.ld_studyplus_records(user_id, date);

alter table public.ld_studyplus_records enable row level security;
create policy "own rows" on public.ld_studyplus_records for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 日別×教材の集計。security_invoker なので、読む人の RLS（自分の行だけ）がそのまま効く
create view public.ld_studyplus_daily with (security_invoker = true) as
  select user_id, date, material_code, material_title, material_type,
    sum(duration_sec)::integer as duration_sec,
    round(sum(duration_sec)::numeric / 60.0, 1) as minutes,
    sum(amount) as amount,
    max(unit) as unit,
    count(*)::integer as records
  from public.ld_studyplus_records
  group by user_id, date, material_code, material_title, material_type;
comment on view public.ld_studyplus_daily is 'LifeDashboard: Studyplus の日別×教材の集計（ld_studyplus_records から。RLS は元のテーブルに従う）';
