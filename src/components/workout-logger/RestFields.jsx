import React from 'react';

const FIELDS = [
  { type: 'W', label: 'Calentamiento' },
  { type: 'R', label: 'Normal' },
  { type: 'F', label: 'Fallo' }
];

/* Tres campos opcionales de descanso (segundos) por tipo de serie: W, R y F */
const RestFields = ({ value = {}, onChange, title = 'Descanso (s)' }) => (
  <fieldset className="space-y-2 text-left">
    <legend className="text-xs font-semibold text-ink-2 px-1">{title}</legend>
    <div className="grid grid-cols-3 gap-2">
      {FIELDS.map(({ type, label }) => (
        <label key={type} className="space-y-1 block">
          <span className="text-xs text-ink-3 block px-1">{label}</span>
          <input
            type="number"
            inputMode="numeric"
            min={15}
            max={600}
            placeholder="Auto"
            aria-label={`Descanso: ${label.toLowerCase()}`}
            value={value?.[type] ?? ''}
            onChange={(e) => onChange({ ...value, [type]: e.target.value })}
            className="w-full h-11 bg-surface border border-line rounded-xl px-3 text-white text-base num outline-none focus:border-accent"
          />
        </label>
      ))}
    </div>
  </fieldset>
);

export default RestFields;
