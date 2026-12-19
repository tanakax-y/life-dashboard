-- 資産の区分：NISA・特定の取得額のスナップショット（証券会社・Moneytree の保有明細から）を置けるように
alter table public.ld_asset_book drop constraint if exists ld_asset_book_bucket_check;
alter table public.ld_asset_book add constraint ld_asset_book_bucket_check check (bucket = any (array['invest','nisa','general','espp','dc','cash','other']));
-- 拠出の実績を Moneytree の入出金から入れたもの
alter table public.ld_asset_months drop constraint if exists ld_asset_months_source_check;
alter table public.ld_asset_months add constraint ld_asset_months_source_check check (source = any (array['manual','excel','plan','sbi_csv','moneytree']));
