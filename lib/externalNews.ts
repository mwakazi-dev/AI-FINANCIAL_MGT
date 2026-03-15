/**
 * Fetch finance blog/news from GNews API (free tier: 100 req/day).
 * Get a key at https://gnews.io/register and set EXPO_PUBLIC_GNEWS_API_KEY in .env
 */
export interface ExternalArticle {
  id: string;
  title: string;
  description: string;
  url: string;
  source: string;
  publishedAt: string;
  image?: string;
}

const GNEWS_API_KEY = typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_GNEWS_API_KEY;
const GNEWS_URL = 'https://gnews.io/api/v4/search';

/** Tag-to-GNews query mapping for personalized feed */
export const BLOG_TAG_QUERIES: Record<string, string> = {
  savings: 'saving money OR emergency fund OR savings tips',
  investing: 'investing OR stock market OR index funds',
  budgeting: 'budgeting OR budget tips OR personal finance',
  debt: 'debt payoff OR credit card debt',
  tips: 'personal finance tips OR money tips',
  news: 'finance news OR market news',
};

export type ExternalBlogTag = keyof typeof BLOG_TAG_QUERIES;

export async function fetchExternalFinanceArticles(
  limit = 10,
  tag?: ExternalBlogTag
): Promise<ExternalArticle[]> {
  const key = GNEWS_API_KEY?.trim();
  if (!key) return [];

  const query = tag && BLOG_TAG_QUERIES[tag]
    ? BLOG_TAG_QUERIES[tag]
    : 'personal finance OR saving money OR budgeting';

  try {
    const params = new URLSearchParams({
      q: query,
      max: String(Math.min(limit, 10)),
      lang: 'en',
      apikey: key,
    });
    const res = await fetch(`${GNEWS_URL}?${params.toString()}`, { method: 'GET' });
    if (!res.ok) return [];
    const data = (await res.json()) as { articles?: Array<{ title?: string; description?: string; url?: string; source?: { name?: string }; publishedAt?: string; image?: string }> };
    const raw = data?.articles ?? [];
    const seenTitles = new Set<string>();
    const articles: ExternalArticle[] = [];
    for (let i = 0; i < raw.length; i++) {
      const a = raw[i];
      const title = a.title?.trim() ?? 'No title';
      const key = title.toLowerCase();
      if (seenTitles.has(key)) continue;
      seenTitles.add(key);
      articles.push({
        id: `gnews-${articles.length}-${a.url ?? i}`,
        title,
        description: a.description ?? '',
        url: a.url ?? '',
        source: a.source?.name ?? 'Web',
        publishedAt: a.publishedAt ?? new Date().toISOString(),
        image: a.image,
      });
    }
    return articles;
  } catch {
    return [];
  }
}

export function hasExternalNewsKey(): boolean {
  return !!GNEWS_API_KEY?.trim();
}
