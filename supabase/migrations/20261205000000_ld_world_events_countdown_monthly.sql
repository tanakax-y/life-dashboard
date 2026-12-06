-- 適用済み（2026-12-05, Supabase プロジェクト aowozgaddvxfrmxvhdms、migration: ld_world_events_countdown_monthly）。記録用の写し。
-- 世の中の予定：自分の予定・ルーティン（mine）、毎月の繰り返し、カウントダウンに出す印
alter table public.ld_world_events drop constraint if exists ld_world_events_category_check;
alter table public.ld_world_events add constraint ld_world_events_category_check check (category in ('politics','ai','learn','people','mine'));
alter table public.ld_world_events drop constraint if exists ld_world_events_recur_check;
alter table public.ld_world_events add constraint ld_world_events_recur_check check (recur in ('','yearly','monthly','monthly_end'));
alter table public.ld_world_events add column if not exists countdown boolean not null default false;
comment on column public.ld_world_events.countdown is 'カウントダウンに出す（ホームと 世の中の予定 → カウントダウン）。自動更新では上書きしない';
comment on column public.ld_world_events.recur is '繰り返し：yearly=毎年, monthly=毎月同じ日（ない月は月末）, monthly_end=毎月末';
