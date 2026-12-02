import { describe, expect, it } from 'vitest';
import { THEMES, TREE_NODES } from '../catalog';
import { DEFAULT_THEME, resolveTheme, resolveTitle, themeNode, unlockedRewards } from '../rewards';

const tree = (ids) => ({ nodes: TREE_NODES.map((n) => ({ id: n.id, unlocked: ids.includes(n.id) })) });

describe('recompensas del árbol', () => {
  it('cada tema salvo el de siempre lo da un nodo y cada mejora existe una vez', () => {
    THEMES.filter((t) => t.id !== DEFAULT_THEME).forEach((t) => expect(themeNode(t.id)).not.toBeNull());
    const perks = TREE_NODES.map((n) => n.reward.perk).filter(Boolean);
    expect(new Set(perks).size).toBe(perks.length);
    expect(perks.sort()).toEqual(['cardio_crown', 'cardio_heart', 'gold_particles', 'metal_badge', 'nav_flame']);
  });

  it('sin nodos solo está el tema de siempre', () => {
    const rewards = unlockedRewards(tree([]));
    expect([...rewards.themes]).toEqual([DEFAULT_THEME]);
    expect(rewards.perks.size).toBe(0);
    expect(rewards.titles).toEqual([]);
  });

  it('desbloquea temas, mejoras y títulos de los nodos conseguidos', () => {
    const rewards = unlockedRewards(tree(['T1', 'G1', 'APEX']));
    expect(rewards.themes.has('obsidiana')).toBe(true);
    expect(rewards.themes.has('void_gold')).toBe(true);
    expect(rewards.themes.has('forja')).toBe(false);
    expect([...rewards.perks].sort()).toEqual(['gold_particles', 'nav_flame']);
    expect(rewards.titles.map((t) => t.title)).toEqual(['Iniciado del Hierro', 'Guardián de la Racha', 'Zenith Prime']);
  });

  it('solo aplica el tema y el título elegidos si están desbloqueados', () => {
    const rewards = unlockedRewards(tree(['T1']));
    expect(resolveTheme('obsidiana', rewards)).toBe('obsidiana');
    expect(resolveTheme('forja', rewards)).toBe(DEFAULT_THEME);
    expect(resolveTheme('no-existe', rewards)).toBe(DEFAULT_THEME);
    expect(resolveTheme(null, rewards)).toBe(DEFAULT_THEME);
    // Antes de evaluar el árbol se confía en lo guardado para no parpadear
    expect(resolveTheme('forja', null)).toBe('forja');
    expect(resolveTitle('Iniciado del Hierro', rewards)).toBe('Iniciado del Hierro');
    expect(resolveTitle('Zenith Prime', rewards)).toBeNull();
    expect(resolveTitle('Iniciado del Hierro', null)).toBeNull();
  });
});
