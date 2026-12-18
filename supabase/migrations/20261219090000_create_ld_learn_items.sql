-- 適用済み（2026-12-19, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- LifeDashboard「学び」: 講座・アーカイブ・番組の棚
--   kind = 'udemy'   … Udemy の講座（購入日・最後に開いた日・進捗）
--          'lecture' … オンライン講座（いけともハンズオンなど）。動画・資料のリンクを links に
--          'salon'   … オンラインサロンのアーカイブ（尾原サロンなど）
--          'program' … 毎週聴く・見る番組（COTEN RADIO・NewsPicks など）
--          'episode' … 番組の回（parent_id で番組につなぐ）
--   ext_id は取り込み元の ID（Udemy の講座 ID・表の No・メールの ID・回の URL）。取り込み直しても重複しない
create table public.ld_learn_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('udemy', 'lecture', 'salon', 'program', 'episode')),
  ext_id text,
  parent_id uuid references public.ld_learn_items(id) on delete cascade,
  source text not null default '',
  title text not null,
  subtitle text not null default '',
  category text not null default '',
  url text not null default '',
  links jsonb not null default '[]',
  date date,
  last_at timestamptz,
  progress numeric check (progress is null or (progress >= 0 and progress <= 100)),
  status text not null default 'todo' check (status in ('todo', 'doing', 'done', 'skip')),
  pinned boolean not null default false,
  rating int check (rating is null or rating between 1 and 5),
  note text not null default '',
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ld_learn_items_ext unique (user_id, kind, ext_id)
);
comment on table public.ld_learn_items is 'LifeDashboard: 学びの棚（Udemy・オンライン講座・サロンのアーカイブ・番組とその回）。note は学習メモ、pinned はフォーカス';
create index ld_learn_items_user_kind on public.ld_learn_items(user_id, kind);
create index ld_learn_items_parent on public.ld_learn_items(parent_id);
alter table public.ld_learn_items enable row level security;
create policy "own rows" on public.ld_learn_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.ld_learn_items from anon;
grant select, insert, update, delete on public.ld_learn_items to authenticated;
