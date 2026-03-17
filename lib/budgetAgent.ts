/**
 * AI budget agent — lets users create budgets directly from the chat.
 *
 * Flow:
 * 1. isBudgetCreationIntent() detects if the user wants to save a budget.
 * 2. generateBudgetPlan() asks OpenAI to return a structured JSON budget
 *    based on the conversation history + the user's financial context.
 * 3. saveBudgetToSupabase() writes the budget + categories to Supabase.
 */

import { supabase } from '@/lib/supabase';
import type { FinancialData } from '@/lib/userContext';

const OPENAI_API_KEY = process.env.EXPO_PUBLIC_OPENAI_API_KEY ?? '';
const AI_BACKEND_URL = process.env.EXPO_PUBLIC_AI_BACKEND_URL ?? '';

export type AIBudgetCategory = {
  name: string;
  planned_amount: number;
  icon?: string;
};

export type AIBudget = {
  name: string;
  period: 'monthly' | 'weekly';
  total_amount: number;
  start_date: string;
  end_date: string;
  categories: AIBudgetCategory[];
};

export type PendingBudget = {
  budget: AIBudget;
  summary: string;
};

/** Returns true if the message is asking the AI to create / save a budget */
export function isBudgetCreationIntent(message: string): boolean {
  const q = message.toLowerCase();
  const createWords = ['create', 'make', 'build', 'set up', 'setup', 'generate', 'save', 'add'];
  const budgetWords = ['budget', 'plan', 'spending plan', 'financial plan'];
  return createWords.some((c) => q.includes(c)) && budgetWords.some((b) => q.includes(b));
}

/**
 * Asks OpenAI to produce a structured JSON budget from the current
 * conversation history and the user's financial data.
 */
export async function generateBudgetPlan(
  history: { role: 'user' | 'assistant'; content: string }[],
  financialData: FinancialData
): Promise<PendingBudget | null> {
  const currency = financialData.currency;
  const income = Number(financialData.profile?.monthly_income ?? 0);
  const today = new Date();
  const startDate = today.toISOString().slice(0, 10);
  const endDate = new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().slice(0, 10);

  const systemPrompt = `You are a personal finance assistant. Based on the conversation history below and the user's financial data, create a detailed monthly budget.

User financial data:
- Monthly income: ${currency} ${income.toLocaleString()}
- Currency: ${currency}
- Today: ${startDate}

IMPORTANT: Respond with ONLY valid JSON, no markdown, no explanation. Use this exact structure:
{
  "name": "Budget name (e.g. March 2026 Budget)",
  "period": "monthly",
  "total_amount": <number equal to monthly income>,
  "start_date": "${startDate}",
  "end_date": "${endDate}",
  "categories": [
    { "name": "Category name", "planned_amount": <number>, "icon": "emoji" }
  ],
  "summary": "One sentence summary of this budget"
}

Rules:
- Categories must sum to total_amount (the full monthly income).
- Include practical categories relevant to the conversation.
- Use simple emoji icons (e.g. 🏠 🍔 🚗 💊 📱 💰 🎯).
- Do not include any text outside the JSON object.`;

  const messages = [
    ...history,
    {
      role: 'user' as const,
      content: 'Based on our conversation, create a detailed monthly budget for me in JSON format.',
    },
  ];

  try {
    let raw = '';

    if (AI_BACKEND_URL) {
      const res = await fetch(`${AI_BACKEND_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, systemPrompt }),
      });
      const data = await res.json();
      raw = data.content ?? data.message ?? '';
    } else if (OPENAI_API_KEY) {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            ...messages.map((m) => ({ role: m.role, content: m.content })),
          ],
          max_tokens: 1024,
          response_format: { type: 'json_object' },
        }),
      });
      const data = await res.json();
      raw = data.choices?.[0]?.message?.content ?? '';
    } else {
      // Fallback: build a basic budget from income
      return buildFallbackBudget(income, currency, startDate, endDate);
    }

    const cleaned = raw.replace(/```json?\s*/g, '').replace(/```\s*$/g, '').trim();
    const parsed = JSON.parse(cleaned);

    const budget: AIBudget = {
      name: parsed.name ?? `Budget ${today.toLocaleString('default', { month: 'long', year: 'numeric' })}`,
      period: parsed.period === 'weekly' ? 'weekly' : 'monthly',
      total_amount: Number(parsed.total_amount) || income,
      start_date: parsed.start_date ?? startDate,
      end_date: parsed.end_date ?? endDate,
      categories: Array.isArray(parsed.categories)
        ? parsed.categories.map((c: { name: string; planned_amount: number; icon?: string }) => ({
            name: c.name,
            planned_amount: Number(c.planned_amount) || 0,
            icon: c.icon ?? '',
          }))
        : [],
    };

    return { budget, summary: parsed.summary ?? `${budget.name} with ${budget.categories.length} categories.` };
  } catch {
    return buildFallbackBudget(income, currency, startDate, endDate);
  }
}

function buildFallbackBudget(
  income: number,
  currency: string,
  startDate: string,
  endDate: string
): PendingBudget {
  const today = new Date();
  const categories: AIBudgetCategory[] = income > 0
    ? [
        { name: 'Rent / Housing', planned_amount: Math.round(income * 0.3), icon: '🏠' },
        { name: 'Food & Groceries', planned_amount: Math.round(income * 0.2), icon: '🍔' },
        { name: 'Transport', planned_amount: Math.round(income * 0.1), icon: '🚗' },
        { name: 'Utilities', planned_amount: Math.round(income * 0.05), icon: '💡' },
        { name: 'Health', planned_amount: Math.round(income * 0.05), icon: '💊' },
        { name: 'Entertainment', planned_amount: Math.round(income * 0.05), icon: '🎬' },
        { name: 'Savings', planned_amount: Math.round(income * 0.2), icon: '💰' },
        { name: 'Miscellaneous', planned_amount: Math.round(income * 0.05), icon: '🎯' },
      ]
    : [{ name: 'General', planned_amount: 0, icon: '💰' }];

  const budget: AIBudget = {
    name: `Budget ${today.toLocaleString('default', { month: 'long', year: 'numeric' })}`,
    period: 'monthly',
    total_amount: income,
    start_date: startDate,
    end_date: endDate,
    categories,
  };
  return {
    budget,
    summary: `Monthly budget of ${currency} ${income.toLocaleString()} across ${categories.length} categories.`,
  };
}

/** Saves an AI-generated budget and its categories to Supabase via RPC.
 * Uses create_budget RPC (security definer) to bypass RLS, avoiding
 * "row-level security policy" errors when auth.uid() or session sync causes
 * direct inserts to fail. */
export async function saveBudgetToSupabase(
  userId: string,
  budget: AIBudget
): Promise<{ success: boolean; budgetId?: string; error?: string }> {
  const categories = budget.categories.map((c) => ({
    name: c.name,
    planned_amount: c.planned_amount,
    icon: c.icon ?? null,
  }));

  const { data, error } = await (supabase as any).rpc('create_budget', {
    p_name: budget.name,
    p_period: budget.period,
    p_total_amount: budget.total_amount,
    p_start_date: budget.start_date,
    p_end_date: budget.end_date,
    p_categories: categories,
  });

  if (error) return { success: false, error: error.message };
  const result = data as { ok?: boolean; id?: string; error?: string };
  if (!result?.ok) return { success: false, error: result.error ?? 'Failed to create budget' };
  return { success: true, budgetId: result.id };
}
