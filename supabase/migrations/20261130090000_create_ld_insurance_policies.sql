-- 保険・保障の台帳（リスク・DD の「保険・保障」タブ）。リスク台帳（ld_risks）の行と risk_ids でつなぐ
create table public.ld_insurance_policies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  insurer text not null default '',
  type text not null default 'life' check (type in ('life','medical','cancer','income','nursing','pension','fire','earthquake','auto','liability','other')),
  insured text not null default '',
  beneficiary text not null default '',
  death_benefit numeric,          -- 死亡・高度障害の保険金（万円）
  hospital_daily numeric,         -- 入院日額（円）
  other_benefits text not null default '',
  premium numeric,                -- 保険料（円・1回分）
  premium_freq text not null default 'monthly' check (premium_freq in ('monthly','yearly','lump','done')),
  paid_until date,                -- 払込が終わる日
  coverage_end date,              -- 保障が終わる日（終身なら空）
  surrender_value numeric,        -- 解約返戻金の目安（万円）
  account_id uuid references public.ld_accounts(id) on delete set null,
  risk_ids uuid[] not null default '{}',
  note text not null default '',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ld_insurance_policies_user_idx on public.ld_insurance_policies (user_id);
create index ld_insurance_policies_account_idx on public.ld_insurance_policies (account_id);
alter table public.ld_insurance_policies enable row level security;
create policy "own rows" on public.ld_insurance_policies for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
