-- 適用済み（2026-12-19, Supabase プロジェクト aowozgaddvxfrmxvhdms）。記録用の写し。
-- LifeDashboard の添付ファイル（学び → 番組の回のメモファイルなど）。非公開のバケット。自分のフォルダ（<user_id>/…）だけ読み書きできる
insert into storage.buckets (id, name, public, file_size_limit)
values ('ld-files', 'ld-files', false, 26214400)
on conflict (id) do nothing;

create policy "ld-files own read" on storage.objects for select to authenticated
  using (bucket_id = 'ld-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "ld-files own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'ld-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "ld-files own update" on storage.objects for update to authenticated
  using (bucket_id = 'ld-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "ld-files own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'ld-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
