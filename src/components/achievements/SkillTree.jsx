import React from 'react';
import { Check, Crown, Lock, Palette, Sparkles, X } from 'lucide-react';
import { THEMES, TREE_BRANCHES } from '../../utils/achievements/catalog';
import { themeNode } from '../../utils/achievements/rewards';
import { useRewards } from '../../context/RewardsContext';
import { useToast } from '../ui/Toast';
import AchievementIcon from './AchievementIcon';

const BRANCH_COLORS = {
  titan: { text: 'text-accent', border: 'border-accent/45', bg: 'bg-accent/10', line: 'bg-accent/50' },
  centinela: { text: 'text-[#EAB308]', border: 'border-[#EAB308]/45', bg: 'bg-[#EAB308]/10', line: 'bg-[#EAB308]/50' },
  motor: { text: 'text-[#22C55E]', border: 'border-[#22C55E]/45', bg: 'bg-[#22C55E]/10', line: 'bg-[#22C55E]/50' },
  apex: { text: 'text-[#F59E0B]', border: 'border-[#F59E0B]/50', bg: 'bg-[#F59E0B]/10', line: 'bg-[#F59E0B]/50' },
};

const RewardButton = ({ active, disabled, onClick, children, activeLabel }) => (
  <button
    type="button"
    disabled={disabled || active}
    onClick={onClick}
    className={`mt-2 mr-2 inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition-colors ${active
      ? 'bg-accent/15 text-accent cursor-default'
      : 'bg-surface-2 text-white hover:bg-surface-3 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'}`}
  >
    {active ? <><Check size={13} /> {activeLabel}</> : children}
  </button>
);

// Nodo del árbol: requisitos cumplidos o pendientes y recompensas, que se pueden usar al desbloquearlo
const TreeNode = ({ node, colors, linked = false, rewards, onTheme, onTitle }) => {
  const themeName = node.reward.theme ? THEMES.find((t) => t.id === node.reward.theme)?.name : null;
  return (
    <li
      className={`relative rounded-2xl border p-4 ${node.unlocked ? `${colors.border} ${colors.bg}` : 'border-line bg-surface'}`}
      aria-label={`${node.name}: ${node.unlocked ? 'desbloqueado' : 'bloqueado'}`}
      data-unlocked={node.unlocked}
    >
      {linked && <span aria-hidden="true" className={`absolute left-1/2 -top-3 w-0.5 h-3 ${node.unlocked ? colors.line : 'bg-line'}`} />}
      <div className="flex items-center justify-between gap-2">
        <h4 className={`font-display font-semibold ${node.unlocked ? 'text-white' : 'text-ink-2'}`}>{node.name}</h4>
        {node.unlocked
          ? <span className={`flex items-center gap-1 text-[0.6875rem] font-semibold ${colors.text}`}><Check size={14} /> Desbloqueado</span>
          : <span className="flex items-center gap-1 text-[0.6875rem] font-semibold text-ink-3"><Lock size={13} /> Bloqueado</span>}
      </div>
      <ul className="mt-3 space-y-1.5">
        {node.requirements.map((req) => (
          <li key={req.text} className={`flex items-start gap-1.5 text-xs ${req.met ? 'text-ink-2' : 'text-ink-3'}`}>
            {req.met ? <Check size={13} className={`mt-0.5 shrink-0 ${colors.text}`} /> : <X size={13} className="mt-0.5 shrink-0" />}
            <span>{req.text}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 pt-3 border-t border-line text-xs text-ink-2">
        <p>Título <span className="text-white font-medium">«{node.reward.title}»</span></p>
        {node.reward.perks.map((perk) => <p key={perk} className="text-ink-3 mt-0.5">{perk}</p>)}
        {node.unlocked && (
          <div>
            <RewardButton active={rewards.title === node.reward.title} activeLabel="Título en uso" onClick={() => onTitle(node.reward.title)}>
              Usar título
            </RewardButton>
            {themeName && (
              <RewardButton active={rewards.theme === node.reward.theme} activeLabel="Tema en uso" onClick={() => onTheme(node.reward.theme)}>
                <Palette size={13} /> Usar tema
              </RewardButton>
            )}
            {node.reward.perk && (
              <span className={`mt-2 inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold ${colors.bg} ${colors.text}`}>
                <Sparkles size={13} /> Mejora activa
              </span>
            )}
          </div>
        )}
      </div>
    </li>
  );
};

// Selector de tema: los bloqueados dicen qué nodo los da
const ThemePicker = ({ rewards, onTheme }) => (
  <div className="rounded-2xl border border-line bg-surface p-4">
    <div className="flex items-center gap-2 mb-3">
      <Palette size={16} className="text-accent" />
      <h3 className="font-display font-semibold text-white">Tema de la app</h3>
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
      {THEMES.map((theme) => {
        const unlocked = !rewards.rewards || rewards.rewards.themes.has(theme.id);
        const active = rewards.theme === theme.id;
        const node = themeNode(theme.id);
        return (
          <button
            key={theme.id}
            type="button"
            disabled={!unlocked || active}
            onClick={() => onTheme(theme.id)}
            aria-pressed={active}
            title={unlocked ? theme.name : `Se desbloquea con «${node?.name}»`}
            className={`text-left rounded-xl border p-2.5 transition-colors ${active ? 'border-accent bg-accent/10' : 'border-line bg-surface-2'} ${unlocked && !active ? 'hover:border-ink-3 cursor-pointer' : ''} ${!unlocked ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            <span className="flex gap-1 mb-2" aria-hidden="true">
              <span className="w-5 h-5 rounded-full border border-white/15" style={{ backgroundColor: theme.swatch[0] }} />
              <span className="w-5 h-5 rounded-full" style={{ backgroundColor: theme.swatch[1] }} />
            </span>
            <span className="block text-xs font-semibold text-white leading-tight">{theme.name}</span>
            <span className="block text-[0.6875rem] text-ink-3 mt-0.5">
              {active ? 'En uso' : unlocked ? 'Disponible' : <span className="inline-flex items-center gap-1"><Lock size={11} /> {node?.name}</span>}
            </span>
          </button>
        );
      })}
    </div>
  </div>
);

const SkillTree = ({ tree }) => {
  const apex = tree.nodes.find((n) => n.branch === 'apex');
  const rewards = useRewards();
  const toast = useToast();
  const save = (action, message) => action().then(() => toast(message, 'success')).catch(() => toast('No se pudo guardar. Inténtalo de nuevo.', 'error'));
  const onTheme = (theme) => save(() => rewards.setTheme(theme), 'Tema aplicado');
  const onTitle = (title) => save(() => rewards.setTitle(title), title ? `Ahora eres «${title}»` : 'Título quitado');
  const nodeProps = { rewards, onTheme, onTitle };
  return (
    <section aria-label="Árbol de habilidades" className="space-y-6">
      <p className="text-xs text-ink-3">
        Los nodos se desbloquean al alcanzar niveles en los logros. Cada uno da un título y algunos, un tema o una mejora visual.
      </p>
      <ThemePicker rewards={rewards} onTheme={onTheme} />
      {rewards.title && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
          <span className="text-ink-2">Título en uso: <span className="text-white font-semibold">«{rewards.title}»</span></span>
          <button type="button" onClick={() => onTitle(null)} className="text-xs font-semibold text-ink-3 hover:text-white cursor-pointer">Quitar</button>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {TREE_BRANCHES.map((branch) => {
          const colors = BRANCH_COLORS[branch.id];
          const nodes = tree.nodes.filter((n) => n.branch === branch.id);
          return (
            <div key={branch.id}>
              <div className="flex items-center gap-3 mb-4">
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${colors.border} ${colors.bg} ${colors.text}`}>
                  <AchievementIcon name={branch.icon} size={18} />
                </div>
                <div>
                  <h3 className="font-display font-semibold text-white">{branch.name}</h3>
                  <p className="text-xs text-ink-3">{branch.focus}</p>
                </div>
              </div>
              <ol className="space-y-3">
                {nodes.map((node, index) => <TreeNode key={node.id} node={node} colors={colors} linked={index > 0} {...nodeProps} />)}
              </ol>
            </div>
          );
        })}
      </div>
      {apex && (
        <div className="max-w-xl mx-auto">
          <div className="flex items-center justify-center gap-2 mb-3 text-[#F59E0B]">
            <Crown size={18} />
            <h3 className="font-display font-semibold">Cúspide · Trono Zenith</h3>
          </div>
          <ol><TreeNode node={apex} colors={BRANCH_COLORS.apex} {...nodeProps} /></ol>
        </div>
      )}
    </section>
  );
};

export default SkillTree;
