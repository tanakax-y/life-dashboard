-- 持株会の月次：掛金・奨励金の累計（報告書や Excel の累計をそのまま残す。空なら画面で足し上げる）と、その月に支払われた配当の1株あたりの額（円）
alter table public.ld_espp_months add column if not exists contrib_cum numeric;
alter table public.ld_espp_months add column if not exists incentive_cum numeric;
alter table public.ld_espp_months add column if not exists dps numeric;
comment on column public.ld_espp_months.contrib_cum is '自分の掛金（月々＋賞与）の累計・万円';
comment on column public.ld_espp_months.incentive_cum is '奨励金の累計・万円';
comment on column public.ld_espp_months.dps is 'この月に支払われた配当の1株あたりの額（円、基準日時点の株数に対して）';
