-- 適用済み（2026-12-19, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し（鍵の値はここに書かない）。
-- 学び → 番組：Edge Function ld-episodes を毎朝呼んで、番組の新しい回（RSS・Apple Podcasts・YouTube）を ld_learn_items に足す
--   ・ld_episode_cron … 毎朝の呼び出しの鍵のハッシュだけ（service role でだけ読む。画面からは読めない）
--   ・鍵そのものは Vault（名前 ld_episode_cron_key）に置き、pg_cron の中で読んで x-cron-key ヘッダに入れる
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.ld_episode_cron (
  key_hash text primary key,
  note text not null default '',
  created_at timestamptz not null default now()
);
comment on table public.ld_episode_cron is 'LifeDashboard: Edge Function ld-episodes の毎朝の呼び出し用の鍵（SHA-256 のハッシュだけ）';
alter table public.ld_episode_cron enable row level security;
revoke all on public.ld_episode_cron from anon, authenticated;

-- insert into public.ld_episode_cron (key_hash, note) values ('<sha256>', 'pg_cron 毎朝');
-- select vault.create_secret('<鍵>', 'ld_episode_cron_key', 'ld-episodes の毎朝の呼び出し');

-- 毎朝 3:00（日本時間）= 18:00 UTC（2026-12-28 に 5:40 から変更。適用は cron.alter_job）
select cron.schedule('ld-episodes-daily', '0 18 * * *', $$
  select net.http_post(
    url := 'https://aowozgaddvxfrmxvhdms.supabase.co/functions/v1/ld-episodes',
    headers := jsonb_build_object('content-type', 'application/json',
      'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'ld_episode_cron_key')),
    body := '{"mode":"refresh"}'::jsonb,
    timeout_milliseconds := 150000)
$$);
