import { useRouter, useFocusEffect } from 'expo-router';
import { useState, useCallback } from 'react';
import { useTour } from '@/contexts/TourContext';
import {
  StyleSheet, TextInput, Pressable, Alert, Modal,
  FlatList, SafeAreaView, ScrollView, View, Text, Switch,
  ActivityIndicator, Share,
} from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, type ThemePreference } from '@/contexts/ThemeContext';
import { useLanguage, LANGUAGES, type LangCode } from '@/contexts/LanguageContext';
import { useSubscription } from '@/contexts/SubscriptionContext';
import UpgradeModal from '@/components/UpgradeModal';
import { supabase } from '@/lib/supabase';
import { getNotificationPrefs, updateNotificationPrefs, type NotificationPrefs } from '@/lib/userPreferences';
import { exportUserData, shareExportedData } from '@/lib/dataExport';
import { getFamilyShareLink } from '@/lib/familyShare';
import { syncAndGetAchievements } from '@/lib/achievements';

const COUNTRIES = [
  { code: 'KE', name: 'Kenya', flag: '🇰🇪' },
  { code: 'US', name: 'United States', flag: '🇺🇸' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'UG', name: 'Uganda', flag: '🇺🇬' },
  { code: 'TZ', name: 'Tanzania', flag: '🇹🇿' },
  { code: 'NG', name: 'Nigeria', flag: '🇳🇬' },
  { code: 'GH', name: 'Ghana', flag: '🇬🇭' },
  { code: 'ZA', name: 'South Africa', flag: '🇿🇦' },
  { code: 'EG', name: 'Egypt', flag: '🇪🇬' },
  { code: 'ET', name: 'Ethiopia', flag: '🇪🇹' },
  { code: 'RW', name: 'Rwanda', flag: '🇷🇼' },
  { code: 'CD', name: 'DR Congo', flag: '🇨🇩' },
  { code: 'CM', name: 'Cameroon', flag: '🇨🇲' },
  { code: 'CI', name: "Côte d'Ivoire", flag: '🇨🇮' },
  { code: 'SN', name: 'Senegal', flag: '🇸🇳' },
  { code: 'MA', name: 'Morocco', flag: '🇲🇦' },
  { code: 'TN', name: 'Tunisia', flag: '🇹🇳' },
  { code: 'DZ', name: 'Algeria', flag: '🇩🇿' },
  { code: 'MZ', name: 'Mozambique', flag: '🇲🇿' },
  { code: 'ZM', name: 'Zambia', flag: '🇿🇲' },
  { code: 'ZW', name: 'Zimbabwe', flag: '🇿🇼' },
  { code: 'BW', name: 'Botswana', flag: '🇧🇼' },
  { code: 'MW', name: 'Malawi', flag: '🇲🇼' },
  { code: 'AO', name: 'Angola', flag: '🇦🇴' },
  { code: 'IN', name: 'India', flag: '🇮🇳' },
  { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪' },
  { code: 'SA', name: 'Saudi Arabia', flag: '🇸🇦' },
  { code: 'JP', name: 'Japan', flag: '🇯🇵' },
  { code: 'CN', name: 'China', flag: '🇨🇳' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺' },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪' },
  { code: 'FR', name: 'France', flag: '🇫🇷' },
  { code: 'IT', name: 'Italy', flag: '🇮🇹' },
  { code: 'ES', name: 'Spain', flag: '🇪🇸' },
  { code: 'PT', name: 'Portugal', flag: '🇵🇹' },
  { code: 'NL', name: 'Netherlands', flag: '🇳🇱' },
  { code: 'SE', name: 'Sweden', flag: '🇸🇪' },
  { code: 'CH', name: 'Switzerland', flag: '🇨🇭' },
  { code: 'SG', name: 'Singapore', flag: '🇸🇬' },
  { code: 'PH', name: 'Philippines', flag: '🇵🇭' },
  { code: 'MX', name: 'Mexico', flag: '🇲🇽' },
  { code: 'CO', name: 'Colombia', flag: '🇨🇴' },
  { code: 'AR', name: 'Argentina', flag: '🇦🇷' },
  { code: 'PK', name: 'Pakistan', flag: '🇵🇰' },
  { code: 'BD', name: 'Bangladesh', flag: '🇧🇩' },
  { code: 'ID', name: 'Indonesia', flag: '🇮🇩' },
  { code: 'MY', name: 'Malaysia', flag: '🇲🇾' },
  { code: 'TH', name: 'Thailand', flag: '🇹🇭' },
  { code: 'KR', name: 'South Korea', flag: '🇰🇷' },
  { code: 'PL', name: 'Poland', flag: '🇵🇱' },
  { code: 'TR', name: 'Turkey', flag: '🇹🇷' },
  { code: 'NZ', name: 'New Zealand', flag: '🇳🇿' },
];

const CURRENCIES = [
  { code: 'KES', symbol: 'KSh', name: 'Kenyan Shilling',       flag: '🇰🇪' },
  { code: 'USD', symbol: '$',   name: 'US Dollar',             flag: '🇺🇸' },
  { code: 'EUR', symbol: '€',   name: 'Euro',                  flag: '🇪🇺' },
  { code: 'GBP', symbol: '£',   name: 'British Pound',         flag: '🇬🇧' },
  { code: 'UGX', symbol: 'USh', name: 'Ugandan Shilling',      flag: '🇺🇬' },
  { code: 'TZS', symbol: 'TSh', name: 'Tanzanian Shilling',    flag: '🇹🇿' },
  { code: 'NGN', symbol: '₦',   name: 'Nigerian Naira',        flag: '🇳🇬' },
  { code: 'GHS', symbol: '₵',   name: 'Ghanaian Cedi',         flag: '🇬🇭' },
  { code: 'ZAR', symbol: 'R',   name: 'South African Rand',    flag: '🇿🇦' },
  { code: 'EGP', symbol: 'E£',  name: 'Egyptian Pound',        flag: '🇪🇬' },
  { code: 'INR', symbol: '₹',   name: 'Indian Rupee',          flag: '🇮🇳' },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham',            flag: '🇦🇪' },
  { code: 'JPY', symbol: '¥',   name: 'Japanese Yen',          flag: '🇯🇵' },
  { code: 'CNY', symbol: '¥',   name: 'Chinese Yuan',          flag: '🇨🇳' },
  { code: 'CAD', symbol: 'C$',  name: 'Canadian Dollar',       flag: '🇨🇦' },
  { code: 'AUD', symbol: 'A$',  name: 'Australian Dollar',     flag: '🇦🇺' },
  { code: 'BRL', symbol: 'R$',  name: 'Brazilian Real',        flag: '🇧🇷' },
  { code: 'CHF', symbol: 'Fr',  name: 'Swiss Franc',           flag: '🇨🇭' },
  { code: 'SGD', symbol: 'S$',  name: 'Singapore Dollar',      flag: '🇸🇬' },
  { code: 'SAR', symbol: '﷼',   name: 'Saudi Riyal',           flag: '🇸🇦' },
];

export default function ModalScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { t, lang, setLang } = useLanguage();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const { tourEnabled, setTourEnabled, resetTour } = useTour();

  const [income, setIncome] = useState(String(profile?.monthly_income ?? ''));
  const [currency, setCurrency] = useState(profile?.currency ?? 'USD');
  const [country, setCountry] = useState(profile?.country ?? '');
  const [saving, setSaving] = useState(false);
  const [currencyPickerVisible, setCurrencyPickerVisible] = useState(false);
  const [countryPickerVisible, setCountryPickerVisible] = useState(false);
  const [langPickerVisible, setLangPickerVisible] = useState(false);
  const [search, setSearch] = useState('');
  const [countrySearch, setCountrySearch] = useState('');
  const { isPremium, interval } = useSubscription();
  const planLabel = isPremium
    ? interval === 'annually' ? 'Premium Yearly' : 'Premium Monthly'
    : t('plan_free');
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>({
    notification_budget_reminders: true,
    notification_weekly_summary: true,
    notification_goal_reminders: true,
  });
  const [exporting, setExporting] = useState(false);
  const [familyShareLink, setFamilyShareLink] = useState<string | null>(null);
  const [achievements, setAchievements] = useState<{ streak: number; badges: { nameKey: string; descKey: string; emoji: string; unlocked: boolean }[] } | null>(null);

  const loadExtras = useCallback(async () => {
    if (!user?.id) return;
    const [prefs, ach] = await Promise.all([
      getNotificationPrefs(user.id),
      syncAndGetAchievements(user.id),
    ]);
    setNotifPrefs(prefs);
    setAchievements({ streak: ach.streak, badges: ach.badges });
  }, [user?.id]);

  useFocusEffect(useCallback(() => { loadExtras(); }, [loadExtras]));

  const handleChangePassword = async () => {
    if (!newPassword || newPassword.length < 6) {
      Alert.alert(t('error'), t('settings_password_min'));
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert(t('error'), t('settings_password_mismatch'));
      return;
    }
    setChangingPassword(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setChangingPassword(false);
    setShowPasswordModal(false);
    setNewPassword('');
    setConfirmPassword('');
    if (error) Alert.alert(t('error'), error.message);
    else Alert.alert(t('done'), t('settings_password_changed'));
  };

  const handleExportData = async () => {
    if (!user?.id) return;
    setExporting(true);
    try {
      const path = await exportUserData(user.id);
      await shareExportedData(path);
    } catch (e) {
      Alert.alert(t('error'), e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const handleFamilyShare = async () => {
    if (!user?.id) return;
    const result = await getFamilyShareLink(user.id);
    if (!result) {
      Alert.alert(t('error'), 'Could not create share link');
      return;
    }
    setFamilyShareLink(result.link);
    await Share.share({ message: result.link, title: t('settings_family_share_title') });
  };

  const selectedCurrency = CURRENCIES.find((c) => c.code === currency);
  const filteredCurrencies = CURRENCIES.filter(
    (c) => c.code.toLowerCase().includes(search.toLowerCase()) ||
           c.name.toLowerCase().includes(search.toLowerCase())
  );
  const selectedCountry = COUNTRIES.find((c) => c.code === country);
  const filteredCountries = COUNTRIES.filter(
    (c) => c.code.toLowerCase().includes(countrySearch.toLowerCase()) ||
           c.name.toLowerCase().includes(countrySearch.toLowerCase())
  );
  const selectedLang = LANGUAGES.find((l) => l.code === lang);

  const save = async () => {
    if (!user?.id) return;
    setSaving(true);
    const num = parseFloat(income);
    const { error } = await (supabase.from('profiles') as any)
      .update({ monthly_income: isNaN(num) ? 0 : num, currency: currency.trim() || 'USD', country: country || null })
      .eq('id', user.id);
    setSaving(false);
    if (error) Alert.alert(t('error'), error.message);
    else { await refreshProfile(); router.back(); }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>

        {/* Profile hero card */}
        <View style={[styles.profileCard, { backgroundColor: colors.hero }]}>
          <View style={styles.avatarRow}>
            <View style={[styles.avatar, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
              <Text style={styles.avatarText}>
                {(profile?.full_name || user?.email || 'U')[0].toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.profileName, { color: colors.heroText }]}>
                {profile?.full_name || 'Your profile'}
              </Text>
              <Text style={[styles.profileEmail, { color: colors.heroText, opacity: 0.75 }]}>
                {user?.email}
              </Text>
            </View>
          </View>
        </View>

        {/* Subscription */}
        <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
          {t('subscription_plan')}
        </Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Pressable
            style={[styles.settingsRow, { borderBottomWidth: 0 }]}
            onPress={() => !isPremium && setShowUpgrade(true)}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: isPremium ? (colors.tint ?? '#0D9488') + '30' : colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>{isPremium ? '👑' : '🆓'}</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('subscription_plan')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>
                  {planLabel} — {isPremium ? 'Unlimited' : t('limit_reached_desc')}
                </Text>
              </View>
            </View>
            <View style={styles.settingsChevronRow}>
              <Text style={[styles.settingsCurrencyCode, { color: isPremium ? colors.tint : colors.textSecondary }]}>
                {isPremium ? planLabel : t('premium_cta')}
              </Text>
              {!isPremium && <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>}
            </View>
          </Pressable>
        </View>

        {/* Appearance / Theme */}
        <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
          {t('theme_appearance')}
        </Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.themeRow}>
            {(['light', 'dark', 'system'] as ThemePreference[]).map((opt) => {
              const sel = theme === opt;
              return (
                <Pressable
                  key={opt}
                  style={[
                    styles.themeChip,
                    { backgroundColor: sel ? colors.tint : colors.background, borderColor: sel ? colors.tint : colors.border },
                  ]}
                  onPress={() => setTheme(opt)}>
                  <Text style={styles.themeEmoji}>
                    {opt === 'light' ? '☀️' : opt === 'dark' ? '🌙' : '📱'}
                  </Text>
                  <Text style={[styles.themeLabel, { color: sel ? '#fff' : colors.text }]}>
                    {t(`theme_${opt}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Notifications */}
        <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
          {t('settings_section_notifications')}
        </Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[styles.settingsRow, { borderBottomColor: colors.border }]}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>📊</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('notify_budget_reminders')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>Alerts when budget is near limit</Text>
              </View>
            </View>
            <Switch
              value={notifPrefs.notification_budget_reminders}
              onValueChange={async (v) => {
                const next = { ...notifPrefs, notification_budget_reminders: v };
                setNotifPrefs(next);
                if (user?.id) await updateNotificationPrefs(user.id, next);
              }}
              trackColor={{ false: colors.border, true: (colors.tint ?? '#0D9488') + '80' }}
              thumbColor={notifPrefs.notification_budget_reminders ? (colors.tint ?? '#0D9488') : colors.textSecondary}
            />
          </View>
          <View style={[styles.settingsRow, { borderBottomColor: colors.border }]}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>📧</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('notify_weekly_summary')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>Weekly digest by email</Text>
              </View>
            </View>
            <Switch
              value={notifPrefs.notification_weekly_summary}
              onValueChange={async (v) => {
                const next = { ...notifPrefs, notification_weekly_summary: v };
                setNotifPrefs(next);
                if (user?.id) await updateNotificationPrefs(user.id, next);
              }}
              trackColor={{ false: colors.border, true: (colors.tint ?? '#0D9488') + '80' }}
              thumbColor={notifPrefs.notification_weekly_summary ? (colors.tint ?? '#0D9488') : colors.textSecondary}
            />
          </View>
          <View style={[styles.settingsRow, { borderBottomWidth: 0 }]}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>🎯</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('notify_goal_reminders')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>Reminders for savings goals</Text>
              </View>
            </View>
            <Switch
              value={notifPrefs.notification_goal_reminders}
              onValueChange={async (v) => {
                const next = { ...notifPrefs, notification_goal_reminders: v };
                setNotifPrefs(next);
                if (user?.id) await updateNotificationPrefs(user.id, next);
              }}
              trackColor={{ false: colors.border, true: (colors.tint ?? '#0D9488') + '80' }}
              thumbColor={notifPrefs.notification_goal_reminders ? (colors.tint ?? '#0D9488') : colors.textSecondary}
            />
          </View>
        </View>

        {/* Finances section */}
        <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
          {t('finances_section')}
        </Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>

          {/* Monthly income */}
          <View style={[styles.settingsRow, { borderBottomColor: colors.border }]}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.positiveMuted }]}>
                <Text style={styles.settingsEmoji}>💰</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('monthly_income')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>{t('income_hint')}</Text>
              </View>
            </View>
            <TextInput
              style={[styles.settingsInput, { color: colors.text, borderColor: colors.border }]}
              placeholder="0"
              placeholderTextColor={colors.textSecondary}
              value={income}
              onChangeText={setIncome}
              keyboardType="decimal-pad"
            />
          </View>

          {/* Currency */}
          <Pressable
            style={[styles.settingsRow, { borderBottomColor: colors.border }]}
            onPress={() => { setSearch(''); setCurrencyPickerVisible(true); }}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>💱</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('currency')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>
                  {selectedCurrency?.flag} {selectedCurrency?.name ?? currency}
                </Text>
              </View>
            </View>
            <View style={styles.settingsChevronRow}>
              <Text style={[styles.settingsCurrencyCode, { color: colors.tint }]}>{currency}</Text>
              <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>
            </View>
          </Pressable>

          {/* Language */}
          <Pressable style={[styles.settingsRow, { borderBottomColor: colors.border }]} onPress={() => setLangPickerVisible(true)}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.accentMuted ?? colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>🌍</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('language')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>
                  {selectedLang?.flag} {selectedLang?.localName}
                </Text>
              </View>
            </View>
            <View style={styles.settingsChevronRow}>
              <Text style={[styles.settingsCurrencyCode, { color: colors.tint }]}>
                {lang.toUpperCase()}
              </Text>
              <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>
            </View>
          </Pressable>

          {/* Country */}
          <Pressable
            style={[styles.settingsRow, { borderBottomWidth: 0 }]}
            onPress={() => { setCountrySearch(''); setCountryPickerVisible(true); }}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>📍</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('country')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>
                  {selectedCountry ? `${selectedCountry.flag} ${selectedCountry.name}` : t('country_hint')}
                </Text>
              </View>
            </View>
            <View style={styles.settingsChevronRow}>
              <Text style={[styles.settingsCurrencyCode, { color: colors.tint }]}>
                {selectedCountry?.code ?? '—'}
              </Text>
              <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>
            </View>
          </Pressable>
        </View>

        <Pressable
          style={[styles.saveBtn, { backgroundColor: saving ? colors.border : colors.tint }]}
          onPress={save} disabled={saving}>
          <Text style={styles.saveBtnText}>{saving ? t('saving') : t('save')}</Text>
        </Pressable>

        {/* Tour guide */}
        <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
          {t('tour_help_section')}
        </Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[styles.settingsRow, { borderBottomColor: colors.border }]}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>👋</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('tour_enable_label')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>{t('tour_enable_hint')}</Text>
              </View>
            </View>
            <Switch
              value={tourEnabled}
              onValueChange={setTourEnabled}
              trackColor={{ false: colors.border, true: (colors.tint ?? '#0D9488') + '80' }}
              thumbColor={tourEnabled ? (colors.tint ?? '#0D9488') : colors.textSecondary}
            />
          </View>
          <Pressable
            style={[styles.settingsRow, { borderBottomWidth: 0 }]}
            onPress={() => { router.back(); setTimeout(() => resetTour(), 400); }}
          >
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>▶</Text>
              </View>
              <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('tour_app_tour')}</Text>
            </View>
            <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>
          </Pressable>
        </View>

        {/* Data & Privacy */}
        <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
          {t('settings_section_data')}
        </Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Pressable
            style={[styles.settingsRow, { borderBottomColor: colors.border }]}
            onPress={handleExportData}
            disabled={exporting}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>📤</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('settings_export_data')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>{t('settings_export_data_hint')}</Text>
              </View>
            </View>
            {exporting ? (
              <ActivityIndicator size="small" color={colors.tint} />
            ) : (
              <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>
            )}
          </Pressable>
          <Pressable style={[styles.settingsRow, { borderBottomWidth: 0 }]} onPress={handleFamilyShare}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>👨‍👩‍👧‍👦</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('settings_family_share')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>{t('settings_family_share_hint')}</Text>
              </View>
            </View>
            <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>
          </Pressable>
        </View>

        {/* Achievements */}
        <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
          {t('settings_section_achievements')}
        </Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {achievements && (
            <>
              <View style={[styles.settingsRow, { borderBottomColor: colors.border }]}>
                <View style={styles.settingsRowLeft}>
                  <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('home_streak')}</Text>
                  <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>
                    {achievements.streak} {t('home_streak')}
                  </Text>
                </View>
                <Text style={[styles.settingsCurrencyCode, { color: colors.tint }]}>{achievements.streak} 🔥</Text>
              </View>
              <View style={{ padding: 16, gap: 12, flexDirection: 'row', flexWrap: 'wrap' }}>
                {achievements.badges.map((b) => (
                  <View
                    key={b.nameKey}
                    style={{
                      opacity: b.unlocked ? 1 : 0.4,
                      alignItems: 'center',
                      minWidth: 70,
                    }}>
                    <Text style={{ fontSize: 28 }}>{b.emoji}</Text>
                    <Text style={[styles.settingsHint, { color: colors.textSecondary, marginTop: 4, textAlign: 'center' }]}>
                      {t(b.nameKey)}
                    </Text>
                  </View>
                ))}
              </View>
              {achievements.badges.every((b) => !b.unlocked) && (
                <Text style={[styles.settingsHint, { color: colors.textSecondary, paddingHorizontal: 16, paddingBottom: 16 }]}>
                  {t('achievements_empty')}
                </Text>
              )}
            </>
          )}
          {!achievements && (
            <Text style={[styles.settingsHint, { color: colors.textSecondary, padding: 16 }]}>{t('loading')}</Text>
          )}
        </View>

        {/* Legal */}
        <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
          {t('legal_section')}
        </Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Pressable style={[styles.settingsRow, { borderBottomWidth: 0 }]} onPress={() => router.push('/terms')}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>📄</Text>
              </View>
              <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('terms_and_conditions')}</Text>
            </View>
            <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>
          </Pressable>
        </View>

        {/* Account section */}
        <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
          {t('account_section')}
        </Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Pressable style={[styles.settingsRow, { borderBottomColor: colors.border }]} onPress={() => setShowPasswordModal(true)}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>🔐</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>{t('settings_password_change')}</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>Update your password</Text>
              </View>
            </View>
            <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>
          </Pressable>
          <Pressable style={styles.settingsRow} onPress={() => { router.back(); signOut(); }}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.negativeMuted }]}>
                <Text style={styles.settingsEmoji}>🚪</Text>
              </View>
              <Text style={[styles.settingsLabel, { color: colors.negative }]}>{t('sign_out')}</Text>
            </View>
            <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>
          </Pressable>
        </View>
      </ScrollView>

      <UpgradeModal visible={showUpgrade} onClose={() => setShowUpgrade(false)} />

      {/* ── Password change modal ── */}
      <Modal visible={showPasswordModal} animationType="slide" presentationStyle="pageSheet"
        onRequestClose={() => setShowPasswordModal(false)}>
        <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.pickerHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.pickerTitle, { color: colors.text }]}>{t('settings_password_change')}</Text>
            <Pressable onPress={() => setShowPasswordModal(false)}>
              <Text style={[styles.pickerDone, { color: colors.tint }]}>{t('close')}</Text>
            </Pressable>
          </View>
          <View style={{ padding: 20, gap: 16 }}>
            <TextInput
              style={[styles.searchInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder={t('settings_new_password')}
              placeholderTextColor={colors.textSecondary}
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
              autoCapitalize="none"
            />
            <TextInput
              style={[styles.searchInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder={t('settings_confirm_password')}
              placeholderTextColor={colors.textSecondary}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
              autoCapitalize="none"
            />
            <Pressable
              style={[styles.saveBtn, { backgroundColor: changingPassword ? colors.border : colors.tint }]}
              onPress={handleChangePassword}
              disabled={changingPassword}>
              {changingPassword ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveBtnText}>{t('auth_save_password')}</Text>
              )}
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>

      {/* ── Currency picker modal ── */}
      <Modal visible={currencyPickerVisible} animationType="slide" presentationStyle="pageSheet"
        onRequestClose={() => setCurrencyPickerVisible(false)}>
        <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.pickerHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.pickerTitle, { color: colors.text }]}>{t('currency')}</Text>
            <Pressable onPress={() => setCurrencyPickerVisible(false)}>
              <Text style={[styles.pickerDone, { color: colors.tint }]}>{t('done')}</Text>
            </Pressable>
          </View>
          <View style={{ padding: 16 }}>
            <TextInput
              style={[styles.searchInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder={t('search')} placeholderTextColor={colors.textSecondary}
              value={search} onChangeText={setSearch} autoFocus
            />
          </View>
          <FlatList data={filteredCurrencies} keyExtractor={(i) => i.code} keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const sel = item.code === currency;
              return (
                <Pressable
                  style={[styles.currencyRow, { borderBottomColor: colors.border },
                    sel && { backgroundColor: colors.tint + '12' }]}
                  onPress={() => { setCurrency(item.code); setCurrencyPickerVisible(false); }}>
                  <Text style={styles.currencyFlag}>{item.flag}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.currencyCode, { color: colors.text }]}>{item.code}</Text>
                    <Text style={[styles.currencyName, { color: colors.textSecondary }]}>{item.name}</Text>
                  </View>
                  <Text style={[styles.currencySymbol, { color: colors.textSecondary }]}>{item.symbol}</Text>
                  {sel && <Text style={[styles.currencyCheck, { color: colors.tint }]}>✓</Text>}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>

      {/* ── Language picker modal ── */}
      <Modal visible={langPickerVisible} animationType="slide" presentationStyle="pageSheet"
        onRequestClose={() => setLangPickerVisible(false)}>
        <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.pickerHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.pickerTitle, { color: colors.text }]}>{t('language')}</Text>
            <Pressable onPress={() => setLangPickerVisible(false)}>
              <Text style={[styles.pickerDone, { color: colors.tint }]}>{t('done')}</Text>
            </Pressable>
          </View>
          <FlatList
            data={LANGUAGES}
            keyExtractor={(i) => i.code}
            contentContainerStyle={{ paddingTop: 8 }}
            renderItem={({ item }) => {
              const sel = item.code === lang;
              return (
                <Pressable
                  style={[styles.langRow, { borderBottomColor: colors.border },
                    sel && { backgroundColor: colors.tint + '12' }]}
                  onPress={() => { setLang(item.code as LangCode); setLangPickerVisible(false); }}>
                  <Text style={styles.langFlag}>{item.flag}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.langLocalName, { color: colors.text }]}>{item.localName}</Text>
                    <Text style={[styles.langEnglishName, { color: colors.textSecondary }]}>{item.name}</Text>
                  </View>
                  {sel && (
                    <View style={[styles.langCheck, { backgroundColor: colors.tint }]}>
                      <Text style={styles.langCheckText}>✓</Text>
                    </View>
                  )}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>

      {/* ── Country picker modal ── */}
      <Modal visible={countryPickerVisible} animationType="slide" presentationStyle="pageSheet"
        onRequestClose={() => setCountryPickerVisible(false)}>
        <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.pickerHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.pickerTitle, { color: colors.text }]}>{t('country')}</Text>
            <Pressable onPress={() => setCountryPickerVisible(false)}>
              <Text style={[styles.pickerDone, { color: colors.tint }]}>{t('done')}</Text>
            </Pressable>
          </View>
          <View style={{ padding: 16 }}>
            <TextInput
              style={[styles.searchInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder={t('search')} placeholderTextColor={colors.textSecondary}
              value={countrySearch} onChangeText={setCountrySearch} autoFocus
            />
          </View>
          <FlatList data={filteredCountries} keyExtractor={(i) => i.code} keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const sel = item.code === country;
              return (
                <Pressable
                  style={[styles.currencyRow, { borderBottomColor: colors.border },
                    sel && { backgroundColor: colors.tint + '12' }]}
                  onPress={() => { setCountry(item.code); setCountryPickerVisible(false); }}>
                  <Text style={styles.currencyFlag}>{item.flag}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.currencyCode, { color: colors.text }]}>{item.name}</Text>
                    <Text style={[styles.currencyName, { color: colors.textSecondary }]}>{item.code}</Text>
                  </View>
                  {sel && <Text style={[styles.currencyCheck, { color: colors.tint }]}>✓</Text>}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: 48 },

  profileCard: { padding: 24, marginBottom: 28 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 24, fontWeight: '800' },
  profileName: { fontSize: 18, fontWeight: '700' },
  profileEmail: { fontSize: 13, marginTop: 2 },

  sectionHeader: {
    fontSize: 12, fontWeight: '700', textTransform: 'uppercase',
    letterSpacing: 0.8, paddingHorizontal: 20, marginBottom: 8, marginTop: 4,
  },
  settingsCard: {
    marginHorizontal: 20, borderRadius: 20, borderWidth: 1,
    overflow: 'hidden', marginBottom: 20,
  },
  settingsRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 16, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  settingsRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  settingsIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  settingsEmoji: { fontSize: 18 },
  settingsLabel: { fontSize: 15, fontWeight: '600' },
  settingsHint: { fontSize: 12, marginTop: 2 },
  settingsInput: {
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8,
    fontSize: 15, width: 100, textAlign: 'right',
  },
  settingsChevronRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  settingsCurrencyCode: { fontSize: 14, fontWeight: '700' },
  settingsChevron: { fontSize: 22, fontWeight: '300' },

  themeRow: { flexDirection: 'row', gap: 10, padding: 16, flexWrap: 'wrap' },
  themeChip: {
    flex: 1, minWidth: 90, borderRadius: 14, borderWidth: 1.5,
    paddingVertical: 14, paddingHorizontal: 12, alignItems: 'center', gap: 6,
  },
  themeEmoji: { fontSize: 24 },
  themeLabel: { fontSize: 13, fontWeight: '600' },

  saveBtn: { marginHorizontal: 20, borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginBottom: 28 },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },

  // Shared picker styles
  pickerContainer: { flex: 1 },
  pickerHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1,
  },
  pickerTitle: { fontSize: 18, fontWeight: '700' },
  pickerDone: { fontSize: 16, fontWeight: '600' },
  searchInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16 },

  // Currency rows
  currencyRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20,
    paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, gap: 14,
  },
  currencyFlag: { fontSize: 26 },
  currencyCode: { fontSize: 16, fontWeight: '600' },
  currencyName: { fontSize: 13, marginTop: 2 },
  currencySymbol: { fontSize: 16, fontWeight: '500', minWidth: 32, textAlign: 'right' },
  currencyCheck: { fontSize: 18, fontWeight: '700', marginLeft: 8 },

  // Language rows
  langRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20,
    paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, gap: 16,
  },
  langFlag: { fontSize: 30 },
  langLocalName: { fontSize: 17, fontWeight: '700' },
  langEnglishName: { fontSize: 13, marginTop: 2 },
  langCheck: {
    width: 28, height: 28, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  langCheckText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
