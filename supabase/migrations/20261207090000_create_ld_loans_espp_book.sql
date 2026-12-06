-- お金：住宅ローン（変動金利のシミュレーター）・持株会の月次・資産の区分ごとの元本と評価額
create table public.ld_loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null default '住宅ローン',
  bank text not null default '',
  principal numeric not null,              -- 借入額（円）
  start_date date not null,                -- 借入日
  first_payment date not null,             -- 初回の約定返済日（返済日の「日」もここから）
  months integer not null,                 -- 返済回数
  rule text not null default '5y125' check (rule in ('5y125','recalc')),
  rates jsonb not null default '[]'::jsonb,       -- 金利の実績 [{from:'YYYY-MM'（その月の返済から）, rate:%}]
  payments jsonb not null default '[]'::jsonb,    -- 返済額の実績 [{from:'YYYY-MM', amount:円}]
  actuals jsonb not null default '[]'::jsonb,     -- 照合点 [{ym:'YYYY-MM', balance:円（その月の返済後の残高）}]
  prepays jsonb not null default '[]'::jsonb,     -- 繰上返済 [{ym, amount:円, mode:'shorten'|'reduce'}]
  scenarios jsonb not null default '[]'::jsonb,   -- 金利のシナリオ [{id, name, steps:[{ym:'YYYY-MM'（見直し月 4月・10月）, rate:%}]}]
  scenario_id text not null default 'flat',       -- 将来の見通しに使うシナリオ
  account_id uuid references public.ld_accounts(id) on delete set null,
  note text not null default '',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_loans is 'LifeDashboard: 住宅ローン（元利均等・変動金利）。rule=5y125 は返済額を5年ごとに見直し・上限1.25倍（未払利息は最終回に精算）、recalc は金利が変わるたびに返済額を計算し直す';

create table public.ld_espp_months (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ym date not null check (extract(day from ym) = 1),
  contrib numeric,          -- 月々の拠出（万円）
  bonus numeric,            -- 賞与の拠出（万円）
  incentive numeric,        -- 奨励金（万円）
  shares_bought numeric,    -- その月に買い付けた株数
  shares_total numeric,     -- 月末の持株数
  avg_cost numeric,         -- 平均取得単価（円/株）
  price numeric,            -- 月末の株価（円）
  value numeric,            -- 月末の時価（万円）
  div_gross numeric,        -- 配当（税引前・万円）
  div_tax numeric,          -- 配当にかかった税（万円）
  div_reinvest numeric,     -- 配当のうち再投資した額（万円）
  note text not null default '',
  source text not null default 'manual' check (source in ('manual','excel')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, ym)
);
comment on table public.ld_espp_months is 'LifeDashboard: 持株会の月次（金額は万円、株価・平均取得単価は円）';

create table public.ld_asset_book (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ym date not null check (extract(day from ym) = 1),
  bucket text not null check (bucket in ('invest','espp','dc','cash','other')),
  value numeric,            -- 月末の評価額（万円）
  cost numeric,             -- 元本（投資した額の累計・万円）
  flow numeric,             -- その月の入出金（拠出・積立は＋、売却・受取は−、万円）
  income numeric,           -- その月の配当・分配金（万円）
  note text not null default '',
  source text not null default 'manual' check (source in ('manual','excel','auto','sbi_csv','moneytree')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, ym, bucket)
);
comment on table public.ld_asset_book is 'LifeDashboard: 資産の区分（invest=投信 NISA+特定、espp=持株会、dc=確定拠出年金、cash=現預金）ごとの月末の評価額と元本（万円）。含み益=value−cost';

create index ld_loans_user_idx on public.ld_loans (user_id);
create index ld_loans_account_idx on public.ld_loans (account_id);
create index ld_espp_months_user_idx on public.ld_espp_months (user_id, ym);
create index ld_asset_book_user_idx on public.ld_asset_book (user_id, ym);

do $$
declare t text;
begin
  foreach t in array array['ld_loans','ld_espp_months','ld_asset_book']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;
