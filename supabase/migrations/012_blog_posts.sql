-- Finance blogs: user-generated posts visible to all authenticated users
create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_blog_posts_created_at
  on public.blog_posts (created_at desc);
create index if not exists idx_blog_posts_user_id
  on public.blog_posts (user_id);

alter table public.blog_posts enable row level security;

drop policy if exists "blog_posts_select" on public.blog_posts;
drop policy if exists "blog_posts_insert" on public.blog_posts;
drop policy if exists "blog_posts_update" on public.blog_posts;
drop policy if exists "blog_posts_delete" on public.blog_posts;

-- Anyone authenticated can read all posts
create policy "blog_posts_select"
  on public.blog_posts for select
  using (auth.role() = 'authenticated');

-- Users can insert their own posts
create policy "blog_posts_insert"
  on public.blog_posts for insert
  with check (auth.uid() = user_id);

-- Users can update/delete only their own posts
create policy "blog_posts_update"
  on public.blog_posts for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "blog_posts_delete"
  on public.blog_posts for delete
  using (auth.uid() = user_id);

comment on table public.blog_posts is 'User-generated finance blog posts; visible to all authenticated users.';
