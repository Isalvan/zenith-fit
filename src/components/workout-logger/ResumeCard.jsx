import React from 'react';
import { toSentenceCase } from '../../utils/formatText';
import { getResumeSummary } from './exerciseSummary';

/* Tarjeta al retomar un borrador: resumen breve con «Continuar» y «Descartar» */
const ResumeCard = ({ exercises, startedAt, onContinue, onDiscard }) => {
  const { minutes, done, total, nextName } = getResumeSummary(exercises, startedAt);
  const parts = [
    minutes !== null && minutes < 360 && `${minutes} min`,
    `${done}/${total} series`,
    nextName && `siguiente: ${toSentenceCase(nextName)}`
  ].filter(Boolean);

  return (
    <section data-testid="resume-card" aria-label="Retomando entreno" className="mb-3 rounded-2xl bg-surface border border-line p-3">
      <p className="text-sm text-white">
        <span className="font-semibold">Retomando:</span> <span className="num">{parts.join(' · ')}</span>
      </p>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={onContinue} className="h-11 flex-1 rounded-xl bg-accent text-black text-sm font-semibold cursor-pointer">
          Continuar
        </button>
        <button type="button" onClick={onDiscard} className="h-11 flex-1 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium text-red-400 cursor-pointer transition-colors">
          Descartar
        </button>
      </div>
    </section>
  );
};

export default ResumeCard;
