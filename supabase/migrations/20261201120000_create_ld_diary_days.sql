-- 適用済み（2026-12-05, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- LifeDashboard: 日記マトリックス（タテ＝日、ヨコ＝年）。1日1行。
-- 場所の列は写真の位置情報・Google タイムラインから作った表（日別の居場所）を取り込む。memo は自分で書く。
-- 取り込み直しても memo は上書きしない（取り込みは場所の列だけを送る）
create table public.ld_diary_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  place text not null default '',       -- 主な滞在地（例：東京都新宿区、フランス・Paris（Ile-de-France））
  route text not null default '',       -- 訪れた市区町村（時系列。「 → 」区切り）
  home_work text not null default '',   -- 自宅・職場・自宅・職場
  far_km numeric,                       -- 自宅からの最遠距離（km）
  far_place text not null default '',   -- 最遠地点（30km 超のときだけ）
  transport text not null default '',   -- 主な移動手段
  photos int,                           -- 写真の枚数
  spread_km numeric,                    -- 写真の撮影地の広がり（km）
  source text not null default '',      -- 根拠（タイムライン＋写真・写真の位置情報・写真のみ など）
  imported_at timestamptz,              -- 場所を取り込んだ日時（手で書いただけの日は null）
  memo text not null default '',        -- 自分のメモ
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);
comment on table public.ld_diary_days is 'LifeDashboard: 日記マトリックス（1日1行）。place〜source は写真の位置情報・タイムラインからの取り込み（日別の居場所）、memo は自分のメモ。取り込みは場所の列だけを upsert(user_id,date) するので memo は残る';
alter table public.ld_diary_days enable row level security;
create policy "own rows" on public.ld_diary_days for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
