import React from 'react';

const fieldClass =
  'w-full h-11 px-3 rounded-xl bg-surface-2 border border-transparent text-white text-base focus:outline-none focus:border-accent transition-colors select-text';

const SessionSummary = ({ startTime, setStartTime, endTime, setEndTime, notes, setNotes }) => (
  <section className="bg-surface border border-line rounded-2xl p-4 mb-2 text-left" aria-label="Horas y notas">
    <div className="grid grid-cols-2 gap-3">
      <label className="block text-sm text-ink-2">
        Entrada
        <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={`${fieldClass} mt-1 num`} />
      </label>
      <label className="block text-sm text-ink-2">
        Salida
        <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={`${fieldClass} mt-1 num`} />
      </label>
    </div>
    <label className="block text-sm text-ink-2 mt-3">
      Notas
      <textarea
        rows={2}
        placeholder="Sensaciones, molestias, récords…"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        className={`${fieldClass} mt-1 h-auto py-2.5 resize-none placeholder:text-ink-3`}
      />
    </label>
  </section>
);

export default SessionSummary;
