# AI-Powered Personal Finance (Expo + React Native)

An Expo React Native app for personal finance with **personalized budgeting**, **investment advice**, and an **AI chatbot agent**. Backend is Supabase; AI can use OpenAI or your own backend.

## MVP features

- **Personalized budgeting with AI** – Create budgets, add categories, track planned vs spent. Get AI insights and suggestions.
- **Investment advice** – Set risk tolerance (conservative / moderate / aggressive), optional goal, and get AI-generated options and disclaimer.
- **AI agent chat** – Chat for budgeting help, investment ideas, or future dashboard widgets. Sessions and messages stored in Supabase.

## Setup

### 1. Install and run

```bash
npm install
npm start
```

Then open iOS simulator, Android emulator, or web.

### 2. Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In SQL Editor, run the migrations in order:  
   `001_initial.sql`, `002_bank_accounts.sql`, `003`–`005` (RLS fixes), then `006_account_transactions.sql` for account activity (deposits, withdrawals, transfers).
3. **Email verification (recommended):** In **Authentication → Providers → Email**, turn **Confirm email** ON so new users must verify their email before they can log in.
4. Copy project URL and anon key into `.env`:

```bash
cp .env.example .env
# Edit .env:
# EXPO_PUBLIC_SUPABASE_URL=https://xxx.supabase.co
# EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJ...
```

### 3. AI (optional)

- **OpenAI:** set `EXPO_PUBLIC_OPENAI_API_KEY=sk-...` in `.env`.
- **Or** your own backend: set `EXPO_PUBLIC_AI_BACKEND_URL=https://your-api.com`. Backend should accept `POST /chat` with `{ "messages": [{ "role": "user"|"assistant", "content": "..." }] }` and return `{ "content": "..." }` or `{ "message": "..." }`.

Without either, the app still runs with fallback text for budget insights, investment advice, and chat.

## App structure

- **Home** – Quick actions (Budget, Invest, AI agent) and placeholder for AI-built dashboard widgets.
- **Budget** – Create budgets, add categories (name + planned amount), get AI insights.
- **Invest** – Risk tolerance, optional goal, “Get AI advice” for summary + options + disclaimer.
- **AI Agent** – Chat; sessions and messages saved in Supabase. Suggestions: budget help, investment advice, dashboard.
- **Settings (modal)** – Monthly income and currency; used for budget totals and AI context.

## Roadmap (beyond MVP)

- Tax optimization, debt management, crypto/NFT integrations.
- Dashboard widgets created by the AI agent from natural language.
- Email/password or magic-link auth (optional upgrade from anonymous).

## Tech

- **Expo** (SDK 55), **React Native**, **Expo Router** (tabs + stack).
- **Supabase** – Auth (anonymous or email), Postgres (profiles, budgets, categories, transactions, chat, dashboard_widgets), RLS.
- **AI** – OpenAI API or custom backend for budget insights, investment advice, and chat.

## License

MIT
