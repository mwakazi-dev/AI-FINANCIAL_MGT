/**
 * Category learning: learn note → category mappings from user categorizations.
 * Auto-suggest category for new transactions based on note similarity.
 */
import { supabase } from '@/lib/supabase';

export type LearnedRule = {
  id: string;
  user_id: string;
  keywords: string;
  budget_category_id: string;
  hit_count: number;
  created_at: string;
  updated_at: string;
};

/** Extract keywords from note for matching (lowercase, alphanumeric tokens) */
function extractKeywords(note: string): string[] {
  return note
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((s) => s.length >= 2)
    .slice(0, 5);
}

/** Learn or reinforce: when user categorizes a withdrawal, save note → category */
export async function learnCategory(
  userId: string,
  note: string,
  budgetCategoryId: string
): Promise<void> {
  const keywords = extractKeywords(note).join(' ');
  if (!keywords.trim()) return;

  const { data: existing } = await (supabase as any)
    .from('category_learned_rules')
    .select('id, hit_count')
    .eq('user_id', userId)
    .eq('keywords', keywords)
    .maybeSingle();

  if (existing) {
    await (supabase as any)
      .from('category_learned_rules')
      .update({ budget_category_id: budgetCategoryId, hit_count: (existing.hit_count ?? 1) + 1 })
      .eq('id', existing.id)
      .eq('user_id', userId);
  } else {
    await (supabase as any)
      .from('category_learned_rules')
      .insert({
        user_id: userId,
        keywords,
        budget_category_id: budgetCategoryId,
        hit_count: 1,
      });
  }
}

/** Suggest budget_category_id for a note based on learned rules */
export async function suggestCategoryForNote(
  userId: string,
  note: string
): Promise<{ budget_category_id: string; category_name: string; reason: string } | null> {
  const tokens = extractKeywords(note);
  if (tokens.length === 0) return null;

  const { data: rules } = await (supabase as any)
    .from('category_learned_rules')
    .select('id, keywords, budget_category_id, hit_count')
    .eq('user_id', userId);

  const rulesList = (rules ?? []) as LearnedRule[];
  let best: { id: string; score: number; reason: string } | null = null;
  const noteLower = note.toLowerCase();

  for (const r of rulesList) {
    const kw = r.keywords.toLowerCase();
    const tokensMatch = tokens.some((t) => kw.includes(t) || noteLower.includes(t));
    const fullMatch = noteLower.includes(kw) || kw.split(/\s+/).every((t) => noteLower.includes(t));
    if (!tokensMatch && !fullMatch) continue;
    const score = (fullMatch ? 2 : 1) * (r.hit_count ?? 1);
    const matchedTokens = tokens.filter((t) => kw.includes(t) || noteLower.includes(t)).slice(0, 4);
    const examples = r.hit_count ?? 1;
    const reason = fullMatch
      ? `Strong match to "${r.keywords}" from your past notes (${examples} example${examples === 1 ? '' : 's'}).`
      : `Matched keywords like ${matchedTokens.length ? `"${matchedTokens.join(', ')}"` : 'your note'} from past examples (${examples}).`;

    if (!best || score > best.score) best = { id: r.budget_category_id, score, reason };
  }
  if (!best) return null;

  const { data: cat } = await supabase.from('budget_categories').select('name').eq('id', best.id).single();
  return { budget_category_id: best.id, category_name: (cat as { name: string } | null)?.name ?? 'Category', reason: best.reason };
}

/** Get top learned rules for display */
export async function listLearnedRules(userId: string): Promise<LearnedRule[]> {
  const { data } = await (supabase as any)
    .from('category_learned_rules')
    .select('*')
    .eq('user_id', userId)
    .order('hit_count', { ascending: false })
    .limit(50);
  return (data ?? []) as LearnedRule[];
}
