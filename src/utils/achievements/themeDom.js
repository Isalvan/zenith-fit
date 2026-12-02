import { DEFAULT_THEME } from './rewards';

// Tema guardado en el dispositivo para pintarlo antes de que llegue la cuenta (applyStoredTheme en main.jsx).
const THEME_KEY = 'zenith.theme';

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme && theme !== DEFAULT_THEME) root.dataset.theme = theme;
  else delete root.dataset.theme;
  try {
    if (theme && theme !== DEFAULT_THEME) localStorage.setItem(THEME_KEY, theme);
    else localStorage.removeItem(THEME_KEY);
  } catch { /* Sin almacenamiento */ }
}

export function applyStoredTheme() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored) document.documentElement.dataset.theme = stored;
  } catch { /* Sin almacenamiento */ }
}
