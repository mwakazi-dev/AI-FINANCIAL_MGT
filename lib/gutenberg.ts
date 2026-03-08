/**
 * Project Gutenberg books via Gutendex API (free, no key).
 * Used for the in-app Library: search, metadata, and full-text fetch for reading.
 */

const GUTENDEX = 'https://gutendex.com';
const FETCH_TIMEOUT_MS = 12000;

async function fetchWithTimeout(url: string): Promise<Response> {
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('timeout')), FETCH_TIMEOUT_MS)
  );
  const opts: RequestInit = {
    method: 'GET',
    headers: { Accept: 'application/json', 'User-Agent': 'AkiliFinance/1.0' },
  };
  return Promise.race([fetch(url, opts), timeoutPromise]);
}

export interface GutenbergAuthor {
  name: string;
  birth_year: number | null;
  death_year: number | null;
}

export interface GutenbergBook {
  id: number;
  title: string;
  authors: GutenbergAuthor[];
  formats: Record<string, string>;
  languages: string[];
  download_count: number;
  /** First sentence or so from summaries if present */
  summary?: string;
}

export interface GutenbergSearchResult {
  count: number;
  next: string | null;
  previous: string | null;
  results: GutenbergBook[];
}

/** Get plain-text URL for a book (prefer utf-8). */
export function getTextUrl(book: GutenbergBook): string | null {
  const formats = book.formats || {};
  return (
    formats['text/plain; charset=utf-8'] ||
    formats['text/plain; charset=us-ascii'] ||
    formats['text/plain'] ||
    null
  );
}

/** Fetch a single book by id. */
export async function getBook(id: number): Promise<GutenbergBook | null> {
  try {
    const res = await fetchWithTimeout(`${GUTENDEX}/books/${id}`);
    if (!res.ok) return null;
    const b = (await res.json()) as GutenbergBook & { summaries?: string[] };
    return {
      ...b,
      summary: b.summaries?.[0],
    };
  } catch {
    return null;
  }
}

/** Search books (Gutendex). Optional topic filter for finance/business. */
export async function searchBooks(
  query: string,
  options: { page?: number; topic?: 'finance' | 'all' } = {}
): Promise<GutenbergSearchResult> {
  const { page = 1, topic = 'all' } = options;
  const params = new URLSearchParams();
  params.set('mime_type', 'text/plain'); // only books we can display
  if (query.trim()) params.set('search', query.trim());
  else if (topic === 'finance') params.set('search', 'finance');
  if (page > 1) params.set('page', String(page));
  const url = `${GUTENDEX}/books?${params.toString()}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) return { count: 0, next: null, previous: null, results: [] };
  const data = (await res.json()) as GutenbergSearchResult;
  // Normalize: add summary from first of summaries array if present
  if (data.results) {
    data.results = data.results.map((r) => ({
      ...r,
      summary: (r as any).summaries?.[0] ? (r as any).summaries[0] : undefined,
    }));
  }
  return data;
}

const FALLBACK_BOOK_IDS = [11774, 20531, 26330, 49166, 29256, 44327, 66026, 57970];

/** Fetch default list: try search first, then fallback to known IDs so we always return books when possible. */
export async function getDefaultBooks(): Promise<GutenbergBook[]> {
  const byId = new Map<number, GutenbergBook>();
  const addResults = (r: GutenbergSearchResult) => {
    (r?.results || []).forEach((b) => { if (!byId.has(b.id)) byId.set(b.id, b); });
  };

  // 1) Try search API (finance + money)
  try {
    const [finance, money] = await Promise.all([
      searchBooks('finance'),
      searchBooks('money'),
    ]);
    addResults(finance);
    addResults(money);
  } catch {
    // ignore
  }

  // 2) If still empty, try broad search
  if (byId.size === 0) {
    try {
      addResults(await searchBooks('the'));
    } catch {
      // ignore
    }
  }

  // 3) Guaranteed fallback: fetch known book IDs so we always have something
  if (byId.size === 0) {
    const fetched = await Promise.all(
      FALLBACK_BOOK_IDS.map((id) => getBook(id).catch(() => null))
    );
    fetched.forEach((b) => { if (b) byId.set(b.id, b); });
  }

  return Array.from(byId.values()).slice(0, 32);
}

/** Fetch full plain text for a book. Returns null if no text format. Uses plain fetch for text URLs. */
export async function fetchBookText(book: GutenbergBook): Promise<string | null> {
  const url = getTextUrl(book);
  if (!url) return null;
  try {
    const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 20000));
    const res = await Promise.race([
      fetch(url, { method: 'GET', headers: { 'User-Agent': 'AkiliFinance/1.0' } }),
      timeout,
    ]);
    if (!res.ok) return null;
    const text = await res.text();
    return stripGutenbergHeader(text);
  } catch {
    return null;
  }
}

/** Remove Project Gutenberg legal header/footer so we start at chapter one. */
function stripGutenbergHeader(text: string): string {
  const startMarkers = [
    '\n*** START OF',
    '\n***START OF',
    '\n* * * START OF',
    '\n\r\n\r\n*** START OF',
  ];
  const endMarkers = [
    '*** END OF',
    '***END OF',
    'End of Project Gutenberg',
    'End of the Project Gutenberg',
  ];
  let start = 0;
  for (const m of startMarkers) {
    const i = text.indexOf(m);
    if (i !== -1) {
      const after = text.indexOf('\n', i);
      start = after !== -1 ? after + 1 : i + m.length;
      break;
    }
  }
  let end = text.length;
  for (const m of endMarkers) {
    const i = text.indexOf(m, start);
    if (i !== -1) {
      end = i;
      break;
    }
  }
  return text.slice(start, end).trim();
}

/** Gutenberg book URL for sharing. */
export function bookWebUrl(book: GutenbergBook): string {
  return `https://www.gutenberg.org/ebooks/${book.id}`;
}
