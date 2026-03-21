/**
 * Rule-based parsing for Safaricom M-Pesa–style SMS and similar bank alerts.
 * Returns null when the message doesn't match known patterns (no silent guesses).
 */

export interface SmsTxSuggestion {
  /** Device SMS row id */
  smsId: string;
  type: 'deposit' | 'withdrawal';
  amount: number;
  reference: string | null;
  note: string | null;
  transaction_date: string;
  preview: string;
  rawBody: string;
}

function parseAmount(text: string): number | null {
  const patterns: RegExp[] = [
    /Ksh\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /KES\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:^|\s)([\d,]+(?:\.\d{1,2})?)\s*Ksh/i,
    /(?:^|\s)([\d,]+(?:\.\d{1,2})?)\s*KES/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1]) {
      const n = parseFloat(m[1].replace(/,/g, ''));
      if (!Number.isNaN(n) && n > 0) return n;
    }
  }
  return null;
}

function parseReference(text: string): string | null {
  const m = text.trim().match(/^([A-Z0-9]{4,})\s+Confirmed\.?/i);
  return m?.[1] ?? null;
}

/** M-Pesa date: on DD/MM/YY or DD/MM/YYYY */
function parseInlineDate(text: string): string | null {
  const m = text.match(/\bon\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/i);
  if (!m) return null;
  const d = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  let y = parseInt(m[3], 10);
  if (y < 100) y += 2000;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const mm = String(mo).padStart(2, '0');
  const dd = String(d).padStart(2, '0');
  return `${y}-${mm}-${dd}`;
}

function msToYmd(ms: number): string {
  const x = new Date(ms);
  const y = x.getFullYear();
  const m = String(x.getMonth() + 1).padStart(2, '0');
  const d = String(x.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shortNoteFromBody(body: string, maxLen: number): string {
  const oneLine = body.replace(/\s+/g, ' ').trim();
  if (oneLine.length <= maxLen) return oneLine;
  return `${oneLine.slice(0, maxLen)}…`;
}

/**
 * Infer deposit vs withdrawal from common M-Pesa wording.
 * Transfers between app accounts are not detected here (always M-Pesa ↔ world).
 */
function inferType(body: string): 'deposit' | 'withdrawal' | null {
  const t = body;
  const lower = t.toLowerCase();

  const receiveSignals =
    /\byou have received\b/i.test(t) ||
    /\breceived\s+ksh/i.test(t) ||
    /\bmoney\s+has\s+been\s+sent\s+to\s+you\b/i.test(lower) ||
    /\bhas\s+been\s+credited\b/i.test(lower) ||
    /\bcredited\s+with\b/i.test(lower);

  if (receiveSignals) return 'deposit';

  const sendSignals =
    /\bksh[\d.,\s]+\s+sent\s+to\b/i.test(t) ||
    /\bsent\s+to\b/i.test(lower) ||
    /\bpaid\s+to\b/i.test(lower) ||
    /\bpaybill\b/i.test(lower) ||
    /\btill\s+(no\.?|number)?/i.test(t) ||
    /\bmerchant\b/i.test(lower) ||
    /\bbought\s+airtime\b/i.test(lower) ||
    /\bairtime\b/i.test(lower) ||
    /\bfuliza\b/i.test(lower) ||
    /\bwithdrawn\b/i.test(lower) ||
    /\bpayment\s+of\b/i.test(lower);

  if (sendSignals) {
    if (/\bsent\s+to\s+you\b/i.test(t)) return 'deposit';
    return 'withdrawal';
  }

  if (/confirmed/i.test(t) && /mpesa|m-pesa|safaricom/i.test(lower)) {
    if (/\breceiv/i.test(t)) return 'deposit';
    if (/\bsent\b/i.test(t) || /\bpaid\b/i.test(t)) return 'withdrawal';
  }

  return null;
}

/**
 * Stricter SMS filter: sender looks like M-Pesa, Safaricom, common KE bank short codes,
 * or numeric short code; or empty address but body clearly M-Pesa/bank payment.
 */
export function isLikelyTrustedPaymentSender(address: string, body: string): boolean {
  const raw = (address ?? '').trim();
  const a = raw.toLowerCase().replace(/\s+/g, '');
  const b = (body ?? '').toLowerCase();

  if (/mpesa|m-pesa|safaricom|safcom|safaricomplc/.test(a)) return true;
  if (/equity|kcb|ncba|absa|co-op|coop|dtb|stanbic|i&m|imbank|familybank|sbm|scbk/i.test(a)) return true;
  if (/^\d{4,6}$/.test(a)) return true;
  if (/^\+?\d{10,15}$/.test(a) && /(mpesa|ksh|kes|safaricom|confirmed)/.test(b)) return true;

  if (!raw && /(mpesa|m-pesa|safaricom).*\bksh|confirmed.*\bksh|\bksh.*confirmed/.test(b)) return true;

  return false;
}

/**
 * Build a suggestion from one inbox SMS. Returns null if it doesn't look like a payment alert.
 */
export function suggestTransactionFromSms(
  smsId: string,
  body: string,
  fallbackDateMs: number
): SmsTxSuggestion | null {
  const raw = (body ?? '').trim();
  if (raw.length < 12) return null;

  const amount = parseAmount(raw);
  if (amount == null) return null;

  const type = inferType(raw);
  if (!type) return null;

  const reference = parseReference(raw);
  const transaction_date = parseInlineDate(raw) ?? msToYmd(fallbackDateMs);
  const note = shortNoteFromBody(raw, 180);

  return {
    smsId,
    type,
    amount,
    reference,
    note,
    transaction_date,
    preview: raw.length > 140 ? `${raw.slice(0, 140)}…` : raw,
    rawBody: body,
  };
}
