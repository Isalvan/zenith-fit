import React from 'react';
import { toSentenceCase } from '../../utils/formatText';
import { motion } from 'framer-motion';
import { Calendar, Database, CheckSquare, Square, Filter, BrainCircuit, Download, Copy, Check, Save, Trash2 } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';

const RANGE_LABELS = {
  all: 'Todo',
  this_week: 'Esta semana',
  '30d': '30 días',
  '90d': '90 días',
  lastN: 'Últimos N',
};

const DataLab = ({
  dateRange, setDateRange,
  lastNCount, setLastNCount,
  selectedStats, toggleStat,
  availableMuscles,
  selectedMuscles, toggleMuscle, 
  uniqueExercises, selectedExercises, toggleExercise, 
  onExport, onExportMarkdown, onCopy, onCopyMarkdown, exporting, copied, copiedMarkdown,
  activePresetName, setActivePresetName, onSavePreset, presets, onLoadPreset, onRemovePreset,
  exercisesMap
}) => {
  return (
    <motion.div
      className="grid grid-cols-1 lg:grid-cols-3 gap-3 md:gap-5 pb-8 md:pb-0 text-left"
    >
      <div className="lg:col-span-2 space-y-6 md:space-y-10">
        {/* Rango de Fechas */}
        <Card className="p-4 md:p-6 rounded-2xl border-line bg-surface">
          <div className="flex items-center gap-4 mb-8">
            <div className="p-2 bg-accent/10 rounded-xl">
              <Calendar size={18} className="text-accent" />
            </div>
            <h2 className="text-sm md:text-lg font-semibold text-white/60">Temporalidad</h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {['all', 'this_week', '30d', '90d', 'lastN'].map(r => (
              <button
                key={r}
                onClick={() => setDateRange(r)}
                className={`py-4 md:py-3 rounded-2xl border transition-all text-xs font-semibold cursor-pointer active:scale-95 ${dateRange === r ? 'bg-accent text-black border-accent ' : 'bg-surface-2 border-line text-ink-2 hover:bg-surface-3'}`}
              >
                {RANGE_LABELS[r]}
              </button>
            ))}
          </div>
          {dateRange === 'lastN' && (
            <div className="mt-4 space-y-1">
              <input
                type="number"
                min="1"
                value={lastNCount}
                onChange={(e) => setLastNCount(e.target.value)}
                placeholder="N entrenamientos"
                className={`w-full bg-white/[0.03] border p-4 rounded-2xl text-[0.65rem] md:text-xs font-semibold uppercase  outline-none transition-all placeholder:text-white/10 ${
                  lastNCount !== '' && (isNaN(Number(lastNCount)) || Number(lastNCount) < 1)
                    ? 'border-red-500/50 focus:border-red-500'
                    : 'border-line focus:border-accent'
                }`}
              />
              {lastNCount === '' && (
                <p className="text-xs text-yellow-400/80 font-semibold px-1">
                  Introduce el número de entrenamientos a exportar.
                </p>
              )}
              {lastNCount !== '' && (isNaN(Number(lastNCount)) || Number(lastNCount) < 1) && (
                <p className="text-xs text-red-400 font-semibold px-1">
                  Introduce un número mayor o igual a 1.
                </p>
              )}
            </div>
          )}
        </Card>

        {/* Checkboxes de Estadísticas */}
        <Card className="p-4 md:p-6 rounded-2xl border-line bg-surface">
          <div className="flex items-center gap-4 mb-8">
            <div className="p-2 bg-accent/10 rounded-xl">
              <Database size={18} className="text-accent" />
            </div>
            <h2 className="text-sm md:text-lg font-semibold text-white/60">Datos Globales</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {['volumen_total', 'repeticiones_totales', 'rpe_promedio', 'frecuencia_semanal'].map(stat => (
              <div 
                key={stat} 
                onClick={() => toggleStat(stat)}
                className={`flex items-center justify-between p-4 md:p-5 rounded-2xl cursor-pointer transition-all border active:scale-[0.98] ${selectedStats.includes(stat) ? 'bg-accent/5 border-accent/20 text-white' : 'bg-surface border-line text-ink-2'}`}
              >
                <div className="flex items-center gap-4">
                  {selectedStats.includes(stat) ? <CheckSquare size={18} className="text-accent" /> : <Square size={18} className="text-white/10" />}
                  <span className="text-xs font-semibold ">{stat.replace('_', ' ')}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Grupos Musculares */}
        <Card className="p-4 md:p-6 rounded-2xl border-line bg-surface">
          <div className="flex items-center gap-4 mb-8">
            <div className="p-2 bg-accent/10 rounded-xl">
              <Filter size={18} className="text-accent" />
            </div>
            <h2 className="text-sm md:text-lg font-semibold text-white/60">Filtro por Músculo</h2>
          </div>
          <div className="flex flex-wrap gap-2 md:gap-3">
            {availableMuscles.map(muscle => (
              <button 
                key={muscle}
                onClick={() => toggleMuscle(muscle)}
                className={`px-5 py-3 md:px-6 md:py-2 rounded-xl md:rounded-full border transition-all text-xs font-semibold cursor-pointer active:scale-95 ${selectedMuscles.includes(muscle) ? 'bg-accent text-black border-accent ' : 'bg-surface-2 border-line text-ink-2'}`}
              >
                {toSentenceCase(muscle)}
              </button>
            ))}
          </div>
        </Card>

        {/* Ejercicios Individuales */}
        <Card className="p-4 md:p-6 rounded-2xl border-line bg-surface">
          <div className="flex items-center gap-4 mb-8">
            <div className="p-2 bg-accent/10 rounded-xl">
              <CheckSquare size={18} className="text-accent" />
            </div>
            <h2 className="text-sm md:text-lg font-semibold text-white/60">Ejercicios</h2>
          </div>
          <div className="max-h-[350px] overflow-y-auto pr-2 space-y-2 custom-scrollbar">
            {uniqueExercises.map(ex => (
              <div 
                key={ex} 
                onClick={() => toggleExercise(ex)}
                className={`flex items-center justify-between p-4 md:p-5 rounded-2xl cursor-pointer transition-all border active:scale-[0.98] ${selectedExercises.includes(ex) ? 'bg-accent/5 border-accent/20 text-white' : 'bg-surface border-line text-ink-2'}`}
              >
                <div className="flex items-center gap-4">
                  {selectedExercises.includes(ex) ? <CheckSquare size={18} className="text-accent" /> : <Square size={18} className="text-white/10" />}
                  <span className="text-xs font-semibold leading-tight pr-4">{ex}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="space-y-6 md:space-y-10">
        <Card className="p-8 md:p-12 bg-accent/[0.03] border-accent/20 relative overflow-hidden rounded-2xl md:rounded-[3rem] shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
          <div className="relative z-10">
            <div className="p-4 bg-accent/10 rounded-2xl w-fit mb-8 ">
              <BrainCircuit size={48} className="text-accent" />
            </div>
            <h2 className="text-3xl md:text-4xl font-display font-semibold mb-4 leading-none">Neural Ready</h2>
            <p className="text-ink-2 text-sm md:text-base mb-10 leading-relaxed font-medium">Dataset optimizado para modelos de lenguaje. Análisis predictivo desbloqueado.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Button 
                onClick={onExport} 
                disabled={exporting || selectedExercises.length === 0}
                className="w-full py-5 md:py-6 text-xs md:text-[0.8rem] font-semibold bg-accent text-black "
                icon={Download}
              >
                {exporting ? '...' : 'Descargar JSON'}
              </Button>
              <Button 
                onClick={onExportMarkdown} 
                disabled={exporting || selectedExercises.length === 0}
                className="w-full py-5 md:py-6 text-xs md:text-[0.8rem] font-semibold bg-surface-3 text-white border-white/20 hover:border-accent shadow-[0_15px_40px_rgba(0,0,0,0.2)]"
                icon={Download}
              >
                {exporting ? '...' : 'Descargar MD'}
              </Button>
              <Button 
                variant="secondary"
                onClick={onCopy} 
                disabled={exporting || selectedExercises.length === 0}
                className="w-full py-5 md:py-6 text-xs md:text-[0.75rem] font-semibold border-line text-white hover:border-accent/40"
                icon={copied ? Check : Copy}
              >
                {copied ? '¡Copiado!' : 'Copiar JSON'}
              </Button>
              <Button 
                variant="secondary"
                onClick={onCopyMarkdown} 
                disabled={exporting || selectedExercises.length === 0}
                className="w-full py-5 md:py-6 text-xs md:text-[0.75rem] font-semibold border-line text-white hover:border-accent/40"
                icon={copiedMarkdown ? Check : Copy}
              >
                {copiedMarkdown ? '¡Copiado!' : 'Copiar MD'}
              </Button>
            </div>
          </div>
          <div className="absolute -bottom-16 -right-16 opacity-[0.03] rotate-12 scale-150 pointer-events-none">
            <BrainCircuit size={300} />
          </div>
        </Card>

        <Card className="p-4 md:p-6 rounded-2xl border-line bg-surface">
          <h3 className="text-xs font-semibold text-ink-3 mb-8 text-center text-left">Presets</h3>
          <div className="space-y-6">
            <div className="flex flex-col gap-3">
              <input 
                type="text" 
                placeholder="Nombre del preset..." 
                value={activePresetName}
                onChange={(e) => setActivePresetName(e.target.value)}
                className="w-full bg-surface border border-line p-4 md:p-4 rounded-2xl text-xs font-semibold outline-none focus:border-accent transition-all placeholder:text-white/10"
              />
              <Button 
                onClick={onSavePreset}
                className="w-full py-4 text-xs font-semibold bg-surface-2 text-white/60 border-line hover:bg-accent hover:text-black transition-all"
                icon={Save}
              >
                Guardar Configuración
              </Button>
            </div>
            
            <div className="space-y-3 mt-8">
              {presets.map(p => (
                <div key={p.name} className="flex items-center justify-between p-4 bg-surface rounded-2xl border border-line group active:bg-accent/10 transition-colors">
                  <span className="text-xs font-semibold text-ink-2 cursor-pointer hover:text-accent" onClick={() => onLoadPreset(p)}>{p.name}</span>
                  <button 
                    onClick={() => onRemovePreset(p.name)}
                    className="p-2 text-red-500/20 hover:text-red-500 transition-all cursor-pointer"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              {presets.length === 0 && <p className="text-xs text-white/10 text-center py-8 font-bold">No hay presets activos</p>}
            </div>
          </div>
        </Card>
      </div>
    </motion.div>
  );
};

export default DataLab;
