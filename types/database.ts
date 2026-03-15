export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string | null;
          full_name: string | null;
          avatar_url: string | null;
          monthly_income: number | null;
          currency: string;
          risk_tolerance: 'conservative' | 'moderate' | 'aggressive' | null;
          country: string | null;
          subscription_tier: 'free' | 'premium';
          subscription_expires_at: string | null;
          last_invest_advice_at: string | null;
          stripe_customer_id: string | null;
          paystack_subscription_code: string | null;
          subscription_interval: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          monthly_income?: number | null;
          currency?: string;
          risk_tolerance?: 'conservative' | 'moderate' | 'aggressive' | null;
          country?: string | null;
          subscription_tier?: 'free' | 'premium';
          subscription_expires_at?: string | null;
          last_invest_advice_at?: string | null;
          stripe_customer_id?: string | null;
          paystack_subscription_code?: string | null;
          subscription_interval?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          monthly_income?: number | null;
          currency?: string;
          risk_tolerance?: 'conservative' | 'moderate' | 'aggressive' | null;
          country?: string | null;
          subscription_tier?: 'free' | 'premium';
          subscription_expires_at?: string | null;
          last_invest_advice_at?: string | null;
          stripe_customer_id?: string | null;
          paystack_subscription_code?: string | null;
          subscription_interval?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      budgets: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          period: 'monthly' | 'weekly';
          total_amount: number;
          start_date: string;
          end_date: string | null;
          bank_account_id: string | null;
          share_token: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          period: 'monthly' | 'weekly';
          total_amount: number;
          start_date: string;
          end_date?: string | null;
          bank_account_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['budgets']['Insert']>;
      };
      budget_categories: {
        Row: {
          id: string;
          budget_id: string;
          name: string;
          planned_amount: number;
          spent_amount: number;
          icon: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          budget_id: string;
          name: string;
          planned_amount: number;
          spent_amount?: number;
          icon?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['budget_categories']['Insert']>;
      };
      transactions: {
        Row: {
          id: string;
          user_id: string;
          amount: number;
          category_id: string | null;
          note: string | null;
          date: string;
          type: 'income' | 'expense';
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          amount: number;
          category_id?: string | null;
          note?: string | null;
          date: string;
          type: 'income' | 'expense';
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['transactions']['Insert']>;
      };
      bank_accounts: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          account_type: 'checking' | 'savings' | 'credit' | 'investment' | 'other' | null;
          balance: number;
          currency: string;
          color: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          account_type?: 'checking' | 'savings' | 'credit' | 'investment' | 'other' | null;
          balance?: number;
          currency?: string;
          color?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['bank_accounts']['Insert']>;
      };
      chat_sessions: {
        Row: {
          id: string;
          user_id: string;
          title: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['chat_sessions']['Insert']>;
      };
      chat_messages: {
        Row: {
          id: string;
          session_id: string;
          role: 'user' | 'assistant';
          content: string;
          metadata: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          role: 'user' | 'assistant';
          content: string;
          metadata?: Json | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['chat_messages']['Insert']>;
      };
      dashboard_widgets: {
        Row: {
          id: string;
          user_id: string;
          kind: string;
          config: Json;
          order_index: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          kind: string;
          config: Json;
          order_index?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['dashboard_widgets']['Insert']>;
      };
      account_transactions: {
        Row: {
          id: string;
          user_id: string;
          bank_account_id: string;
          type: 'deposit' | 'withdrawal' | 'transfer';
          amount: number;
          reference: string | null;
          note: string | null;
          transaction_date: string;
          transfer_to_account_id: string | null;
          budget_category_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          bank_account_id: string;
          type: 'deposit' | 'withdrawal' | 'transfer';
          amount: number;
          reference?: string | null;
          note?: string | null;
          transaction_date?: string;
          transfer_to_account_id?: string | null;
          budget_category_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['account_transactions']['Insert']>;
      };
      blog_posts: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          content: string;
          tags: string[] | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          content: string;
          tags?: string[] | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['blog_posts']['Insert']>;
      };
      blog_likes: {
        Row: { id: string; user_id: string; post_id: string; created_at: string };
        Insert: { id?: string; user_id: string; post_id: string; created_at?: string };
        Update: Partial<Database['public']['Tables']['blog_likes']['Insert']>;
      };
      blog_comments: {
        Row: { id: string; user_id: string; post_id: string; content: string; created_at: string };
        Insert: { id?: string; user_id: string; post_id: string; content: string; created_at?: string };
        Update: Partial<Database['public']['Tables']['blog_comments']['Insert']>;
      };
      blog_bookmarks: {
        Row: { id: string; user_id: string; source: 'community' | 'external'; post_id: string | null; external_id: string | null; created_at: string };
        Insert: { id?: string; user_id: string; source: 'community' | 'external'; post_id?: string | null; external_id?: string | null; created_at?: string };
        Update: Partial<Database['public']['Tables']['blog_bookmarks']['Insert']>;
      };
      goals: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          description: string | null;
          period_type: 'yearly' | 'quarterly' | 'weekly' | 'monthly' | 'daily';
          period_value: string;
          due_date: string | null;
          category: 'financial' | 'health' | 'personal' | 'career' | 'learning' | 'other' | null;
          target_amount: number | null;
          currency: string | null;
          status: 'active' | 'completed' | 'cancelled';
          completed_at: string | null;
          current_amount: number;
          bank_account_id: string | null;
          budget_id: string | null;
          monthly_savings_target: number | null;
          reminder_enabled: boolean;
          reminder_days_before: number;
          last_celebrated_milestone: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          description?: string | null;
          period_type: 'yearly' | 'quarterly' | 'weekly' | 'monthly' | 'daily';
          period_value: string;
          due_date?: string | null;
          category?: 'financial' | 'health' | 'personal' | 'career' | 'learning' | 'other' | null;
          target_amount?: number | null;
          currency?: string | null;
          status?: 'active' | 'completed' | 'cancelled';
          completed_at?: string | null;
          current_amount?: number;
          bank_account_id?: string | null;
          budget_id?: string | null;
          monthly_savings_target?: number | null;
          reminder_enabled?: boolean;
          reminder_days_before?: number;
          last_celebrated_milestone?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['goals']['Insert']>;
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
  };
}

export type Profile = Database['public']['Tables']['profiles']['Row'];
export type Budget = Database['public']['Tables']['budgets']['Row'];
export type BudgetCategory = Database['public']['Tables']['budget_categories']['Row'];
export type Transaction = Database['public']['Tables']['transactions']['Row'];
export type BankAccount = Database['public']['Tables']['bank_accounts']['Row'];
export type ChatSession = Database['public']['Tables']['chat_sessions']['Row'];
export type ChatMessage = Database['public']['Tables']['chat_messages']['Row'];
export type DashboardWidget = Database['public']['Tables']['dashboard_widgets']['Row'];
export type AccountTransaction = Database['public']['Tables']['account_transactions']['Row'];
export type BlogPost = Database['public']['Tables']['blog_posts']['Row'];
export type Goal = Database['public']['Tables']['goals']['Row'];
