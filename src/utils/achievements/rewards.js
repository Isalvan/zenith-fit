// Recompensas del árbol de habilidades: qué temas, títulos y mejoras visuales están desbloqueados.
import { THEMES, TREE_NODES } from './catalog';

export const DEFAULT_THEME = 'zenith';
const THEME_IDS = new Set(THEMES.map((t) => t.id));

/** A partir del árbol evaluado (evaluateAchievements().tree). */
export function unlockedRewards(tree) {
  const unlocked = new Set((tree?.nodes || []).filter((n) => n.unlocked).map((n) => n.id));
  const themes = new Set([DEFAULT_THEME]);
  const perks = new Set();
  const titles = [];
  TREE_NODES.forEach((node) => {
    if (!unlocked.has(node.id)) return;
    if (node.reward.theme) themes.add(node.reward.theme);
    if (node.reward.perk) perks.add(node.reward.perk);
    titles.push({ nodeId: node.id, title: node.reward.title });
  });
  return { unlocked, themes, perks, titles };
}

/** El tema elegido solo se aplica si existe y está desbloqueado; si aún no se sabe, se confía en lo guardado. */
export function resolveTheme(choice, rewards) {
  if (!choice || !THEME_IDS.has(choice)) return DEFAULT_THEME;
  if (!rewards) return choice;
  return rewards.themes.has(choice) ? choice : DEFAULT_THEME;
}

/** Igual para el título: solo uno de un nodo desbloqueado. */
export function resolveTitle(choice, rewards) {
  if (!choice || typeof choice !== 'string') return null;
  if (!rewards) return null;
  return rewards.titles.some((t) => t.title === choice) ? choice : null;
}

/** Nodo que da un tema (para decir qué falta). */
export const themeNode = (themeId) => TREE_NODES.find((n) => n.reward.theme === themeId) || null;
