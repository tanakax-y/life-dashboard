-- 適用済み（2026-12-06, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- 経歴の種類：job＝仕事（これまでの行はすべてこれ）、edu＝学歴、other＝その他（留学・休職・ボランティアなど）
-- 同じ会社での異動は列を増やさず、同じ会社名で続く役割として画面でまとめる
alter table public.ld_career add column kind text not null default 'job' check (kind in ('job', 'edu', 'other'));
