import React from 'react';
import { Check, Crown, Lock, X } from 'lucide-react';
import { TREE_BRANCHES } from '../../utils/achievements/catalog';
import AchievementIcon from './AchievementIcon';

const BRANCH_COLORS = {
  titan: { text: 'text-accent', border: 'border-accent/45', bg: 'bg-accent/10', line: 'bg-accent/50' },
  centinela: { text: 'text-[#EAB308]', border: 'border-[#EAB308]/45', bg: 'bg-[#EAB308]/10', line: 'bg-[#EAB308]/50' },
  motor: { text: 'text-[#22C55E]', border: 'border-[#22C55E]/45', bg: 'bg-[#22C55E]/10', line: 'bg-[#22C55E]/50' },
  apex: { text: 'text-[#F59E0B]', border: 'border-[#F59E0B]/50', bg: 'bg-[#F59E0B]/10', line: 'bg-[#F59E0B]/50' },
};

// Nodo del árbol: requisitos cumplidos o pendientes y recompensa solo como texto
const TreeNode = ({ node, colors, linked = false }) => (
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
    </div>
  </li>
);

const SkillTree = ({ tree }) => {
  const apex = tree.nodes.find((n) => n.branch === 'apex');
  return (
    <section aria-label="Árbol de habilidades" className="space-y-6">
      <p className="text-xs text-ink-3">
        Los nodos se desbloquean al alcanzar niveles en los logros. Las recompensas son, por ahora, solo informativas.
      </p>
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
                {nodes.map((node, index) => <TreeNode key={node.id} node={node} colors={colors} linked={index > 0} />)}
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
          <ol><TreeNode node={apex} colors={BRANCH_COLORS.apex} /></ol>
        </div>
      )}
    </section>
  );
};

export default SkillTree;
