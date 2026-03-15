/**
 * Live stock quotes via Finnhub (primary) with Yahoo Finance as backup.
 *
 * Setup — add to your .env:
 *   EXPO_PUBLIC_FINNHUB_API_KEY=your_key_here
 *
 * Free Finnhub key: https://finnhub.io  (60 req/min, no credit card)
 */

const FINNHUB_KEY = process.env.EXPO_PUBLIC_FINNHUB_API_KEY ?? '';

export type StockQuote = {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  currency: string;
  previousClose: number;
};

// Symbol → display name map (Finnhub returns only symbols in the quote endpoint)
export const SYMBOL_NAMES: Record<string, string> = {
  AAPL:    'Apple',
  MSFT:    'Microsoft',
  GOOGL:   'Alphabet',
  AMZN:    'Amazon',
  NVDA:    'NVIDIA',
  TSLA:    'Tesla',
  META:    'Meta',
  JPM:     'JPMorgan',
  GS:      'Goldman',
  NFLX:    'Netflix',
  AMD:     'AMD',
  PYPL:    'PayPal',
  UBER:    'Uber',
  'BTC-USD': 'Bitcoin',
  'ETH-USD': 'Ethereum',
};

export const TRACKED_SYMBOLS = Object.keys(SYMBOL_NAMES);

// Finnhub-compatible symbols (crypto needs different format)
const FINNHUB_CRYPTO: Record<string, string> = {
  'BTC-USD': 'BINANCE:BTCUSDT',
  'ETH-USD': 'BINANCE:ETHUSDT',
};

/** Fetch a single quote from Finnhub */
async function finnhubQuote(symbol: string): Promise<StockQuote | null> {
  const finnhubSymbol = FINNHUB_CRYPTO[symbol] ?? symbol;
  const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(finnhubSymbol)}&token=${FINNHUB_KEY}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const d = await res.json();
    // d.c = current, d.pc = previous close, d.d = change, d.dp = change %
    if (!d || d.c === 0) return null;
    return {
      symbol,
      name: SYMBOL_NAMES[symbol] ?? symbol,
      price: d.c,
      change: d.d ?? d.c - d.pc,
      changePercent: d.dp ?? ((d.c - d.pc) / d.pc) * 100,
      currency: 'USD',
      previousClose: d.pc,
    };
  } catch {
    return null;
  }
}

/** Fetch all quotes from Finnhub in parallel (max 12 at a time to respect rate limit) */
async function fetchFromFinnhub(): Promise<StockQuote[]> {
  const BATCH = 12;
  const results: StockQuote[] = [];
  for (let i = 0; i < TRACKED_SYMBOLS.length; i += BATCH) {
    const batch = TRACKED_SYMBOLS.slice(i, i + BATCH);
    const settled = await Promise.allSettled(batch.map(finnhubQuote));
    settled.forEach((r) => {
      if (r.status === 'fulfilled' && r.value) results.push(r.value);
    });
  }
  return results;
}

/** Fallback: Yahoo Finance v8 chart endpoint (no key, but sometimes rate-limited) */
async function fetchFromYahoo(): Promise<StockQuote[]> {
  const symbols = TRACKED_SYMBOLS.filter((s) => !FINNHUB_CRYPTO[s]); // skip crypto for Yahoo
  const url =
    `https://query1.finance.yahoo.com/v8/finance/spark?symbols=${symbols.join(',')}&range=1d&interval=1d`;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
        Accept: 'application/json',
      },
    });
    if (!res.ok) throw new Error(`Yahoo ${res.status}`);
    const json = await res.json();
    const spark = json?.spark?.result ?? [];
    return spark
      .filter((r: { symbol: string; response?: { meta?: { regularMarketPrice?: number; chartPreviousClose?: number } }[] }) => r?.response?.[0]?.meta?.regularMarketPrice)
      .map((r: { symbol: string; response: { meta: { regularMarketPrice: number; chartPreviousClose: number } }[] }) => {
        const meta = r.response[0].meta;
        const price = meta.regularMarketPrice;
        const prev = meta.chartPreviousClose ?? price;
        const change = price - prev;
        const changePct = prev ? (change / prev) * 100 : 0;
        return {
          symbol: r.symbol,
          name: SYMBOL_NAMES[r.symbol] ?? r.symbol,
          price,
          change,
          changePercent: changePct,
          currency: 'USD',
          previousClose: prev,
        };
      });
  } catch {
    return [];
  }
}

/** Fetch quotes for arbitrary symbols (e.g. user's portfolio holdings). Tries Finnhub then Yahoo. */
export async function fetchQuotesForSymbols(symbols: string[]): Promise<StockQuote[]> {
  const unique = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))];
  if (unique.length === 0) return [];

  if (FINNHUB_KEY) {
    const BATCH = 8;
    const results: StockQuote[] = [];
    for (let i = 0; i < unique.length; i += BATCH) {
      const batch = unique.slice(i, i + BATCH);
      const settled = await Promise.allSettled(batch.map(finnhubQuote));
      settled.forEach((r) => {
        if (r.status === 'fulfilled' && r.value) results.push(r.value);
      });
    }
    if (results.length > 0) return results;
  }

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/spark?symbols=${unique.join(',')}&range=1d&interval=1d`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return [];
    const json = await res.json();
    const spark = json?.spark?.result ?? [];
    return spark
      .filter((r: { symbol?: string; response?: { meta?: { regularMarketPrice?: number; chartPreviousClose?: number } }[] }) => r?.response?.[0]?.meta?.regularMarketPrice)
      .map((r: { symbol: string; response: { meta: { regularMarketPrice: number; chartPreviousClose: number } }[] }) => {
        const meta = r.response[0].meta;
        const price = meta.regularMarketPrice;
        const prev = meta.chartPreviousClose ?? price;
        const change = price - prev;
        const changePct = prev ? (change / prev) * 100 : 0;
        return {
          symbol: r.symbol,
          name: SYMBOL_NAMES[r.symbol] ?? r.symbol,
          price,
          change,
          changePercent: changePct,
          currency: 'USD',
          previousClose: prev,
        };
      });
  } catch {
    return [];
  }
}

/** Main entry point — tries Finnhub first, then Yahoo, then fallback */
export async function fetchStockQuotes(): Promise<StockQuote[]> {
  // Primary: Finnhub (requires free API key)
  if (FINNHUB_KEY) {
    const quotes = await fetchFromFinnhub();
    if (quotes.length > 0) return quotes;
  }

  // Secondary: Yahoo Finance (no key, may be rate-limited)
  const yahoo = await fetchFromYahoo();
  if (yahoo.length > 0) return yahoo;

  // Last resort: static fallback
  return FALLBACK_QUOTES;
}

export function formatPrice(price: number, currency: string): string {
  if (price >= 1000) {
    return `$${price.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  }
  return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatChange(pct: number): string {
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

export const FALLBACK_QUOTES: StockQuote[] = [
  { symbol: 'AAPL',    name: 'Apple',     price: 227.52,   change:  2.31,  changePercent:  1.03, currency: 'USD', previousClose: 225.21 },
  { symbol: 'MSFT',    name: 'Microsoft', price: 415.30,   change:  3.90,  changePercent:  0.95, currency: 'USD', previousClose: 411.40 },
  { symbol: 'GOOGL',   name: 'Alphabet',  price: 175.84,   change: -1.22,  changePercent: -0.69, currency: 'USD', previousClose: 177.06 },
  { symbol: 'NVDA',    name: 'NVIDIA',    price: 875.40,   change: 12.50,  changePercent:  1.45, currency: 'USD', previousClose: 862.90 },
  { symbol: 'TSLA',    name: 'Tesla',     price: 175.22,   change: -4.50,  changePercent: -2.51, currency: 'USD', previousClose: 179.72 },
  { symbol: 'META',    name: 'Meta',      price: 555.90,   change:  6.10,  changePercent:  1.11, currency: 'USD', previousClose: 549.80 },
  { symbol: 'AMZN',    name: 'Amazon',    price: 200.10,   change:  1.88,  changePercent:  0.95, currency: 'USD', previousClose: 198.22 },
  { symbol: 'JPM',     name: 'JPMorgan',  price: 230.40,   change:  1.10,  changePercent:  0.48, currency: 'USD', previousClose: 229.30 },
  { symbol: 'NFLX',    name: 'Netflix',   price: 680.20,   change:  8.30,  changePercent:  1.24, currency: 'USD', previousClose: 671.90 },
  { symbol: 'AMD',     name: 'AMD',       price: 168.50,   change: -2.10,  changePercent: -1.23, currency: 'USD', previousClose: 170.60 },
  { symbol: 'BTC-USD', name: 'Bitcoin',   price: 68420.00, change: 980.00, changePercent:  1.45, currency: 'USD', previousClose: 67440.00 },
  { symbol: 'ETH-USD', name: 'Ethereum',  price: 3620.50,  change: -45.20, changePercent: -1.23, currency: 'USD', previousClose: 3665.70 },
];
