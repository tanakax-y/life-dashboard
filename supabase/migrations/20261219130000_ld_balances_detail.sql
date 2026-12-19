-- お金：科目の通貨・入れ方・内訳（ld_accounts.meta）と、残高の内訳・換算レート（ld_balances.detail）
-- amount は今までどおり円換算の合計（万円）。ほかの画面は amount だけを読む
alter table public.ld_accounts add column if not exists meta jsonb not null default '{}'::jsonb;
comment on column public.ld_accounts.meta is '{ccy:JPY|USD|HKD（内訳がないときの通貨）, unit:amount|shares（株数×株価）, lines:[{id,name,ccy,unit}]（内訳。あれば残高は内訳の合計）, book:nisa|general|espp|dc|cash（資産の区分）}';
alter table public.ld_balances add column if not exists detail jsonb;
comment on column public.ld_balances.detail is '{fx:{USD:円,HKD:円}（その日の換算レート）, lines:[{id,name,ccy,value（JPY は万円、外貨はその通貨の額）,shares,price（円/株）,yen（万円）}], value, shares, price, cost（元本・万円）}';
