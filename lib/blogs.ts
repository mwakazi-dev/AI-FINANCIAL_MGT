/**
 * Blog: likes, comments, bookmarks, search, personalized feed.
 */
import { supabase } from '@/lib/supabase';
import type { BlogPost } from '@/types/database';
import type { Profile } from '@/types/database';

export const BLOG_TAGS = ['savings', 'investing', 'budgeting', 'debt', 'tips', 'news'] as const;
export type BlogTag = typeof BLOG_TAGS[number];

export interface BlogPostWithMeta extends BlogPost {
  author_name: string | null;
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  bookmarked_by_me: boolean;
}

export interface BlogComment {
  id: string;
  user_id: string;
  post_id: string;
  content: string;
  created_at: string;
  author_name: string | null;
}

export async function loadBlogPosts(
  userId: string | null,
  opts: {
    search?: string;
    tag?: BlogTag | null;
    limit?: number;
    personalized?: boolean;
    profile?: Pick<Profile, 'risk_tolerance' | 'currency'> | null;
  } = {}
): Promise<BlogPostWithMeta[]> {
  const { search = '', tag = null, limit = 100, personalized = false, profile } = opts;

  let query = (supabase as any)
    .from('blog_posts')
    .select('id, user_id, title, content, tags, created_at, updated_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (search.trim()) {
    const term = `%${search.trim().toLowerCase()}%`;
    query = query.or(`title.ilike.${term},content.ilike.${term}`);
  }
  if (tag) {
    query = query.contains('tags', [tag]);
  }

  const { data: raw, error } = await query;
  if (error) return [];
  const posts = (raw ?? []) as (BlogPost & { tags?: string[] | null })[];

  const postIds = posts.map((p) => p.id);
  let likeCounts: Record<string, number> = {};
  let commentCounts: Record<string, number> = {};
  let likedByMe: Set<string> = new Set();
  let bookmarkedByMe: Set<string> = new Set();

  if (postIds.length > 0) {
    const [likesRes, commentsRes, likedRes, bookmarksRes] = await Promise.all([
      (supabase as any).from('blog_likes').select('post_id').in('post_id', postIds),
      (supabase as any).from('blog_comments').select('post_id').in('post_id', postIds),
      userId ? (supabase as any).from('blog_likes').select('post_id').eq('user_id', userId).in('post_id', postIds) : Promise.resolve({ data: [] }),
      userId ? (supabase as any).from('blog_bookmarks').select('post_id').eq('user_id', userId).eq('source', 'community').in('post_id', postIds) : Promise.resolve({ data: [] }),
    ]);

    (likesRes.data ?? []).forEach((r: { post_id: string }) => {
      likeCounts[r.post_id] = (likeCounts[r.post_id] ?? 0) + 1;
    });
    (commentsRes.data ?? []).forEach((r: { post_id: string }) => {
      commentCounts[r.post_id] = (commentCounts[r.post_id] ?? 0) + 1;
    });
    (likedRes.data ?? []).forEach((r: { post_id: string }) => likedByMe.add(r.post_id));
    (bookmarksRes.data ?? []).forEach((r: { post_id: string }) => bookmarkedByMe.add(r.post_id));
  }

  const userIds = [...new Set(posts.map((p) => p.user_id))];
  let nameMap: Record<string, string> = {};
  if (userIds.length > 0) {
    const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', userIds);
    (profiles ?? []).forEach((p: { id: string; full_name: string | null }) => {
      if (p.full_name) nameMap[p.id] = p.full_name;
    });
  }

  let result: BlogPostWithMeta[] = posts.map((p) => ({
    ...p,
    tags: p.tags ?? null,
    author_name: nameMap[p.user_id] ?? null,
    like_count: likeCounts[p.id] ?? 0,
    comment_count: commentCounts[p.id] ?? 0,
    liked_by_me: likedByMe.has(p.id),
    bookmarked_by_me: bookmarkedByMe.has(p.id),
  }));

  if (personalized && profile) {
    result = personalizePosts(result, profile);
  }

  return result;
}

function personalizePosts(
  posts: BlogPostWithMeta[],
  profile: Pick<Profile, 'risk_tolerance' | 'currency'>
): BlogPostWithMeta[] {
  const copy = [...posts];
  copy.sort((a, b) => {
    let scoreA = 0;
    let scoreB = 0;
    const tagsA = (a as BlogPostWithMeta & { tags?: string[] | null }).tags ?? [];
    const tagsB = (b as BlogPostWithMeta & { tags?: string[] | null }).tags ?? [];

    if (profile.risk_tolerance === 'aggressive' && tagsA.includes('investing')) scoreA += 2;
    if (profile.risk_tolerance === 'aggressive' && tagsB.includes('investing')) scoreB += 2;
    if (profile.risk_tolerance === 'conservative' && tagsA.includes('savings')) scoreA += 2;
    if (profile.risk_tolerance === 'conservative' && tagsB.includes('savings')) scoreB += 2;
    if (tagsA.includes('budgeting')) scoreA += 1;
    if (tagsB.includes('budgeting')) scoreB += 1;

    if (scoreA !== scoreB) return scoreB - scoreA;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
  return copy;
}

export async function toggleLike(userId: string, postId: string): Promise<boolean> {
  const { data: existing } = await (supabase as any).from('blog_likes').select('post_id').eq('user_id', userId).eq('post_id', postId).maybeSingle();
  if (existing) {
    await (supabase as any).from('blog_likes').delete().eq('user_id', userId).eq('post_id', postId);
    return false;
  } else {
    await (supabase as any).from('blog_likes').insert({ user_id: userId, post_id: postId });
    return true;
  }
}

export async function addComment(userId: string, postId: string, content: string): Promise<BlogComment | null> {
  const { data, error } = await (supabase as any)
    .from('blog_comments')
    .insert({ user_id: userId, post_id: postId, content: content.trim() })
    .select('id, user_id, post_id, content, created_at')
    .single();
  if (error) return null;
  const { data: profile } = await supabase.from('profiles').select('full_name').eq('id', userId).single();
  return {
    ...data,
    author_name: (profile as { full_name?: string } | null)?.full_name ?? null,
  } as BlogComment;
}

export async function getPostWithMeta(postId: string, userId: string | null): Promise<BlogPostWithMeta | null> {
  const { data: raw, error } = await (supabase as any).from('blog_posts').select('*').eq('id', postId).single();
  if (error || !raw) return null;
  const p = raw as BlogPost & { tags?: string[] | null };

  const [likesRes, commentsRes, likedRes, bookmarkedRes] = await Promise.all([
    (supabase as any).from('blog_likes').select('post_id').eq('post_id', postId),
    (supabase as any).from('blog_comments').select('post_id').eq('post_id', postId),
    userId ? (supabase as any).from('blog_likes').select('post_id').eq('user_id', userId).eq('post_id', postId).single() : Promise.resolve({ data: null }),
    userId ? (supabase as any).from('blog_bookmarks').select('id').eq('user_id', userId).eq('post_id', postId).eq('source', 'community').single() : Promise.resolve({ data: null }),
  ]);
  const likeCount = (likesRes.data ?? []).length;
  const commentCount = (commentsRes.data ?? []).length;
  const likedByMe = !!likedRes.data;
  const bookmarkedByMe = !!bookmarkedRes.data;

  const { data: profile } = await supabase.from('profiles').select('full_name').eq('id', p.user_id).single();
  return {
    ...p,
    author_name: (profile as { full_name?: string } | null)?.full_name ?? null,
    like_count: likeCount,
    comment_count: commentCount,
    liked_by_me: likedByMe,
    bookmarked_by_me: bookmarkedByMe,
  };
}

export async function loadComments(postId: string): Promise<BlogComment[]> {
  const { data } = await (supabase as any).from('blog_comments').select('id, user_id, post_id, content, created_at').eq('post_id', postId).order('created_at', { ascending: true });
  const rows = (data ?? []) as { id: string; user_id: string; post_id: string; content: string; created_at: string }[];
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  let nameMap: Record<string, string> = {};
  if (userIds.length > 0) {
    const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', userIds);
    (profiles ?? []).forEach((p: { id: string; full_name: string | null }) => {
      if (p.full_name) nameMap[p.id] = p.full_name;
    });
  }
  return rows.map((r) => ({ ...r, author_name: nameMap[r.user_id] ?? null })) as BlogComment[];
}

export async function toggleBookmark(userId: string, itemId: string, source: 'community' | 'external'): Promise<boolean> {
  const isCommunity = source === 'community';
  const col = isCommunity ? 'post_id' : 'external_id';
  const payload = isCommunity
    ? { user_id: userId, source: 'community' as const, post_id: itemId, external_id: null }
    : { user_id: userId, source: 'external' as const, post_id: null, external_id: itemId };
  const { data: existing } = await (supabase as any)
    .from('blog_bookmarks')
    .select('id')
    .eq('user_id', userId)
    .eq(col, itemId)
    .eq('source', source)
    .single();
  if (existing) {
    await (supabase as any).from('blog_bookmarks').delete().eq('user_id', userId).eq(col, itemId).eq('source', source);
    return false;
  } else {
    await (supabase as any).from('blog_bookmarks').insert(payload);
    return true;
  }
}

export async function isBookmarked(userId: string, itemId: string, source: 'community' | 'external'): Promise<boolean> {
  const col = source === 'community' ? 'post_id' : 'external_id';
  const { data } = await (supabase as any).from('blog_bookmarks').select('id').eq('user_id', userId).eq(col, itemId).eq('source', source).single();
  return !!data;
}

export interface BookmarkEntry {
  id: string;
  post_id: string | null;
  external_id: string | null;
  source: 'community' | 'external';
  created_at: string;
  post?: BlogPostWithMeta | null;
  external?: { id: string; title: string; description: string; url?: string; source: string; publishedAt: string } | null;
}

export async function loadBookmarks(userId: string): Promise<BookmarkEntry[]> {
  const { data: rows } = await (supabase as any).from('blog_bookmarks').select('id, post_id, external_id, source, created_at').eq('user_id', userId).order('created_at', { ascending: false });
  if (!rows?.length) return [];

  const communityIds = rows.filter((r: { source: string }) => r.source === 'community').map((r: { post_id: string }) => r.post_id);
  const communityPosts = communityIds.length
    ? await loadBlogPosts(userId, { limit: 500 }).then((list) => list.filter((p) => communityIds.includes(p.id)))
    : [];
  const postMap = Object.fromEntries(communityPosts.map((p) => [p.id, p]));

  return rows.map((r: { id: string; post_id: string | null; external_id: string | null; source: 'community' | 'external'; created_at: string }) => {
    if (r.source === 'community' && r.post_id) {
      const post = postMap[r.post_id];
      return { ...r, post: post ?? null, external: null };
    }
    return { ...r, post: null, external: null };
  }) as BookmarkEntry[];
}
