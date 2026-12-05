-- 価値観ワーク（夢・目標 → 価値観ワーク）。コヴィー『7つの習慣』などの手法で価値観を棚卸し、ミッション・ステートメントにまとめる
-- kind ごとに1行＝1件（あこがれの人物・インタビュー・影響の輪の項目・役割・マトリクスの活動・ミッションの版）。
-- 1つだけ持つシート（価値観の洗い出し・終わりを思い描く・刃を研ぐ・時間の配分・ミッションの下書き）も同じ表に kind で1行
create table public.ld_value_work (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('model','values','interview','circle','eulogy','role','sharpen','matrix','share','mission','mission_v')),
  title text not null default '',
  body text not null default '',
  data jsonb not null default '{}'::jsonb,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_value_work is 'LifeDashboard: 価値観ワーク。kind=model（あこがれの人物）/values（価値観の洗い出し：picked・kept・notes）/interview（インタビュー：answers）/circle（影響の輪と関心の輪：ring）/eulogy（葬儀・80歳の誕生日のスピーチ）/role（役割と目標：goal_id で ld_goals とつなぐ）/sharpen（刃を研ぐ）/matrix（時間管理のマトリクスの活動：q=1〜4）/share（4つの領域の時間配分）/mission（ミッション・ステートメントの下書き）/mission_v（残した版）';
create index ld_value_work_user_kind_idx on public.ld_value_work(user_id, kind);
alter table public.ld_value_work enable row level security;
create policy "own rows" on public.ld_value_work for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
