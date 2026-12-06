-- 適用済み（2026-12-06, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- LifeDashboard「人脈」：つながりの棚卸。1人＝1行（ld_contacts）と、会った・話したの記録（ld_contact_touches）。
-- 最後の連絡は「覚えている最後の日（last_contact）」と「やりとりの記録のいちばん新しい日」の新しいほうを使う。
-- 疎遠度は、最後の連絡からの日数 ÷ 連絡したい間隔（cadence_days。空なら近さの層の目安）で画面が計算する
create table public.ld_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  domain text not null default 'friend',          -- どこでのつながり：family・school・friend・work・exwork・biz・learn・local・hobby・pro・other
  layer int not null default 4 check (layer between 1 and 5),  -- 近さ（ダンバーの層）：1 支えの輪・2 親しい人・3 仲間・4 友人・知人・5 顔見知り
  org text not null default '',                   -- 会社・学校・所属
  field text not null default '',                 -- 業界・分野
  how_met text not null default '',               -- どこで・誰の紹介で知り合ったか
  met_year int check (met_year between 1900 and 2100),
  age_band text not null default '',              -- older2・older・peer・younger・younger2（自分から見て）
  area text not null default '',                  -- near・region・far・abroad
  energy text not null default '',                -- plus（元気をもらう）・flat・minus（疲れることが多い）
  roles text[] not null default '{}',             -- その人との関係の役割：confide・advice・mentor・sponsor・connector・info・peer・fun・help・expert・mentee
  intent text not null default 'keep',            -- keep 保つ・grow 深めたい・revive また会いたい・ease 自然にまかせる
  cadence_days int check (cadence_days between 1 and 3650),  -- 連絡したい間隔（日）。空は層の目安
  last_contact date,                              -- 覚えている最後に会った・話した日
  ended boolean not null default false,           -- 関係を終えた・亡くなった（集計から外す）
  tags text[] not null default '{}',
  note text not null default '',
  data jsonb not null default '{}'::jsonb,        -- person_id（家族とつなぐ）・world_key（誕生日の予定とつなぐ）など
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_contacts is 'LifeDashboard: 人脈の棚卸（1人＝1行）。domain どこでのつながり・layer 近さ（ダンバーの層 1〜5）・cadence_days 連絡したい間隔・last_contact 覚えている最後の連絡・roles 関係の役割・intent これからどうしたいか';
create index ld_contacts_user_idx on public.ld_contacts (user_id);
alter table public.ld_contacts enable row level security;
create policy "own rows" on public.ld_contacts for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.ld_contact_touches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  contact_id uuid not null references public.ld_contacts(id) on delete cascade,
  date date not null,
  kind text not null default 'meet' check (kind in ('meet','call','message','event','sns','other')),
  note text not null default '',
  created_at timestamptz not null default now()
);
comment on table public.ld_contact_touches is 'LifeDashboard: 人脈のやりとりの記録（1行＝1人と1回）。kind は meet 会った・call 電話・ビデオ・message メッセージ・event 集まり・sns SNS で反応・other';
create index ld_contact_touches_user_date_idx on public.ld_contact_touches (user_id, date);
create index ld_contact_touches_contact_idx on public.ld_contact_touches (contact_id);
alter table public.ld_contact_touches enable row level security;
create policy "own rows" on public.ld_contact_touches for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
