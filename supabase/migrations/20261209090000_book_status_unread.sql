-- 本の状態に「未読」（買ったがまだ読んでいない）を足す
alter table public.ld_list_items drop constraint ld_list_items_status_check;
alter table public.ld_list_items add constraint ld_list_items_status_check
  check (status = any (array['todo', 'doing', 'done', 'dropped', 'unread']));
