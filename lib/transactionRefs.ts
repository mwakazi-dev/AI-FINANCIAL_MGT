/** Normalize M-Pesa / bank references for deduplication. */

export function normalizeTransactionRef(ref: string | null | undefined): string | null {
  const t = (ref ?? '').trim().toUpperCase().replace(/\s+/g, '');
  return t.length >= 3 ? t : null;
}
