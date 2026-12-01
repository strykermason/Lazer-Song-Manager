import { useEffect, useState } from 'react';

const THEMES = [
  { id: 'pink', label: 'osu! Pink' },
  { id: 'midnight', label: 'Midnight' },
  { id: 'emerald', label: 'Emerald' },
  { id: 'sunset', label: 'Sunset' },
] as const;

type ThemeId = (typeof THEMES)[number]['id'];

const THEME_KEY = 'lsm_theme_v1';

/**
 * Kept out of App on purpose: the palette is applied to <html> via a data
 * attribute, so changing it must not re-render the thousand-row song list.
 */
export default function ThemePicker() {
  const [theme, setTheme] = useState<ThemeId>(() => {
    try {
      const stored = window.localStorage.getItem(THEME_KEY);
      return THEMES.some((option) => option.id === stored) ? (stored as ThemeId) : 'pink';
    } catch {
      return 'pink';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage may be unavailable; the theme still applies for this session.
    }
  }, [theme]);

  return (
    <select
      aria-label="App theme"
      title="Change app theme"
      value={theme}
      onChange={(e) => setTheme(e.target.value as ThemeId)}
      className="inline-flex items-center px-2 py-1 rounded-md text-xs font-semibold bg-[var(--surface-2)] hover:bg-[var(--surface-3)] border border-[var(--accent)]/35 text-[var(--accent-soft)] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
    >
      {THEMES.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
