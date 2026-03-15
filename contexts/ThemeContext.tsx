/**
 * Theme context: light, dark, or follow system.
 * Persisted via AsyncStorage.
 */
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useColorScheme as useSystemColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@valmo/theme';

export type ThemePreference = 'light' | 'dark' | 'system';

type ThemeContextType = {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => Promise<void>;
  colorScheme: 'light' | 'dark';
};

export const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useSystemColorScheme();
  const [theme, setThemeState] = useState<ThemePreference>('system');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((saved) => {
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        setThemeState(saved);
      }
      setLoaded(true);
    });
  }, []);

  const setTheme = useCallback(async (value: ThemePreference) => {
    setThemeState(value);
    await AsyncStorage.setItem(STORAGE_KEY, value);
  }, []);

  const colorScheme: 'light' | 'dark' =
    theme === 'system'
      ? (systemScheme === 'dark' ? 'dark' : 'light')
      : theme;

  return (
    <ThemeContext.Provider value={{ theme, setTheme, colorScheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
