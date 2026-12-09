-- 適用済み（2026-12-09、MCP の apply_migration）
-- 日ごとの要約（docs/redesign-2026-12.md 5-2）：1日1行で主な数字をまとめる。日記マトリックスの色・その日のページ・年表が読む
-- 学び（Studyplus）・支出と収入（明細）・ヘルスケア（歩数・睡眠・体重・アクティブエネルギー）・日記の場所
-- 支出は日々の支出（src/fin.js の isDaily と同じ：品目のある行か、日々の分類で取り込みの月合計でない行。除外は除く）
create or replace view public.ld_day_summary with (security_invoker = true) as
with sp as (
  select user_id, date,
    round(sum(duration_sec)::numeric / 60.0, 1) as study_min,
    round(sum(duration_sec) filter (where material_type in ('書籍', 'amazon'))::numeric / 60.0, 1) as book_min
  from public.ld_studyplus_records group by user_id, date
), fin as (
  select t.user_id, t.date,
    sum(-t.amount) filter (where t.amount < 0 and (coalesce(t.item, '') <> '' or (c.daily and not coalesce(t.excluded, false) and coalesce(t.source, '') <> 'excel'))) as spend,
    sum(t.amount) filter (where t.amount > 0 and not coalesce(t.excluded, false)) as income
  from public.ld_fin_transactions t left join public.ld_fin_categories c on c.id = t.category_id
  group by t.user_id, t.date
), hm as (
  select user_id, day as date,
    max(value) filter (where metric = 'steps' and value > 0) as steps,
    max(value) filter (where metric = 'sleep_hours' and value > 0) as sleep_h,
    max(value) filter (where metric = 'weight_kg' and value > 0) as weight_kg,
    max(value) filter (where metric = 'active_kcal' and value > 0) as active_kcal
  from public.health_metrics_daily
  where metric in ('steps', 'sleep_hours', 'weight_kg', 'active_kcal')
  group by user_id, day
), dd as (
  select user_id, date, place, far_km, photos from public.ld_diary_days
), keys as (
  select user_id, date from sp union select user_id, date from fin union select user_id, date from hm union select user_id, date from dd
)
select k.user_id, k.date,
  sp.study_min, sp.book_min, fin.spend, fin.income,
  hm.steps, hm.sleep_h, hm.weight_kg, hm.active_kcal,
  dd.place, dd.far_km, dd.photos
from keys k
left join sp on sp.user_id = k.user_id and sp.date = k.date
left join fin on fin.user_id = k.user_id and fin.date = k.date
left join hm on hm.user_id = k.user_id and hm.date = k.date
left join dd on dd.user_id = k.user_id and dd.date = k.date;

revoke all on public.ld_day_summary from anon;
grant select on public.ld_day_summary to authenticated;
