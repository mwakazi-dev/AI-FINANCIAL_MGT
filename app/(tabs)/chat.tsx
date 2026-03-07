import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { View, Text } from '@/components/Themed';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { sendChatMessage } from '@/lib/ai';
import { parseAddWidgetIntent, createWidget, getWidgetTitle } from '@/lib/dashboard';
import { buildFinancialContext, handleLocalQuery } from '@/lib/userContext';
import type { ChatMessage as ChatMessageType, ChatSession } from '@/types/database';

const SUGGESTIONS = [
  "What's my balance?",
  'Show my spending',
  'Give me investment advice',
  'Add income vs expenses widget',
];

export default function ChatScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user } = useAuth();
  const canPersist = !!user?.id;
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const loadSessions = useCallback(async () => {
    if (!canPersist) {
      setSessions([]);
      return;
    }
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

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (currentSessionId) loadMessages(currentSessionId);
    else setMessages([]);
  }, [currentSessionId, loadMessages]);

  const startNewSession = async () => {
    if (!canPersist || !user?.id) {
      // Local, in-memory session when Supabase auth isn't configured.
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

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    let sessionId = currentSessionId;
    if (!sessionId && canPersist && user?.id) {
      const { data } = await (supabase.from('chat_sessions') as any)
        .insert({ user_id: user.id, title: text.slice(0, 40) })
        .select('id')
        .single();
      const newSessionId = (data as { id: string } | null)?.id;
      if (newSessionId) {
        sessionId = newSessionId;
        setCurrentSessionId(newSessionId);
        loadSessions();
      }
    }
    if (!sessionId && !canPersist) {
      // Local-only session id for non-authenticated use.
      sessionId = 'local';
      setCurrentSessionId('local');
    }
    if (!sessionId) return;

    setInput('');
    const userMsg: ChatMessageType = {
      id: '',
      session_id: sessionId,
      role: 'user',
      content: text,
      metadata: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    if (canPersist) {
      await (supabase.from('chat_messages') as any).insert({
        session_id: sessionId,
        role: 'user',
        content: text,
      });
    }

    const history = [...messages, userMsg].map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    try {
      let reply: string;
      const widgetIntent = canPersist && user?.id ? parseAddWidgetIntent(text) : null;
      if (widgetIntent && canPersist) {
        const created = await createWidget(user!.id, widgetIntent.kind, widgetIntent.config);
        const title = getWidgetTitle(widgetIntent.kind);
        reply = created
          ? `I've added "${title}" to your dashboard. Check your Home screen to see it.`
          : `I couldn't add the widget (you may already have it). Check your Home screen.`;
      } else {
        // Try to answer locally from real data first
        let localAnswer: string | null = null;
        let systemPrompt: string | undefined;

        if (canPersist && user?.id) {
          try {
            const ctx = await buildFinancialContext(user.id);
            systemPrompt = ctx.systemPrompt;
            localAnswer = handleLocalQuery(text, ctx.data);
          } catch {
            // Context build failed — still send to AI without context
          }
        }

        reply = localAnswer ?? (await sendChatMessage(history, systemPrompt));
      }
      const assistantMsg: ChatMessageType = {
        id: '',
        session_id: sessionId,
        role: 'assistant',
        content: reply,
        metadata: null,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      if (canPersist) {
        await (supabase.from('chat_messages') as any).insert({
          session_id: sessionId,
          role: 'assistant',
          content: reply,
        });
        await (supabase.from('chat_sessions') as any)
          .update({ updated_at: new Date().toISOString() })
          .eq('id', sessionId);
      }
    } catch {
      const errMsg: ChatMessageType = {
        id: '',
        session_id: sessionId,
        role: 'assistant',
        content: "Sorry, I couldn't process that. Check your API key or try again.",
        metadata: null,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
    }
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
          <Pressable
            style={[styles.sessionChip, { backgroundColor: colors.tint }]}
            onPress={startNewSession}>
            <Text style={styles.sessionChipText}>+ New</Text>
          </Pressable>
          {sessions.map((s) => (
            <Pressable
              key={s.id}
              style={[
                styles.sessionChip,
                {
                  backgroundColor: currentSessionId === s.id ? colors.tint + '30' : colors.card,
                  borderColor: colors.border,
                },
              ]}
              onPress={() => setCurrentSessionId(s.id)}>
              <Text
                style={[
                  styles.sessionChipText,
                  { color: currentSessionId === s.id ? colors.text : colors.textSecondary },
                ]}
                numberOfLines={1}>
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
          <View
            key={m.id || m.created_at}
            style={[
              styles.bubbleWrap,
              m.role === 'user' ? styles.bubbleWrapUser : null,
            ]}>
            <View
              style={[
                styles.bubble,
                m.role === 'user'
                  ? { backgroundColor: colors.tint }
                  : { backgroundColor: colors.card, borderColor: colors.border },
              ]}>
              <Text
                style={[
                  styles.bubbleText,
                  { color: m.role === 'user' ? '#fff' : colors.text },
                ]}>
                {m.content}
              </Text>
            </View>
          </View>
        ))}
        {loading && (
          <View style={[styles.bubbleWrap, styles.bubbleWrapUser]}>
            <View style={[styles.bubble, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <ActivityIndicator color={colors.tint} size="small" />
            </View>
          </View>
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
          style={[styles.sendBtn, { backgroundColor: colors.tint }]}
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
  sessionStrip: {
    borderBottomWidth: 1,
    maxHeight: 48,
  },
  sessionStripContent: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    alignItems: 'center',
  },
  sessionChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  sessionChipText: { fontSize: 14, fontWeight: '500', color: '#fff' },
  messagesScroll: { flex: 1 },
  messagesContent: { padding: 16, paddingBottom: 24 },
  welcome: { alignItems: 'center', paddingVertical: 40 },
  welcomeTitle: { fontSize: 22, fontWeight: '700', marginBottom: 8 },
  welcomeSub: { fontSize: 15, textAlign: 'center', marginBottom: 24, paddingHorizontal: 20 },
  newChatBtn: {
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 12,
  },
  newChatBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  suggestionChip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
  },
  suggestionText: { fontSize: 14 },
  bubbleWrap: { marginBottom: 12, alignItems: 'flex-start' },
  bubbleWrapUser: { alignItems: 'flex-end' },
  bubble: {
    maxWidth: '85%',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  bubbleText: { fontSize: 15, lineHeight: 22 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 12,
    borderTopWidth: 1,
    gap: 10,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 12,
    fontSize: 16,
    maxHeight: 100,
  },
  sendBtn: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 22,
    justifyContent: 'center',
  },
  sendBtnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
});
