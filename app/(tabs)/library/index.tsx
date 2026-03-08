/**
 * Library: browse and search free Project Gutenberg books, displayed on shelves.
 */
import React, { useCallback, useMemo, useState } from 'react';
import {
  StyleSheet, View, Text, Pressable, ActivityIndicator,
  RefreshControl, ScrollView, Image, TextInput, KeyboardAvoidingView, Platform,
  Dimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useLanguage } from '@/contexts/LanguageContext';
import { getDefaultBooks, searchBooks, getTextUrl, type GutenbergBook } from '@/lib/gutenberg';

const BOOKS_PER_SHELF = 4;
const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SHELF_PADDING = 16;
const BOOK_GAP = 8;
const bookWidth = (SCREEN_WIDTH - SHELF_PADDING * 2 - BOOK_GAP * (BOOKS_PER_SHELF - 1)) / BOOKS_PER_SHELF;
const bookHeight = bookWidth * (3 / 2);

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export default function LibraryScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const router = useRouter();
  const { t } = useLanguage();
  const [books, setBooks] = useState<GutenbergBook[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);

  const loadDefault = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getDefaultBooks();
      setBooks(list);
    } catch {
      setBooks([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    if (searchQuery.trim()) {
      searchBooks(searchQuery.trim()).then((r) => {
        setBooks(r.results || []);
        setRefreshing(false);
      }).catch(() => {
        setBooks([]);
        setRefreshing(false);
      });
    } else {
      loadDefault();
    }
  }, [searchQuery, loadDefault]);

  React.useEffect(() => {
    loadDefault();
  }, [loadDefault]);

  const doSearch = useCallback(() => {
    const q = searchQuery.trim();
    if (!q) {
      loadDefault();
      return;
    }
    setSearching(true);
    searchBooks(q)
      .then((r) => setBooks(r.results || []))
      .catch(() => setBooks([]))
      .finally(() => setSearching(false));
  }, [searchQuery, loadDefault]);

  const shelves = useMemo(() => chunk(books, BOOKS_PER_SHELF), [books]);

  const coverUrl = (b: GutenbergBook) =>
    b.formats?.['image/jpeg']?.replace('http:', 'https:') || null;

  const canRead = (b: GutenbergBook) => !!getTextUrl(b);

  const openBook = (b: GutenbergBook) => {
    if (canRead(b)) router.push(`/(tabs)/library/${b.id}`);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={0}
    >
      <View style={[styles.searchRow, { backgroundColor: colors.background, borderColor: colors.border }]}>
        <TextInput
          style={[styles.searchInput, { color: colors.text, backgroundColor: colors.card, borderColor: colors.border }]}
          placeholder={t('library_search_placeholder')}
          placeholderTextColor={colors.textSecondary}
          value={searchQuery}
          onChangeText={setSearchQuery}
          onSubmitEditing={doSearch}
          returnKeyType="search"
        />
        <Pressable style={[styles.searchBtn, { backgroundColor: colors.tint }]} onPress={doSearch}>
          <Text style={styles.searchBtnText}>{t('search')}</Text>
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.tint} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>{t('loading')}</Text>
        </View>
      ) : searching ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.tint} />
        </View>
      ) : books.length === 0 ? (
        <View style={styles.centered}>
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('library_empty')}</Text>
          <Pressable style={[styles.retryBtn, { backgroundColor: colors.tint }]} onPress={loadDefault}>
            <Text style={styles.retryBtnText}>{t('library_try_again')}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.tint} />
          }
        >
          {shelves.map((shelfBooks, shelfIndex) => (
            <View key={`shelf-${shelfIndex}`} style={styles.shelf}>
              <View style={styles.shelfRow}>
                {shelfBooks.map((b) => {
                  const cover = coverUrl(b);
                  const authorNames = (b.authors || []).map((a) => a.name).join(', ') || t('library_unknown_author');
                  return (
                    <Pressable
                      key={b.id}
                      style={[styles.bookWrap, styles.book3D, { opacity: canRead(b) ? 1 : 0.7 }]}
                      onPress={() => openBook(b)}
                      disabled={!canRead(b)}
                    >
                      <View style={styles.bookShadow} />
                      {cover ? (
                        <Image source={{ uri: cover }} style={styles.bookCover} resizeMode="cover" />
                      ) : (
                        <View style={[styles.bookPlaceholder, { backgroundColor: colors.border }]}>
                          <Text style={[styles.bookPlaceholderText, { color: colors.textSecondary }]} numberOfLines={2}>
                            {b.title.slice(0, 20)}
                          </Text>
                        </View>
                      )}
                      <Text style={[styles.bookTitle, { color: colors.text }]} numberOfLines={2}>{b.title}</Text>
                      <Text style={[styles.bookAuthor, { color: colors.textSecondary }]} numberOfLines={1}>{authorNames}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {/* 3D shelf: top surface + front thickness strip */}
              <View style={styles.shelf3D}>
                <View style={[styles.shelfSurface, { backgroundColor: '#5C4033' }]} />
                <View style={[styles.shelfFront, { backgroundColor: '#3D2914' }]} />
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  searchRow: {
    flexDirection: 'row',
    paddingHorizontal: SHELF_PADDING,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  searchBtn: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10 },
  searchBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 40 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  loadingText: { marginTop: 10, fontSize: 15 },
  emptyText: { fontSize: 16, textAlign: 'center', marginBottom: 12 },
  retryBtn: { paddingVertical: 12, paddingHorizontal: 24, borderRadius: 10 },
  retryBtnText: { color: '#fff', fontWeight: '600' },
  shelf: { marginBottom: 24 },
  shelfRow: {
    flexDirection: 'row',
    paddingHorizontal: SHELF_PADDING,
    paddingTop: 12,
    gap: BOOK_GAP,
    justifyContent: 'flex-start',
  },
  bookWrap: {
    width: bookWidth,
    alignItems: 'center',
  },
  book3D: {
    transform: [{ perspective: 400 }, { rotateY: '-5deg' }],
  },
  bookShadow: {
    position: 'absolute',
    bottom: -4,
    left: 2,
    right: 2,
    height: 6,
    backgroundColor: 'rgba(0,0,0,0.2)',
    borderRadius: 2,
    transform: [{ skewX: '-20deg' }],
  },
  bookCover: {
    width: bookWidth,
    height: bookHeight,
    borderRadius: 3,
    backgroundColor: '#eee',
    shadowColor: '#000',
    shadowOffset: { width: 2, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 6,
  },
  bookPlaceholder: {
    width: bookWidth,
    height: bookHeight,
    borderRadius: 3,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 4,
    shadowColor: '#000',
    shadowOffset: { width: 2, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 6,
  },
  bookPlaceholderText: { fontSize: 10, textAlign: 'center' },
  bookTitle: { fontSize: 11, fontWeight: '600', marginTop: 6, textAlign: 'center' },
  bookAuthor: { fontSize: 9, marginTop: 2, textAlign: 'center' },
  shelf3D: {
    marginHorizontal: SHELF_PADDING - 4,
    marginTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 8,
  },
  shelfSurface: {
    height: 16,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    borderWidth: 0,
  },
  shelfFront: {
    height: 10,
    marginTop: 0,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    marginHorizontal: 2,
  },
});
