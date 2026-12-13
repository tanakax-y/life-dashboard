-- 適用済み（2026-12-14、MCP の apply_migration）
-- サブスク（定期の支払い）。status：active 使っている・paused 止めている・cancelled 解約した・candidate 候補（メールなどから。画面で確かめる）・ignored 違う（明細の候補に二度と出さない）
-- match：明細の店名・品目に含まれる文字（照合して最後の請求・値上げを出す）。amount は1回分の円、cycle は払う間隔
create table if not exists public.ld_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null default '',
  category text not null default 'other',
  amount numeric,
  cycle text not null default 'month' check (cycle in ('month', 'year', 'week', 'other')),
  status text not null default 'active' check (status in ('active', 'paused', 'cancelled', 'candidate', 'ignored')),
  account text not null default '',
  match text not null default '',
  next_date date,
  started_on date,
  cancelled_on date,
  source text not null default 'manual',
  evidence text not null default '',
  url text not null default '',
  note text not null default '',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ld_subscriptions_user on public.ld_subscriptions(user_id);
alter table public.ld_subscriptions enable row level security;
create policy "own rows" on public.ld_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.ld_subscriptions from anon;
grant select, insert, update, delete on public.ld_subscriptions to authenticated;
