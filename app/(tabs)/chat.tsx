/**
 * Akili — AI finance assistant (Swahili: "intelligence / wisdom")
 */
import React, {
  useCallback, useEffect, useRef, useState,
} from 'react';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  StyleSheet, ScrollView, TextInput, Pressable,
  KeyboardAvoidingView, Platform, ActivityIndicator,
  Animated, View, Text, SafeAreaView,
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
import { parseAllAkiliActions, executeAkiliAction } from '@/lib/akiliTools';
import { useSubscription } from '@/contexts/SubscriptionContext';
import {
  isBudgetCreationIntent, generateBudgetPlan,
  saveBudgetToSupabase, type PendingBudget,
} from '@/lib/budgetAgent';
import type { ChatMessage as ChatMessageType, ChatSession } from '@/types/database';

const AGENT_NAME = 'Akili';
// tagline is now provided by t('akili_tagline') which respects language choice
const AGENT_COLOR = '#0D9488';

const SUGGESTIONS = [
  { icon: '💳', text: "What's my balance?" },
  { icon: '📊', text: 'Create a budget for me' },
  { icon: '📈', text: 'Investment advice' },
  { icon: '🏠', text: 'Help me plan for rent' },
];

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
  const { user, refreshProfile } = useAuth();
  const { t } = useLanguage();
  const { isPremium, refreshSubscription } = useSubscription();
  const canPersist = !!user?.id;

  useFocusEffect(useCallback(() => {
    refreshSubscription();
  }, [refreshSubscription]));

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [pendingBudget, setPendingBudget] = useState<PendingBudget | null>(null);
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetSaved, setBudgetSaved] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const loadSessions = useCallback(async () => {
    if (!canPersist) { setSessions([]); return; }
    const { data } = await supabase.from('chat_sessions').select('*')
      .eq('user_id', user!.id).order('updated_at', { ascending: false });
    setSessions(data ?? []);
  }, [canPersist, user?.id]);

  const loadMessages = useCallback(async (sessionId: string) => {
    const { data } = await supabase.from('chat_messages').select('*')
      .eq('session_id', sessionId).order('created_at', { ascending: true });
    setMessages(data ?? []);
  }, []);

  useEffect(() => { loadSessions(); }, [loadSessions]);
  useEffect(() => {
    if (currentSessionId) loadMessages(currentSessionId);
    else setMessages([]);
  }, [currentSessionId, loadMessages]);

  const startNewSession = async () => {
    setPendingBudget(null); setBudgetSaved(false);
    if (!canPersist || !user?.id) { setCurrentSessionId('local'); setMessages([]); return; }
    const { data, error } = await (supabase.from('chat_sessions') as any)
      .insert({ user_id: user.id, title: 'New chat' }).select('id').single();
    if (error) return;
    setCurrentSessionId((data as { id: string } | null)?.id ?? null);
    setMessages([]); loadSessions();
  };

  const appendMessage = (msg: ChatMessageType) => setMessages((prev) => [...prev, msg]);

  const persistMessage = async (sessionId: string, role: string, content: string) => {
    if (!canPersist) return;
    await (supabase.from('chat_messages') as any).insert({ session_id: sessionId, role, content });
    await (supabase.from('chat_sessions') as any)
      .update({ updated_at: new Date().toISOString() }).eq('id', sessionId);
  };

  const sendMessage = async () => {
    const text = input.trim();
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
      content: text, metadata: null, created_at: new Date().toISOString(),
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
            localAnswer = handleLocalQuery(text, ctx.data);
          } catch { /* ignore */ }
        }
        reply = localAnswer ?? (await sendChatMessage(history, systemPrompt));

        const parsed = parseAllAkiliActions(reply);
        if (parsed.actions.length > 0 && user?.id) {
          const results: string[] = [];
          const profileIsPremium = ctx?.data?.profile?.subscription_tier === 'premium';
          for (const { action, params } of parsed.actions) {
            const result = await executeAkiliAction(user.id, action, params, { isPremium: isPremium || profileIsPremium });
            if (action === 'update_profile' && result.success) await refreshProfile();
            results.push(result.success ? `✓ ${result.message}` : `✕ ${result.error}`);
          }
          const resultText = results.join('\n');
          reply = parsed.cleanReply
            ? `${parsed.cleanReply}\n\n${resultText}`
            : resultText;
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
          <Pressable style={[styles.newChatIconBtn, { backgroundColor: colors.tintMuted }]}
            onPress={startNewSession}>
            <Text style={[styles.newChatIconText, { color: colors.tint }]} accessibilityLabel={t('akili_new')}>✎</Text>
          </Pressable>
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

        {/* ── Messages ── */}
        <ScrollView ref={scrollRef} style={styles.messages}
          contentContainerStyle={[styles.messagesContent, isIdle && styles.messagesContentCenter]}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          keyboardShouldPersistTaps="handled">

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
                    : <Text style={[styles.bubbleText, { color: isUser ? '#fff' : colors.text }]}>
                        {m.content}
                      </Text>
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
            placeholder={t('akili_placeholder')}
            placeholderTextColor={colors.textSecondary}
            value={input} onChangeText={setInput}
            onSubmitEditing={sendMessage}
            editable={!loading} multiline maxLength={2000}
          />
          <Pressable
            style={[styles.sendBtn, {
              backgroundColor: (!input.trim() || loading) ? colors.border : colors.tint,
            }]}
            onPress={sendMessage} disabled={!input.trim() || loading}>
            {loading
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text style={styles.sendBtnText}>↑</Text>}
          </Pressable>
        </View>
      </SafeAreaView>
      <UpgradeModal visible={showUpgrade} onClose={() => setShowUpgrade(false)} />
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
});
