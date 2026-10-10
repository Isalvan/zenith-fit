import React, { useState } from 'react';
import { Check, ShieldCheck, X } from 'lucide-react';

// Importe por defecto del cobrador (penalty_amount en zenith-flowt-worker)
const PENALTY = 10;

const WEEK = [
  { id: 'lun', letter: 'L', tag: 'LUN', name: 'Lunes', routine: 'Empuje', initial: 'done' },
  { id: 'mar', letter: 'M', tag: 'MAR', name: 'Martes', routine: 'Pierna', initial: 'done' },
  { id: 'mie', letter: 'X', tag: 'MIÉ', name: 'Miércoles', routine: null },
  { id: 'jue', letter: 'J', tag: 'JUE', name: 'Jueves', routine: 'Tirón', initial: 'missed' },
  { id: 'vie', letter: 'V', tag: 'VIE', name: 'Viernes', routine: 'Pierna', initial: 'protected' },
  { id: 'sab', letter: 'S', tag: 'SÁB', name: 'Sábado', routine: 'Cardio', initial: 'done' },
  { id: 'dom', letter: 'D', tag: 'DOM', name: 'Domingo', routine: null },
];

const PLANNED = WEEK.filter((day) => day.routine);

const NEXT_STATE = { done: 'missed', missed: 'protected', protected: 'done' };

// Mismos colores que los días de «Esta semana» en la app; la falta solo existe aquí
const STATE = {
  done: { word: 'hecho', dot: 'bg-accent text-black', Icon: Check },
  missed: { word: 'falta', dot: 'bg-red-500/15 text-red-400', Icon: X },
  protected: { word: 'protegido', dot: 'bg-streak/15 text-streak', Icon: ShieldCheck },
};

const euros = (amount) => amount.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const closingLine = (fines) => {
  if (fines === 0) return 'NADA QUE COBRAR. ASÍ, SÍ.';
  if (fines === PLANNED.length) return 'ESTO YA ES UNA SUSCRIPCIÓN.';
  return 'GRACIAS POR NO VENIR.';
};

/* Semana de ejemplo con la que se puede jugar: cada día cambia de estado y el justificante se reimprime. */
const WeekTicket = () => {
  const [states, setStates] = useState(() => Object.fromEntries(PLANNED.map((day) => [day.id, day.initial])));
  const [lastChanged, setLastChanged] = useState(null);

  const cycle = (id) => {
    setStates((prev) => ({ ...prev, [id]: NEXT_STATE[prev[id]] }));
    setLastChanged(id);
  };

  const done = PLANNED.filter((day) => states[day.id] === 'done').length;
  const fines = PLANNED.filter((day) => states[day.id] === 'missed').length;
  const total = fines * PENALTY;

  return (
    <div className="reveal w-full max-w-[25rem] mx-auto lg:mr-0" style={{ '--i': 3 }}>
      <section className="relative z-10 bg-surface border border-line rounded-2xl p-4 md:p-5" aria-label="Semana de ejemplo">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-semibold">Esta semana</h2>
          <p className="text-sm text-ink-2">
            <span className="num text-white font-semibold">{done}</span> de {PLANNED.length} sesiones
          </p>
        </div>

        <div className="flex justify-between mt-4">
          {WEEK.map((day) => {
            if (!day.routine) {
              return (
                <div key={day.id} className="flex flex-col items-center gap-1.5">
                  <div className="w-10 h-10 rounded-full bg-surface-2" aria-label={`${day.name}: descanso`} role="img" />
                  <span className="text-[0.6875rem] text-ink-3">{day.letter}</span>
                </div>
              );
            }
            const { word, dot, Icon } = STATE[states[day.id]];
            return (
              <button
                key={day.id}
                type="button"
                onClick={() => cycle(day.id)}
                aria-label={`${day.name}, ${day.routine}: ${word}. Pulsa para cambiarlo.`}
                className="flex flex-col items-center gap-1.5 rounded-xl cursor-pointer"
              >
                <span className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors duration-200 ${dot}`}>
                  <Icon key={states[day.id]} size={16} strokeWidth={3} className="pop-in" style={{ animationDelay: '0ms' }} />
                </span>
                <span className="text-[0.6875rem] text-ink-3">{day.letter}</span>
              </button>
            );
          })}
        </div>

        <p className="lp-mono mt-4 text-[0.6875rem] text-ink-2">
          <span className="text-accent">↑</span> Toca un día: hecho, falta, protegido.
        </p>

        <div className="lp-slot mt-4" aria-hidden="true" />
      </section>

      <p className="sr-only" aria-live="polite">
        {fines === 0 ? 'Sin multas esta semana.' : `${fines} ${fines === 1 ? 'multa' : 'multas'}: ${euros(total)} euros.`}
      </p>

      <div className="lp-ticket-wrap relative -mt-3 mx-auto w-[88%]">
        <div className="lp-ticket-feed">
          <div className="lp-ticket lp-mono">
            <p className="text-center text-sm font-bold tracking-[0.18em]">ZENITH FIT</p>
            <p className="text-center">JUSTIFICANTE SEMANAL</p>
            <p className="text-center opacity-60">Semana de ejemplo · hora de Madrid</p>

            <div className="lp-ticket-rule" />

            <ul>
              {WEEK.map((day) => {
                const state = states[day.id];
                const fresh = lastChanged === day.id;
                return (
                  <li key={day.id} className={`lp-ticket-row ${day.routine ? '' : 'opacity-50'} ${state === 'missed' ? 'font-bold' : ''}`}>
                    <span>{day.tag}</span>
                    <span>{day.routine || 'Descanso'}</span>
                    <span className="lp-ticket-lead" aria-hidden="true" />
                    {day.routine ? (
                      <span key={state} className={fresh ? 'lp-ink' : ''}>
                        {state === 'missed' ? `FALTA ${euros(PENALTY)}` : STATE[state].word.toUpperCase()}
                      </span>
                    ) : (
                      <span>—</span>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="lp-ticket-rule" />

            <div className="flex items-end justify-between gap-3">
              <span>MULTAS × {fines}</span>
              <span key={total} className={`text-2xl leading-none font-bold ${lastChanged ? 'lp-ink' : ''}`}>{euros(total)} €</span>
            </div>
            <p className="mt-1 opacity-60">{fines === 0 ? 'Tu hucha ni se entera.' : 'Hucha de diario → hucha de castigo'}</p>

            <div className="lp-ticket-rule" />

            <p className="opacity-60">Plazo: 23:59 del día siguiente.</p>
            <p className="mt-2 text-center font-bold">{closingLine(fines)}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WeekTicket;
