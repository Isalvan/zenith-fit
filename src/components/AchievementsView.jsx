import React, { useEffect, useMemo, useState } from 'react';
import { GitBranch, Layers, Trophy } from 'lucide-react';
import { authSession } from '../data/session';
import { isApiMode } from '../data/source';
import { useWorkouts } from '../context/WorkoutsContext';
import { loadAchievementExtras, subscribeApiAchievementExtras, subscribeSeenLevels } from '../utils/achievementTracker';
import { evaluateAchievements, firstPlanWeek } from '../utils/achievements/engine';
import { FAMILIES } from '../utils/achievements/catalog';
import AchievementCard from './achievements/AchievementCard';
import SkillTree from './achievements/SkillTree';

const TABS = [
  { id: 'logros', label: 'Logros', icon: Layers },
  { id: 'arbol', label: 'Árbol', icon: GitBranch },
];

const SummaryTile = ({ label, value, total }) => (
  <div className="px-5 py-4 bg-surface border border-line rounded-2xl">
    <span className="block text-xs font-semibold text-ink-3 mb-1">{label}</span>
    <span className="text-2xl font-display font-semibold text-accent">
      {value} <span className="text-xs font-sans text-ink-3">/ {total}</span>
    </span>
  </div>
);

// Sala de trofeos: todo se recalcula desde el historial, nada se guarda salvo lo ya visto
const AchievementsView = () => {
  const { workouts, loading: workoutsLoading, error: workoutsError } = useWorkouts();
  const [extras, setExtras] = useState(null);
  const [seenState, setSeenState] = useState({ seen: {}, initialized: false });
  const [tab, setTab] = useState('logros');
  const [now, setNow] = useState(() => new Date());
  const uid = authSession.currentUser?.uid;
  const apiMode = isApiMode();
  const from = useMemo(() => apiMode ? firstPlanWeek(workouts) : null, [apiMode, workouts]);
  const waitingForHistory = apiMode && workoutsLoading;

  useEffect(() => {
    if (!uid || waitingForHistory) return undefined;
    if (apiMode) {
      return subscribeApiAchievementExtras(uid, from, (data) => {
        setExtras(data);
        setNow(new Date());
      });
    }
    let active = true;
    loadAchievementExtras(uid).then((data) => { if (active) setExtras(data); });
    return () => { active = false; };
  }, [uid, apiMode, from, waitingForHistory]);

  // Solo se lee lo ya visto (para marcar «Nuevo»); lo marca como visto la celebración al guardar un entreno.
  useEffect(() => {
    if (!uid) return undefined;
    return subscribeSeenLevels(uid, setSeenState);
  }, [uid]);

  const result = useMemo(
    () => (extras ? evaluateAchievements({ workouts, ...extras, now }) : null),
    [workouts, extras, now],
  );

  if (workoutsError) {
    return <p className="px-4 py-20 text-center text-sm text-ink-2">No se pudieron cargar tus entrenos para calcular los logros.</p>;
  }

  if (workoutsLoading || !result) {
    return (
      <div className="flex justify-center items-center py-20">
        <div className="w-6 h-6 border-2 border-accent/20 border-t-accent rounded-full animate-spin" />
      </div>
    );
  }

  const isNew = (r) => seenState.initialized && r.level > (Number(seenState.seen[r.id]) || 0);

  return (
    <div className="pb-8 px-4 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 pt-5 md:pt-10">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-accent/10 rounded-xl flex items-center justify-center text-accent shrink-0">
            <Trophy size={24} />
          </div>
          <div>
            <h1 className="text-2xl md:text-4xl font-display font-bold tracking-tight text-white">Logros</h1>
            <p className="text-sm text-ink-2 mt-1">Tu sala de trofeos, calculada siempre desde tu historial.</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <SummaryTile label="Conseguidos" value={result.summary.unlocked} total={result.summary.total} />
          <SummaryTile label="Niveles" value={result.summary.levels} total={result.summary.maxLevels} />
          <SummaryTile label="Árbol" value={result.tree.unlockedCount} total={result.tree.total} />
        </div>
      </div>

      <div role="tablist" aria-label="Secciones de logros" className="inline-flex gap-1 p-1 mb-6 bg-surface border border-line rounded-xl">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === id ? 'bg-accent/10 text-accent' : 'text-ink-2 hover:text-white'}`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'logros' ? (
        <div className="space-y-10">
          {FAMILIES.map((family) => {
            const items = result.list.filter((r) => r.family === family.id);
            if (items.length === 0) return null;
            return (
              <section key={family.id} aria-labelledby={`familia-${family.id}`}>
                <div className="flex items-baseline justify-between gap-3 mb-4">
                  <h2 id={`familia-${family.id}`} className="text-lg md:text-xl font-display font-semibold text-white">{family.name}</h2>
                  <span className="text-xs text-ink-3">{items.filter((r) => r.level > 0).length} / {items.length}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {items.map((r) => <AchievementCard key={r.id} result={r} isNew={isNew(r)} />)}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <SkillTree tree={result.tree} />
      )}
    </div>
  );
};

export default AchievementsView;
