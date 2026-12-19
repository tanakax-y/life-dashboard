-- 家系図（人脈 → 家系図）。1行＝家系図の1人。亡くなった人・会ったことのない祖先も入れられる。
-- gen は自分の世代を 0 とした世代（親 -1・祖父母 -2・子 1・孫 2）。parent_ids は親の行（2人まで）、partner_id は配偶者の行。
-- person_id は設定の家族（ld_people）、contact_id は人脈（ld_contacts）へのつなぎ（どちらも任意）
create table public.ld_family_tree (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  sex text check (sex in ('m','f')),
  gen smallint not null default 0,
  is_self boolean not null default false,
  parent_ids jsonb not null default '[]'::jsonb,
  partner_id uuid references public.ld_family_tree(id) on delete set null,
  birth text not null default '',
  death text not null default '',
  person_id uuid references public.ld_people(id) on delete set null,
  contact_id uuid references public.ld_contacts(id) on delete set null,
  note text not null default '',
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ld_family_tree is 'LifeDashboard: 家系図。1行＝1人。gen＝自分の世代を0とした世代、parent_ids＝親の行のid（2人まで）、partner_id＝配偶者の行、birth/death＝生年・没年（YYYY か YYYY-MM-DD）、person_id＝設定の家族、contact_id＝人脈';
create index ld_family_tree_user on public.ld_family_tree (user_id);
alter table public.ld_family_tree enable row level security;
create policy "own rows" on public.ld_family_tree for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
