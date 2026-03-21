/** RFC-style CSV line split (handles quoted commas). */

export function parseCsvLine(line: string, delimiter: string = ','): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  const d = delimiter;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if ((c === d && !inQuotes) || c === '\n') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur.trim());
  return out;
}

export function detectCsvDelimiter(headerLine: string): string {
  const commas = (headerLine.match(/,/g) ?? []).length;
  const semis = (headerLine.match(/;/g) ?? []).length;
  return semis > commas ? ';' : ',';
}
