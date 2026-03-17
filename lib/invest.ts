/**
 * Invest module: portfolio holdings, what-if scenarios, asset mix, risk-adjusted returns.
 */
import { supabase } from '@/lib/supabase';

export type HoldingAssetType = 'stock' | 'etf' | 'mutual_fund' | 'bond' | 'cash' | 'real_estate' | 'farming' | 'business' | 'other';

export type PortfolioHolding = {
  id: string;
  user_id: string;
  symbol: string;
  name: string | null;
  asset_type: HoldingAssetType;
  quantity: number;
  avg_cost: number;
  currency: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type HoldingInput = {
  symbol: string;
  name?: string;
  asset_type?: HoldingAssetType;
  quantity: number;
  avg_cost: number;
  currency?: string;
  notes?: string;
};

// ── Holdings CRUD ────────────────────────────────────────────────────────────

export async function listHoldings(userId: string): Promise<PortfolioHolding[]> {
  const { data } = await (supabase as any)
    .from('portfolio_holdings')
    .select('*')
    .eq('user_id', userId)
    .order('symbol');
  return (data ?? []) as PortfolioHolding[];
}

export async function addHolding(userId: string, input: HoldingInput): Promise<PortfolioHolding | null> {
  const { data, error } = await (supabase as any)
    .from('portfolio_holdings')
    .insert({
      user_id: userId,
      symbol: input.symbol.trim().toUpperCase(),
      name: input.name?.trim() || null,
      asset_type: input.asset_type ?? 'stock',
      quantity: Number(input.quantity),
      avg_cost: Number(input.avg_cost),
      currency: input.currency ?? 'USD',
      notes: input.notes?.trim() || null,
    })
    .select()
    .single();
  if (error) throw error;
  return data as PortfolioHolding;
}

export async function updateHolding(
  userId: string,
  id: string,
  input: Partial<HoldingInput>
): Promise<PortfolioHolding | null> {
  const payload: Record<string, unknown> = {};
  if (input.symbol != null) payload.symbol = input.symbol.trim().toUpperCase();
  if (input.name != null) payload.name = input.name.trim() || null;
  if (input.asset_type != null) payload.asset_type = input.asset_type;
  if (input.quantity != null) payload.quantity = Number(input.quantity);
  if (input.avg_cost != null) payload.avg_cost = Number(input.avg_cost);
  if (input.currency != null) payload.currency = input.currency;
  if (input.notes != null) payload.notes = input.notes.trim() || null;
  if (Object.keys(payload).length === 0) return null;
  const { data, error } = await (supabase as any)
    .from('portfolio_holdings')
    .update(payload)
    .eq('id', id)
    .eq('user_id', userId)
    .select()
    .single();
  if (error) throw error;
  return data as PortfolioHolding;
}

export async function deleteHolding(userId: string, id: string): Promise<void> {
  const { error } = await (supabase as any)
    .from('portfolio_holdings')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
}

// Cost basis = quantity * avg_cost
export function holdingCostBasis(h: PortfolioHolding): number {
  return h.quantity * h.avg_cost;
}

export function holdingMarketValue(h: PortfolioHolding, currentPrice?: number): number {
  return h.quantity * (currentPrice ?? h.avg_cost);
}

// ── What-If Scenario ────────────────────────────────────────────────────────
// FV of regular monthly investment: FV = PMT × ((1+r)^n − 1) / r
// PMT = monthly payment, r = monthly rate, n = months

export type WhatIfInput = {
  monthlyPmt: number;
  years: number;
  annualReturnPct: number;
  initialLump?: number;
};

export type WhatIfResult = {
  finalValue: number;
  totalInvested: number;
  estimatedGain: number;
  monthlyProjections: { month: number; value: number; invested: number }[];
};

export function calculateWhatIf(input: WhatIfInput): WhatIfResult {
  const { monthlyPmt, years, annualReturnPct, initialLump = 0 } = input;
  const months = Math.max(1, Math.floor(years * 12));
  const r = annualReturnPct / 100 / 12; // monthly rate
  const monthlyProjections: { month: number; value: number; invested: number }[] = [];

  let value = initialLump;
  let totalInvested = initialLump;

  for (let m = 1; m <= months; m++) {
    value = value * (1 + r) + monthlyPmt;
    totalInvested += monthlyPmt;
    if (m === 1 || m % 12 === 0 || m === months) {
      monthlyProjections.push({ month: m, value, invested: totalInvested });
    }
  }

  const unique = [...new Map(monthlyProjections.map((p) => [p.month, p])).values()].sort(
    (a, b) => a.month - b.month
  );

  return {
    finalValue: value,
    totalInvested,
    estimatedGain: value - totalInvested,
    monthlyProjections: unique,
  };
}

// ── Asset Mix by Age & Risk ─────────────────────────────────────────────────

export type RiskProfile = 'conservative' | 'moderate' | 'aggressive';

export type AssetAllocation = {
  stocks: number;
  bonds: number;
  cash: number;
  other: number;
};

// Age buckets: years to retirement approximation
// 20s, 30s, 40s, 50s, 60+
const AGE_BUCKETS = [
  { label: '20s', minAge: 20, maxAge: 29 },
  { label: '30s', minAge: 30, maxAge: 39 },
  { label: '40s', minAge: 40, maxAge: 49 },
  { label: '50s', minAge: 50, maxAge: 59 },
  { label: '60+', minAge: 60, maxAge: 120 },
];

// Recommended allocation: { stocks, bonds, cash, other } in %
// More bonds/cash as age increases; more stocks for aggressive.
const ASSET_MIX: Record<RiskProfile, Record<string, AssetAllocation>> = {
  conservative: {
    '20s': { stocks: 40, bonds: 45, cash: 10, other: 5 },
    '30s': { stocks: 35, bonds: 50, cash: 10, other: 5 },
    '40s': { stocks: 30, bonds: 55, cash: 12, other: 3 },
    '50s': { stocks: 25, bonds: 60, cash: 12, other: 3 },
    '60+': { stocks: 20, bonds: 65, cash: 15, other: 0 },
  },
  moderate: {
    '20s': { stocks: 70, bonds: 25, cash: 5, other: 0 },
    '30s': { stocks: 65, bonds: 30, cash: 5, other: 0 },
    '40s': { stocks: 60, bonds: 35, cash: 5, other: 0 },
    '50s': { stocks: 55, bonds: 40, cash: 5, other: 0 },
    '60+': { stocks: 45, bonds: 45, cash: 10, other: 0 },
  },
  aggressive: {
    '20s': { stocks: 95, bonds: 5, cash: 0, other: 0 },
    '30s': { stocks: 90, bonds: 8, cash: 2, other: 0 },
    '40s': { stocks: 85, bonds: 12, cash: 3, other: 0 },
    '50s': { stocks: 75, bonds: 20, cash: 5, other: 0 },
    '60+': { stocks: 65, bonds: 30, cash: 5, other: 0 },
  },
};

export function getRecommendedAssetMix(age: number, risk: RiskProfile): AssetAllocation & { ageBucket: string } {
  const bucket = AGE_BUCKETS.find((b) => age >= b.minAge && age <= b.maxAge) ?? AGE_BUCKETS[AGE_BUCKETS.length - 1];
  const mix = ASSET_MIX[risk][bucket.label] ?? ASSET_MIX[risk]['30s'];
  return { ...mix, ageBucket: bucket.label };
}

// ── Risk-Adjusted Returns (Simplified Sharpe-like) ───────────────────────────
// Annual return % and approximate volatility (std dev) per risk profile.
// Sharpe ≈ (return - riskFree) / volatility (we use simplified values).

export type RiskAdjustedProfile = {
  profile: RiskProfile;
  expectedReturnPct: number;
  volatilityPct: number;
  sharpeApprox: number;
  label: string;
};

const RISK_FREE = 3; // approx risk-free rate %

export const RISK_ADJUSTED: RiskAdjustedProfile[] = [
  {
    profile: 'conservative',
    expectedReturnPct: 5,
    volatilityPct: 8,
    sharpeApprox: (5 - RISK_FREE) / 8,
    label: 'Conservative',
  },
  {
    profile: 'moderate',
    expectedReturnPct: 7,
    volatilityPct: 12,
    sharpeApprox: (7 - RISK_FREE) / 12,
    label: 'Moderate',
  },
  {
    profile: 'aggressive',
    expectedReturnPct: 9,
    volatilityPct: 18,
    sharpeApprox: (9 - RISK_FREE) / 18,
    label: 'Aggressive',
  },
];

// ── Growth Projection for Chart ─────────────────────────────────────────────

export type GrowthPoint = { year: number; value: number };

export function projectGrowth(
  initialValue: number,
  monthlyContribution: number,
  annualReturnPct: number,
  years: number
): GrowthPoint[] {
  const points: GrowthPoint[] = [];
  const r = annualReturnPct / 100 / 12;
  let value = initialValue;

  for (let y = 0; y <= years; y++) {
    points.push({ year: y, value });
    if (y < years) {
      for (let m = 0; m < 12; m++) {
        value = value * (1 + r) + monthlyContribution;
      }
    }
  }
  return points;
}
