/**
 * Country-specific investment ideas and asset types.
 * Ties investments to the user's selected country for relevant suggestions.
 */

export type InvestmentAssetType =
  | 'stock'
  | 'etf'
  | 'mutual_fund'
  | 'bond'
  | 'cash'
  | 'real_estate'
  | 'farming'
  | 'business'
  | 'other';

export type CountryInvestmentIdea = {
  name: string;
  description: string;
  risk: 'low' | 'medium' | 'high';
  assetType: InvestmentAssetType;
};

/** Asset types with labels for UI */
export const ASSET_TYPE_LABELS: Record<InvestmentAssetType, string> = {
  stock: 'Stock',
  etf: 'ETF',
  mutual_fund: 'Mutual Fund',
  bond: 'Bond',
  cash: 'Cash',
  real_estate: 'Real Estate',
  farming: 'Farming / Agriculture',
  business: 'Business',
  other: 'Other',
};

/** Asset types common in developed markets (US, UK, EU, etc.) */
const DEVELOPED_ASSET_TYPES: InvestmentAssetType[] = [
  'stock',
  'etf',
  'mutual_fund',
  'bond',
  'real_estate',
  'cash',
  'business',
  'other',
];

/** Asset types common in emerging markets (Kenya, Nigeria, etc.) */
const EMERGING_ASSET_TYPES: InvestmentAssetType[] = [
  'stock',
  'mutual_fund',
  'bond',
  'real_estate',
  'farming',
  'business',
  'cash',
  'other',
];

/** Country-specific investment ideas. Key = country code (e.g. KE, US). */
export const COUNTRY_INVESTMENT_IDEAS: Record<string, CountryInvestmentIdea[]> = {
  KE: [
    { name: 'Treasury Bonds (T-bills)', description: 'Government securities, low risk, competitive interest rates.', risk: 'low', assetType: 'bond' },
    { name: 'Saccos', description: 'Savings and credit cooperatives, member-owned, steady returns.', risk: 'low', assetType: 'cash' },
    { name: 'M-Shwari / Fuliza savings', description: 'Mobile money savings with interest earnings.', risk: 'low', assetType: 'cash' },
    { name: 'NSE stocks', description: 'Nairobi Securities Exchange listings (Safaricom, KCB, etc.).', risk: 'medium', assetType: 'stock' },
    { name: 'Unit trusts / mutual funds', description: 'CIC, Sanlam, etc. diversified portfolios.', risk: 'medium', assetType: 'mutual_fund' },
    { name: 'Real estate', description: 'Land, apartments, commercial property.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Airbnb / short-term rentals', description: 'Tourist areas, Nairobi, coast.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Farming / agriculture', description: 'Coffee, tea, horticulture, poultry, dairy.', risk: 'medium', assetType: 'farming' },
    { name: 'Chama investments', description: 'Group savings and investment clubs.', risk: 'low', assetType: 'cash' },
    { name: 'Small business', description: 'Retail, services, agribusiness.', risk: 'high', assetType: 'business' },
  ],
  UG: [
    { name: 'Treasury bills', description: 'Government securities.', risk: 'low', assetType: 'bond' },
    { name: 'USE stocks', description: 'Uganda Securities Exchange.', risk: 'medium', assetType: 'stock' },
    { name: 'Mobile money savings', description: 'MTN MoMo, Airtel Money savings.', risk: 'low', assetType: 'cash' },
    { name: 'Real estate', description: 'Kampala and growing towns.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Farming', description: 'Coffee, maize, livestock.', risk: 'medium', assetType: 'farming' },
    { name: 'Saccos', description: 'Savings cooperatives.', risk: 'low', assetType: 'cash' },
    { name: 'Small business', description: 'Trade, services.', risk: 'high', assetType: 'business' },
  ],
  TZ: [
    { name: 'Treasury bonds', description: 'Government securities.', risk: 'low', assetType: 'bond' },
    { name: 'DSE stocks', description: 'Dar es Salaam Stock Exchange.', risk: 'medium', assetType: 'stock' },
    { name: 'Mobile money (M-Pesa, Tigo Pesa)', description: 'Savings and interest.', risk: 'low', assetType: 'cash' },
    { name: 'Real estate', description: 'Dar, Arusha, Zanzibar.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Farming', description: 'Cashew, coffee, cotton, livestock.', risk: 'medium', assetType: 'farming' },
    { name: 'Tourism business', description: 'Safari, beach lodges.', risk: 'high', assetType: 'business' },
  ],
  NG: [
    { name: 'Treasury bills', description: 'FGN securities.', risk: 'low', assetType: 'bond' },
    { name: 'NGX stocks', description: 'Nigerian Exchange.', risk: 'medium', assetType: 'stock' },
    { name: 'Mutual funds', description: 'Stanbic, ARM, etc.', risk: 'medium', assetType: 'mutual_fund' },
    { name: 'Real estate', description: 'Lagos, Abuja, Port Harcourt.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Agriculture', description: 'Rice, cassava, poultry.', risk: 'medium', assetType: 'farming' },
    { name: 'Small business', description: 'Import, retail, tech.', risk: 'high', assetType: 'business' },
  ],
  GH: [
    { name: 'Treasury bills', description: 'Government securities.', risk: 'low', assetType: 'bond' },
    { name: 'GSE stocks', description: 'Ghana Stock Exchange.', risk: 'medium', assetType: 'stock' },
    { name: 'Mutual funds', description: 'Diversified portfolios.', risk: 'medium', assetType: 'mutual_fund' },
    { name: 'Real estate', description: 'Accra, Kumasi.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Farming', description: 'Cocoa, cashew, poultry.', risk: 'medium', assetType: 'farming' },
    { name: 'Mobile money (MTN MoMo)', description: 'Savings and interest.', risk: 'low', assetType: 'cash' },
  ],
  ZA: [
    { name: 'JSE stocks', description: 'Johannesburg Stock Exchange.', risk: 'medium', assetType: 'stock' },
    { name: 'ETFs', description: 'Satrix, Ashburton, etc.', risk: 'medium', assetType: 'etf' },
    { name: 'Unit trusts', description: 'Allan Gray, Coronation, etc.', risk: 'medium', assetType: 'mutual_fund' },
    { name: 'Treasury bonds', description: 'RSA government bonds.', risk: 'low', assetType: 'bond' },
    { name: 'Real estate', description: 'Property, REITs.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Farming', description: 'Wine, citrus, livestock.', risk: 'medium', assetType: 'farming' },
    { name: 'Small business', description: 'Retail, services.', risk: 'high', assetType: 'business' },
  ],
  US: [
    { name: 'Index funds (S&P 500)', description: 'Broad market exposure, low fees.', risk: 'medium', assetType: 'etf' },
    { name: 'Individual stocks', description: 'Apple, Microsoft, etc.', risk: 'medium', assetType: 'stock' },
    { name: 'Bonds / bond ETFs', description: 'Stable income, lower volatility.', risk: 'low', assetType: 'bond' },
    { name: 'Real estate / REITs', description: 'Property investment trusts.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Airbnb / short-term rentals', description: 'Vacation rental income.', risk: 'medium', assetType: 'real_estate' },
    { name: 'High-yield savings', description: 'Emergency fund, 3–6 months expenses.', risk: 'low', assetType: 'cash' },
    { name: 'Small business / side hustle', description: 'E-commerce, consulting, etc.', risk: 'high', assetType: 'business' },
  ],
  GB: [
    { name: 'ISAs (stocks, funds)', description: 'Tax-free savings and investments.', risk: 'medium', assetType: 'stock' },
    { name: 'Index trackers', description: 'FTSE 100, global trackers.', risk: 'medium', assetType: 'etf' },
    { name: 'Gilts', description: 'UK government bonds.', risk: 'low', assetType: 'bond' },
    { name: 'Buy-to-let property', description: 'Rental property investment.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Cash savings', description: 'Easy access, fixed term.', risk: 'low', assetType: 'cash' },
    { name: 'Small business', description: 'Sole trader, limited company.', risk: 'high', assetType: 'business' },
  ],
  IN: [
    { name: 'NSE / BSE stocks', description: 'Indian equity markets.', risk: 'medium', assetType: 'stock' },
    { name: 'Mutual funds', description: 'SIP, ELSS, diversified funds.', risk: 'medium', assetType: 'mutual_fund' },
    { name: 'PPF / EPF', description: 'Government-backed savings.', risk: 'low', assetType: 'bond' },
    { name: 'Real estate', description: 'Residential, commercial.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Gold (SGB, ETFs)', description: 'Inflation hedge.', risk: 'medium', assetType: 'etf' },
    { name: 'Farming / agribusiness', description: 'Dairy, poultry, crops.', risk: 'medium', assetType: 'farming' },
  ],
  AE: [
    { name: 'DFM / ADX stocks', description: 'UAE equity markets.', risk: 'medium', assetType: 'stock' },
    { name: 'Real estate', description: 'Dubai, Abu Dhabi property.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Mutual funds', description: 'Sharia-compliant options.', risk: 'medium', assetType: 'mutual_fund' },
    { name: 'Savings accounts', description: 'Bank deposits.', risk: 'low', assetType: 'cash' },
    { name: 'Business', description: 'Trade, services, F&B.', risk: 'high', assetType: 'business' },
  ],
  CA: [
    { name: 'TFSA / RRSP', description: 'Tax-advantaged accounts.', risk: 'medium', assetType: 'stock' },
    { name: 'Index ETFs', description: 'TSX, S&P 500 trackers.', risk: 'medium', assetType: 'etf' },
    { name: 'Real estate', description: 'Property, REITs.', risk: 'medium', assetType: 'real_estate' },
    { name: 'GICs', description: 'Guaranteed investment certificates.', risk: 'low', assetType: 'bond' },
    { name: 'Cash / HISA', description: 'High-interest savings.', risk: 'low', assetType: 'cash' },
  ],
  AU: [
    { name: 'ASX stocks', description: 'Australian Securities Exchange.', risk: 'medium', assetType: 'stock' },
    { name: 'Superannuation', description: 'Retirement savings.', risk: 'medium', assetType: 'mutual_fund' },
    { name: 'ETFs', description: 'Index and sector funds.', risk: 'medium', assetType: 'etf' },
    { name: 'Property', description: 'Residential, commercial.', risk: 'medium', assetType: 'real_estate' },
    { name: 'Cash / term deposits', description: 'Savings accounts.', risk: 'low', assetType: 'cash' },
  ],
};

/** Default ideas when country is unknown (generic, global) */
const DEFAULT_IDEAS: CountryInvestmentIdea[] = [
  { name: 'Index funds / ETFs', description: 'Broad market exposure.', risk: 'medium', assetType: 'etf' },
  { name: 'Stocks', description: 'Individual company shares.', risk: 'medium', assetType: 'stock' },
  { name: 'Bonds', description: 'Government or corporate bonds.', risk: 'low', assetType: 'bond' },
  { name: 'Real estate', description: 'Property, rentals, Airbnb.', risk: 'medium', assetType: 'real_estate' },
  { name: 'Farming / agriculture', description: 'Land, crops, livestock.', risk: 'medium', assetType: 'farming' },
  { name: 'Cash / savings', description: 'Emergency fund.', risk: 'low', assetType: 'cash' },
  { name: 'Small business', description: 'Your own venture.', risk: 'high', assetType: 'business' },
];

/** Get investment ideas for a country. Falls back to default if country unknown. */
export function getCountryInvestmentIdeas(countryCode: string | null | undefined): CountryInvestmentIdea[] {
  if (!countryCode?.trim()) return DEFAULT_IDEAS;
  const code = countryCode.trim().toUpperCase();
  return COUNTRY_INVESTMENT_IDEAS[code] ?? DEFAULT_IDEAS;
}

/** Get asset types to show for a country (prioritizes local options). */
export function getAssetTypesForCountry(countryCode: string | null | undefined): { value: InvestmentAssetType; label: string }[] {
  const types = isEmergingMarket(countryCode) ? EMERGING_ASSET_TYPES : DEVELOPED_ASSET_TYPES;
  return types.map((t) => ({ value: t, label: ASSET_TYPE_LABELS[t] }));
}

function isEmergingMarket(countryCode: string | null | undefined): boolean {
  if (!countryCode?.trim()) return false;
  const emerging = ['KE', 'UG', 'TZ', 'NG', 'GH', 'ZA', 'ET', 'RW', 'CD', 'CM', 'CI', 'SN', 'EG', 'IN', 'PK', 'BD', 'ID', 'PH', 'MX', 'CO', 'BR', 'AR'];
  return emerging.includes(countryCode.trim().toUpperCase());
}
