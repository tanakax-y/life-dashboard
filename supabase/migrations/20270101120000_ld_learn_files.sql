-- 学び → ポータル：チャットで作った学習ページ（1つの HTML ファイル）を、本人だけが読める形で置く
--   画面の「ポータル」から開くと、ブラウザの中でそのまま表示する（公開の場所には置かない）
create table public.ld_learn_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '',
  content_type text not null default 'text/html',
  body text not null,
  size integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_learn_files is 'LifeDashboard: 学びのポータルに置く HTML ファイル（本人だけ）';
create index ld_learn_files_user on public.ld_learn_files (user_id);
alter table public.ld_learn_files enable row level security;
create policy "own rows" on public.ld_learn_files for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.ld_learn_files from anon;
grant select, insert, update, delete on public.ld_learn_files to authenticated;
