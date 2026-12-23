'use client';

import * as React from 'react';
import { getDictionary, type SupportedLocale, type TranslationDictionary } from '@slotsync/shared';

type Theme = 'light' | 'dark';

interface AppContextValue {
  theme: Theme;
  toggleTheme: () => void;
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
  t: TranslationDictionary;
}

const AppContext = React.createContext<AppContextValue | null>(null);

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = React.useState<Theme>('light');
  const [locale, setLocaleState] = React.useState<SupportedLocale>('en');

  React.useEffect(() => {
    const savedTheme = window.localStorage.getItem('slotsync-theme') as Theme | null;
    const preferred: Theme =
      savedTheme === 'dark' || savedTheme === 'light'
        ? savedTheme
        : window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    setTheme(preferred);
    document.documentElement.classList.toggle('dark', preferred === 'dark');

    const savedLocale = window.localStorage.getItem('slotsync-locale') as SupportedLocale | null;
    if (savedLocale === 'en' || savedLocale === 'te' || savedLocale === 'hi') {
      setLocaleState(savedLocale);
    }
  }, []);

  const toggleTheme = React.useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === 'light' ? 'dark' : 'light';
      document.documentElement.classList.toggle('dark', next === 'dark');
      window.localStorage.setItem('slotsync-theme', next);
      return next;
    });
  }, []);

  const setLocale = React.useCallback((next: SupportedLocale) => {
    setLocaleState(next);
    window.localStorage.setItem('slotsync-locale', next);
  }, []);

  const value = React.useMemo<AppContextValue>(
    () => ({
      theme,
      toggleTheme,
      locale,
      setLocale,
      t: getDictionary(locale),
    }),
    [theme, toggleTheme, locale, setLocale],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext(): AppContextValue {
  const ctx = React.useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProviders');
  }
  return ctx;
}

