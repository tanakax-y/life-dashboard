-- 適用済み（2026-11-28, Supabase プロジェクト aowozgaddvxfrmxvhdms, migration create_ld_finance）。記録用の写し。
-- LifeDashboard: 家計（支出の分類・明細・毎日の支出の設定）と、資産の月次の計画・実績
-- 金額の単位：ld_fin_transactions は「円」（支出はマイナス）。ld_asset_months は「万円」（ld_balances と同じ）
create table public.ld_fin_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text not null default '',
  name text not null,
  grp text not null default '',
  kind text not null default 'expense' check (kind in ('expense','income','transfer')),
  color text not null default '',
  budget numeric,
  daily boolean not null default false,
  position double precision not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
comment on table public.ld_fin_categories is 'LifeDashboard: 家計の分類（code は 0001 のような番号・重複可、grp は大分類、budget は月の予算（円）、daily=毎日の支出に入れる）';

create table public.ld_fin_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  amount numeric not null,
  category_id uuid references public.ld_fin_categories(id) on delete set null,
  item text not null default '',
  merchant text not null default '',
  memo text not null default '',
  account text not null default '',
  source text not null default 'manual' check (source in ('manual','gmail','mf_csv','excel','sbi_csv','lifelog')),
  external_id text,
  excluded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, external_id)
);
comment on table public.ld_fin_transactions is 'LifeDashboard: 入出金の明細（円。支出はマイナス・収入はプラス）。item は毎日の支出の項目（珈琲・昼食など）。external_id は取り込み元の ID（重複防止）。excluded=家計の集計に入れない（振替・計算対象外など）';

create table public.ld_fin_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  daily_target numeric not null default 10000,
  target_by_month jsonb not null default '{}'::jsonb,
  items jsonb not null default '[]'::jsonb,
  rules jsonb not null default '[]'::jsonb,
  mf_map jsonb not null default '{}'::jsonb,
  bucket_map jsonb not null default '{}'::jsonb,
  asset_plan jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_fin_settings is 'LifeDashboard: 家計の設定（1人1行）。daily_target=1日の目標（円）、target_by_month={"2026-11":9000}、items=[{name,category_id}]、rules=[{match,category_id,item}]（店名で自動分類）、mf_map={"大項目/中項目":category_id}、bucket_map={ld_accounts.id: nisa|general|cash|dc|espp}、asset_plan=計画の前提';

create table public.ld_asset_months (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ym date not null check (extract(day from ym) = 1),
  bucket text not null check (bucket in ('invest','nisa','general','cash','dc','espp','other')),
  plan_value numeric,
  plan_contrib numeric,
  plan_bonus numeric,
  plan_dist numeric,
  contrib numeric,
  bonus numeric,
  incentive numeric,
  shares numeric,
  dist numeric,
  dist_net numeric,
  note text not null default '',
  source text not null default 'manual' check (source in ('manual','excel','plan','sbi_csv')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, ym, bucket)
);
comment on table public.ld_asset_months is 'LifeDashboard: 資産の月次の計画と実績（万円）。ym は月初。bucket: invest=運用全体（NISA+一般+現金）, dc=確定拠出年金, espp=持株会。月末の残高（実績）は ld_balances に記録し、ld_fin_settings.bucket_map で科目を bucket に対応づける';

create table public.ld_fin_ingest_tokens (
  token_hash text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null default 'Gmail',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
comment on table public.ld_fin_ingest_tokens is '家計の取り込み（Gmail の Apps Script → Edge Function fin-ingest）用トークン（SHA-256 ハッシュのみ保存）';

create index ld_fin_categories_user_idx on public.ld_fin_categories(user_id);
create index ld_fin_transactions_user_date_idx on public.ld_fin_transactions(user_id, date);
create index ld_fin_transactions_category_idx on public.ld_fin_transactions(category_id);
create index ld_fin_ingest_tokens_user_idx on public.ld_fin_ingest_tokens(user_id);

do $$
declare t text;
begin
  foreach t in array array['ld_fin_categories','ld_fin_transactions','ld_fin_settings','ld_asset_months','ld_fin_ingest_tokens']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- 追加（同日、migration ld_asset_months_add_gain）
alter table public.ld_asset_months add column gain numeric;
comment on column public.ld_asset_months.gain is '含み益の実績（万円）。証券会社の CSV などから。空なら 残高 − 累計拠出 で計算';
