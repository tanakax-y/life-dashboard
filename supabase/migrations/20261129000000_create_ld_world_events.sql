-- 適用済み（2026-11-29, Supabase プロジェクト aowozgaddvxfrmxvhdms、migration: create_ld_world_events）。記録用の写し。
-- LifeDashboard「世の中の予定」：政治・地政学／AI 業界／学べるイベント／友人・親族の予定
create table public.ld_world_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category text not null default 'politics' check (category in ('politics','ai','learn','people')),
  title text not null,
  start_date date not null,
  end_date date,
  start_time time,
  end_time time,
  location text not null default '',
  url text not null default '',
  org text not null default '',
  summary text not null default '',
  importance smallint not null default 2 check (importance between 1 and 3),
  certainty text not null default 'confirmed' check (certainty in ('confirmed','expected')),
  recur text not null default '' check (recur in ('','yearly')),
  source text not null default 'manual' check (source in ('manual','auto')),
  external_key text,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, external_key)
);
comment on table public.ld_world_events is 'LifeDashboard: 世の中の予定。category: politics=政治・地政学, ai=AI業界の発表, learn=学べるイベント, people=友人・親族。時刻は日本時間。source=auto は毎朝の自動更新（Edge Function world-ingest）、external_key で重複を防ぐ。hidden は画面で非表示にしたもの（自動更新でも上書きしない）';
create index ld_world_events_user_date on public.ld_world_events(user_id, start_date);

create table public.ld_world_ingest_tokens (
  token_hash text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null default '自動更新',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
comment on table public.ld_world_ingest_tokens is '世の中の予定の自動更新（Edge Function world-ingest）用トークン（SHA-256 ハッシュのみ保存）';
create index ld_world_ingest_tokens_user_idx on public.ld_world_ingest_tokens(user_id);

do $$
declare t text;
begin
  foreach t in array array['ld_world_events','ld_world_ingest_tokens']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;
