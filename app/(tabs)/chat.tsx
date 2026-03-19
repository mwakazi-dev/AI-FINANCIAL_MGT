/**
 * Akili — AI finance assistant (Swahili: "intelligence / wisdom")
 */
import React, {
  useCallback, useEffect, useRef, useState,
} from 'react';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  StyleSheet, ScrollView, TextInput, Pressable,
  KeyboardAvoidingView, Platform, ActivityIndicator,
  Animated, View, Text, SafeAreaView, Modal, Alert,
} from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTourTarget } from '@/contexts/TourContext';
import { supabase } from '@/lib/supabase';
import { sendChatMessage } from '@/lib/ai';
import { parseAddWidgetIntent, createWidget, getWidgetTitle } from '@/lib/dashboard';
import { checkAiMessageLimit, checkWidgetLimit, getSubscriptionStatus } from '@/lib/subscription';
import UpgradeModal from '@/components/UpgradeModal';
import { buildFinancialContext, handleLocalQuery } from '@/lib/userContext';
import {
  parseAllAkiliActions,
  executeAkiliAction,
  tryParseBillFromUserMessage,
  tryInferActionFromReply,
  tryParseCreateAccountFromUserMessage,
  tryParseTransactionFromUserMessage,
} from '@/lib/akiliTools';
import { useSubscription } from '@/contexts/SubscriptionContext';
import { useExternalBlog } from '@/contexts/ExternalBlogContext';
import {
  isBudgetCreationIntent, generateBudgetPlan,
  saveBudgetToSupabase, type PendingBudget,
} from '@/lib/budgetAgent';
import { buildTodaySummary } from '@/lib/chatSummary';
import {
  checkRecognitionAvailable,
  requestSpeechPermissions,
  startSpeechRecognition,
  stopSpeechRecognition,
  useSpeechRecognitionEvent,
} from '@/lib/speechRecognition';
import type { ChatMessage as ChatMessageType, ChatSession } from '@/types/database';
import Markdown from 'react-native-markdown-display';

const AGENT_NAME = 'Akili';
// tagline is now provided by t('akili_tagline') which respects language choice
const AGENT_COLOR = '#0D9488';

type ActionCenterEntry = {
  id: string;
  at: string;
  action: string;
  label: string;
  undo?: {
    action: string;
    params: Record<string, unknown>;
    label?: string;
  };
};

const SUGGESTIONS = [
  { icon: '💳', text: "What's my balance?" },
  { icon: '📊', text: 'Create a budget for me' },
  { icon: '🔔', text: 'Add bill Rent 3000 KES due 2026-03-25 recurring' },
  { icon: '🔗', text: 'Link budget March 2026 to NCBA Checking' },
  { icon: '💸', text: 'Add a withdrawal 3000 KES from NCBA Checking on 2026-03-25 note Rent' },
  { icon: '🏦', text: 'Add account NCBA Checking as checking with balance 0 KES' },
  { icon: '📈', text: 'Investment advice' },
  { icon: '🏠', text: 'Help me plan for rent' },
];
const QUICK_EXPENSE = { icon: '💰', textKey: 'akili_quick_expense' as const };

/** Markdown styles for assistant bubbles */
function markdownStyles(colors: { text: string; textSecondary: string; tint: string }) {
  return {
    body: { color: colors.text, fontSize: 15, lineHeight: 23 },
    text: { color: colors.text },
    paragraph: { marginTop: 0, marginBottom: 6 },
    strong: { fontWeight: '700' as const },
    em: { fontStyle: 'italic' as const },
    code_inline: { backgroundColor: colors.textSecondary + '20', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
    code_block: { backgroundColor: colors.textSecondary + '20', padding: 12, borderRadius: 8, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', marginVertical: 6 },
    fence: { backgroundColor: colors.textSecondary + '20', padding: 12, borderRadius: 8, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', marginVertical: 6 },
    link: { color: colors.tint },
    bullet_list: { marginVertical: 4 },
    ordered_list: { marginVertical: 4 },
    list_item: { marginVertical: 2 },
  };
}

const MARKDOWN_STYLES = (textColor: string) => ({
  body: { color: textColor, fontSize: 15, lineHeight: 23 },
  paragraph: { marginTop: 0, marginBottom: 6 },
  strong: { fontWeight: '700' as const },
  code_inline: { backgroundColor: 'rgba(0,0,0,0.08)', paddingHorizontal: 4, paddingVertical: 2, borderRadius: 4, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  code_block: { backgroundColor: 'rgba(0,0,0,0.08)', padding: 12, borderRadius: 8, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 13 },
  fence: { backgroundColor: 'rgba(0,0,0,0.08)', padding: 12, borderRadius: 8, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 13 },
});

/** Three bouncing dots typing indicator */
function TypingDots({ color }: { color: string }) {
  const dots = [useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current];
  useEffect(() => {
    const anims = dots.map((dot, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 150),
          Animated.timing(dot, { toValue: -6, duration: 300, useNativeDriver: true }),
          Animated.timing(dot, { toValue: 0, duration: 300, useNativeDriver: true }),
          Animated.delay(600),
        ])
      )
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, []);
  return (
    <View style={dotStyles.row}>
      {dots.map((dot, i) => (
        <Animated.View key={i} style={[dotStyles.dot, { backgroundColor: color, transform: [{ translateY: dot }] }]} />
      ))}
    </View>
  );
}
const dotStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 4, paddingVertical: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});

/** Akili's circular avatar */
function AkiliBubble({ size = 32 }: { size?: number }) {
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2,
      backgroundColor: AGENT_COLOR,
      alignItems: 'center', justifyContent: 'center',
    }}>
      <Text style={{ color: '#fff', fontSize: size * 0.45, fontWeight: '800' }}>A</Text>
    </View>
  );
}

export default function ChatScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const router = useRouter();
  const { initialMessage } = useLocalSearchParams<{ initialMessage?: string }>();
  const { user, refreshProfile } = useAuth();
  const { t } = useLanguage();
  const { isPremium, refreshSubscription } = useSubscription();
  const { consumePendingInitialMessage } = useExternalBlog();
  const canPersist = !!user?.id;

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [actionCenter, setActionCenter] = useState<ActionCenterEntry[]>([]);
  const [undoing, setUndoing] = useState(false);
  const [pendingBudget, setPendingBudget] = useState<PendingBudget | null>(null);
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetSaved, setBudgetSaved] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [todaySummary, setTodaySummary] = useState('');
  const [voiceRecognizing, setVoiceRecognizing] = useState(false);
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [showQuickExpense, setShowQuickExpense] = useState(false);
  const [quickExpenseAmount, setQuickExpenseAmount] = useState('');
  const [quickExpenseNote, setQuickExpenseNote] = useState('');
  const [quickExpenseAccountId, setQuickExpenseAccountId] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);
  const [savingExpense, setSavingExpense] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const voiceSessionRef = useRef(false);

  useEffect(() => {
    checkRecognitionAvailable().then(setVoiceAvailable);
  }, []);

  useSpeechRecognitionEvent('start', () => setVoiceRecognizing(true));
  useSpeechRecognitionEvent('end', () => {
    setVoiceRecognizing(false);
    voiceSessionRef.current = false;
  });
  useSpeechRecognitionEvent('result', (event: { isFinal?: boolean; results?: { transcript?: string }[] }) => {
    if (!voiceSessionRef.current || !event.isFinal) return;
    const transcript = (event.results as { transcript?: string }[])?.[0]?.transcript ?? '';
    if (transcript.trim()) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript).trim());
  });

  const toggleVoice = async () => {
    if (!voiceAvailable || loading) return;
    if (voiceRecognizing) {
      stopSpeechRecognition();
      return;
    }
    const { granted } = await requestSpeechPermissions();
    if (!granted) return;
    voiceSessionRef.current = true;
    await startSpeechRecognition({ lang: 'en-US', interimResults: true, continuous: true });
  };

  const loadAccounts = useCallback(async () => {
    if (!user?.id) return;
    const { data } = await (supabase as any).from('bank_accounts').select('id, name').eq('user_id', user.id).order('created_at', { ascending: true });
    setAccounts((data ?? []) as { id: string; name: string }[]);
  }, [user?.id]);

  useEffect(() => {
    if (user?.id && canPersist) {
      buildTodaySummary(user.id).then(setTodaySummary);
      loadAccounts();
    } else {
      setTodaySummary('');
      setAccounts([]);
    }
  }, [user?.id, canPersist, loadAccounts]);

  const loadSessions = useCallback(async () => {
    if (!canPersist) { setSessions([]); return; }
    const { data } = await supabase.from('chat_sessions').select('*')
      .eq('user_id', user!.id).order('updated_at', { ascending: false });
    setSessions(data ?? []);
  }, [canPersist, user?.id]);

  const loadMessages = useCallback(async (sessionId: string) => {
    const { data } = await supabase.from('chat_messages').select('*')
      .eq('session_id', sessionId).order('created_at', { ascending: true });
    const rows = (data ?? []) as ChatMessageType[];
    setMessages(rows.map((m) => {
      const content = String(m.content ?? '');
      const sanitized = content === '[object Object]' ? '(Message could not be displayed)' : content;
      return { ...m, content: sanitized };
    }));
  }, []);

  useEffect(() => { loadSessions(); }, [loadSessions]);
  useEffect(() => {
    if (currentSessionId) loadMessages(currentSessionId);
    else setMessages([]);
  }, [currentSessionId, loadMessages]);

  const initialMessageProcessed = useRef(false);
  useEffect(() => {
    const raw = Array.isArray(initialMessage) ? initialMessage[0] : initialMessage;
    if (!raw || initialMessageProcessed.current) return;
    if (typeof raw !== 'string') return; // prevent [object Object] when params are passed as object
    try {
      const decoded = decodeURIComponent(raw);
      const trimmed = String(decoded ?? '').trim();
      if (trimmed) {
        initialMessageProcessed.current = true;
        setInput('');
        setTimeout(() => sendMessage(trimmed), 150);
      }
    } catch { /* ignore */ }
  }, [initialMessage]);

  const startNewSession = async () => {
    setPendingBudget(null); setBudgetSaved(false);
    setActionCenter([]);
    if (!canPersist || !user?.id) { setCurrentSessionId('local'); setMessages([]); return; }
    const { data, error } = await (supabase.from('chat_sessions') as any)
      .insert({ user_id: user.id, title: 'New chat' }).select('id').single();
    if (error) return;
    setCurrentSessionId((data as { id: string } | null)?.id ?? null);
    setMessages([]); loadSessions();
  };

  const clearAllChatHistory = useCallback(async () => {
    if (!canPersist || !user?.id || sessions.length === 0) return;
    Alert.alert(
      t('akili_clear_history'),
      t('akili_clear_history_confirm'),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('akili_clear_history'),
          style: 'destructive',
          onPress: async () => {
            const { error } = await (supabase.from('chat_sessions') as any)
              .delete().eq('user_id', user.id);
            if (error) return;
            setSessions([]);
            setCurrentSessionId(null);
            setMessages([]);
            setActionCenter([]);
            setPendingBudget(null);
            setBudgetSaved(false);
            loadSessions();
          },
        },
      ]
    );
  }, [canPersist, user?.id, sessions.length, t]);

  const appendMessage = (msg: ChatMessageType) => setMessages((prev) => [...prev, msg]);

  const humanizeAction = (action: string, params: Record<string, unknown> | undefined) => {
    const p = params ?? {};
    if (action === 'link_budget') return p.unlink ? 'Unlinked budget' : 'Linked budget to account';
    if (action === 'add_bill') return 'Added bill';
    if (action === 'mark_bill_paid') return 'Marked bill paid';
    if (action === 'revert_bill_paid') return 'Reverted bill to unpaid';
    if (action === 'add_transaction') {
      const type = String(p.type ?? '');
      if (type === 'withdrawal') return 'Added withdrawal';
      if (type === 'deposit') return 'Added deposit';
      if (type === 'transfer') return 'Added transfer';
      return 'Added transaction';
    }
    if (action === 'create_account') return 'Created account';
    if (action === 'delete_transaction') return 'Deleted transaction';
    if (action === 'delete_account') return 'Deleted account';
    return action;
  };

  const formatActionTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return iso.slice(11, 16);
    }
  };

  const undoActionFromEntry = async (entry: ActionCenterEntry) => {
    if (!user?.id || !entry.undo || undoing) return;
    setUndoing(true);
    try {
      const res = await executeAkiliAction(
        user.id,
        entry.undo.action as any,
        entry.undo.params as any,
        { isPremium }
      );
      if (res.success) {
        Alert.alert('Undone', String(res.message ?? entry.label));
        setActionCenter((prev) => prev.filter((e) => e.id !== entry.id));

        if (['link_budget', 'delete_bill', 'revert_bill_paid'].includes(entry.undo.action)) {
          setTimeout(() => router.push('/(tabs)/budget'), 250);
        }
        if (['delete_transaction', 'delete_account'].includes(entry.undo.action)) {
          setTimeout(() => router.push('/(tabs)/accounts'), 250);
        }

        const msg: ChatMessageType = {
          id: '',
          session_id: currentSessionId ?? 'local',
          role: 'assistant',
          content: `↩ ${entry.label} undone.`,
          metadata: null,
          created_at: new Date().toISOString(),
        };
        appendMessage(msg);
        if (canPersist && currentSessionId) await persistMessage(currentSessionId, 'assistant', msg.content);
      } else {
        Alert.alert(t('error') ?? 'Error', String(res.error ?? 'Undo failed'));
      }
    } catch (e) {
      Alert.alert(t('error') ?? 'Error', (e as Error).message ?? 'Undo failed');
    } finally {
      setUndoing(false);
    }
  };

  const persistMessage = async (sessionId: string, role: string, content: string) => {
    if (!canPersist) return;
    await (supabase.from('chat_messages') as any).insert({ session_id: sessionId, role, content });
    await (supabase.from('chat_sessions') as any)
      .update({ updated_at: new Date().toISOString() }).eq('id', sessionId);
  };

  const sendMessage = async (overrideText?: string) => {
    const raw = typeof overrideText === 'string' ? overrideText : input ?? '';
    const text = String(raw ?? '').trim();
    if (!text || loading) return;

    let sessionId = currentSessionId;
    if (!sessionId && canPersist && user?.id) {
      const { data } = await (supabase.from('chat_sessions') as any)
        .insert({ user_id: user.id, title: text.slice(0, 40) }).select('id').single();
      const newId = (data as { id: string } | null)?.id;
      if (newId) { sessionId = newId; setCurrentSessionId(newId); loadSessions(); }
    }
    if (!sessionId && !canPersist) { sessionId = 'local'; setCurrentSessionId('local'); }
    if (!sessionId) return;

    const widgetIntent = canPersist && user?.id ? parseAddWidgetIntent(text) : null;
    if (widgetIntent && user?.id) {
      const wLimit = await checkWidgetLimit(user.id);
      const { tier } = await getSubscriptionStatus(user.id);
      if (!wLimit.allowed && tier !== 'premium') {
        setShowUpgrade(true);
        return;
      }
    } else if (canPersist && user?.id) {
      const aiLimit = await checkAiMessageLimit(user.id);
      if (!aiLimit.allowed) {
        setShowUpgrade(true);
        return;
      }
    }

    setInput(''); setPendingBudget(null); setBudgetSaved(false);
    const userMsg: ChatMessageType = {
      id: '', session_id: sessionId, role: 'user',
      content: String(text), metadata: null, created_at: new Date().toISOString(),
    };
    appendMessage(userMsg);
    setLoading(true);
    if (canPersist) await persistMessage(sessionId, 'user', text);

    const history = [...messages, userMsg].map((m) => ({
      role: m.role as 'user' | 'assistant', content: m.content,
    }));

    try {
      let reply: string;

      if (widgetIntent && canPersist) {
        const created = await createWidget(user!.id, widgetIntent.kind, widgetIntent.config);
        reply = created
          ? `Nimefanya kazi! ✨ I've added "${getWidgetTitle(widgetIntent.kind)}" to your dashboard.`
          : `Samahani — that widget already exists on your dashboard.`;

      } else if (canPersist && user?.id && isBudgetCreationIntent(text)) {
        setLoading(false);
        const thinkingMsg: ChatMessageType = {
          id: 'thinking', session_id: sessionId, role: 'assistant',
          content: '__typing__', metadata: null, created_at: new Date().toISOString(),
        };
        appendMessage(thinkingMsg);
        setLoading(true);

        let ctx;
        try { ctx = await buildFinancialContext(user.id); } catch { /* ignore */ }
        const plan = await generateBudgetPlan(history, ctx?.data ?? {
          accounts: [], budgets: [], transactions: [], accountTransactions: [], profile: null, totalBalance: 0, currency: 'USD', dashboardWidgets: [],
        });
        setMessages((prev) => prev.filter((m) => m.id !== 'thinking'));

        if (plan) {
          const currency = ctx?.data.currency ?? 'USD';
          const catLines = plan.budget.categories
            .map((c) => `• ${c.icon ?? ''} ${c.name}: ${currency} ${Number(c.planned_amount).toLocaleString()}`)
            .join('\n');
          reply = `Hapa ni bajeti yako! 📋\n\n**${plan.budget.name}**\nTotal: ${currency} ${Number(plan.budget.total_amount).toLocaleString()}\n\n${catLines}\n\nSave this budget to your app?`;
          setPendingBudget(plan);
        } else {
          reply = "Samahani — I couldn't build a plan. Set your monthly income in Settings and try again.";
        }

      } else {
        let localAnswer: string | null = null;
        let systemPrompt: string | undefined;
        let ctx: Awaited<ReturnType<typeof buildFinancialContext>> | null = null;
        if (canPersist && user?.id) {
          try {
            ctx = await buildFinancialContext(user.id);
            systemPrompt = ctx.systemPrompt;
            if (todaySummary) systemPrompt = (systemPrompt ?? '') + `\n\nUser's activity today: ${todaySummary}`;
            const lastSession = sessions[0];
            if (lastSession && lastSession.id !== currentSessionId) {
              const { data: lastMsgs } = await supabase.from('chat_messages').select('role, content').eq('session_id', lastSession.id).order('created_at', { ascending: false }).limit(4);
              const summary = (lastMsgs ?? []).reverse().map((x: { role: string; content: string }) => `${x.role}: ${x.content.slice(0, 80)}...`).join('\n');
              if (summary) systemPrompt = (systemPrompt ?? '') + `\n\nLast session (for context):\n${summary}`;
            }
            localAnswer = handleLocalQuery(text, ctx.data);
          } catch { /* ignore */ }
        }
        reply = localAnswer ?? (await sendChatMessage(history, systemPrompt));

        const parsed = parseAllAkiliActions(reply);
        let actionsToRun: { action: string; params: Record<string, unknown> }[] = parsed.actions;
        if (user?.id) {
          const recent = history.map((m) => ({ role: m.role, content: m.content }));
          const inferred = tryInferActionFromReply(
            reply,
            text,
            recent,
            ctx?.data ? { accounts: ctx.data.accounts, budgets: ctx.data.budgets } : undefined
          );
          const inferredLinkBudgets = inferred.filter((a) => a.action === 'link_budget');

          // If user is requesting a budget link but the model didn't emit AKILI_ACTION,
          // run the inferred link_budget anyway (prevents "fake ✓" text).
          if (inferredLinkBudgets.length > 0 && !actionsToRun.some((a) => a.action === 'link_budget')) {
            actionsToRun = inferredLinkBudgets.map((a) => ({
              action: a.action,
              params: a.params as Record<string, unknown>,
            }));
          } else if (actionsToRun.length === 0) {
            // Bills fallback remains as a last resort.
            const fallback = tryParseBillFromUserMessage(text, recent);
            if (fallback) {
              actionsToRun = [{ action: 'add_bill', params: fallback }];
            } else {
              const accFallback = tryParseCreateAccountFromUserMessage(
                text,
                recent,
                ctx?.data?.accounts ?? []
              );
              if (accFallback) {
                actionsToRun = [{ action: 'create_account', params: accFallback }];
              } else {
                const txFallback = tryParseTransactionFromUserMessage(
                  text,
                  recent,
                  ctx?.data?.accounts ?? []
                );
                if (txFallback) {
                  actionsToRun = [{ action: 'add_transaction', params: txFallback }];
                }
              }
            }
          }
        }
        if (actionsToRun.length > 0 && user?.id) {
          const WRITE_CONFIRM_ACTIONS = new Set([
            'link_budget',
            'add_bill',
            'mark_bill_paid',
            'delete_bill',
            'add_transaction',
            'create_account',
            'update_account',
            'delete_account',
            'delete_transaction',
            'delete_all_accounts',
            'delete_budget',
          ]);

          const formatError = (action: string, err?: string) => {
            const e = String(err ?? '');
            const lower = e.toLowerCase();
            if (lower.includes('free plan') || lower.includes('limit reached') || lower.includes('reached')) {
              return `This needs an upgrade (plan/limit reached). Try Premium to continue.`;
            }
            if (lower.includes('account not found') || lower.includes('account')) {
              return `I couldn't find that account. Use the exact name from the Accounts tab.`;
            }
            if (lower.includes('budget not found')) {
              return `I couldn't find the budget. Pick it from the Budget tab or tell me its exact name.`;
            }
            if (lower.includes('transaction') && lower.includes('not found')) {
              return `I couldn't find that transaction. Tell me which one (or its date/note).`;
            }
            return e || 'Unknown error';
          };

          const needsConfirm = actionsToRun.some((a) => WRITE_CONFIRM_ACTIONS.has(a.action));
          let didConfirm = true;
          if (needsConfirm) {
            const summary = actionsToRun
              .map(({ action, params }) => {
                const p: any = params ?? {};
                if (action === 'link_budget') {
                  const budgetName = p.budget_name ?? 'the selected budget';
                  const accountName = p.account_name ?? (p.unlink ? 'unlink' : 'an account');
                  return `• Link "${budgetName}" to "${accountName}"`;
                }
                if (action === 'add_bill') {
                  return `• Add bill "${p.name ?? 'Bill'}": ${p.currency ?? 'KES'} ${Number(p.amount ?? 0).toLocaleString()} due ${p.due_date ?? ''} (${p.recurrence ?? 'monthly'})`;
                }
                if (action === 'mark_bill_paid') return `• Mark bill "${p.bill_name ?? p.bill ?? 'bill'}" as paid`;
                if (action === 'delete_bill') return `• Delete bill "${p.bill_name ?? 'bill'}"`;
                if (action === 'add_transaction') {
                  const typeLabel = p.type ? String(p.type).replace('_', ' ') : 'transaction';
                  return `• Add ${typeLabel} ${p.currency ? '' : ''}${p.amount ? `${p.amount}` : ''} for "${p.account_name ?? ''}"`;
                }
                if (action === 'create_account') {
                  return `• Create account "${p.name ?? 'Account'}" (${p.account_type ?? 'other'})`;
                }
                if (action === 'update_account') {
                  return `• Update account "${p.name ?? p.account_name ?? 'Account'}"`;
                }
                if (action === 'delete_account') return `• Delete account "${p.account_name ?? 'Account'}"`;
                if (action === 'delete_transaction') return `• Delete transaction "${p.transaction_id ?? 'id'}"`;
                if (action === 'delete_budget') return `• Delete budget "${p.budget_name ?? 'budget'}"`;
                if (action === 'delete_all_accounts') return `• Delete all accounts`;
                return `• ${action}`;
              })
              .join('\n');

            didConfirm = await new Promise<boolean>((resolve) => {
              Alert.alert(
                'Confirm changes',
                `Akili is about to make these updates:\n\n${summary}\n\nProceed?`,
                [
                  { text: t('cancel') ?? 'Cancel', style: 'cancel', onPress: () => resolve(false) },
                  { text: 'Confirm', style: 'default', onPress: () => resolve(true) },
                ]
              );
            });
          }

          if (!didConfirm) {
            reply = 'Cancelled — no changes were made.';
          } else {
          const results: string[] = [];
          const profileIsPremium = ctx?.data?.profile?.subscription_tier === 'premium';
          let shouldNavigateToBudget = false;
          let didShowLinkPopup = false;
          let actionCounter = 0;
          const entriesToAdd: ActionCenterEntry[] = [];
            for (const { action, params } of actionsToRun) {
              const result = await executeAkiliAction(user.id, action as any, params, { isPremium: isPremium || profileIsPremium });
              if (action === 'update_profile' && result.success) await refreshProfile();
              if (action === 'link_budget' && result.success) shouldNavigateToBudget = true;
              if (action === 'link_budget' && result.success && !didShowLinkPopup) {
                didShowLinkPopup = true;
                Alert.alert('Success', String(result.message ?? 'Budget linked successfully.'));
              }
              if (result.success && result.undo) {
                actionCounter += 1;
                entriesToAdd.push({
                  id: `${Date.now()}-${actionCounter}`,
                  at: new Date().toISOString(),
                  action,
                  label: humanizeAction(action, params),
                  undo: {
                    action: String(result.undo.action),
                    params: result.undo.params as Record<string, unknown>,
                    label: result.undo.label,
                  },
                });
              }
              results.push(result.success ? `✓ ${String(result.message ?? '')}` : `✕ ${formatError(action, result.error)}`);
            }
            if (entriesToAdd.length > 0) {
              setActionCenter((prev) => [...prev, ...entriesToAdd].slice(-5));
            }
            const resultText = results.join('\n');
            reply = parsed.cleanReply
              ? `${parsed.cleanReply}\n\n${resultText}`
              : resultText;

            // Ensure the Budget tab reflects the new bank_account_id immediately.
            // Without this, React state can stay stale if the user switches tabs quickly.
            if (shouldNavigateToBudget) {
              setTimeout(() => {
                router.push('/(tabs)/budget');
              }, 250);
            }
          }
        }
      }

      const assistantMsg: ChatMessageType = {
        id: '', session_id: sessionId, role: 'assistant',
        content: reply, metadata: null, created_at: new Date().toISOString(),
      };
      appendMessage(assistantMsg);
      if (canPersist) await persistMessage(sessionId, 'assistant', reply);
    } catch {
      appendMessage({
        id: '', session_id: sessionId, role: 'assistant',
        content: "Samahani — something went wrong. Please try again.",
        metadata: null, created_at: new Date().toISOString(),
      });
    } finally { setLoading(false); }
  };

  useFocusEffect(useCallback(() => {
    refreshSubscription();
    const pending = consumePendingInitialMessage();
    if (pending && typeof pending === 'string' && pending.trim() && !initialMessageProcessed.current) {
      initialMessageProcessed.current = true;
      setInput('');
      setTimeout(() => sendMessage(pending.trim()), 150);
    }
  }, [refreshSubscription, consumePendingInitialMessage]));

  const confirmSaveBudget = async () => {
    if (!pendingBudget || !user?.id) return;
    setSavingBudget(true);
    const result = await saveBudgetToSupabase(user.id, pendingBudget.budget);
    setSavingBudget(false); setPendingBudget(null);
    if (result.success) {
      setBudgetSaved(true);
      const msg: ChatMessageType = {
        id: '', session_id: currentSessionId ?? 'local', role: 'assistant',
        content: `✅ **${pendingBudget.budget.name}** saved with ${pendingBudget.budget.categories.length} categories. Nzuri sana! (Well done!)`,
        metadata: null, created_at: new Date().toISOString(),
      };
      appendMessage(msg);
      if (canPersist && currentSessionId) await persistMessage(currentSessionId, 'assistant', msg.content);
    } else {
      appendMessage({
        id: '', session_id: currentSessionId ?? 'local', role: 'assistant',
        content: `❌ Couldn't save: ${result.error}`,
        metadata: null, created_at: new Date().toISOString(),
      });
    }
  };

  const dismissBudget = () => {
    setPendingBudget(null);
    appendMessage({
      id: '', session_id: currentSessionId ?? 'local', role: 'assistant',
      content: "Sawa — budget discarded. Let me know if you'd like a different one.",
      metadata: null, created_at: new Date().toISOString(),
    });
  };

  const hasSession = !!currentSessionId;
  const isIdle = !hasSession || messages.length === 0;

  const tourRef = useRef<View>(null);
  useTourTarget('akili', tourRef as any);

  return (
    <KeyboardAvoidingView
      ref={tourRef as any}
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'padding'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 60}
    >
      <SafeAreaView style={styles.safe}>
        {/* ── Header ── */}
        <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.border }]}>
          <View style={styles.headerLeft}>
            <AkiliBubble size={40} />
            <View>
            <Text style={[styles.headerName, { color: colors.text }]}>{AGENT_NAME}</Text>
            <View style={styles.headerStatus}>
              <View style={[styles.statusDot, { backgroundColor: colors.positive }]} />
              <Text style={[styles.headerTagline, { color: colors.textSecondary }]}>{t('akili_tagline')}</Text>
            </View>
            </View>
          </View>
          <View style={styles.headerActions}>
            {sessions.length > 0 && (
              <Pressable
                style={[styles.newChatIconBtn, { backgroundColor: colors.tintMuted, marginRight: 8 }]}
                onPress={clearAllChatHistory}
                accessibilityLabel={t('akili_clear_history')}>
                <Text style={[styles.newChatIconText, { color: colors.textSecondary }]}>🗑</Text>
              </Pressable>
            )}
            <Pressable style={[styles.newChatIconBtn, { backgroundColor: colors.tintMuted }]}
              onPress={startNewSession}>
              <Text style={[styles.newChatIconText, { color: colors.tint }]} accessibilityLabel={t('akili_new')}>✎</Text>
            </Pressable>
          </View>
        </View>

        {/* ── Session history strip ── */}
        {sessions.length > 0 && (
          <ScrollView horizontal style={[styles.sessionStrip, { borderBottomColor: colors.border }]}
            contentContainerStyle={styles.sessionStripContent} showsHorizontalScrollIndicator={false}>
            {sessions.map((s) => {
              const sel = currentSessionId === s.id;
              return (
                <Pressable key={s.id}
                  style={[styles.sessionChip, {
                    backgroundColor: sel ? colors.tint : colors.card,
                    borderColor: sel ? colors.tint : colors.border,
                  }]}
                  onPress={() => setCurrentSessionId(s.id)}>
                  <Text style={[styles.sessionChipText, { color: sel ? '#fff' : colors.textSecondary }]}
                    numberOfLines={1}>
                    {s.title || 'Chat'}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {/* ── Akili Action Center (timeline + undo) ── */}
        {actionCenter.length > 0 && (
          <View style={[styles.actionCenterWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.actionCenterTitle, { color: colors.text }]}>{`Action Center`}</Text>
            {actionCenter.slice().reverse().map((entry) => (
              <View key={entry.id} style={[styles.actionCenterRow, { borderBottomColor: colors.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.actionCenterRowLabel, { color: colors.text }]} numberOfLines={1}>
                    {entry.label}
                  </Text>
                  <Text style={[styles.actionCenterRowTime, { color: colors.textSecondary }]}>{formatActionTime(entry.at)}</Text>
                </View>
                {entry.undo && (
                  <Pressable
                    onPress={() => undoActionFromEntry(entry)}
                    disabled={undoing}
                    style={[styles.undoBtn, { backgroundColor: undoing ? colors.border : colors.tintMuted, borderColor: colors.tint }]}
                  >
                    <Text style={[styles.undoBtnText, { color: colors.tint }]}>{undoing ? '…' : 'Undo'}</Text>
                  </Pressable>
                )}
              </View>
            ))}
          </View>
        )}

        {/* ── Messages ── */}
        <ScrollView ref={scrollRef} style={styles.messages}
          contentContainerStyle={[styles.messagesContent, isIdle && styles.messagesContentCenter]}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          keyboardShouldPersistTaps="handled">

          {/* Today summary card */}
          {todaySummary && (
            <View style={[styles.todaySummaryCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.todaySummaryLabel, { color: colors.textSecondary }]}>{t('akili_today_summary')}</Text>
              <Text style={[styles.todaySummaryText, { color: colors.text }]}>{todaySummary}</Text>
            </View>
          )}

          {/* Empty / welcome state */}
          {isIdle && (
            <View style={styles.welcomeWrap}>
              <AkiliBubble size={72} />
              <Text style={[styles.welcomeName, { color: colors.text }]}>{AGENT_NAME}</Text>
              <Text style={[styles.welcomeTagline, { color: colors.textSecondary }]}>{t('akili_tagline')}</Text>
              <Text style={[styles.welcomeDesc, { color: colors.textSecondary }]}>
                {t('akili_greeting')}
              </Text>
              {!hasSession && (
                <Pressable style={[styles.startBtn, { backgroundColor: colors.tint }]}
                  onPress={startNewSession}>
                  <Text style={styles.startBtnText}>{t('akili_start')} →</Text>
                </Pressable>
              )}
              {hasSession && (
                <View style={styles.suggestionsWrap}>
                  {SUGGESTIONS.map((s, i) => (
                    <Pressable key={i}
                      style={[styles.suggestionChip, { backgroundColor: colors.card, borderColor: colors.border }]}
                      onPress={() => setInput(s.text)}>
                      <Text style={styles.suggestionIcon}>{s.icon}</Text>
                      <Text style={[styles.suggestionText, { color: colors.text }]}>{s.text}</Text>
                    </Pressable>
                  ))}
                  {canPersist && user?.id && (
                    <Pressable
                      style={[styles.suggestionChip, { backgroundColor: colors.tintMuted, borderColor: colors.tint }]}
                      onPress={() => { setShowQuickExpense(true); loadAccounts(); }}>
                      <Text style={styles.suggestionIcon}>{QUICK_EXPENSE.icon}</Text>
                      <Text style={[styles.suggestionText, { color: colors.tint }]}>{t(QUICK_EXPENSE.textKey)}</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          )}

          {/* Chat messages */}
          {messages.map((m, idx) => {
            const isUser = m.role === 'user';
            const isTyping = m.content === '__typing__';
            const showAvatar = !isUser && (idx === 0 || messages[idx - 1]?.role === 'user');

            return (
              <View key={m.id || m.created_at + idx}
                style={[styles.msgRow, isUser && styles.msgRowUser]}>
                {!isUser && (
                  <View style={styles.avatarCol}>
                    {showAvatar ? <AkiliBubble size={28} /> : <View style={{ width: 28 }} />}
                  </View>
                )}
                <View style={[
                  styles.bubble,
                  isUser
                    ? [styles.bubbleUser, { backgroundColor: colors.tint }]
                    : [styles.bubbleAkili, { backgroundColor: colors.card, borderColor: colors.border }],
                ]}>
                  {isTyping
                    ? <TypingDots color={colors.tint} />
                    : isUser
                      ? <Text style={[styles.bubbleText, { color: '#fff' }]}>{String(m.content ?? '') === '[object Object]' ? '' : String(m.content ?? '')}</Text>
                      : (
                          <Markdown style={markdownStyles(colors)}>
                            {String(m.content ?? '') === '[object Object]' ? '' : String(m.content ?? '')}
                          </Markdown>
                        )
                  }
                </View>
              </View>
            );
          })}

          {/* Akili thinking */}
          {loading && messages[messages.length - 1]?.content !== '__typing__' && (
            <View style={styles.msgRow}>
              <View style={styles.avatarCol}><AkiliBubble size={28} /></View>
              <View style={[styles.bubble, styles.bubbleAkili, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <TypingDots color={colors.tint} />
              </View>
            </View>
          )}

          {/* Budget approval card */}
          {pendingBudget && !loading && (
            <View style={[styles.budgetCard, { backgroundColor: colors.card, borderColor: colors.tint }]}>
              <View style={styles.budgetCardHeader}>
                <Text style={styles.budgetCardEmoji}>📋</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.budgetCardTitle, { color: colors.text }]}>
                    {pendingBudget.budget.name}
                  </Text>
                  <Text style={[styles.budgetCardSub, { color: colors.textSecondary }]}>
                    {pendingBudget.budget.categories.length} categories · {pendingBudget.budget.period}
                  </Text>
                </View>
              </View>
              <View style={styles.budgetCardActions}>
                <Pressable style={[styles.budgetSaveBtn, { backgroundColor: colors.tint }]}
                  onPress={confirmSaveBudget} disabled={savingBudget}>
                  {savingBudget
                    ? <ActivityIndicator color="#fff" size="small" />
                    : <Text style={styles.budgetSaveBtnText}>✓ {t('akili_budget_save')}</Text>}
                </Pressable>
                <Pressable style={[styles.budgetDiscardBtn, { borderColor: colors.border }]}
                  onPress={dismissBudget} disabled={savingBudget}>
                  <Text style={[styles.budgetDiscardText, { color: colors.textSecondary }]}>✕ {t('discard')}</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Go to Budget after save */}
          {budgetSaved && !pendingBudget && (
            <Pressable style={[styles.viewBudgetBtn, { backgroundColor: colors.tintMuted, borderColor: colors.tint }]}
              onPress={() => { setBudgetSaved(false); router.push('/(tabs)/budget'); }}>
              <Text style={[styles.viewBudgetText, { color: colors.tint }]}>
                {t('akili_view_budget')} →
              </Text>
            </Pressable>
          )}
        </ScrollView>

        {/* ── Input bar ── */}
        <View style={[styles.inputBar, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
          <TextInput
            style={[styles.input, { color: colors.text, backgroundColor: colors.card, borderColor: colors.border }]}
            placeholder={voiceRecognizing ? t('akili_listening') : t('akili_placeholder')}
            placeholderTextColor={colors.textSecondary}
            value={input} onChangeText={setInput}
            onSubmitEditing={() => sendMessage()}
            editable={!loading && !voiceRecognizing} multiline maxLength={2000}
          />
          {canPersist && user?.id && (
            <Pressable
              style={[styles.voiceBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => { setShowQuickExpense(true); loadAccounts(); }}
              disabled={loading}
              accessibilityLabel={t('akili_quick_expense')}>
              <Text style={[styles.voiceBtnText, { color: colors.text }]}>💰</Text>
            </Pressable>
          )}
          {voiceAvailable && (
            <Pressable
              style={[styles.voiceBtn, { backgroundColor: voiceRecognizing ? colors.tint : colors.card, borderColor: colors.border }]}
              onPress={toggleVoice}
              disabled={loading}
              accessibilityLabel={t('akili_voice_input')}>
              <Text style={[styles.voiceBtnText, { color: voiceRecognizing ? '#fff' : colors.text }]}>🎤</Text>
            </Pressable>
          )}
          <Pressable
            style={[styles.sendBtn, {
              backgroundColor: (!input.trim() || loading) ? colors.border : colors.tint,
            }]}
            onPress={() => sendMessage()} disabled={!input.trim() || loading}>
            {loading
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text style={styles.sendBtnText}>↑</Text>}
          </Pressable>
        </View>
      </SafeAreaView>
      <UpgradeModal visible={showUpgrade} onClose={() => setShowUpgrade(false)} />

      {/* Quick record expense modal */}
      <Modal visible={showQuickExpense} animationType="slide" transparent>
        <Pressable style={styles.modalOverlay} onPress={() => setShowQuickExpense(false)}>
          <Pressable style={[styles.quickExpenseModal, { backgroundColor: colors.background }]} onPress={(e) => e.stopPropagation()}>
            <Text style={[styles.quickExpenseTitle, { color: colors.text }]}>{t('akili_quick_expense')}</Text>
            <TextInput
              style={[styles.quickExpenseInput, { color: colors.text, backgroundColor: colors.card, borderColor: colors.border }]}
              placeholder="Amount"
              placeholderTextColor={colors.textSecondary}
              keyboardType="decimal-pad"
              value={quickExpenseAmount}
              onChangeText={setQuickExpenseAmount}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.accountPicker}>
              {accounts.map((a) => (
                <Pressable
                  key={a.id}
                  style={[styles.accountChip, {
                    backgroundColor: quickExpenseAccountId === a.id ? colors.tint : colors.card,
                    borderColor: quickExpenseAccountId === a.id ? colors.tint : colors.border,
                  }]}
                  onPress={() => setQuickExpenseAccountId((prev) => (prev === a.id ? null : a.id))}>
                  <Text style={[styles.accountChipText, { color: quickExpenseAccountId === a.id ? '#fff' : colors.text }]}>{a.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <TextInput
              style={[styles.quickExpenseInput, { color: colors.text, backgroundColor: colors.card, borderColor: colors.border }]}
              placeholder="Note (optional)"
              placeholderTextColor={colors.textSecondary}
              value={quickExpenseNote}
              onChangeText={setQuickExpenseNote}
            />
            <View style={styles.quickExpenseActions}>
              <Pressable style={[styles.quickExpenseCancel, { borderColor: colors.border }]} onPress={() => setShowQuickExpense(false)}>
                <Text style={[styles.quickExpenseCancelText, { color: colors.textSecondary }]}>{t('cancel')}</Text>
              </Pressable>
              <Pressable
                style={[styles.quickExpenseSubmit, { backgroundColor: colors.tint }]}
                disabled={savingExpense || !quickExpenseAmount || !quickExpenseAccountId}
                onPress={async () => {
                  const amount = parseFloat(quickExpenseAmount.replace(/[,\s]/g, ''));
                  const acc = accounts.find((a) => a.id === quickExpenseAccountId);
                  if (!user?.id || !acc || isNaN(amount) || amount <= 0) return;
                  setSavingExpense(true);
                  const result = await executeAkiliAction(user.id, 'add_transaction', {
                    type: 'withdrawal',
                    amount,
                    account_id: acc.id,
                    account_name: acc.name,
                    note: quickExpenseNote.trim() || undefined,
                  }, { isPremium: isPremium || false });
                  setSavingExpense(false);
                  setShowQuickExpense(false);
                  setQuickExpenseAmount('');
                  setQuickExpenseNote('');
                  setQuickExpenseAccountId(null);
                  if (result.success) {
                    appendMessage({
                      id: '', session_id: currentSessionId ?? 'local', role: 'assistant',
                      content: `✓ ${result.message}`,
                      metadata: null, created_at: new Date().toISOString(),
                    });
                    buildTodaySummary(user.id).then(setTodaySummary);
                  }
                }}>
                {savingExpense ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.quickExpenseSubmitText}>✓ Record</Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerName: { fontSize: 18, fontWeight: '800' },
  headerStatus: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  headerTagline: { fontSize: 12 },
  newChatIconBtn: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
  },
  newChatIconText: { fontSize: 18 },

  // Session strip
  sessionStrip: { maxHeight: 46, borderBottomWidth: StyleSheet.hairlineWidth },
  sessionStripContent: { paddingHorizontal: 12, paddingVertical: 8, gap: 8, alignItems: 'center' },
  sessionChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, borderWidth: 1 },
  sessionChipText: { fontSize: 13, fontWeight: '600' },

  // Messages area
  messages: { flex: 1 },
  messagesContent: { padding: 16, paddingBottom: 24 },
  messagesContentCenter: { flexGrow: 1, justifyContent: 'center' },

  // Welcome / idle state
  welcomeWrap: { alignItems: 'center', paddingHorizontal: 24, gap: 10 },
  welcomeName: { fontSize: 28, fontWeight: '800', marginTop: 12 },
  welcomeTagline: { fontSize: 14, fontWeight: '500', fontStyle: 'italic' },
  welcomeDesc: { fontSize: 14, textAlign: 'center', lineHeight: 22, marginTop: 4 },
  startBtn: {
    marginTop: 12, paddingVertical: 14, paddingHorizontal: 28, borderRadius: 24,
  },
  startBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  suggestionsWrap: { width: '100%', gap: 8, marginTop: 12 },
  suggestionChip: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12,
  },
  suggestionIcon: { fontSize: 20 },
  suggestionText: { fontSize: 14, fontWeight: '500', flex: 1 },

  // Message bubbles
  msgRow: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 8, gap: 8 },
  msgRowUser: { flexDirection: 'row-reverse' },
  avatarCol: { width: 28, alignItems: 'center' },
  bubble: { maxWidth: '78%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
  bubbleUser: { borderBottomRightRadius: 4, borderWidth: 0 },
  bubbleAkili: { borderBottomLeftRadius: 4, borderWidth: 1 },
  bubbleText: { fontSize: 15, lineHeight: 23 },

  // Budget card
  budgetCard: {
    marginVertical: 8, borderRadius: 20, borderWidth: 2,
    padding: 16, gap: 14,
  },
  budgetCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  budgetCardEmoji: { fontSize: 28 },
  budgetCardTitle: { fontSize: 16, fontWeight: '700' },
  budgetCardSub: { fontSize: 13, marginTop: 2 },
  budgetCardActions: { flexDirection: 'row', gap: 10 },
  budgetSaveBtn: { flex: 1, paddingVertical: 13, borderRadius: 14, alignItems: 'center' },
  budgetSaveBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  budgetDiscardBtn: { flex: 1, paddingVertical: 13, borderRadius: 14, borderWidth: 1, alignItems: 'center' },
  budgetDiscardText: { fontWeight: '700', fontSize: 14 },

  // View budget
  viewBudgetBtn: {
    marginVertical: 8, borderRadius: 14, borderWidth: 1.5,
    paddingVertical: 13, alignItems: 'center',
  },
  viewBudgetText: { fontWeight: '700', fontSize: 14 },

  // Input bar
  inputBar: {
    flexDirection: 'row', alignItems: 'flex-end',
    paddingHorizontal: 12, paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth, gap: 10,
  },
  input: {
    flex: 1, borderWidth: 1, borderRadius: 24,
    paddingHorizontal: 18, paddingVertical: 12,
    fontSize: 15, maxHeight: 120, lineHeight: 22,
  },
  sendBtn: {
    width: 46, height: 46, borderRadius: 23,
    alignItems: 'center', justifyContent: 'center',
  },
  sendBtnText: { color: '#fff', fontSize: 22, fontWeight: '800', lineHeight: 26 },
  voiceBtn: {
    width: 46, height: 46, borderRadius: 23,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1,
  },
  voiceBtnText: { fontSize: 22 },
  todaySummaryCard: {
    marginHorizontal: 16, marginTop: 12, marginBottom: 8, padding: 14,
    borderRadius: 14, borderWidth: 1,
  },
  todaySummaryLabel: { fontSize: 12, fontWeight: '600', marginBottom: 4 },
  todaySummaryText: { fontSize: 14, lineHeight: 20 },
  actionCenterWrap: { marginHorizontal: 16, marginTop: 8, borderRadius: 14, borderWidth: 1, padding: 12, gap: 8 },
  actionCenterTitle: { fontSize: 12, fontWeight: '700', marginBottom: 2 },
  actionCenterRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  actionCenterRowLabel: { fontSize: 13, fontWeight: '700' },
  actionCenterRowTime: { fontSize: 11, marginTop: 2 },
  undoBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, borderWidth: 1, justifyContent: 'center' },
  undoBtnText: { fontWeight: '800' },
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end', padding: 16,
  },
  quickExpenseModal: {
    borderRadius: 20, padding: 20, gap: 14,
  },
  quickExpenseTitle: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  quickExpenseInput: {
    borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16,
  },
  accountPicker: { marginVertical: 4 },
  accountChip: { marginRight: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, borderWidth: 1 },
  accountChipText: { fontSize: 14, fontWeight: '600' },
  quickExpenseActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  quickExpenseCancel: { flex: 1, paddingVertical: 13, borderRadius: 14, borderWidth: 1, alignItems: 'center' },
  quickExpenseCancelText: { fontWeight: '700', fontSize: 14 },
  quickExpenseSubmit: { flex: 1, paddingVertical: 13, borderRadius: 14, alignItems: 'center' },
  quickExpenseSubmitText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
