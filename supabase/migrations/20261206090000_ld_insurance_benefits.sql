-- 保険・保障：年金型の受け取り、手術・がん診断・疾病の一時金、物の損害の補償、複数の保障（死亡と損害の両方など）
alter table public.ld_insurance_policies
  add column pension_yearly numeric,        -- 年金の受取額（万円／年）
  add column pension_start_age integer,     -- 受け取りを始める年齢
  add column pension_years integer,         -- 受け取る年数（終身なら空）
  add column surgery_benefit numeric,       -- 手術給付金（万円／回）
  add column cancer_lump numeric,           -- がん診断一時金（万円）
  add column illness_lump numeric,          -- 三大疾病・特定疾病の一時金（万円）
  add column disability_benefit numeric,    -- 後遺障害・高度障害の保険金（万円。死亡と別の額のとき）
  add column damage_benefit numeric,        -- 物の損害の補償（建物・家財・車など、万円）
  add column liability_benefit numeric,     -- 賠償の補償（万円）
  add column extra_types text[] not null default '{}'; -- 主な種類のほかに含む保障（死亡＋損害の両方など）

alter table public.ld_insurance_policies drop constraint ld_insurance_policies_type_check;
alter table public.ld_insurance_policies add constraint ld_insurance_policies_type_check
  check (type in ('life','medical','cancer','income','nursing','pension','accident','fire','earthquake','auto','liability','other'));
