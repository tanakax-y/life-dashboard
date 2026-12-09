-- 適用済み（2026-12-09、MCP の apply_migration）
-- 人が確定するつなぎ（docs/redesign-2026-12.md 4-2）：候補は画面で毎回計算し、確定（confirmed）と「違う」（rejected）だけを残す
-- a_type / b_type：'trip'・'tx'（お金の明細）・'diary_day'（日記の遠出の始まりの日。a_id は日付）など。id は uuid 以外も入るので text
create table if not exists public.ld_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  a_type text not null,
  a_id text not null,
  b_type text not null,
  b_id text not null default '',
  rule text not null default '',
  status text not null default 'confirmed' check (status in ('confirmed', 'rejected')),
  created_at timestamptz not null default now(),
  unique (user_id, a_type, a_id, b_type, b_id)
);
create index if not exists ld_links_user_b on public.ld_links(user_id, b_type, b_id);

alter table public.ld_links enable row level security;
create policy "own rows" on public.ld_links for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.ld_links from anon;
grant select, insert, update, delete on public.ld_links to authenticated;
