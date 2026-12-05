-- 適用済み（2026-12-06, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- 教材ごとの Studyplus の合計（読み始め・最後に読んだ日・時間・ページ）。学び → 本棚 で、書籍（教材コード ASIN… ＝ ISBN-10）を本棚につなぐのに使う
-- 1万件を超える記録を画面で集計しないように、教材ごとに1行にまとめる。RLS は元の表のまま（security invoker）
create or replace view public.ld_studyplus_materials with (security_invoker = true) as
select user_id,
  coalesce(nullif(material_code, ''), material_title) as material_key,
  max(material_code) as material_code,
  (array_agg(material_title order by date desc))[1] as material_title,
  max(material_type) as material_type,
  min(date) as first_date,
  max(date) as last_date,
  count(distinct date)::int as days,
  round(sum(duration_sec)::numeric / 60.0, 1) as minutes,
  sum(amount) filter (where unit = 'ページ') as pages
from public.ld_studyplus_records
group by user_id, coalesce(nullif(material_code, ''), material_title);
comment on view public.ld_studyplus_materials is 'LifeDashboard: Studyplus の教材ごとの合計（最初と最後の日・日数・分・ページ）。学び → 本棚';
revoke all on public.ld_studyplus_materials from anon;
