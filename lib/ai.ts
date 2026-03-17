/**
 * AI service for budget insights, investment advice, and chat.
 * Set EXPO_PUBLIC_OPENAI_API_KEY in .env or use your own backend proxy.
 */

const OPENAI_API_KEY = process.env.EXPO_PUBLIC_OPENAI_API_KEY ?? '';
const AI_BACKEND_URL = process.env.EXPO_PUBLIC_AI_BACKEND_URL ?? '';

export type BudgetInsight = {
  summary: string;
  suggestions: string[];
  riskNote?: string;
};

export type InvestmentAdvice = {
  summary: string;
  options: { name: string; description: string; risk: string }[];
  disclaimer: string;
};

async function chatCompletion(
  messages: { role: 'user' | 'assistant'; content: string }[],
  systemPrompt?: string
) {
  const systemMessages: { role: 'system'; content: string }[] = systemPrompt
    ? [{ role: 'system', content: systemPrompt }]
    : [];

  if (AI_BACKEND_URL) {
    const res = await fetch(`${AI_BACKEND_URL}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, systemPrompt }),
    });
    if (!res.ok) throw new Error('AI request failed');
    const data = await res.json();
    return data.content ?? data.message ?? '';
  }
  if (!OPENAI_API_KEY) {
    return getFallbackResponse(messages[messages.length - 1]?.content ?? '');
  }
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          ...systemMessages,
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
        max_tokens: 1024,
      }),
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(err || 'OpenAI request failed');
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content ?? '';
  } catch {
    return getFallbackResponse(messages[messages.length - 1]?.content ?? '');
  }
}

function getFallbackResponse(userMessage: string): string {
  const lower = userMessage.toLowerCase();
  if (lower.includes('budget') || lower.includes('spend') || lower.includes('save')) {
    return "I'm your budgeting assistant. Connect your Supabase project and add your income and categories to get personalized budget insights. For the full experience, set EXPO_PUBLIC_OPENAI_API_KEY or EXPO_PUBLIC_AI_BACKEND_URL.";
  }
  if (lower.includes('invest') || lower.includes('stock') || lower.includes('portfolio')) {
    return "I can help with investment ideas once you share your risk tolerance and goals. Go to the Invest tab to set your profile. For tailored advice, add an OpenAI API key or your own AI backend.";
  }
  if (lower.includes('dashboard') || lower.includes('widget')) {
    return "You can ask me to add dashboard widgets later (e.g. 'Show my spending by category'). First, complete your budget and add some transactions.";
  }
  return "I'm your finance AI. I can help with budgeting, investment ideas, and dashboards. Try: 'Help me budget', 'Investment advice', or 'Show spending'. Add EXPO_PUBLIC_OPENAI_API_KEY for full AI replies.";
}

export async function getBudgetInsights(
  monthlyIncome: number,
  categories: { name: string; planned: number; spent: number }[],
  currency: string
): Promise<BudgetInsight> {
  const prompt = `You are a personal finance advisor. Given:
- Monthly income: ${currency} ${monthlyIncome}
- Categories: ${JSON.stringify(categories)}

Respond in JSON only, no markdown, with this exact structure:
{"summary": "2-3 sentence overview", "suggestions": ["suggestion 1", "suggestion 2", "suggestion 3"], "riskNote": "optional one line if overspending"}`;

  try {
    const raw = await chatCompletion([{ role: 'user', content: prompt }]);
    const cleaned = raw.replace(/```json?\s*/g, '').replace(/```\s*$/g, '').trim();
    const parsed = JSON.parse(cleaned) as BudgetInsight;
    return {
      summary: parsed.summary ?? 'Review your categories and spending.',
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
      riskNote: parsed.riskNote,
    };
  } catch {
    const totalSpent = categories.reduce((s, c) => s + c.spent, 0);
    const totalPlanned = categories.reduce((s, c) => s + c.planned, 0);
    return {
      summary: `You've allocated ${currency} ${totalPlanned.toLocaleString()} across ${categories.length} categories. So far ${currency} ${totalSpent.toLocaleString()} spent.`,
      suggestions: [
        'Track every expense in the Budget tab for accurate insights.',
        'Keep an emergency category (e.g. 10% of income).',
        'Review categories monthly and adjust to match your goals.',
      ],
      riskNote: totalSpent > monthlyIncome ? 'Spending exceeds income this period.' : undefined,
    };
  }
}

export async function getInvestmentAdvice(
  riskTolerance: 'conservative' | 'moderate' | 'aggressive',
  goal?: string,
  countryCode?: string | null
): Promise<InvestmentAdvice> {
  const { getCountryInvestmentIdeas } = await import('@/lib/investCountryIdeas');
  const countryIdeas = getCountryInvestmentIdeas(countryCode);
  const ideasHint = countryCode?.trim()
    ? `User is in ${countryCode.trim().toUpperCase()}. Suggest investments common there: ${countryIdeas.slice(0, 6).map((i) => i.name).join(', ')}. Include real estate, farming, Airbnb, business, stocks, bonds, etc. as relevant.`
    : '';

  const prompt = `You are an investment advisor. Risk tolerance: ${riskTolerance}. ${goal ? `Goal: ${goal}` : ''} ${ideasHint}
Respond in JSON only, no markdown:
{"summary": "2-3 sentence advice", "options": [{"name": "...", "description": "...", "risk": "low|medium|high"}], "disclaimer": "This is not professional financial advice."}`;

  try {
    const raw = await chatCompletion([{ role: 'user', content: prompt }]);
    const cleaned = raw.replace(/```json?\s*/g, '').replace(/```\s*$/g, '').trim();
    const parsed = JSON.parse(cleaned) as InvestmentAdvice;
    return {
      summary: parsed.summary ?? 'Diversify and match investments to your risk tolerance.',
      options: Array.isArray(parsed.options) ? parsed.options : [],
      disclaimer: parsed.disclaimer ?? 'This is not professional financial advice.',
    };
  } catch {
    return {
      summary: `For ${riskTolerance} risk, consider a mix of bonds and equities. Conservative: more bonds; aggressive: more stocks and ETFs.`,
      options: countryIdeas.slice(0, 5).map((i) => ({
        name: i.name,
        description: i.description,
        risk: i.risk,
      })),
      disclaimer: 'This is not professional financial advice. Consult a licensed advisor.',
    };
  }
}

export async function sendChatMessage(
  messages: { role: 'user' | 'assistant'; content: string }[],
  systemPrompt?: string
): Promise<string> {
  return chatCompletion(messages, systemPrompt);
}
