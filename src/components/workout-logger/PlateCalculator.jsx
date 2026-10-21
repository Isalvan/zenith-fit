import React, { useState } from 'react';
import { Flame, X } from 'lucide-react';
import { buildWarmupRamp, calculatePlates, fmtNum } from '../../utils/exerciseAssist';

/* Hoja con los discos por lado y la rampa de aproximación */
export const PlateCalculator = ({ exerciseId, initialWeight, onClose, onAddWarmups }) => {
  const [target, setTarget] = useState(initialWeight ? String(initialWeight) : '');
  const [bar, setBar] = useState('20');

  const targetNum = Number(String(target).replace(',', '.')) || 0;
  const barNum = Number(String(bar).replace(',', '.')) || 0;
  const plates = targetNum > 0 ? calculatePlates(targetNum, barNum) : null;
  const ramp = targetNum > 0 ? buildWarmupRamp(targetNum, barNum) : [];

  const inputClass = 'w-full h-11 rounded-xl bg-surface-2 text-center text-base font-semibold num text-white focus:outline-none focus:ring-1 focus:ring-accent select-text';

  return (
    <div className="fixed inset-0 z-[300] bg-black/70 flex items-end md:items-center justify-center" onClick={onClose} role="dialog" aria-modal="true" aria-label="Calculadora de discos">
      <div
        id={`plate-sheet-${exerciseId}`}
        className="w-full max-w-md bg-surface border border-line rounded-t-2xl md:rounded-2xl p-4 pb-[calc(1rem+var(--safe-bottom,0px))] text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <p className="text-lg font-semibold text-white">Discos y calentamiento</p>
          <button type="button" onClick={onClose} className="h-11 w-11 -mr-2 rounded-xl flex items-center justify-center text-ink-2 cursor-pointer" aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-4">
          <label className="text-xs text-ink-3 space-y-1">
            Peso objetivo (kg)
            <input id="plate-target" type="number" inputMode="decimal" step="any" value={target} onChange={(e) => setTarget(e.target.value)} className={inputClass} />
          </label>
          <label className="text-xs text-ink-3 space-y-1">
            Barra (kg)
            <input id="plate-bar" type="number" inputMode="decimal" step="any" value={bar} onChange={(e) => setBar(e.target.value)} className={inputClass} />
          </label>
        </div>

        {plates && (
          <div className="mb-4 p-3 rounded-xl bg-surface-2 text-sm" id="plate-result">
            {plates.belowBar ? (
              <p className="text-amber-400">El peso es menor que la barra.</p>
            ) : (
              <>
                <p className="text-xs text-ink-3 mb-1">Por lado</p>
                <p className="num font-semibold text-white">
                  {plates.perSide.length > 0 ? plates.perSide.map((p) => `${p.count} × ${fmtNum(p.plate)}`).join(' + ') : 'Solo la barra'}
                </p>
                {!plates.exact && (
                  <p className="text-amber-400 mt-1">No cuadra con los discos: lo más cercano son {fmtNum(plates.achieved)} kg.</p>
                )}
              </>
            )}
          </div>
        )}

        {ramp.length > 0 && (
          <div className="p-3 rounded-xl bg-surface-2">
            <p className="text-xs text-ink-3 mb-1">Aproximación</p>
            <p className="num text-sm text-white mb-3">{ramp.map((r) => `${fmtNum(r.weight)} × ${r.reps}`).join('  ·  ')}</p>
            <button
              type="button"
              id={`plate-add-warmup-${exerciseId}`}
              onClick={() => {
                onAddWarmups(ramp);
                onClose();
              }}
              className="w-full h-11 rounded-xl bg-accent text-black text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Flame size={16} /> Añadir como calentamiento
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
