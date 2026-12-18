-- 適用済み（2026-12-18, Supabase プロジェクト aowozgaddvxfrmxvhdms、migration: ld_world_events_weekly）。記録用の写し。
-- 世の中の予定：毎週の繰り返し（曜日は start_date の曜日）
alter table public.ld_world_events drop constraint if exists ld_world_events_recur_check;
alter table public.ld_world_events add constraint ld_world_events_recur_check check (recur in ('','yearly','monthly','monthly_end','weekly'));
comment on column public.ld_world_events.recur is '繰り返し：yearly=毎年, monthly=毎月同じ日（ない月は月末）, monthly_end=毎月末, weekly=毎週（start_date の曜日）';
