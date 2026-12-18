import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import * as SecureStore from 'expo-secure-store';
import { palettes, type ThemeColors, type ThemeMode } from '../theme/tokens';

type ThemeContextValue = { theme: ThemeMode; colors: ThemeColors; setTheme: (theme: ThemeMode) => Promise<void> };
const themeStorageKey = 'cleaning-plan.theme.v1';
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: PropsWithChildren) {
  const [theme, setThemeState] = useState<ThemeMode>('light');

  useEffect(() => {
    void SecureStore.getItemAsync(themeStorageKey).then((stored) => {
      if (stored === 'light' || stored === 'dark') setThemeState(stored);
    }).catch(() => undefined);
  }, []);

  const setTheme = useCallback(async (nextTheme: ThemeMode) => {
    setThemeState(nextTheme);
    try {
      await SecureStore.setItemAsync(themeStorageKey, nextTheme);
    } catch {
      return;
    }
  }, []);

  const value = useMemo(() => ({ theme, colors: palettes[theme], setTheme }), [setTheme, theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('ThemeProvider is required.');
  return value;
}

export function useThemeStyles<T>(createStyles: (colors: ThemeColors) => T): T {
  const { colors } = useTheme();
  return useMemo(() => createStyles(colors), [colors, createStyles]);
}
