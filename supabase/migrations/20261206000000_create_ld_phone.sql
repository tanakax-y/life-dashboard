-- 未適用。適用したら、この行を「適用済み（日付, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。」に直す。
-- LifeDashboard「ログ分析 → スマホ」：iPhone のスクリーンタイムとモバイル通信量。
-- iOS ではスクリーンタイムも通信量も自動では読めないので、次の3つで集める
--   1) ld_phone_app_events … ショートカットの個人用オートメーション（アプリを開いた／閉じた）から Edge Function phone-ingest が書く。1行＝1回の開く・閉じる
--      ld_phone_usage(p_days) … 開いてから閉じるまでを使用時間として、日（日本時間）× アプリで集計する（主なアプリだけの近い値）
--   2) ld_screen_time_weeks … スクリーンタイムの画面にある週の値（手入力）。いちばん確実なので、あれば開閉の記録より優先して見せる
--   3) ld_mobile_data_months … モバイル通信量（月1回の手入力。使った GB と契約の容量）

create table public.ld_phone_app_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  app text not null check (char_length(app) between 1 and 80),
  event text not null check (event in ('open','close')),
  at timestamptz not null default now(),          -- 受け取った時刻
  source text not null default 'shortcut',
  created_at timestamptz not null default now()
);
comment on table public.ld_phone_app_events is 'LifeDashboard: iPhone のアプリを開いた（open）・閉じた（close）時刻。ショートカットの個人用オートメーションから Edge Function phone-ingest が書く（キーは health_ingest_tokens と同じ）。集計は ld_phone_usage()';
create index ld_phone_app_events_user_at_idx on public.ld_phone_app_events (user_id, at);

create table public.ld_screen_time_weeks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_start date not null,                       -- スクリーンタイムの週の最初の日（日曜でも月曜でも）
  total_min numeric not null check (total_min >= 0),   -- 週の合計（分）。1日平均で入れたときは ×7
  apps jsonb not null default '[]'::jsonb,        -- よく使ったアプリ [{ "name": "YouTube", "min": 320 }]（週の合計・分）
  pickups numeric,                                -- 持ち上げ（1日平均・任意）
  notifications numeric,                          -- 通知（1日平均・任意）
  memo text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week_start)
);
comment on table public.ld_screen_time_weeks is 'LifeDashboard: スクリーンタイムの週の値（手入力）。total_min は週の合計（分）、apps はよく使ったアプリの週の合計（分）';

create table public.ld_mobile_data_months (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month date not null,                            -- 月初
  used_gb numeric not null check (used_gb >= 0),
  cap_gb numeric check (cap_gb is null or cap_gb > 0),  -- 契約の容量。空は無制限・段階制
  memo text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, month)
);
comment on table public.ld_mobile_data_months is 'LifeDashboard: モバイル通信量（月1回の手入力）。month は月初、cap_gb は契約の容量（空は無制限・段階制）';

do $$
declare t text;
begin
  foreach t in array array['ld_phone_app_events','ld_screen_time_weeks','ld_mobile_data_months']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- 開いてから閉じるまでを使用時間にして、日（日本時間・開いた日）× アプリで集計する。RLS はそのまま（security invoker）
--   1回の終わり：同じアプリの「閉じた」か、ほかのアプリ（同じアプリも）の「開いた」のうち、早いほう
--   閉じたが届かなかったとき（次が「開いた」・まだ何も届いていない）は最大30分、閉じたが届いたときも最大3時間で打ち切る
create or replace function public.ld_phone_usage(p_days int default 400)
returns table (day date, app text, minutes numeric, opens int)
language sql stable security invoker set search_path = ''
as $$
  with o as (
    select e.user_id, e.app, e.at
    from public.ld_phone_app_events e
    where e.user_id = (select auth.uid()) and e.event = 'open'
      and e.at >= (((now() at time zone 'Asia/Tokyo')::date - greatest(1, least(coalesce(p_days, 400), 1000)))::timestamp at time zone 'Asia/Tokyo')
  ), s as (
    select o.app, o.at,
      least(coalesce(n.at, now()), o.at + case when n.app = o.app and n.event = 'close' then interval '3 hours' else interval '30 minutes' end) as ended
    from o
    left join lateral (
      select x.app, x.event, x.at from public.ld_phone_app_events x
      where x.user_id = o.user_id and x.at > o.at and (x.event = 'open' or x.app = o.app)
      order by x.at
      limit 1
    ) n on true
  )
  select (s.at at time zone 'Asia/Tokyo')::date, s.app,
    round(sum(greatest(0, extract(epoch from (s.ended - s.at))))::numeric / 60, 1), count(*)::int
  from s
  group by 1, 2
  order by 1, 2
$$;
comment on function public.ld_phone_usage(int) is 'LifeDashboard: ld_phone_app_events を日（日本時間）× アプリの使用時間（分）と開いた回数に集計。p_days 日前から';
revoke all on function public.ld_phone_usage(int) from public, anon;
grant execute on function public.ld_phone_usage(int) to authenticated;
