/**
 * Match an SMS (body + sender) to the user's bank account that best fits.
 * Uses nickname keywords, institution synonyms, sender ID, and last-4 account digits.
 */

import type { BankAccount } from '@/types/database';

const STOP = new Set([
  'the',
  'and',
  'or',
  'my',
  'our',
  'main',
  'home',
  'work',
  'bank',
  'acct',
  'account',
  'wallet',
  'card',
  'cash',
  'personal',
  'business',
  'savings',
  'checking',
  'primary',
  'secondary',
]);

/** Institution "tags" — if both SMS and account name align on a tag, boost score. */
const INSTITUTION_TAGS: { tag: string; accountHints: RegExp; smsHints: RegExp }[] = [
  { tag: 'mpesa', accountHints: /m-?pesa|mpesa|safaricom|safcom/i, smsHints: /m-?pesa|mpesa|safaricom|safcom/i },
  { tag: 'airtel', accountHints: /airtel/i, smsHints: /airtel/i },
  { tag: 'mtn', accountHints: /mtn/i, smsHints: /mtn/i },
  { tag: 'equity', accountHints: /equity|eqty/i, smsHints: /equity|eqty/i },
  { tag: 'kcb', accountHints: /\bkcb\b/i, smsHints: /\bkcb\b/i },
  { tag: 'ncba', accountHints: /ncba/i, smsHints: /ncba/i },
  { tag: 'absa', accountHints: /absa/i, smsHints: /absa/i },
  { tag: 'coop', accountHints: /co-?op|coop/i, smsHints: /co-?operative|coop\b/i },
  { tag: 'stanbic', accountHints: /stanbic/i, smsHints: /stanbic/i },
  { tag: 'dtb', accountHints: /\bdtb\b/i, smsHints: /\bdtb\b/i },
  { tag: 'gtb', accountHints: /gtbank|gtb\b/i, smsHints: /gtbank|gtb\b/i },
  { tag: 'access', accountHints: /access\s*bank|access\b/i, smsHints: /access\s*bank|\baccess\b/i },
  { tag: 'firstbank', accountHints: /first\s*bank|firstbank|\bfcmb\b/i, smsHints: /first\s*bank|firstbank|\bfcmb\b/i },
  { tag: 'uba', accountHints: /\buba\b/i, smsHints: /\buba\b/i },
  { tag: 'zenith', accountHints: /zenith/i, smsHints: /zenith/i },
  { tag: 'fnb', accountHints: /\bfnb\b/i, smsHints: /\bfnb\b/i },
  { tag: 'nedbank', accountHints: /nedbank/i, smsHints: /nedbank/i },
  { tag: 'capitec', accountHints: /capitec/i, smsHints: /capitec/i },
  { tag: 'standardbank', accountHints: /standard\s*bank|standardbank/i, smsHints: /standard\s*bank|standardbank/i },
];

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeName(name: string): string[] {
  const n = normalize(name);
  return n
    .split(/[\s/,-]+/)
    .map((w) => w.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''))
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

/** Last 4 digits mentioned in SMS (masked account, "ending 1234", etc.) */
function extractLastFourFromSms(combined: string): string | null {
  const c = combined.replace(/\s+/g, ' ');
  const patterns = [
    /(?:\*{3,}|x{3,}|·{3,})(\d{4})\b/i,
    /\bending\s*(?:in\s*)?(\d{4})\b/i,
    /\b(?:last|final)\s*4\s*(?:digits?\s*)?(?:[:.]?\s*)(\d{4})\b/i,
    /\ba\/c\s*(?:no\.?)?\s*(?:\*+\s*)?(\d{4})\b/i,
    /\b(?:card|acct|account)\s*(?:\*+\s*|x+\s*)?(\d{4})\b/i,
  ];
  for (const re of patterns) {
    const m = c.match(re);
    if (m?.[1] && /^\d{4}$/.test(m[1])) return m[1];
  }
  return null;
}

function digitsInName(name: string): string[] {
  const m = name.match(/\d{4,}/g);
  return m ?? [];
}

function sharedInstitutionTags(accountName: string, combinedSms: string): string[] {
  const tags: string[] = [];
  for (const row of INSTITUTION_TAGS) {
    if (row.accountHints.test(accountName) && row.smsHints.test(combinedSms)) {
      tags.push(row.tag);
    }
  }
  return tags;
}

export type SmsAccountMatch = {
  accountId: string;
  /** Higher = more confident */
  score: number;
};

/**
 * Returns the best-matching bank account for this SMS, or null if nothing fits well enough.
 */
export function matchBankAccountToSms(
  accounts: BankAccount[],
  body: string,
  senderAddress: string
): SmsAccountMatch | null {
  if (!accounts.length) return null;

  const bodyNorm = normalize(body);
  const senderNorm = normalize(senderAddress || '').replace(/\s/g, '');
  const combined = `${senderAddress} ${body}`;
  const combinedNorm = normalize(combined);
  const last4 = extractLastFourFromSms(combined);

  const scores: { id: string; score: number }[] = [];

  for (const acc of accounts) {
    let score = 0;
    const name = acc.name ?? '';
    const nameNorm = normalize(name);

    // 1) Last digits in SMS match digits embedded in account nickname (e.g. "...4821")
    if (last4) {
      for (const d of digitsInName(name)) {
        if (d.endsWith(last4) || d.includes(last4)) {
          score += 120;
          break;
        }
      }
      if (name.includes(last4)) score += 100;
    }

    // 2) Institution tag overlap (e.g. both "M-Pesa" in name and MPESA sender)
    const sharedTags = sharedInstitutionTags(name, combined);
    if (sharedTags.length > 0) score += 72 + sharedTags.length * 8;

    // 3) Significant words from account name appear in SMS body/sender
    for (const tok of tokenizeName(name)) {
      if (tok.length < 3) continue;
      if (combinedNorm.includes(tok)) {
        score += 44;
        break;
      }
    }
    for (const tok of tokenizeName(name)) {
      if (tok.length < 4) continue;
      if (bodyNorm.includes(tok)) score += 38;
      if (senderNorm.includes(tok.replace(/\s/g, ''))) score += 42;
    }

    // 4) Sender short-code strongly resembles a word in account name (e.g. EQUITY → "Equity Salary")
    if (senderNorm.length >= 4 && senderNorm.length <= 24) {
      for (const tok of tokenizeName(name)) {
        if (tok.length >= 4 && (senderNorm.includes(tok) || tok.includes(senderNorm))) {
          score += 55;
          break;
        }
      }
    }

    // 5) Whole normalized name substring (short nicknames)
    if (nameNorm.length >= 4 && combinedNorm.includes(nameNorm)) score += 85;

    scores.push({ id: acc.id, score });
  }

  scores.sort((a, b) => b.score - a.score);
  const best = scores[0];
  const second = scores[1];

  if (!best || best.score < 48) return null;
  if (second && second.score >= best.score - 18) return null;

  return { accountId: best.id, score: best.score };
}

export function getAccountNameById(accounts: BankAccount[], id: string): string | null {
  return accounts.find((a) => a.id === id)?.name ?? null;
}
