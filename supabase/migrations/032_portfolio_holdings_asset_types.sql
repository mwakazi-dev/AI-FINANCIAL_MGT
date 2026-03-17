-- Expand asset_type to include real_estate, farming, business (country-relevant investments)
alter table public.portfolio_holdings
  drop constraint if exists portfolio_holdings_asset_type_check;

alter table public.portfolio_holdings
  add constraint portfolio_holdings_asset_type_check
  check (asset_type in (
    'stock', 'etf', 'mutual_fund', 'bond', 'cash',
    'real_estate', 'farming', 'business', 'other'
  ));
