import React, { useRef, useState } from 'react';
import { Info, Trash2, Plus, Trophy, Clock, RefreshCw, Layers, MoreHorizontal, ChevronDown, Check, CornerDownRight, ArrowUpDown, Flame, Crown, Sparkles, Calculator } from 'lucide-react';
import { getEligiblePREntries, getValOrFallback, normalizeSet } from '../../utils/setMetrics';
import {
  applySuggestion,
  buildSetsFromLast,
  compareWithLast,
  getBestEffectiveSet,
  getNextFocus,
  getPRInfo,
  hasEnteredValues,
  suggestNextLoad
} from '../../utils/exerciseAssist';
import { useConfirm } from '../ui/ConfirmDialog';
import { PRCelebration } from './PRCelebration';
import { PlateCalculator } from './PlateCalculator';
import { createEmptyDrop } from '../../utils/dropSet';
import { toSentenceCase } from '../../utils/formatText';
import { hasVal, getExerciseSummary } from './exerciseSummary';

const isDropsetSet = (set) => set.setKind === 'dropset' || (Array.isArray(set.drops) && set.drops.length > 0);

const getBestEntry = (workouts) => {
  let best = { weight: 0, reps: 0, label: 'Principal' };
  workouts.forEach((w) => {
    (w.sets || []).forEach((s) => {
      getEligiblePREntries(s).forEach((entry) => {
        if (entry.weight > best.weight || (entry.weight === best.weight && entry.reps > best.reps)) {
          best = { weight: entry.weight, reps: entry.reps, label: entry.label };
        }
      });
    });
  });
  return best;
};

export const BestSetReference = ({ historyData }) => {
  const [viewMode, setViewMode] = useState('historical');

  if (!historyData || !historyData.allWorkouts || historyData.allWorkouts.length === 0) {
    return <span className="text-sm text-ink-3">Sin registros previos</span>;
  }

  const isHistorical = viewMode === 'historical';
  const current = isHistorical
    ? getBestEntry(historyData.allWorkouts)
    : getBestEntry([historyData.allWorkouts[0]]);
  const hasValue = current.weight > 0;

  const toggleMode = (e) => {
    e.stopPropagation();
    setViewMode((prev) => (prev === 'historical' ? 'last_workout' : 'historical'));
  };

  return (
    <button
      type="button"
      onClick={toggleMode}
      className="inline-flex min-h-11 min-w-11 items-center gap-1.5 text-sm text-ink-2 cursor-pointer select-none"
      title="Cambiar entre récord y último entreno"
    >
      {isHistorical ? <Trophy size={14} className="text-amber-400 shrink-0" /> : <Clock size={14} className="text-accent shrink-0" />}
      <span>{isHistorical ? 'Récord' : 'Último'}</span>
      <span className="num font-semibold text-white">
        {hasValue ? `${current.weight} × ${current.reps}${current.label !== 'Principal' ? ` (${current.label})` : ''}` : 'sin datos'}
      </span>
    </button>
  );
};

const RPETooltip = ({ effortScale = 'RPE' }) => {
  const isRIR = effortScale === 'RIR';
  const rpeItems = [
    { val: '10', title: 'Al límite', color: 'text-red-400', desc: 'Fallo total (0 RIR)' },
    { val: '8-9', title: 'Muy duro', color: 'text-orange-400', desc: '1-2 reps en reserva' },
    { val: '5-7', title: 'Moderado', color: 'text-accent', desc: '3-5 reps en reserva' },
    { val: '1-4', title: 'Suave', color: 'text-ink-2', desc: 'Calentamiento' }
  ];
  const rirItems = [
    { val: '0', title: 'Al límite', color: 'text-red-400', desc: 'Fallo total (RPE 10)' },
    { val: '1-2', title: 'Muy duro', color: 'text-orange-400', desc: 'RPE 8-9' },
    { val: '3-5', title: 'Moderado', color: 'text-accent', desc: 'RPE 5-7' },
    { val: '6+', title: 'Suave', color: 'text-ink-2', desc: 'Calentamiento' }
  ];
  const items = isRIR ? rirItems : rpeItems;

  return (
    <div className="w-64 bg-surface-3 border border-line p-3 rounded-xl shadow-xl text-left">
      <p className="text-sm font-semibold mb-2">
        {isRIR ? '¿Cuántas reps te quedaban?' : '¿Cuánto te ha costado?'}
      </p>
      <div className="space-y-1">
        {items.map((item) => (
          <div key={item.val} className="flex items-center gap-3 text-sm">
            <span className={`num font-semibold w-8 ${item.color}`}>{item.val}</span>
            <span className="flex-1">{item.title}</span>
            <span className="text-xs text-ink-3">{item.desc}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const SET_TYPES = {
  W: { short: 'C', label: 'Calentamiento', color: 'text-amber-400' },
  R: { label: 'Efectiva', color: 'text-accent' },
  F: { label: 'Al fallo', color: 'text-red-400' }
};

const fieldClass =
  'w-full h-11 rounded-xl bg-surface-2 border border-transparent text-center text-base font-semibold num text-white placeholder:text-ink-3 placeholder:font-normal focus:outline-none focus:border-accent transition-colors select-text';

const NumberField = ({ id, value, placeholder, decimal, onChange, onKeyDown, onBlur, small }) => (
  <input
    id={id}
    type="number"
    inputMode={decimal ? 'decimal' : 'numeric'}
    enterKeyHint="next"
    step="any"
    placeholder={placeholder}
    value={value ?? ''}
    onChange={onChange}
    onKeyDown={onKeyDown}
    onBlur={onBlur}
    className={`${fieldClass} ${small ? 'h-10' : ''}`}
  />
);

/* Mantener pulsado para entrar en el modo reordenar */
const useLongPress = (callback, ms = 450) => {
  const timer = useRef(null);
  const fired = useRef(false);

  const clear = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };

  return {
    fired,
    handlers: {
      onPointerDown: () => {
        fired.current = false;
        if (!callback) return;
        clear();
        timer.current = window.setTimeout(() => {
          fired.current = true;
          callback();
        }, ms);
      },
      onPointerUp: clear,
      onPointerLeave: clear,
      onPointerCancel: clear,
      onPointerMove: (e) => {
        if (Math.abs(e.movementX) + Math.abs(e.movementY) > 6) clear();
      },
      onContextMenu: (e) => callback && e.preventDefault()
    }
  };
};

export const ExerciseCard = ({
  exercise,
  isExpanded = true,
  onToggle,
  onAddSet,
  onUpdateSet,
  onRemoveSet,
  onAddDrop,
  onUpdateDrop,
  onRemoveDrop,
  onRemoveExercise,
  onRequestReorder,
  onInjectWarmup,
  onReplaceSets,
  historyData,
  isEditingRoutine,
  onOpenAlternativesModal,
  onSelectExerciseOption
}) => {
  const [showRPEInfo, setShowRPEInfo] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAlternatives, setShowAlternatives] = useState(false);
  const [openRow, setOpenRow] = useState(null);
  const [suggestReason, setSuggestReason] = useState('');
  const [showPlates, setShowPlates] = useState(false);
  const [prMessage, setPrMessage] = useState(null);
  const celebratedPRs = useRef(new Set());
  const longPress = useLongPress(onRequestReorder);
  const confirm = useConfirm();

  const effortScale = localStorage.getItem('zenith_effort_scale') || 'RPE';
  const labelScale = isEditingRoutine ? `${effortScale} objetivo` : effortScale;
  const hasAlternatives = exercise.alternatives && exercise.alternatives.length > 0;
  const summary = getExerciseSummary(exercise, isEditingRoutine);
  const lastSets = (!isEditingRoutine && historyData?.allWorkouts?.[0]?.sets) || [];
  const diff = !isEditingRoutine ? compareWithLast(exercise.sets, lastSets) : null;
  const suggestion = !isEditingRoutine ? suggestNextLoad(lastSets, { targetReps: exercise.targetReps, effortScale: localStorage.getItem('zenith_effort_scale') || 'RPE' }) : null;
  const diffColor = { up: 'text-green-400', down: 'text-red-400', eq: 'text-ink-2' };

  const closeMenu = () => {
    setShowMenu(false);
    setConfirmDelete(false);
  };

  const toggleSetKind = (idx, set) => {
    if (isDropsetSet(set)) {
      onUpdateSet(exercise.id, idx, { setKind: 'normal', drops: [] });
    } else {
      const newType = set.setType === 'W' ? 'R' : set.setType || 'R';
      onUpdateSet(exercise.id, idx, {
        setKind: 'dropset',
        setType: newType,
        drops: Array.isArray(set.drops) && set.drops.length > 0 ? set.drops : [createEmptyDrop()]
      });
    }
  };

  const handleKeyDown = (e, field, idx) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const next = getNextFocus(exercise.id, idx, field, exercise.sets.length, isEditingRoutine);
    if (next.addSet) {
      onAddSet(exercise.id, 'normal');
      setTimeout(() => document.getElementById(next.id)?.focus(), 50);
    } else {
      document.getElementById(next.id)?.focus();
    }
  };

  // #50: al salir del campo de reps, si la serie bate el récord histórico se celebra (una vez por marca)
  const handleRepsBlur = (idx) => {
    if (isEditingRoutine) return;
    const info = getPRInfo(historyData?.allWorkouts, exercise.sets, idx);
    if (!info) return;
    const key = `${exercise.id}-${idx}-${info.weight}x${info.reps}`;
    if (celebratedPRs.current.has(key)) return;
    celebratedPRs.current.add(key);
    setPrMessage(info.text);
  };

  // #39: rellenar con la última sesión; pide confirmación si ya hay valores
  const handleFillLast = async () => {
    const filled = buildSetsFromLast(lastSets);
    if (filled.length === 0 || !onReplaceSets) return;
    if (hasEnteredValues(exercise.sets)) {
      const ok = await confirm({
        title: '¿Rellenar con la última vez?',
        message: 'Se sustituirán las series de este ejercicio por las de la última sesión.',
        confirmLabel: 'Rellenar'
      });
      if (!ok) return;
    }
    onReplaceSets(exercise.id, filled);
    setSuggestReason('');
  };

  // #58: sugerencia de carga para la siguiente serie vacía
  const handleSuggest = () => {
    if (!suggestion || !onReplaceSets) return;
    onReplaceSets(exercise.id, applySuggestion(exercise.sets, suggestion));
    setSuggestReason(suggestion.reason);
  };

  const isPRSet = (idx) => !isEditingRoutine && getPRInfo(historyData?.allWorkouts, exercise.sets, idx) !== null;

  const handleAddWarmups = (ramp) => {
    if (!onReplaceSets) return;
    onReplaceSets(exercise.id, [...ramp.map((s) => normalizeSet(s)), ...exercise.sets]);
  };

  const gridCols = isEditingRoutine ? 'grid-cols-[2.5rem_1fr]' : 'grid-cols-[2.5rem_1fr_1fr_1fr]';

  // Numeración visible: los calentamientos van aparte ("C") y el resto se cuenta desde 1
  const setLabels = exercise.sets.reduce((labels, set) => {
    const working = labels.filter((l) => l !== SET_TYPES.W.short).length;
    labels.push(set.setType === 'W' ? SET_TYPES.W.short : working + 1);
    return labels;
  }, []);

  return (
    <div className={`reveal bg-surface border rounded-2xl text-left select-none transition-colors ${isExpanded ? 'border-line' : 'border-transparent'}`}>
      {/* Cabecera: tocar pliega o despliega, mantener pulsado reordena */}
      <div className="flex items-start gap-1 p-4 pb-3">
        <button
          type="button"
          {...longPress.handlers}
          onClick={() => {
            if (longPress.fired.current) return;
            onToggle && onToggle();
          }}
          className="flex-1 min-w-0 text-left cursor-pointer"
          aria-expanded={isExpanded}
        >
          <span className={`block font-semibold leading-snug break-words ${isExpanded ? 'text-lg' : 'text-base'} ${summary.isDone && !isExpanded ? 'text-ink-2' : 'text-white'}`}>
            {toSentenceCase(exercise.name)}
          </span>
          <span className="block text-sm text-ink-2 mt-0.5">
            {isExpanded ? toSentenceCase(exercise.muscle) : summary.text}
          </span>
        </button>

        {!isExpanded && (
          <span className="h-10 w-10 flex items-center justify-center shrink-0" aria-hidden="true">
            {summary.isDone ? <Check size={20} className="pop-in text-accent" /> : <ChevronDown size={20} className="text-ink-3" />}
          </span>
        )}

        {isExpanded && (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => (showMenu ? closeMenu() : setShowMenu(true))}
              className="h-10 w-10 rounded-xl flex items-center justify-center text-ink-2 hover:bg-surface-2 cursor-pointer"
              aria-label="Opciones del ejercicio"
              aria-expanded={showMenu}
            >
              <MoreHorizontal size={20} />
            </button>
            {showMenu && (
              <>
                <div className="fixed inset-0 z-[60]" onClick={closeMenu} />
                <div className="absolute right-0 top-full mt-1 z-[70] w-60 bg-surface-3 border border-line rounded-xl shadow-xl p-1" role="menu">
                  {onOpenAlternativesModal && (
                    <MenuItem icon={RefreshCw} label="Añadir alternativa" onClick={() => { closeMenu(); onOpenAlternativesModal(exercise.id); }} />
                  )}
                  {!isEditingRoutine && onInjectWarmup && (
                    <MenuItem icon={Flame} label="Sugerir calentamiento" onClick={() => { closeMenu(); onInjectWarmup(exercise.id); }} />
                  )}
                  {onRequestReorder && (
                    <MenuItem icon={ArrowUpDown} label="Reordenar ejercicios" onClick={() => { closeMenu(); onRequestReorder(); }} />
                  )}
                  <MenuItem
                    icon={Trash2}
                    danger
                    label={confirmDelete ? 'Confirmar: eliminar' : 'Eliminar ejercicio'}
                    onClick={() => {
                      if (!confirmDelete) return setConfirmDelete(true);
                      closeMenu();
                      onRemoveExercise(exercise.id);
                    }}
                  />
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {isExpanded && (
        <div className="reveal px-4 pb-4" style={{ '--i': 0 }}>
          {/* Atajos: última vez, diferencia, sugerencia y discos */}
          {!isEditingRoutine && (
            <div className="mb-2">
              <div className="flex flex-wrap items-center gap-2">
                {lastSets.length > 0 && (
                  <button
                    type="button"
                    id={`last-fill-btn-${exercise.id}`}
                    onClick={handleFillLast}
                    className="min-h-11 px-3 rounded-xl bg-surface-2 text-accent text-sm font-semibold whitespace-nowrap cursor-pointer"
                  >
                    ↺ Última vez
                  </button>
                )}
                {suggestion && (
                  <button
                    type="button"
                    id={`suggest-btn-${exercise.id}`}
                    onClick={handleSuggest}
                    className="min-h-11 px-3 rounded-xl bg-surface-2 text-accent text-sm font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles size={14} /> Sugerir
                  </button>
                )}
                <button
                  type="button"
                  id={`plate-calc-btn-${exercise.id}`}
                  onClick={() => setShowPlates(true)}
                  className="h-11 w-11 rounded-xl bg-surface-2 text-ink-2 flex items-center justify-center cursor-pointer"
                  aria-label="Calculadora de discos"
                >
                  <Calculator size={16} />
                </button>
                {diff && (
                  <span id={`diff-chip-${exercise.id}`} className={`ml-auto text-xs font-semibold px-2 py-1 rounded-full bg-surface-2 num ${diffColor[diff.tone]}`}>
                    {diff.text}
                  </span>
                )}
              </div>
              {suggestReason && <p className="text-xs text-ink-2 mt-1">{suggestReason}</p>}
            </div>
          )}

          {/* Récord y alternativas */}
          {(!isEditingRoutine || hasAlternatives) && (
            <div className="flex items-center justify-between gap-3 mb-3 min-h-6">
              {!isEditingRoutine ? <BestSetReference historyData={historyData} /> : <span />}
              {hasAlternatives && (
                <button
                  type="button"
                  onClick={() => setShowAlternatives(!showAlternatives)}
                  className="text-sm text-accent font-medium flex items-center gap-1 cursor-pointer shrink-0"
                  aria-expanded={showAlternatives}
                >
                  {exercise.alternatives.length + 1} opciones
                  <ChevronDown size={14} className={`transition-transform ${showAlternatives ? 'rotate-180' : ''}`} />
                </button>
              )}
            </div>
          )}

          {hasAlternatives && showAlternatives && (
            <div className="flex flex-wrap gap-2 mb-4">
              <OptionChip
                active={!exercise.selectedAltIndex && exercise.selectedAltIndex !== 0}
                label={toSentenceCase(exercise.mainName || exercise.name)}
                onClick={() => onSelectExerciseOption && onSelectExerciseOption(exercise.id, { name: exercise.mainName || exercise.name, muscle: exercise.mainMuscle || exercise.muscle, type: exercise.mainType || exercise.type })}
              />
              {exercise.alternatives.map((alt, altIdx) => (
                <OptionChip
                  key={altIdx}
                  active={exercise.selectedAltIndex === altIdx}
                  label={toSentenceCase(alt.name)}
                  onClick={() => onSelectExerciseOption && onSelectExerciseOption(exercise.id, alt, altIdx)}
                />
              ))}
            </div>
          )}

          {/* Cabeceras de columna */}
          <div className={`grid ${gridCols} gap-2 items-center text-xs text-ink-3 text-center mb-1`}>
            <span />
            {!isEditingRoutine && (
              <>
                <span>kg</span>
                <span>reps</span>
              </>
            )}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowRPEInfo(!showRPEInfo)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 cursor-pointer"
                aria-label={`Información sobre ${labelScale}`}
                aria-expanded={showRPEInfo}
              >
                {labelScale}
                <Info size={12} />
              </button>
              {showRPEInfo && (
                <>
                  <div className="fixed inset-0 z-[60]" onClick={() => setShowRPEInfo(false)} />
                  <div className="absolute right-0 top-full mt-2 z-[70]">
                    <RPETooltip effortScale={effortScale} />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Series */}
          <div className="space-y-2">
            {exercise.sets.map((set, idx) => {
              const isDropset = isDropsetSet(set);
              const type = SET_TYPES[set.setType] ? set.setType : 'R';
              const typeCfg = SET_TYPES[type];
              const setLabel = setLabels[idx];
              const rowKey = `set-${idx}`;
              const isOpen = openRow === rowKey;
              const last = lastSets[idx];

              return (
                <div key={set.id || idx}>
                  <div className={`grid ${gridCols} gap-2 items-center`}>
                    <button
                      type="button"
                      onClick={() => setOpenRow(isOpen ? null : rowKey)}
                      className={`h-11 rounded-xl num text-base font-semibold flex items-center justify-center cursor-pointer transition-colors ${typeCfg.color} ${isOpen ? 'bg-surface-3' : 'hover:bg-surface-2'}`}
                      aria-label={`Serie ${idx + 1}, ${typeCfg.label}. Opciones`}
                      aria-expanded={isOpen}
                    >
                      {isPRSet(idx) && <Crown size={12} className="mr-0.5 text-amber-400 shrink-0" aria-label="Nuevo récord" />}
                      {type === 'F' ? 'F' : setLabel}
                    </button>

                    {!isEditingRoutine && (
                      <>
                        <NumberField
                          id={`input-weight-${exercise.id}-${idx}`}
                          decimal
                          placeholder={hasVal(last?.weight) ? String(last.weight) : '–'}
                          value={set.weight}
                          onChange={(e) => onUpdateSet(exercise.id, idx, 'weight', e.target.value)}
                          onKeyDown={(e) => handleKeyDown(e, 'weight', idx)}
                        />
                        <NumberField
                          id={`input-reps-${exercise.id}-${idx}`}
                          placeholder={hasVal(last?.reps) ? String(last.reps) : '–'}
                          value={set.reps}
                          onChange={(e) => onUpdateSet(exercise.id, idx, 'reps', e.target.value)}
                          onKeyDown={(e) => handleKeyDown(e, 'reps', idx)}
                          onBlur={() => handleRepsBlur(idx)}
                        />
                      </>
                    )}

                    <NumberField
                      id={`input-rpe-${exercise.id}-${idx}`}
                      decimal
                      placeholder={!isEditingRoutine && hasVal(set.targetRpe) ? String(set.targetRpe) : '–'}
                      value={isEditingRoutine ? getValOrFallback(set.targetRpe, set.rpe) : set.rpe}
                      onChange={(e) => onUpdateSet(exercise.id, idx, isEditingRoutine ? 'targetRpe' : 'rpe', e.target.value)}
                      onKeyDown={(e) => handleKeyDown(e, 'rpe', idx)}
                    />
                  </div>

                  {/* Opciones de la serie */}
                  {isOpen && (
                    <div className="mt-2 p-3 rounded-xl bg-surface-2 space-y-3">
                      <div className={`grid gap-1 p-1 rounded-lg bg-surface ${isDropset ? 'grid-cols-2' : 'grid-cols-3'}`}>
                        {Object.entries(SET_TYPES)
                          .filter(([key]) => !(isDropset && key === 'W'))
                          .map(([key, cfg]) => (
                            <button
                              key={key}
                              type="button"
                              onClick={() => onUpdateSet(exercise.id, idx, 'setType', key)}
                              className={`h-9 rounded-md text-sm font-medium cursor-pointer transition-colors ${type === key ? `bg-surface-3 ${cfg.color}` : 'text-ink-2'}`}
                            >
                              {cfg.label}
                            </button>
                          ))}
                      </div>

                      {!isEditingRoutine && (
                        <label className="flex items-center justify-between gap-3 text-sm text-ink-2">
                          Hora de la serie
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="HH:mm:ss"
                            value={set.timestamp || ''}
                            onChange={(e) => onUpdateSet(exercise.id, idx, 'timestamp', e.target.value)}
                            className="w-28 h-11 rounded-lg bg-surface text-center num text-base text-white placeholder:text-ink-3 focus:outline-none focus:ring-1 focus:ring-accent select-text"
                          />
                        </label>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => toggleSetKind(idx, set)}
                          className="h-10 rounded-lg bg-surface text-sm font-medium text-amber-400 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Layers size={16} />
                          {isDropset ? 'Quitar dropset' : 'Hacer dropset'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenRow(null);
                            onRemoveSet(exercise.id, idx);
                          }}
                          className="h-10 rounded-lg bg-surface text-sm font-medium text-red-400 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Trash2 size={16} />
                          Borrar serie
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Drops de la serie */}
                  {isDropset && (
                    <div className="mt-2 space-y-2">
                      {(set.drops || []).map((drop, dropIdx) => {
                        const dropKey = `drop-${idx}-${drop.id}`;
                        const isDropOpen = openRow === dropKey;
                        return (
                          <div key={drop.id}>
                            <div className={`grid ${gridCols} gap-2 items-center`}>
                              <button
                                type="button"
                                onClick={() => setOpenRow(isDropOpen ? null : dropKey)}
                                className={`h-10 rounded-xl flex items-center justify-center text-amber-400 cursor-pointer transition-colors ${isDropOpen ? 'bg-surface-3' : 'hover:bg-surface-2'}`}
                                aria-label={`Drop ${dropIdx + 1} de la serie ${idx + 1}. Opciones`}
                                aria-expanded={isDropOpen}
                              >
                                <CornerDownRight size={18} />
                              </button>

                              {!isEditingRoutine && (
                                <>
                                  <NumberField
                                    small
                                    decimal
                                    placeholder="–"
                                    value={drop.weight}
                                    onChange={(e) => onUpdateDrop(exercise.id, idx, drop.id, 'weight', e.target.value)}
                                  />
                                  <NumberField
                                    small
                                    placeholder="–"
                                    value={drop.reps}
                                    onChange={(e) => onUpdateDrop(exercise.id, idx, drop.id, 'reps', e.target.value)}
                                  />
                                </>
                              )}

                              <NumberField
                                small
                                decimal
                                placeholder={!isEditingRoutine && hasVal(drop.targetRpe) ? String(drop.targetRpe) : '–'}
                                value={isEditingRoutine ? getValOrFallback(drop.targetRpe, drop.rpe) : drop.rpe}
                                onChange={(e) => onUpdateDrop(exercise.id, idx, drop.id, isEditingRoutine ? 'targetRpe' : 'rpe', e.target.value)}
                              />
                            </div>

                            {isDropOpen && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRow(null);
                                  onRemoveDrop(exercise.id, idx, drop.id);
                                }}
                                className="mt-2 w-full h-10 rounded-xl bg-surface-2 text-sm font-medium text-red-400 flex items-center justify-center gap-2 cursor-pointer"
                              >
                                <Trash2 size={16} />
                                Quitar drop {dropIdx + 1}
                              </button>
                            )}
                          </div>
                        );
                      })}

                      {Array.isArray(set.drops) && set.drops.length < 14 && (
                        <div className={`grid ${gridCols} gap-2`}>
                          <span />
                          <button
                            type="button"
                            onClick={() => onAddDrop(exercise.id, idx)}
                            className="justify-self-start h-9 px-1 text-sm font-medium text-amber-400 flex items-center gap-1 cursor-pointer"
                          >
                            <Plus size={16} /> Drop
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Añadir */}
          <div className="grid grid-cols-1 gap-2 mt-4">
            <button
              type="button"
              onClick={() => onAddSet(exercise.id, 'normal')}
              className="h-11 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Plus size={16} /> Serie
            </button>
          </div>
        </div>
      )}

      {showPlates && (
        <PlateCalculator
          exerciseId={exercise.id}
          initialWeight={(getBestEffectiveSet(exercise.sets) || getBestEffectiveSet(lastSets))?.weight}
          onClose={() => setShowPlates(false)}
          onAddWarmups={handleAddWarmups}
        />
      )}
      <PRCelebration message={prMessage} onDone={() => setPrMessage(null)} />
    </div>
  );
};

const MenuItem = ({ icon: Icon, label, onClick, danger }) => (
  <button
    type="button"
    role="menuitem"
    onClick={onClick}
    className={`w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-left cursor-pointer hover:bg-white/5 ${danger ? 'text-red-400' : 'text-white'}`}
  >
    {Icon && <Icon size={16} className={danger ? '' : 'text-ink-2'} />}
    {label}
  </button>
);

const OptionChip = ({ active, label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`px-3 h-9 rounded-lg text-sm font-medium cursor-pointer transition-colors ${active ? 'bg-accent text-black' : 'bg-surface-2 text-ink-2'}`}
  >
    {label}
  </button>
);
