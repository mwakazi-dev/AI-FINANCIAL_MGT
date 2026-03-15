import { SymbolView } from 'expo-symbols';
import { Tabs } from 'expo-router';
import { useColorScheme } from '@/components/useColorScheme';
import { useClientOnlyValue } from '@/components/useClientOnlyValue';
import Colors from '@/constants/Colors';
import { useLanguage } from '@/contexts/LanguageContext';
import { ExternalBlogProvider } from '@/contexts/ExternalBlogContext';

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { t } = useLanguage();

  return (
    <ExternalBlogProvider>
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.tint,
        tabBarInactiveTintColor: colors.tabIconDefault,
        tabBarStyle: { backgroundColor: colors.card },
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerShown: useClientOnlyValue(false, true),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tab_home'),
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'house.fill', android: 'home', web: 'house' }} tintColor={color} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="budget"
        options={{
          title: t('tab_budget'),
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'chart.pie.fill', android: 'pie_chart', web: 'dashboard' }} tintColor={color} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="invest"
        options={{
          title: t('tab_invest'),
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' }} tintColor={color} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="accounts"
        options={{
          title: t('tab_accounts'),
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'creditcard.fill', android: 'account_balance', web: 'account_balance' }} tintColor={color} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="blogs"
        options={{
          title: t('tab_blogs'),
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'book.closed.fill', android: 'menu_book', web: 'menu_book' }} tintColor={color} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="goals"
        options={{
          title: t('tab_goals'),
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'target', android: 'track_changes', web: 'track_changes' }} tintColor={color} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: t('tab_akili'),
          headerShown: false,
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} tintColor={color} size={24} />
          ),
        }}
      />
      <Tabs.Screen name="reports" options={{ href: null }} />
      <Tabs.Screen name="more" options={{ href: null }} />
      <Tabs.Screen name="two" options={{ href: null }} />
    </Tabs>
    </ExternalBlogProvider>
  );
}
