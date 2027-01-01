-- 適用済み（2026-12-28, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- スクリーンタイムの日ごとの値。iPhone のショートカットの「アプリとWebサイトのアクティビティを取得」（iOS 26.4 以降）を
-- Edge Function phone-ingest が受け取って書く。1日1行で、同じ日を送り直すと上書き。画面ではまだ使っていない

create table public.screen_time_raw (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  target_date date not null,
  body text not null check (char_length(body) between 1 and 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, target_date)
);
comment on table public.screen_time_raw is 'スクリーンタイムの日ごとの原文（iPhone ショートカットから取り込む想定）。body は1行に「アプリ名,継続時間(秒)」。1日1行';
alter table public.screen_time_raw enable row level security;
revoke all on public.screen_time_raw from anon;
grant select, insert, update, delete on public.screen_time_raw to authenticated;
grant all on public.screen_time_raw to service_role;
create policy "own rows" on public.screen_time_raw
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
