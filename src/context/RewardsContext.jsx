import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onSessionChange } from '../data/session';
import { isApiMode } from '../data/source';
import { mergeSettings, subscribeSettings } from '../data/repos/settings';
import { useWorkouts } from './WorkoutsContext';
import { loadAchievementExtras, subscribeApiAchievementExtras } from '../utils/achievementTracker';
import { evaluateAchievements, firstPlanWeek } from '../utils/achievements/engine';
import { DEFAULT_THEME, resolveTheme, resolveTitle, unlockedRewards } from '../utils/achievements/rewards';
import { applyTheme } from '../utils/achievements/themeDom';

// Los pesajes, justificantes y el plan cambian poco: se releen como mucho una vez por minuto.
const EXTRAS_TTL = 60_000;

const EMPTY = {
  ready: false, rewards: null, theme: DEFAULT_THEME, title: null, hasPerk: () => false,
  setTheme: async () => {}, setTitle: async () => {},
};
const RewardsContext = createContext(EMPTY);

/** Recompensas del árbol: tema y título elegidos (en los ajustes de la cuenta) y mejoras desbloqueadas. */
export const RewardsProvider = ({ children }) => {
  const { workouts, loading } = useWorkouts();
  const [uid, setUid] = useState(null);
  const [extras, setExtras] = useState(null);
  const [choice, setChoice] = useState({ theme: null, title: null, loaded: false });
  const lastExtras = useRef(0);
  const apiMode = isApiMode();
  const from = useMemo(() => apiMode ? firstPlanWeek(workouts) : null, [apiMode, workouts]);

  const lastUid = useRef(null);

  useEffect(() => onSessionChange((user) => {
    const next = user?.uid ?? null;
    // Al cerrar sesión se vuelve al tema de siempre (el primer aviso sin usuario no es un cierre).
    if (!next && lastUid.current) applyTheme(DEFAULT_THEME);
    lastUid.current = next;
    setUid(next);
    setExtras(null);
    setChoice({ theme: null, title: null, loaded: false });
    lastExtras.current = 0;
  }), []);

  useEffect(() => {
    if (!uid) return undefined;
    return subscribeSettings(uid, (data) => setChoice({
      theme: typeof data?.theme === 'string' ? data.theme : null,
      title: typeof data?.title === 'string' ? data.title : null,
      loaded: true,
    }), () => setChoice((c) => ({ ...c, loaded: true })));
  }, [uid]);

  useEffect(() => {
    if (!apiMode || !uid || loading) return undefined;
    return subscribeApiAchievementExtras(uid, from, setExtras);
  }, [apiMode, uid, loading, from]);

  // En Firestore los demás datos se refrescan con calma.
  useEffect(() => {
    if (apiMode || !uid || loading) return undefined;
    if (Date.now() - lastExtras.current < EXTRAS_TTL && extras) return undefined;
    let active = true;
    lastExtras.current = Date.now();
    loadAchievementExtras(uid).then((data) => { if (active) setExtras(data); }).catch(() => {});
    return () => { active = false; };
  }, [apiMode, uid, loading, workouts, extras]);

  const rewards = useMemo(() => {
    if (!uid || loading || !extras) return null;
    try {
      return unlockedRewards(evaluateAchievements({ workouts, ...extras, now: new Date() }).tree);
    } catch (err) {
      console.warn('Recompensas: no se pudo evaluar el árbol', err);
      return null;
    }
  }, [uid, loading, extras, workouts]);

  const theme = resolveTheme(choice.theme, rewards);
  const title = resolveTitle(choice.title, rewards);

  useEffect(() => {
    if (!uid || !choice.loaded) return;
    applyTheme(theme);
  }, [uid, choice.loaded, theme]);

  const setTheme = useCallback(async (next) => {
    if (!uid) return;
    const value = next && next !== DEFAULT_THEME ? next : null;
    setChoice((c) => ({ ...c, theme: value }));
    applyTheme(value || DEFAULT_THEME);
    await mergeSettings(uid, { theme: value });
  }, [uid]);

  const setTitle = useCallback(async (next) => {
    if (!uid) return;
    setChoice((c) => ({ ...c, title: next || null }));
    await mergeSettings(uid, { title: next || null });
  }, [uid]);

  const value = useMemo(() => ({
    ready: !!rewards, rewards, theme, title,
    hasPerk: (perk) => !!rewards?.perks.has(perk),
    setTheme, setTitle,
  }), [rewards, theme, title, setTheme, setTitle]);

  return <RewardsContext.Provider value={value}>{children}</RewardsContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components -- hook colocated with its provider
export const useRewards = () => useContext(RewardsContext);
