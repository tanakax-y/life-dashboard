-- 本棚・リストは開くたびに position, id の順で1,000行ずつ読む。毎回の並べ替えをなくす
create index if not exists ld_list_items_user_position_idx on public.ld_list_items (user_id, position, id);
