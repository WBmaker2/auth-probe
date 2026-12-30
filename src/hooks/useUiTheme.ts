import { useCallback, useEffect, useState } from 'react';
import type { UiThemeMode } from '../types/authProbe';

const THEME_STORAGE_KEY = 'authprobe_ui_theme';

function loadSavedTheme(): UiThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'dark' || raw === 'high-contrast' || raw === 'light') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'light';
}

export function useUiTheme() {
  const [theme, setThemeState] = useState<UiThemeMode>(loadSavedTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const cycleTheme = useCallback(() => {
    setThemeState((prev) =>
      prev === 'light' ? 'high-contrast' : prev === 'high-contrast' ? 'dark' : 'light'
    );
  }, []);

  return {
    theme,
    setTheme: setThemeState,
    cycleTheme,
  };
}
