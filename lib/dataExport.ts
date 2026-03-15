/**
 * GDPR-style data export: export all user data as JSON.
 */
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { supabase } from '@/lib/supabase';

export interface ExportedData {
  exportedAt: string;
  userId: string;
  profile: unknown;
  bank_accounts: unknown[];
  budgets: unknown[];
  budget_categories: unknown[];
  account_transactions: unknown[];
  transactions: unknown[];
  goals: unknown[];
  dashboard_widgets: unknown[];
  chat_sessions: unknown[];
  chat_messages: unknown[];
  blog_posts: unknown[];
  blog_likes: unknown[];
  blog_comments: unknown[];
  blog_bookmarks: unknown[];
}

export async function exportUserData(userId: string): Promise<string> {
  const [
    { data: profile },
    { data: bank_accounts },
    { data: budgets },
    { data: account_transactions },
    { data: transactions },
    { data: goals },
    { data: dashboard_widgets },
    { data: chat_sessions },
    { data: blog_posts },
    { data: blog_likes },
    { data: blog_comments },
    { data: blog_bookmarks },
  ] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).single(),
    (supabase as any).from('bank_accounts').select('*').eq('user_id', userId),
    (supabase as any).from('budgets').select('*').eq('user_id', userId),
    (supabase as any).from('account_transactions').select('*').eq('user_id', userId),
    (supabase as any).from('transactions').select('*').eq('user_id', userId),
    (supabase as any).from('goals').select('*').eq('user_id', userId),
    (supabase as any).from('dashboard_widgets').select('*').eq('user_id', userId),
    (supabase as any).from('chat_sessions').select('*').eq('user_id', userId),
    (supabase as any).from('blog_posts').select('*').eq('user_id', userId),
    (supabase as any).from('blog_likes').select('*').eq('user_id', userId),
    (supabase as any).from('blog_comments').select('*').eq('user_id', userId),
    (supabase as any).from('blog_bookmarks').select('*').eq('user_id', userId),
  ]);

  const budgetIds = (budgets ?? []).map((b: { id: string }) => b.id);
  const sessionIds = (chat_sessions ?? []).map((s: { id: string }) => s.id);

  const categories = budgetIds.length
    ? (await supabase.from('budget_categories').select('*').in('budget_id', budgetIds)).data ?? []
    : [];
  const messages = sessionIds.length
    ? (await supabase.from('chat_messages').select('*').in('session_id', sessionIds)).data ?? []
    : [];

  const data: ExportedData = {
    exportedAt: new Date().toISOString(),
    userId,
    profile: profile ?? null,
    bank_accounts: bank_accounts ?? [],
    budgets: budgets ?? [],
    budget_categories: categories,
    account_transactions: account_transactions ?? [],
    transactions: transactions ?? [],
    goals: goals ?? [],
    dashboard_widgets: dashboard_widgets ?? [],
    chat_sessions: chat_sessions ?? [],
    chat_messages: messages,
    blog_posts: blog_posts ?? [],
    blog_likes: blog_likes ?? [],
    blog_comments: blog_comments ?? [],
    blog_bookmarks: blog_bookmarks ?? [],
  };

  const json = JSON.stringify(data, null, 2);
  const filename = `ai-financial-export-${new Date().toISOString().slice(0, 10)}.json`;
  const path = `${FileSystem.documentDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(path, json, { encoding: FileSystem.EncodingType.UTF8 });
  return path;
}

export async function shareExportedData(path: string): Promise<void> {
  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) throw new Error('Sharing is not available');
  await Sharing.shareAsync(path, {
    mimeType: 'application/json',
    dialogTitle: 'Export your data',
  });
}
