-- 適用済み（2026-12-08, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- LifeDashboard「ログ分析 → ネット・動画」：Google データエクスポート（Takeout）の YouTube の履歴と Chrome の閲覧履歴。
-- 画面でファイル（JSON か zip）を選ぶと、ブラウザの中で読んでログイン中のユーザーで upsert する（ファイルはどこにも置かない）
--   1) ld_yt_watches   … YouTube の再生（watch-history.json）。1行＝1回。見た長さは書き出しにないので回数だけ
--   2) ld_web_searches … 検索（YouTube の 検索履歴.json と、Chrome の履歴の google.com/search の URL から取り出した検索語）。
--                        engine は youtube / google。あとでマイアクティビティの検索履歴を書き出したときも source を変えて同じ表に入れる
--   3) ld_web_days     … Chrome の閲覧を 日（日本時間）× サイト（ドメイン）の回数にまとめたもの。URL・ページのタイトルは残さない

create table public.ld_yt_watches (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  watched_at timestamptz not null,
  video_id text not null default '',
  title text not null default '',
  channel_id text not null default '',
  channel_name text not null default '',
  is_ad boolean not null default false,        -- 「Google 広告から」
  product text not null default 'youtube' check (product in ('youtube', 'music')),
  imported_at timestamptz not null default now(),
  primary key (user_id, watched_at, video_id)
);
comment on table public.ld_yt_watches is 'LifeDashboard: YouTube の再生（Takeout の watch-history.json。1行＝1回）。is_ad は広告、channel_name が空は削除された動画など';

create table public.ld_web_searches (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  searched_at timestamptz not null,
  engine text not null check (engine in ('youtube', 'google')),
  query text not null check (char_length(query) between 1 and 500),
  source text not null default '',             -- youtube_takeout / chrome / myactivity
  hits integer not null default 1,             -- 30分以内に同じ検索語が続いた回数（2ページ目・再読み込みなどを1回にまとめた）
  imported_at timestamptz not null default now(),
  primary key (user_id, engine, searched_at, query)
);
comment on table public.ld_web_searches is 'LifeDashboard: 検索した言葉（YouTube の検索履歴と、Chrome の履歴の Google 検索）。30分以内に続いた同じ検索語は1行にまとめ、hits に回数';

create table public.ld_web_days (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,                           -- 日本時間
  host text not null,                          -- www. を除いたドメイン
  visits integer not null check (visits >= 0),
  first_at timestamptz,
  last_at timestamptz,
  imported_at timestamptz not null default now(),
  primary key (user_id, day, host)
);
comment on table public.ld_web_days is 'LifeDashboard: Chrome の閲覧の回数を 日（日本時間）× ドメインにまとめたもの（Takeout の Chrome/履歴.json から。URL・タイトルは残さない）';

do $$
declare t text;
begin
  foreach t in array array['ld_yt_watches','ld_web_searches','ld_web_days']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
