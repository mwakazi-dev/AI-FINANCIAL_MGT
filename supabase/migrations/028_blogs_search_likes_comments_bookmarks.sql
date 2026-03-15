-- Blogs: tags, likes, comments, bookmarks

-- Add tags to blog_posts (comma-separated or array; using text[] for flexibility)
alter table public.blog_posts add column if not exists tags text[] default '{}';
create index if not exists idx_blog_posts_tags on public.blog_posts using gin (tags);

-- Blog likes (user_id, post_id)
create table if not exists public.blog_likes (
  user_id uuid not null references auth.users (id) on delete cascade,
  post_id uuid not null references public.blog_posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists idx_blog_likes_post on public.blog_likes (post_id);
alter table public.blog_likes enable row level security;
create policy "blog_likes_select" on public.blog_likes for select using (auth.role() = 'authenticated');
create policy "blog_likes_insert" on public.blog_likes for insert with check (auth.uid() = user_id);
create policy "blog_likes_delete" on public.blog_likes for delete using (auth.uid() = user_id);

-- Blog comments
create table if not exists public.blog_comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  post_id uuid not null references public.blog_posts (id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_blog_comments_post on public.blog_comments (post_id);
alter table public.blog_comments enable row level security;
create policy "blog_comments_select" on public.blog_comments for select using (auth.role() = 'authenticated');
create policy "blog_comments_insert" on public.blog_comments for insert with check (auth.uid() = user_id);
create policy "blog_comments_delete" on public.blog_comments for delete using (auth.uid() = user_id);

-- Blog bookmarks (community posts + external articles by id string)
create table if not exists public.blog_bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('community', 'external')),
  post_id uuid references public.blog_posts (id) on delete cascade,
  external_id text,
  created_at timestamptz not null default now(),
  constraint bookmark_target check (
    (source = 'community' and post_id is not null and external_id is null) or
    (source = 'external' and external_id is not null and post_id is null)
  )
);
create unique index if not exists idx_blog_bookmarks_user_post on public.blog_bookmarks (user_id, post_id) where post_id is not null;
create unique index if not exists idx_blog_bookmarks_user_external on public.blog_bookmarks (user_id, external_id) where external_id is not null;
create index if not exists idx_blog_bookmarks_user on public.blog_bookmarks (user_id);
alter table public.blog_bookmarks enable row level security;
create policy "blog_bookmarks_select" on public.blog_bookmarks for select using (auth.uid() = user_id);
create policy "blog_bookmarks_insert" on public.blog_bookmarks for insert with check (auth.uid() = user_id);
create policy "blog_bookmarks_delete" on public.blog_bookmarks for delete using (auth.uid() = user_id);
