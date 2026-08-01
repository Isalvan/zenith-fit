import React from 'react';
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
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="grid grid-cols-1 lg:grid-cols-3 gap-6 md:gap-12 pb-24 md:pb-0 text-left"
    >
      <div className="lg:col-span-2 space-y-6 md:space-y-10">
        {/* Rango de Fechas */}
        <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
          <div className="flex items-center gap-4 mb-8">
            <div className="p-2 bg-accent/10 rounded-xl">
              <Calendar size={18} className="text-accent" />
            </div>
            <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Temporalidad</h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {['all', 'this_week', '30d', '90d', 'lastN'].map(r => (
              <button
                key={r}
                onClick={() => setDateRange(r)}
                className={`py-4 md:py-3 rounded-2xl border transition-all text-[0.65rem] md:text-[0.7rem] font-black uppercase tracking-[0.2em] cursor-pointer active:scale-95 ${dateRange === r ? 'bg-accent text-black border-accent shadow-[0_10px_30px_rgba(var(--accent-rgb),0.3)]' : 'bg-white/5 border-white/10 text-white/30 hover:bg-white/10'}`}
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
                className={`w-full bg-white/[0.03] border p-4 rounded-2xl text-[0.65rem] md:text-xs font-black uppercase tracking-widest outline-none transition-all placeholder:text-white/10 ${
                  lastNCount !== '' && (isNaN(Number(lastNCount)) || Number(lastNCount) < 1)
                    ? 'border-red-500/50 focus:border-red-500'
                    : 'border-white/10 focus:border-accent'
                }`}
              />
              {lastNCount === '' && (
                <p className="text-[0.6rem] text-yellow-400/80 font-semibold px-1">
                  Introduce el número de entrenamientos a exportar.
                </p>
              )}
              {lastNCount !== '' && (isNaN(Number(lastNCount)) || Number(lastNCount) < 1) && (
                <p className="text-[0.6rem] text-red-400 font-semibold px-1">
                  Introduce un número mayor o igual a 1.
                </p>
              )}
            </div>
          )}
        </Card>

        {/* Checkboxes de Estadísticas */}
        <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
          <div className="flex items-center gap-4 mb-8">
            <div className="p-2 bg-accent/10 rounded-xl">
              <Database size={18} className="text-accent" />
            </div>
            <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Datos Globales</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {['volumen_total', 'repeticiones_totales', 'rpe_promedio', 'frecuencia_semanal'].map(stat => (
              <div 
                key={stat} 
                onClick={() => toggleStat(stat)}
                className={`flex items-center justify-between p-4 md:p-5 rounded-2xl cursor-pointer transition-all border active:scale-[0.98] ${selectedStats.includes(stat) ? 'bg-accent/5 border-accent/20 text-white' : 'bg-white/[0.02] border-white/5 text-white/30'}`}
              >
                <div className="flex items-center gap-4">
                  {selectedStats.includes(stat) ? <CheckSquare size={18} className="text-accent" /> : <Square size={18} className="text-white/10" />}
                  <span className="text-[0.65rem] md:text-xs font-black uppercase tracking-widest">{stat.replace('_', ' ')}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Grupos Musculares */}
        <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
          <div className="flex items-center gap-4 mb-8">
            <div className="p-2 bg-accent/10 rounded-xl">
              <Filter size={18} className="text-accent" />
            </div>
            <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Filtro por Músculo</h2>
          </div>
          <div className="flex flex-wrap gap-2 md:gap-3">
            {availableMuscles.map(muscle => (
              <button 
                key={muscle}
                onClick={() => toggleMuscle(muscle)}
                className={`px-5 py-3 md:px-6 md:py-2 rounded-xl md:rounded-full border transition-all text-[0.6rem] md:text-[0.65rem] font-black uppercase tracking-[0.2em] cursor-pointer active:scale-95 ${selectedMuscles.includes(muscle) ? 'bg-accent text-black border-accent shadow-[0_10px_25px_rgba(var(--accent-rgb),0.3)]' : 'bg-white/5 border-white/10 text-white/30'}`}
              >
                {muscle}
              </button>
            ))}
          </div>
        </Card>

        {/* Ejercicios Individuales */}
        <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
          <div className="flex items-center gap-4 mb-8">
            <div className="p-2 bg-accent/10 rounded-xl">
              <CheckSquare size={18} className="text-accent" />
            </div>
            <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Ejercicios</h2>
          </div>
          <div className="max-h-[350px] overflow-y-auto pr-2 space-y-2 custom-scrollbar">
            {uniqueExercises.map(ex => (
              <div 
                key={ex} 
                onClick={() => toggleExercise(ex)}
                className={`flex items-center justify-between p-4 md:p-5 rounded-2xl cursor-pointer transition-all border active:scale-[0.98] ${selectedExercises.includes(ex) ? 'bg-accent/5 border-accent/20 text-white' : 'bg-white/[0.02] border-white/5 text-white/30'}`}
              >
                <div className="flex items-center gap-4">
                  {selectedExercises.includes(ex) ? <CheckSquare size={18} className="text-accent" /> : <Square size={18} className="text-white/10" />}
                  <span className="text-[0.65rem] md:text-xs font-black uppercase tracking-widest leading-tight pr-4">{ex}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="space-y-6 md:space-y-10">
        <Card className="p-8 md:p-12 bg-accent/[0.03] border-accent/20 relative overflow-hidden rounded-[2.5rem] md:rounded-[3rem] shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
          <div className="relative z-10">
            <div className="p-4 bg-accent/10 rounded-3xl w-fit mb-8 shadow-[0_0_30px_rgba(var(--accent-rgb),0.2)]">
              <BrainCircuit size={48} className="text-accent" />
            </div>
            <h2 className="text-3xl md:text-4xl font-display font-black mb-4 uppercase italic leading-none">Neural Ready</h2>
            <p className="text-white/40 text-sm md:text-base mb-10 leading-relaxed font-medium">Dataset optimizado para modelos de lenguaje. Análisis predictivo desbloqueado.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Button 
                onClick={onExport} 
                disabled={exporting || selectedExercises.length === 0}
                className="w-full py-5 md:py-6 text-[0.7rem] md:text-[0.8rem] font-black uppercase tracking-widest bg-accent text-black shadow-[0_15px_40px_rgba(var(--accent-rgb),0.4)]"
                icon={Download}
              >
                {exporting ? '...' : 'Descargar JSON'}
              </Button>
              <Button 
                onClick={onExportMarkdown} 
                disabled={exporting || selectedExercises.length === 0}
                className="w-full py-5 md:py-6 text-[0.7rem] md:text-[0.8rem] font-black uppercase tracking-widest bg-white/10 text-white border-white/20 hover:border-accent shadow-[0_15px_40px_rgba(0,0,0,0.2)]"
                icon={Download}
              >
                {exporting ? '...' : 'Descargar MD'}
              </Button>
              <Button 
                variant="secondary"
                onClick={onCopy} 
                disabled={exporting || selectedExercises.length === 0}
                className="w-full py-5 md:py-6 text-[0.65rem] md:text-[0.75rem] font-black uppercase tracking-widest border-white/10 text-white hover:border-accent/40"
                icon={copied ? Check : Copy}
              >
                {copied ? '¡Copiado!' : 'Copiar JSON'}
              </Button>
              <Button 
                variant="secondary"
                onClick={onCopyMarkdown} 
                disabled={exporting || selectedExercises.length === 0}
                className="w-full py-5 md:py-6 text-[0.65rem] md:text-[0.75rem] font-black uppercase tracking-widest border-white/10 text-white hover:border-accent/40"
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

        <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
          <h3 className="text-[0.65rem] font-black text-white/20 mb-8 tracking-[0.4em] uppercase text-center italic text-left">Presets</h3>
          <div className="space-y-6">
            <div className="flex flex-col gap-3">
              <input 
                type="text" 
                placeholder="NOMBRE DEL PRESET..." 
                value={activePresetName}
                onChange={(e) => setActivePresetName(e.target.value)}
                className="w-full bg-white/[0.03] border border-white/10 p-4 md:p-4 rounded-2xl text-[0.65rem] md:text-xs font-black uppercase tracking-widest outline-none focus:border-accent transition-all placeholder:text-white/10"
              />
              <Button 
                onClick={onSavePreset}
                className="w-full py-4 text-[0.65rem] font-black bg-white/5 text-white/60 border-white/10 hover:bg-accent hover:text-black transition-all"
                icon={Save}
              >
                Guardar Configuración
              </Button>
            </div>
            
            <div className="space-y-3 mt-8">
              {presets.map(p => (
                <div key={p.name} className="flex items-center justify-between p-4 bg-white/[0.02] rounded-2xl border border-white/5 group active:bg-accent/10 transition-colors">
                  <span className="text-[0.65rem] font-black text-white/40 uppercase tracking-[0.15em] cursor-pointer hover:text-accent" onClick={() => onLoadPreset(p)}>{p.name}</span>
                  <button 
                    onClick={() => onRemovePreset(p.name)}
                    className="p-2 text-red-500/20 hover:text-red-500 transition-all cursor-pointer"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              {presets.length === 0 && <p className="text-[0.6rem] text-white/10 text-center uppercase tracking-[0.3em] py-8 italic font-bold">No hay presets activos</p>}
            </div>
          </div>
        </Card>
      </div>
    </motion.div>
  );
};

export default DataLab;
