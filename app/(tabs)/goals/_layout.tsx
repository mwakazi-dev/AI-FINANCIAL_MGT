import { Stack } from 'expo-router';
import { useLanguage } from '@/contexts/LanguageContext';

export default function GoalsLayout() {
  const { t } = useLanguage();
  return (
    <Stack screenOptions={{ headerBackTitle: t('back') }}>
      <Stack.Screen name="index" options={{ title: t('goals_title'), headerTitle: t('goals_title') }} />
    </Stack>
  );
}
