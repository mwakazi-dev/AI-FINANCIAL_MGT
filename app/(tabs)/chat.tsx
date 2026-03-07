import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { View, Text } from '@/components/Themed';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { sendChatMessage } from '@/lib/ai';
import { parseAddWidgetIntent, createWidget, getWidgetTitle } from '@/lib/dashboard';
import { buildFinancialContext, handleLocalQuery } from '@/lib/userContext';
import {
  isBudgetCreationIntent,
  generateBudgetPlan,
  saveBudgetToSupabase,
  type PendingBudget,
} from '@/lib/budgetAgent';
import type { ChatMessage as ChatMessageType, ChatSession } from '@/types/database';

const SUGGESTIONS = [
  "What's my balance?",
  'Create a budget for me',
  'Give me investment advice',
  'Add income vs expenses widget',
];

export default function ChatScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const router = useRouter();
  const { user } = useAuth();
  const canPersist = !!user?.id;
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [pendingBudget, setPendingBudget] = useState<PendingBudget | null>(null);
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetSaved, setBudgetSaved] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const loadSessions = useCallback(async () => {
    if (!canPersist) { setSessions([]); return; }
    const { data } = await supabase
      .from('chat_sessions')
      .select('*')
      .eq('user_id', user!.id)
      .order('updated_at', { ascending: false });
    setSessions(data ?? []);
  }, [canPersist, user?.id]);

  const loadMessages = useCallback(async (sessionId: string) => {
    const { data } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true });
    setMessages(data ?? []);
  }, []);

  useEffect(() => { loadSessions(); }, [loadSessions]);
  useEffect(() => {
    if (currentSessionId) loadMessages(currentSessionId);
    else setMessages([]);
  }, [currentSessionId, loadMessages]);

  const startNewSession = async () => {
    setPendingBudget(null);
    if (!canPersist || !user?.id) {
      setCurrentSessionId('local');
      setMessages([]);
      return;
    }
    const { data, error } = await (supabase.from('chat_sessions') as any)
      .insert({ user_id: user.id, title: 'New chat' })
      .select('id')
      .single();
    if (error) return;
    setCurrentSessionId((data as { id: string } | null)?.id ?? null);
    setMessages([]);
    loadSessions();
  };

  const appendMessage = (msg: ChatMessageType) =>
    setMessages((prev) => [...prev, msg]);

  const persistMessage = async (sessionId: string, role: string, content: string) => {
    if (!canPersist) return;
    await (supabase.from('chat_messages') as any).insert({ session_id: sessionId, role, content });
    await (supabase.from('chat_sessions') as any)
      .update({ updated_at: new Date().toISOString() })
      .eq('id', sessionId);
  };

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    let sessionId = currentSessionId;
    if (!sessionId && canPersist && user?.id) {
      const { data } = await (supabase.from('chat_sessions') as any)
        .insert({ user_id: user.id, title: text.slice(0, 40) })
        .select('id')
        .single();
      const newId = (data as { id: string } | null)?.id;
      if (newId) { sessionId = newId; setCurrentSessionId(newId); loadSessions(); }
    }
    if (!sessionId && !canPersist) {
      sessionId = 'local';
      setCurrentSessionId('local');
    }
    if (!sessionId) return;

    setInput('');
    setPendingBudget(null);

    const userMsg: ChatMessageType = {
      id: '', session_id: sessionId, role: 'user',
      content: text, metadata: null, created_at: new Date().toISOString(),
    };
    appendMessage(userMsg);
    setLoading(true);
    if (canPersist) await persistMessage(sessionId, 'user', text);

    const history = [...messages, userMsg].map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    try {
      let reply: string;

      // --- Widget creation intent ---
      const widgetIntent = canPersist && user?.id ? parseAddWidgetIntent(text) : null;
      if (widgetIntent && canPersist) {
        const created = await createWidget(user!.id, widgetIntent.kind, widgetIntent.config);
        const title = getWidgetTitle(widgetIntent.kind);
        reply = created
          ? `I've added "${title}" to your dashboard. Check your Home screen to see it.`
          : `I couldn't add the widget (you may already have it). Check your Home screen.`;

      // --- Budget creation intent ---
      } else if (canPersist && user?.id && isBudgetCreationIntent(text)) {
        reply = "I'm building your budget plan — one moment…";
        const assistantTyping: ChatMessageType = {
          id: 'typing', session_id: sessionId, role: 'assistant',
          content: reply, metadata: null, created_at: new Date().toISOString(),
        };
        appendMessage(assistantTyping);

        let ctx;
        try { ctx = await buildFinancialContext(user.id); } catch { /* ignore */ }
        const plan = await generateBudgetPlan(history, ctx?.data ?? {
          accounts: [], budgets: [], transactions: [], profile: null,
          totalBalance: 0, currency: 'USD',
        });

        // Remove typing placeholder
        setMessages((prev) => prev.filter((m) => m.id !== 'typing'));

        if (plan) {
          const currency = ctx?.data.currency ?? 'USD';
          const catLines = plan.budget.categories
            .map((c) => `• ${c.icon ?? ''} ${c.name}: ${currency} ${Number(c.planned_amount).toLocaleString()}`)
            .join('\n');
          reply = `Here's your **${plan.budget.name}**:\n\nTotal: ${currency} ${Number(plan.budget.total_amount).toLocaleString()}\n\n${catLines}\n\nShall I save this budget to your app?`;
          setPendingBudget(plan);
        } else {
          reply = "I couldn't generate a budget plan. Please set your monthly income in Settings and try again.";
        }

      // --- General conversation with financial context ---
      } else {
        let localAnswer: string | null = null;
        let systemPrompt: string | undefined;
        if (canPersist && user?.id) {
          try {
            const ctx = await buildFinancialContext(user.id);
            systemPrompt = ctx.systemPrompt;
            localAnswer = handleLocalQuery(text, ctx.data);
          } catch { /* ignore */ }
        }
        reply = localAnswer ?? (await sendChatMessage(history, systemPrompt));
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
        content: "Sorry, I couldn't process that. Please try again.",
        metadata: null, created_at: new Date().toISOString(),
      });
    } finally {
      setLoading(false);
    }
  };

  const confirmSaveBudget = async () => {
    if (!pendingBudget || !user?.id) return;
    setSavingBudget(true);
    const result = await saveBudgetToSupabase(user.id, pendingBudget.budget);
    setSavingBudget(false);
    setPendingBudget(null);

    if (result.success) {
      setBudgetSaved(true);
      const confirmMsg: ChatMessageType = {
        id: '', session_id: currentSessionId ?? 'local', role: 'assistant',
        content: `✅ **${pendingBudget.budget.name}** has been saved with ${pendingBudget.budget.categories.length} categories!`,
        metadata: null, created_at: new Date().toISOString(),
      };
      appendMessage(confirmMsg);
      if (canPersist && currentSessionId) {
        await persistMessage(currentSessionId, 'assistant', confirmMsg.content);
      }
    } else {
      appendMessage({
        id: '', session_id: currentSessionId ?? 'local', role: 'assistant',
        content: `❌ Couldn't save the budget: ${result.error}. Please try again.`,
        metadata: null, created_at: new Date().toISOString(),
      });
    }
  };

  const dismissBudget = () => {
    setPendingBudget(null);
    appendMessage({
      id: '', session_id: currentSessionId ?? 'local', role: 'assistant',
      content: "No problem — the budget plan was discarded. Let me know if you'd like a different one.",
      metadata: null, created_at: new Date().toISOString(),
    });
  };

  const showSuggestions = !currentSessionId || messages.length === 0;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}>

      {sessions.length > 0 && (
        <ScrollView
          horizontal
          style={[styles.sessionStrip, { borderBottomColor: colors.border }]}
          contentContainerStyle={styles.sessionStripContent}
          showsHorizontalScrollIndicator={false}>
          <Pressable style={[styles.sessionChip, { backgroundColor: colors.tint }]} onPress={startNewSession}>
            <Text style={styles.sessionChipText}>+ New</Text>
          </Pressable>
          {sessions.map((s) => (
            <Pressable
              key={s.id}
              style={[styles.sessionChip, {
                backgroundColor: currentSessionId === s.id ? colors.tint + '30' : colors.card,
                borderColor: colors.border,
              }]}
              onPress={() => setCurrentSessionId(s.id)}>
              <Text style={[styles.sessionChipText, {
                color: currentSessionId === s.id ? colors.text : colors.textSecondary,
              }]} numberOfLines={1}>
                {s.title || 'Chat'}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      <ScrollView
        ref={scrollRef}
        style={styles.messagesScroll}
        contentContainerStyle={styles.messagesContent}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="handled">

        {!currentSessionId && sessions.length === 0 && (
          <View style={styles.welcome}>
            <Text style={[styles.welcomeTitle, { color: colors.text }]}>AI Finance Agent</Text>
            <Text style={[styles.welcomeSub, { color: colors.textSecondary }]}>
              Ask for budgeting help, investment ideas, or dashboard widgets.
            </Text>
            <Pressable style={[styles.newChatBtn, { backgroundColor: colors.tint }]} onPress={startNewSession}>
              <Text style={styles.newChatBtnText}>Start chat</Text>
            </Pressable>
          </View>
        )}

        {showSuggestions && currentSessionId && (
          <View style={styles.suggestions}>
            {SUGGESTIONS.map((s, i) => (
              <Pressable
                key={i}
                style={[styles.suggestionChip, { backgroundColor: colors.card, borderColor: colors.border }]}
                onPress={() => setInput(s)}>
                <Text style={[styles.suggestionText, { color: colors.tint }]}>{s}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {messages.map((m) => (
          <View key={m.id || m.created_at}
            style={[styles.bubbleWrap, m.role === 'user' ? styles.bubbleWrapUser : null]}>
            <View style={[styles.bubble,
              m.role === 'user'
                ? { backgroundColor: colors.tint }
                : { backgroundColor: colors.card, borderColor: colors.border },
            ]}>
              <Text style={[styles.bubbleText, { color: m.role === 'user' ? '#fff' : colors.text }]}>
                {m.content}
              </Text>
            </View>
          </View>
        ))}

        {loading && (
          <View style={styles.bubbleWrap}>
            <View style={[styles.bubble, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <ActivityIndicator color={colors.tint} size="small" />
            </View>
          </View>
        )}

        {/* Budget approval card */}
        {pendingBudget && !loading && (
          <View style={[styles.budgetCard, { backgroundColor: colors.card, borderColor: colors.tint }]}>
            <Text style={[styles.budgetCardTitle, { color: colors.text }]}>
              💾 Save this budget?
            </Text>
            <Text style={[styles.budgetCardSub, { color: colors.textSecondary }]}>
              {pendingBudget.budget.name} · {pendingBudget.budget.categories.length} categories
            </Text>
            <View style={styles.budgetCardActions}>
              <Pressable
                style={[styles.budgetConfirmBtn, { backgroundColor: colors.tint }]}
                onPress={confirmSaveBudget}
                disabled={savingBudget}>
                {savingBudget
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={styles.budgetConfirmText}>✓ Yes, save it</Text>}
              </Pressable>
              <Pressable
                style={[styles.budgetDismissBtn, { borderColor: colors.border }]}
                onPress={dismissBudget}
                disabled={savingBudget}>
                <Text style={[styles.budgetDismissText, { color: colors.textSecondary }]}>✕ Discard</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Go to Budget tab button after successful save */}
        {budgetSaved && !pendingBudget && (
          <Pressable
            style={[styles.goToBudgetBtn, { backgroundColor: colors.tint }]}
            onPress={() => {
              setBudgetSaved(false);
              router.push('/(tabs)/budget');
            }}>
            <Text style={styles.goToBudgetText}>View Budget Tab →</Text>
          </Pressable>
        )}
      </ScrollView>

      <View style={[styles.inputWrap, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
        <TextInput
          style={[styles.input, { color: colors.text, backgroundColor: colors.card, borderColor: colors.border }]}
          placeholder="Ask budget, invest, or dashboard..."
          placeholderTextColor={colors.textSecondary}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={sendMessage}
          editable={!loading}
          multiline
          maxLength={2000}
        />
        <Pressable
          style={[styles.sendBtn, { backgroundColor: (!input.trim() || loading) ? colors.border : colors.tint }]}
          onPress={sendMessage}
          disabled={!input.trim() || loading}>
          <Text style={styles.sendBtnText}>Send</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  sessionStrip: { borderBottomWidth: 1, maxHeight: 48 },
  sessionStripContent: { paddingHorizontal: 12, paddingVertical: 8, gap: 8, alignItems: 'center' },
  sessionChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  sessionChipText: { fontSize: 14, fontWeight: '500', color: '#fff' },
  messagesScroll: { flex: 1 },
  messagesContent: { padding: 16, paddingBottom: 24 },
  welcome: { alignItems: 'center', paddingVertical: 40 },
  welcomeTitle: { fontSize: 22, fontWeight: '700', marginBottom: 8 },
  welcomeSub: { fontSize: 15, textAlign: 'center', marginBottom: 24, paddingHorizontal: 20 },
  newChatBtn: { paddingVertical: 14, paddingHorizontal: 28, borderRadius: 12 },
  newChatBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  suggestionChip: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1 },
  suggestionText: { fontSize: 14 },
  bubbleWrap: { marginBottom: 12, alignItems: 'flex-start' },
  bubbleWrapUser: { alignItems: 'flex-end' },
  bubble: { maxWidth: '85%', padding: 14, borderRadius: 18, borderWidth: 1 },
  bubbleText: { fontSize: 15, lineHeight: 22 },

  // Budget approval card
  budgetCard: {
    marginTop: 8,
    marginBottom: 16,
    borderRadius: 16,
    borderWidth: 2,
    padding: 18,
  },
  budgetCardTitle: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  budgetCardSub: { fontSize: 14, marginBottom: 16 },
  budgetCardActions: { flexDirection: 'row', gap: 10 },
  budgetConfirmBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  budgetConfirmText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  budgetDismissBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  budgetDismissText: { fontWeight: '600', fontSize: 15 },

  goToBudgetBtn: {
    marginHorizontal: 4,
    marginBottom: 12,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  goToBudgetText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  inputWrap: { flexDirection: 'row', alignItems: 'flex-end', padding: 12, borderTopWidth: 1, gap: 10 },
  input: {
    flex: 1, borderWidth: 1, borderRadius: 22,
    paddingHorizontal: 18, paddingVertical: 12, fontSize: 16, maxHeight: 100,
  },
  sendBtn: { paddingVertical: 12, paddingHorizontal: 20, borderRadius: 22, justifyContent: 'center' },
  sendBtnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
});
