/**
 * Parse CSV files into account transaction import rows (deposit / withdrawal only).
 */
import { parseCsvLine, detectCsvDelimiter } from '@/lib/csvParse';
import { normalizeTransactionRef } from '@/lib/transactionRefs';

export interface CsvTxSuggestion {
  rowId: string;
  type: 'deposit' | 'withdrawal';
  amount: number;
  reference: string | null;
  note: string | null;
  transaction_date: string;
  preview: string;
}

export interface ParseTransactionCsvResult {
  rows: CsvTxSuggestion[];
  skippedDuplicates: number;
  skippedTransfers: number;
  skippedInvalid: number;
  warnings: string[];
}

const DATE_KEYS = ['date', 'txn_date', 'transaction_date', 'posted', 'value_date', 'booking_date'];
const AMOUNT_KEYS = ['amount', 'value', 'amt', 'debit', 'credit'];
const TYPE_KEYS = ['type', 'direction', 'dr_cr', 'txn_type'];
const REF_KEYS = ['reference', 'ref', 'mpesa_ref', 'txn_id', 'transaction_id'];
const NOTE_KEYS = ['note', 'description', 'desc', 'details', 'memo', 'payee', 'merchant', 'narration'];

function normHeader(h: string): string {
  return h
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

function findColIndex(headers: string[], keys: string[]): number {
  const normalized = headers.map((h) => normHeader(h.replace(/^\ufeff/g, '')));
  for (const key of keys) {
    const i = normalized.indexOf(normHeader(key));
    if (i >= 0) return i;
  }
  return -1;
}

function parseAmountCell(raw: string | undefined): number | null {
  if (raw == null) return null;
  const n = parseFloat(String(raw).replace(/[^0-9.-]/g, ''));
  if (Number.isNaN(n) || n <= 0) return null;
  return n;
}

/** Parse flexible date → YYYY-MM-DD */
export function parseFlexibleDate(raw: string | undefined): string | null {
  if (raw == null) return null;
  const s = raw.trim().slice(0, 32);
  if (!s) return null;

  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
  if (dmy) {
    let d = parseInt(dmy[1], 10);
    let m = parseInt(dmy[2], 10);
    let y = parseInt(dmy[3], 10);
    if (y < 100) y += 2000;
    if (m > 12 && d <= 12) {
      const t = d;
      d = m;
      m = t;
    }
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  const t = Date.parse(s);
  if (!Number.isNaN(t)) {
    const x = new Date(t);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  }
  return null;
}

function parseTypeCell(raw: string | undefined): 'deposit' | 'withdrawal' | 'transfer' | null {
  if (raw == null || !raw.trim()) return null;
  const x = raw.trim().toLowerCase();
  if (x.includes('transfer')) return 'transfer';
  if (x.includes('withdraw') || x === 'dr' || x === 'debit' || x === 'out' || x === '-')
    return 'withdrawal';
  if (x.includes('deposit') || x === 'cr' || x === 'credit' || x === 'in' || x === '+') return 'deposit';
  if (x.includes('recv') || x.includes('receive')) return 'deposit';
  if (x.includes('paid') || x.includes('send')) return 'withdrawal';
  return null;
}

/**
 * Parse CSV content. Skips rows that duplicate `existingRefKeys` (normalized reference).
 */
export function parseTransactionCsv(content: string, existingRefKeys: Set<string>): ParseTransactionCsvResult {
  const warnings: string[] = [];
  const rows: CsvTxSuggestion[] = [];
  let skippedDuplicates = 0;
  let skippedTransfers = 0;
  let skippedInvalid = 0;

  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    warnings.push('Empty file');
    return { rows, skippedDuplicates, skippedTransfers, skippedInvalid, warnings };
  }

  const delim = detectCsvDelimiter(lines[0]!);
  const headerParts = parseCsvLine(lines[0]!, delim).map((h) => h.replace(/^\ufeff/g, '').trim());
  const dateIdx = findColIndex(headerParts, DATE_KEYS);
  const amountIdx = findColIndex(headerParts, AMOUNT_KEYS);
  const typeIdx = findColIndex(headerParts, TYPE_KEYS);
  const refIdx = findColIndex(headerParts, REF_KEYS);
  const noteIdx = findColIndex(headerParts, NOTE_KEYS);

  if (amountIdx < 0) {
    warnings.push('Missing amount column (expected: amount, value, amt, …)');
    return { rows, skippedDuplicates, skippedTransfers, skippedInvalid, warnings };
  }

  const seenBatchRefs = new Set<string>();
  let lineNo = 1;

  for (let i = 1; i < lines.length; i++) {
    lineNo++;
    const parts = parseCsvLine(lines[i]!, delim);
    if (parts.every((p) => !p)) continue;

    const amount = parseAmountCell(parts[amountIdx]);
    if (amount == null) {
      skippedInvalid++;
      continue;
    }

    const typeRaw = typeIdx >= 0 ? parts[typeIdx] : undefined;
    let type = parseTypeCell(typeRaw);
    if (!type) type = 'withdrawal';

    if (type === 'transfer') {
      skippedTransfers++;
      continue;
    }

    const dateStr =
      dateIdx >= 0 ? parseFlexibleDate(parts[dateIdx]) : null;
    const transaction_date = dateStr ?? new Date().toISOString().slice(0, 10);

    const refRaw = refIdx >= 0 ? parts[refIdx]?.trim() || null : null;
    const reference = refRaw && refRaw.length > 0 ? refRaw : null;
    const note = noteIdx >= 0 ? (parts[noteIdx]?.trim() || null) : null;

    const refKey = normalizeTransactionRef(reference);
    if (refKey) {
      if (existingRefKeys.has(refKey) || seenBatchRefs.has(refKey)) {
        skippedDuplicates++;
        continue;
      }
      seenBatchRefs.add(refKey);
    }

    const preview = [transaction_date, type, String(amount), reference ?? '', note ?? '']
      .filter(Boolean)
      .join(' · ')
      .slice(0, 200);

    rows.push({
      rowId: `csv-${lineNo}-${i}`,
      type,
      amount,
      reference,
      note,
      transaction_date,
      preview,
    });
  }

  return { rows, skippedDuplicates, skippedTransfers, skippedInvalid, warnings };
}
