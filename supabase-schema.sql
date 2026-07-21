-- Vault Collector schema
-- Run once in the Supabase SQL Editor (Project -> SQL Editor -> New query).

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  name text not null,
  icon text not null default '📌',
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

-- Idempotent for projects that ran an earlier version of this schema.
alter table categories add column if not exists is_public boolean not null default false;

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

-- Public shareable boards: a category owner can flip is_public = true, which
-- opens read-only, unauthenticated access to that category and its items
-- only (never creators, never other categories). These are additional SELECT
-- policies layered on top of the owner policies above, not a replacement.
drop policy if exists categories_public_read on categories;
create policy categories_public_read on categories
  for select using (is_public = true);

drop policy if exists items_public_read on items;
create policy items_public_read on items
  for select using (
    exists (
      select 1 from categories c
      where c.id = items.category_id and c.is_public = true
    )
  );

-- Subscription manager: tracks recurring payments so nothing renews or gets
-- forgotten silently. Fully private, same auth.uid() ownership model as
-- everything else — this table is never touched by the public-read policies.
create table if not exists subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  name text not null,
  icon text not null default '💳',
  cost numeric not null default 0,
  currency text not null default 'USD',
  billing_cycle text not null default 'monthly' check (billing_cycle in ('weekly', 'monthly', 'yearly', 'custom')),
  next_billing_date date,
  status text not null default 'active' check (status in ('active', 'to_cancel', 'paused', 'cancelled')),
  reminder_days_before integer not null default 3,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists subscriptions_user_id_idx on subscriptions(user_id);
alter table subscriptions enable row level security;
drop policy if exists subscriptions_all on subscriptions;
create policy subscriptions_all on subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- One row per browser/device that opts in to renewal push notifications.
-- Read/written by the client with the user's own session (RLS-scoped);
-- read across all users only by the send-subscription-reminders Edge
-- Function, which uses the service_role key and therefore bypasses RLS.
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now()
);

alter table push_subscriptions enable row level security;
drop policy if exists push_subscriptions_all on push_subscriptions;
create policy push_subscriptions_all on push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Read/Watch Later: articles, books, videos, podcasts to get back to —
-- deliberately separate from `items` (Instagram-specific) since the source
-- and metadata shape are different (a book has no URL; a video does).
create table if not exists watch_later (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  title text not null,
  url text,
  type text not null default 'article' check (type in ('article', 'book', 'video', 'podcast', 'other')),
  status text not null default 'to_consume' check (status in ('to_consume', 'in_progress', 'done')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists watch_later_user_id_idx on watch_later(user_id);
alter table watch_later enable row level security;
drop policy if exists watch_later_all on watch_later;
create policy watch_later_all on watch_later
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Quick Capture Inbox: the lowest-friction possible dump box. One field,
-- one status (done/not done) — nothing to fill in means nothing blocks
-- capturing a thought before it's lost.
create table if not exists inbox_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  content text not null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists inbox_notes_user_id_idx on inbox_notes(user_id);
alter table inbox_notes enable row level security;
drop policy if exists inbox_notes_all on inbox_notes;
create policy inbox_notes_all on inbox_notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
