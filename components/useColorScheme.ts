import { useContext } from 'react';
import { useColorScheme as useColorSchemeCore } from 'react-native';
import { ThemeContext } from '@/contexts/ThemeContext';

/** Returns the effective color scheme (light/dark). Respects user theme preference when ThemeProvider is present. */
export const useColorScheme = (): 'light' | 'dark' => {
  const themeCtx = useContext(ThemeContext);
  if (themeCtx) return themeCtx.colorScheme;
  const coreScheme = useColorSchemeCore();
  if (!coreScheme || coreScheme === 'unspecified') return 'light';
  return coreScheme;
};
