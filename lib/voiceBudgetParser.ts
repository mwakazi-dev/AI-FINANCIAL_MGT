/**
 * Parse voice input like "Add 5000 to groceries" or "5,000 for rent"
 * into { amount: number, category: string }.
 */
export function parseVoiceBudgetInput(transcript: string): { amount: number; category: string } | null {
  const text = transcript.trim();
  if (!text) return null;

  // Pattern: "add X to Y" or "add X for Y"
  const addToMatch = text.match(/add\s+([\d,.\s]+)\s+(?:to|for)\s+(.+)/i);
  if (addToMatch) {
    const amount = parseAmount(addToMatch[1]);
    const category = addToMatch[2].trim();
    if (amount > 0 && category) return { amount, category };
  }

  // Pattern: "X for Y" or "X to Y"
  const forMatch = text.match(/([\d,.\s]+)\s+(?:for|to)\s+(.+)/i);
  if (forMatch) {
    const amount = parseAmount(forMatch[1]);
    const category = forMatch[2].trim();
    if (amount > 0 && category) return { amount, category };
  }

  // Pattern: "Y X" - category first then amount (e.g. "groceries 5000")
  const catFirstMatch = text.match(/(.+?)\s+([\d,.\s]+)\s*$/);
  if (catFirstMatch) {
    const category = catFirstMatch[1].trim();
    const amount = parseAmount(catFirstMatch[2]);
    if (amount > 0 && category && !/^\d/.test(category)) return { amount, category };
  }

  // Pattern: "X Y" - amount first (e.g. "5000 groceries")
  const amountFirstMatch = text.match(/^([\d,.\s]+)\s+(.+)$/);
  if (amountFirstMatch) {
    const amount = parseAmount(amountFirstMatch[1]);
    const category = amountFirstMatch[2].trim();
    if (amount > 0 && category) return { amount, category };
  }

  return null;
}

function parseAmount(s: string): number {
  const cleaned = s.replace(/[\s,]/g, '');
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}
