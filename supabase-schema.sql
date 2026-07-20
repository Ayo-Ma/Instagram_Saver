-- Vault Collector schema
-- Run once in the Supabase SQL Editor (Project -> SQL Editor -> New query).

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  name text not null,
  icon text not null default '📌',
  created_at timestamptz not null default now()
);

create table if not exists items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  category_id uuid not null references categories(id) on delete cascade,
  source_url text not null,
  type text not null check (type in ('reel', 'carousel', 'post')),
  thumbnail_url text,
  caption text,
  video_url text,
  media_urls jsonb,
  created_at timestamptz not null default now()
);

-- Idempotent for projects that ran an earlier version of this schema.
alter table items add column if not exists video_url text;
alter table items add column if not exists media_urls jsonb;

create table if not exists creators (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  profile_url text not null,
  username text,
  display_name text,
  profile_pic_url text,
  follower_count text,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists categories_user_id_idx on categories(user_id);
create index if not exists items_user_id_idx on items(user_id);
create index if not exists items_category_id_idx on items(category_id);
create index if not exists creators_user_id_idx on creators(user_id);

alter table categories enable row level security;
alter table items enable row level security;
alter table creators enable row level security;

drop policy if exists categories_all on categories;
create policy categories_all on categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists items_all on items;
create policy items_all on items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists creators_all on creators;
create policy creators_all on creators
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
