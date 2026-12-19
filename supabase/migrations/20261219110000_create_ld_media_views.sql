-- 適用済み（2026-12-19, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- 学び → 番組：Chrome の閲覧履歴（Takeout）のうち、番組を見るサイト（TVer・NewsPicks など）だけページのタイトルを残す
--   ほかのサイトは今まで通り ld_web_days（日 × ドメインの回数）だけ。URL・タイトルを残すのはここに挙げたドメインのページだけ
create table public.ld_media_views (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,                           -- 日本時間
  url text not null,                           -- クエリ・# を除いた URL
  host text not null,
  title text not null default '',
  visits integer not null default 1 check (visits >= 0),
  first_at timestamptz,
  last_at timestamptz,
  imported_at timestamptz not null default now(),
  primary key (user_id, day, url)
);
comment on table public.ld_media_views is 'LifeDashboard: 番組サイト（tver.jp・newspicks.com など）の閲覧ページ（日 × URL・タイトル）。Chrome の Takeout から';
create index ld_media_views_user_host on public.ld_media_views(user_id, host, day);
alter table public.ld_media_views enable row level security;
create policy "own rows" on public.ld_media_views for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.ld_media_views from anon;
grant select, insert, update, delete on public.ld_media_views to authenticated;
