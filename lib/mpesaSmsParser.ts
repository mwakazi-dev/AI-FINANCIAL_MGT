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
  /** SMS sender address (when available) — used to route to the right bank account */
  senderAddress?: string;
}

/**
 * Parse currency amount from SMS body.
 * Supports: KES/Ksh, USD/$, EUR/€, GBP/£, UGX, TZS, NGN/₦, ZAR/R,
 * GHS/GH₵, INR/₹, RWF, and generic "Amount: 1,234.56" patterns.
 */
function parseAmount(text: string): number | null {
  const patterns: RegExp[] = [
    // East Africa
    /Ksh\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /KES\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:^|\s)([\d,]+(?:\.\d{1,2})?)\s*Ksh/i,
    /(?:^|\s)([\d,]+(?:\.\d{1,2})?)\s*KES/i,
    /UGX\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /TZS\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /RWF\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    // West / South Africa
    /NGN\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /₦\s*([\d,]+(?:\.\d{1,2})?)/,
    /GHS\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /GH₵\s*([\d,]+(?:\.\d{1,2})?)/,
    /ZAR\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:^|\s)R\s?([\d,]+(?:\.\d{1,2})?)\s/,
    // International
    /USD\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /\$\s*([\d,]+(?:\.\d{1,2})?)/,
    /EUR\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /€\s*([\d,]+(?:\.\d{1,2})?)/,
    /GBP\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /£\s*([\d,]+(?:\.\d{1,2})?)/,
    /INR\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /₹\s*([\d,]+(?:\.\d{1,2})?)/,
    // Generic: "Amount: 1,234.56" or "Amount 1234"
    /\bamount[:\s]+(?:[A-Z]{2,4}\s?)?([\d,]+(?:\.\d{1,2})?)/i,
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

/**
 * Extract transaction reference / ID from SMS body.
 * Covers M-Pesa "XXXX Confirmed", Ref:, TxnID:, Transaction ID, etc.
 */
function parseReference(text: string): string | null {
  // M-Pesa: "QHJ7X2K1LP Confirmed."
  const mpesa = text.trim().match(/^([A-Z0-9]{4,})\s+Confirmed\.?/i);
  if (mpesa?.[1]) return mpesa[1];

  // "Ref: ABC123" or "Ref No: ABC123" or "Reference: ABC123"
  const ref = text.match(/\bRef(?:erence)?(?:\s*(?:No|#|ID))?[:\s]+([A-Z0-9/-]{4,})/i);
  if (ref?.[1]) return ref[1];

  // "TxnID: 12345" or "Transaction ID: ABC123"
  const txn = text.match(/\b(?:Txn|Transaction)\s*(?:ID|No)?[:\s]+([A-Z0-9/-]{4,})/i);
  if (txn?.[1]) return txn[1];

  return null;
}

/**
 * Extract date from SMS body. Supports:
 * - "on DD/MM/YY" (M-Pesa)
 * - "DD-MM-YYYY", "DD/MM/YYYY"
 * - "DD-Mon-YYYY" e.g. "17-Mar-2026"
 * - "YYYY-MM-DD" (ISO)
 */
function parseInlineDate(text: string): string | null {
  const MONTHS: Record<string, number> = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  };

  // "on DD/MM/YY" or just "DD/MM/YY" or "DD-MM-YYYY"
  const dmy = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (dmy) {
    let d = parseInt(dmy[1], 10);
    let mo = parseInt(dmy[2], 10);
    let y = parseInt(dmy[3], 10);
    if (y < 100) y += 2000;
    if (mo > 12 && d <= 12) { const t = d; d = mo; mo = t; }
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // "DD-Mon-YYYY" e.g. "17-Mar-2026" or "17 Mar 2026"
  const namedMonth = text.match(/\b(\d{1,2})[\s-]([A-Za-z]{3})[\s-](\d{2,4})\b/);
  if (namedMonth) {
    const d = parseInt(namedMonth[1], 10);
    const mo = MONTHS[namedMonth[2].toLowerCase().slice(0, 3)];
    let y = parseInt(namedMonth[3], 10);
    if (y < 100) y += 2000;
    if (mo && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // ISO "YYYY-MM-DD"
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  return null;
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
 * Infer deposit vs withdrawal from SMS wording.
 * Covers M-Pesa, Equity, KCB, NCBA, Stanbic, GTBank, Access, FirstBank,
 * Standard Chartered, and generic bank alert patterns worldwide.
 */
function inferType(body: string): 'deposit' | 'withdrawal' | null {
  const t = body;
  const lower = t.toLowerCase();

  // ── Deposit signals ──
  const receiveSignals =
    /\byou have received\b/i.test(t) ||
    /\breceived\b/i.test(t) ||
    /\bhas\s+been\s+credited\b/i.test(lower) ||
    /\bcredited\s+with\b/i.test(lower) ||
    /\bcredited\s+to\b/i.test(lower) ||
    /\bcr[:\s]/i.test(t) ||
    /\bdeposit\b/i.test(lower) ||
    /\bincoming\s+(transfer|payment)\b/i.test(lower) ||
    /\btransfer\s+from\b/i.test(lower) ||
    /\bmoney\s+has\s+been\s+sent\s+to\s+you\b/i.test(lower) ||
    /\bsent\s+to\s+you\b/i.test(lower) ||
    /\byour\s+a\/c.*credited\b/i.test(lower) ||
    /\baccount.*credited\b/i.test(lower) ||
    /\bsalary\b/i.test(lower);

  // ── Withdrawal signals ──
  const sendSignals =
    /\bsent\s+to\b/i.test(lower) ||
    /\bpaid\s+to\b/i.test(lower) ||
    /\bpaybill\b/i.test(lower) ||
    /\btill\s+(no\.?|number)?/i.test(t) ||
    /\bmerchant\b/i.test(lower) ||
    /\bbought\s+airtime\b/i.test(lower) ||
    /\bairtime\b/i.test(lower) ||
    /\bfuliza\b/i.test(lower) ||
    /\bwithdrawn\b/i.test(lower) ||
    /\bwithdrawal\b/i.test(lower) ||
    /\bpayment\s+of\b/i.test(lower) ||
    /\bhas\s+been\s+debited\b/i.test(lower) ||
    /\bdebited\s+with\b/i.test(lower) ||
    /\bdebited\s+from\b/i.test(lower) ||
    /\bdr[:\s]/i.test(t) ||
    /\bpurchase\b/i.test(lower) ||
    /\btransfer\s+to\b/i.test(lower) ||
    /\byour\s+a\/c.*debited\b/i.test(lower) ||
    /\baccount.*debited\b/i.test(lower) ||
    /\bspent\b/i.test(lower) ||
    /\bcharge\b/i.test(lower) ||
    /\batm\b/i.test(lower) ||
    /\bpos\b/i.test(lower);

  // Deposit takes priority when both match (e.g. "sent to you" contains "sent to")
  if (receiveSignals && !sendSignals) return 'deposit';
  if (sendSignals && !receiveSignals) return 'withdrawal';

  // Both matched — use more specific tie-breakers
  if (receiveSignals && sendSignals) {
    if (/\bcredited\b/i.test(lower)) return 'deposit';
    if (/\bdebited\b/i.test(lower)) return 'withdrawal';
    if (/\breceived\b/i.test(lower)) return 'deposit';
    return 'withdrawal';
  }

  // M-Pesa confirmed fallback
  if (/confirmed/i.test(t)) {
    if (/\breceiv/i.test(t)) return 'deposit';
    if (/\bsent\b/i.test(t) || /\bpaid\b/i.test(t)) return 'withdrawal';
  }

  return null;
}

/**
 * Checks whether the SMS sender looks like a bank or mobile money provider.
 * Covers M-Pesa, Kenyan banks, Nigerian banks, South African banks,
 * East African banks, international banks, and generic short codes.
 */
export function isLikelyTrustedPaymentSender(address: string, body: string): boolean {
  const raw = (address ?? '').trim();
  const a = raw.toLowerCase().replace(/\s+/g, '');
  const b = (body ?? '').toLowerCase();

  // Mobile money
  if (/mpesa|m-pesa|safaricom|safcom|airtel\s?money|tigo\s?pesa|mtn\s?money|orange\s?money|ecocash|opay/i.test(a)) return true;

  // Kenya
  if (/equity|kcb|ncba|absa|co-?op|dtb|stanbic|i&m|imbank|familybank|sbm|scbk|sidian|guardian/i.test(a)) return true;

  // Nigeria
  if (/gtbank|gtb|accessbank|access|firstbank|fbn|uba|zenith|fidelity|sterling|wema|polaris|fcmb|ecobank|kuda|palmpay|moniepoint/i.test(a)) return true;

  // South Africa
  if (/fnb|nedbank|capitec|standardbank|investec|tymebank|african\s?bank|discovery\s?bank/i.test(a)) return true;

  // Uganda / Tanzania / Rwanda / Ghana
  if (/centenary|dfcu|stanbic|crdb|nmb|bk\s?group|calbank|gcb|fidelity/i.test(a)) return true;

  // International / generic
  if (/hsbc|citi|barclays|standard\s?chartered|sc\s?bank|chase|wells\s?fargo|boa|icici|hdfc|sbi|axis/i.test(a)) return true;

  // Short codes (4-6 digits) — very common for bank alert senders
  if (/^\d{4,6}$/.test(a)) return true;

  // Alphanumeric short sender IDs like "KCB-BANK", "EQUITY", "EquityBk" etc.
  if (/^[a-z0-9-]{2,12}$/i.test(raw) && raw.length <= 12 && !/^[+]?\d{7,}$/.test(raw)) return true;

  // Long phone number, but body looks financial
  if (/^\+?\d{10,15}$/.test(a) && /(credited|debited|transaction|transfer|payment|balance|a\/c|account|withdraw|deposit|ksh|kes|ngn|ugx|tzs|zar|ghs|inr)/.test(b)) return true;

  // Empty sender but body is clearly financial
  if (!raw && /(credited|debited|transaction|transfer|payment|balance|withdraw|deposit|confirmed.*\b(ksh|kes|ngn|\$|€|£|₦|₹))/.test(b)) return true;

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
