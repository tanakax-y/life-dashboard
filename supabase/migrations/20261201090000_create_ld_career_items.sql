-- 未適用（ユーザーの了承を得てから Supabase プロジェクト aowozgaddvxfrmxvhdms に適用する）。記録用の写し。
-- LifeDashboard「キャリア」: ワークシートの答え・質問票の回答・キャリア資産・行動計画・変えたいこと・セカンドキャリアの案を1つの表に。
-- 職歴（ld_career）・スキル（ld_skills）・Will/Can/Must と棚卸の問い（ld_profile.settings）は、これまでの場所のまま使う
create table public.ld_career_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null,                          -- sheet・check・asset・action・change・scenario
  title text not null default '',              -- sheet / check は名前（purpose・anchor など）、ほかは見出し
  data jsonb not null default '{}'::jsonb,     -- 中身（答え・点数・段階・期限など）
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_career_items is 'LifeDashboard: キャリア（kind=sheet ワークシート／check 質問票の回答 data.day・answers・scores／asset キャリア資産 data.side・area・strength／action 行動計画 data.why・how・due・status／change 変えたいこと data.type／scenario セカンドキャリアの案 data.stages・skills・rate）';
create index ld_career_items_user_kind_idx on public.ld_career_items (user_id, kind);
alter table public.ld_career_items enable row level security;
create policy "own rows" on public.ld_career_items for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
