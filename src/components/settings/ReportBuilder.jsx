import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, ChevronRight, Download, Copy, Check, Eye, EyeOff, Save, Trash2, CopyPlus, Pencil, RotateCcw, AlertTriangle, FileText } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { buildReport, renderReport } from '../../utils/reportBuilder';
import {
  SECTION_META, SECTION_ORDER, RANGE_OPTIONS, DETAIL_LEVELS, FORMAT_OPTIONS, DEFAULT_PRESETS,
  applyDetailLevel, setSectionEnabled, setSectionRange, setSectionFilters,
  describeRange, validateReportConfig, toBuilderConfig, summarizeReport, estimateSize,
  loadPresetStore, persistPresetStore, listPresets, savePreset, renamePreset, duplicatePreset,
  deletePreset, restoreDefaultPresets
} from '../../utils/reportBuilder/presets';

const controlClass = 'w-full h-12 px-4 rounded-xl bg-black/40 border border-white/10 text-white text-sm font-bold focus:border-accent outline-none';
const labelClass = 'text-[0.6rem] font-black text-white/30 uppercase tracking-[0.2em] block mb-2';
const chipClass = (on) => `px-3 h-11 rounded-xl border text-[0.65rem] font-black uppercase tracking-wider transition-all cursor-pointer ${on ? 'bg-accent text-black border-accent' : 'bg-white/5 border-white/10 text-white/40'}`;
const SET_TYPES = [{ value: 'W', label: 'Calentamiento' }, { value: 'R', label: 'Efectiva' }, { value: 'F', label: 'Fallo' }];

const toggleInList = (list = [], item) => (list.includes(item) ? list.filter(x => x !== item) : [...list, item]);

const FilterCheck = ({ checked, onChange, children }) => (
  <label className="flex items-center gap-3 min-h-11 cursor-pointer text-xs font-bold text-white/60">
    <input type="checkbox" className="w-5 h-5 accent-accent" checked={!!checked} onChange={e => onChange(e.target.checked)} />
    <span>{children}</span>
  </label>
);

const ExercisePicker = ({ exercises, selected = [], onChange }) => {
  const [q, setQ] = useState('');
  const shown = exercises.filter(e => e.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      <span className={labelClass}>Ejercicios ({selected.length === 0 ? 'todos' : selected.length})</span>
      <input className={controlClass} placeholder="Buscar ejercicio…" value={q} onChange={e => setQ(e.target.value)} />
      <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-white/10 divide-y divide-white/5">
        {shown.length === 0 && <p className="p-4 text-xs text-white/30">Sin resultados.</p>}
        {shown.map(name => (
          <label key={name} className="flex items-center gap-3 px-4 min-h-11 cursor-pointer text-xs font-bold text-white/70">
            <input type="checkbox" className="w-5 h-5 accent-accent" checked={selected.includes(name)} onChange={() => onChange(toggleInList(selected, name))} />
            <span className="truncate">{name}</span>
          </label>
        ))}
      </div>
      {selected.length > 0 && (
        <button type="button" onClick={() => onChange([])} className="mt-2 text-[0.6rem] font-black uppercase tracking-wider text-accent min-h-11 cursor-pointer">Quitar selección (usar todos)</button>
      )}
    </div>
  );
};

const SectionSettings = ({ sectionKey, config, onChange, muscles, exercises }) => {
  const section = config.sections[sectionKey];
  const range = section.range || { type: 'all' };
  const filters = section.filters || {};
  const hasSetFilters = ['entrenamientos', 'prs', 'progresion_ejercicio'].includes(sectionKey);
  const hasExerciseFilters = hasSetFilters;

  return (
    <div className="space-y-5 pt-4">
      <div>
        <span className={labelClass}>Rango</span>
        <select className={controlClass} value={range.type} onChange={e => onChange(setSectionRange(config, sectionKey, { type: e.target.value }))}>
          {RANGE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {range.type === 'lastN' && (
          <input
            className={`${controlClass} mt-2`} inputMode="numeric" placeholder="Número de entrenamientos"
            value={range.count ?? ''} aria-label="Últimos N"
            onChange={e => onChange(setSectionRange(config, sectionKey, { count: e.target.value.replace(/[^\d]/g, '') }))}
          />
        )}
        {range.type === 'custom' && (
          <div className="grid grid-cols-2 gap-2 mt-2">
            <input type="date" className={controlClass} aria-label="Desde" value={range.startDate || ''} onChange={e => onChange(setSectionRange(config, sectionKey, { startDate: e.target.value }))} />
            <input type="date" className={controlClass} aria-label="Hasta" value={range.endDate || ''} onChange={e => onChange(setSectionRange(config, sectionKey, { endDate: e.target.value }))} />
          </div>
        )}
      </div>

      {config.detailLevel === 'custom' && sectionKey === 'entrenamientos' && (
        <div>
          <span className={labelClass}>Detalle de entrenamientos</span>
          <select className={controlClass} value={section.detailLevel || 'full'} onChange={e => { const next = JSON.parse(JSON.stringify(config)); next.sections[sectionKey].detailLevel = e.target.value; onChange(next); }}>
            <option value="summary">Solo resumen por sesión</option>
            <option value="analysis">Ejercicios sin series</option>
            <option value="full">Completo (con series y dropsets)</option>
          </select>
        </div>
      )}

      {hasSetFilters && (
        <div>
          <span className={labelClass}>Tipo de serie</span>
          <div className="flex flex-wrap gap-2">
            {SET_TYPES.map(t => (
              <button key={t.value} type="button" className={chipClass((filters.setTypes || []).includes(t.value))} onClick={() => onChange(setSectionFilters(config, sectionKey, { setTypes: toggleInList(filters.setTypes, t.value) }))}>{t.label}</button>
            ))}
          </div>
          <p className="text-[0.6rem] text-white/30 mt-1">Sin selección se incluyen todos.</p>
          <FilterCheck checked={filters.onlyValidSets} onChange={v => onChange(setSectionFilters(config, sectionKey, { onlyValidSets: v }))}>Solo series válidas (peso y reps &gt; 0)</FilterCheck>
        </div>
      )}

      {sectionKey === 'entrenamientos' && (
        <div>
          <FilterCheck checked={filters.onlyPrSessions} onChange={v => onChange(setSectionFilters(config, sectionKey, { onlyPrSessions: v }))}>Solo sesiones con PR</FilterCheck>
          <FilterCheck checked={filters.onlySessionsWithNotes} onChange={v => onChange(setSectionFilters(config, sectionKey, { onlySessionsWithNotes: v }))}>Solo sesiones con notas</FilterCheck>
        </div>
      )}

      {sectionKey === 'progresion_ejercicio' && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className={labelClass}>RPE mínimo</span>
            <input className={controlClass} inputMode="decimal" value={filters.minRpe ?? ''} onChange={e => onChange(setSectionFilters(config, sectionKey, { minRpe: e.target.value === '' ? null : e.target.value.replace(/[^\d.]/g, '') }))} />
          </div>
          <div>
            <span className={labelClass}>RPE máximo</span>
            <input className={controlClass} inputMode="decimal" value={filters.maxRpe ?? ''} onChange={e => onChange(setSectionFilters(config, sectionKey, { maxRpe: e.target.value === '' ? null : e.target.value.replace(/[^\d.]/g, '') }))} />
          </div>
        </div>
      )}

      {hasExerciseFilters && (
        <>
          <div>
            <span className={labelClass}>Músculos ({(filters.muscles || []).length === 0 ? 'todos' : filters.muscles.length})</span>
            <div className="flex flex-wrap gap-2">
              {muscles.map(m => (
                <button key={m} type="button" className={chipClass((filters.muscles || []).includes(m))} onClick={() => onChange(setSectionFilters(config, sectionKey, { muscles: toggleInList(filters.muscles, m) }))}>{m}</button>
              ))}
            </div>
          </div>
          <ExercisePicker exercises={exercises} selected={filters.exercises || []} onChange={list => onChange(setSectionFilters(config, sectionKey, { exercises: list }))} />
        </>
      )}

      {!hasSetFilters && (
        <p className="text-[0.65rem] text-white/30">Esta sección solo necesita un rango.</p>
      )}
    </div>
  );
};

const ReportBuilder = ({ workouts, weightEntries, customExercises, athleteConfig, muscles, exercises }) => {
  const toast = useToast();
  const [store, setStore] = useState(() => loadPresetStore(typeof window !== 'undefined' ? window.localStorage : null));
  const [activePresetId, setActivePresetId] = useState(DEFAULT_PRESETS[0].id);
  const [config, setConfig] = useState(() => JSON.parse(JSON.stringify(DEFAULT_PRESETS[0].config)));
  const [expanded, setExpanded] = useState(null);
  const [presetName, setPresetName] = useState('');
  const [previewOpen, setPreviewOpen] = useState(true);
  const [copied, setCopied] = useState(false);

  const presets = listPresets(store);
  const activePreset = presets.find(p => p.id === activePresetId) || null;

  const issues = useMemo(() => validateReportConfig(config), [config]);

  const { report, text, buildError } = useMemo(() => {
    if (issues.length > 0) return { report: null, text: '', buildError: null };
    try {
      const built = buildReport(
        { workouts, weightEntries, customExercises, athleteConfig },
        toBuilderConfig(config)
      );
      return { report: built, text: renderReport(built, config.outputFormat), buildError: null };
    } catch (err) {
      console.error('Report build failed:', err);
      return { report: null, text: '', buildError: 'No se pudo generar la vista previa con esta configuración.' };
    }
  }, [issues, config, workouts, weightEntries, customExercises, athleteConfig]);

  const summary = useMemo(() => (report ? summarizeReport(report) : null), [report]);
  const size = estimateSize(text);
  const canExport = issues.length === 0 && !buildError && text.length > 0;

  const persist = (res) => {
    if (res.error) { toast(res.error, 'warning'); return false; }
    setStore(res.store);
    if (!persistPresetStore(window.localStorage, res.store)) toast('No se pudo guardar en este dispositivo.', 'warning');
    return true;
  };

  const loadPreset = (id) => {
    const preset = presets.find(p => p.id === id);
    setActivePresetId(id);
    if (preset) {
      setConfig(JSON.parse(JSON.stringify(preset.config)));
      setPresetName(preset.builtin ? '' : preset.name);
    }
  };

  const handleSave = () => {
    const res = savePreset(store, presetName, config);
    if (persist(res)) {
      setActivePresetId(res.preset.id);
      toast(`Preset "${res.preset.name}" guardado.`, 'success');
    }
  };

  const handleRename = () => {
    if (!activePreset || activePreset.builtin) return toast('Solo puedes renombrar tus propios presets.', 'warning');
    if (persist(renamePreset(store, activePreset.id, presetName))) toast('Preset renombrado.', 'success');
  };

  const handleDuplicate = () => {
    if (!activePreset) return;
    const res = duplicatePreset(store, activePreset.id);
    if (persist(res)) { setActivePresetId(res.preset.id); setPresetName(res.preset.name); toast('Preset duplicado.', 'success'); }
  };

  const handleDelete = () => {
    if (!activePreset) return;
    if (!window.confirm(`¿Eliminar el preset "${activePreset.name}"?`)) return;
    if (persist(deletePreset(store, activePreset.id))) { setActivePresetId(''); setPresetName(''); }
  };

  const handleRestore = () => {
    if (persist(restoreDefaultPresets(store))) toast('Presets predefinidos restaurados.', 'success');
  };

  const handleDownload = () => {
    if (!canExport) return;
    const format = FORMAT_OPTIONS.find(f => f.value === config.outputFormat);
    const mime = config.outputFormat === 'json' ? 'application/json' : 'text/markdown';
    const ext = config.outputFormat === 'json' ? 'json' : 'md';
    const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `zenith_report_${new Date().toISOString().slice(0, 10)}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast(`Reporte ${format?.label || ''} descargado.`, 'success');
  };

  const handleCopy = async () => {
    if (!canExport) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('No se pudo copiar al portapapeles.', 'warning');
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="grid grid-cols-1 lg:grid-cols-5 gap-6 md:gap-10 pb-24 md:pb-0 text-left">
      <div className="lg:col-span-3 space-y-6">
        {/* Presets */}
        <Card className="p-5 md:p-8 rounded-3xl border-white/5 bg-white/[0.01] space-y-4">
          <span className={labelClass}>Preset</span>
          <select className={controlClass} value={activePresetId} onChange={e => loadPreset(e.target.value)} aria-label="Preset">
            <option value="">— Configuración manual —</option>
            {presets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input className={controlClass} placeholder="Nombre del preset" value={presetName} maxLength={60} onChange={e => setPresetName(e.target.value)} aria-label="Nombre del preset" />
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            <Button variant="secondary" icon={Save} onClick={handleSave}>Guardar</Button>
            <Button variant="secondary" icon={Pencil} onClick={handleRename} disabled={!activePreset || activePreset.builtin}>Renombrar</Button>
            <Button variant="secondary" icon={CopyPlus} onClick={handleDuplicate} disabled={!activePreset}>Duplicar</Button>
            <Button variant="danger" icon={Trash2} onClick={handleDelete} disabled={!activePreset}>Eliminar</Button>
            <Button variant="ghost" icon={RotateCcw} onClick={handleRestore}>Restaurar</Button>
          </div>
        </Card>

        {/* Contenido */}
        <Card className="p-5 md:p-8 rounded-3xl border-white/5 bg-white/[0.01]">
          <span className={labelClass}>Contenido</span>
          <div className="divide-y divide-white/5">
            {SECTION_ORDER.map(key => {
              const section = config.sections[key];
              const open = expanded === key;
              const isEmpty = summary?.emptySections.includes(key);
              return (
                <div key={key} className="py-3">
                  <div className="flex items-center gap-3 min-h-12">
                    <input type="checkbox" className="w-6 h-6 accent-accent shrink-0 cursor-pointer" checked={!!section.enabled} aria-label={`Incluir ${SECTION_META[key].label}`} onChange={e => setConfig(setSectionEnabled(config, key, e.target.checked))} />
                    <button type="button" className="flex-1 text-left min-h-12 cursor-pointer" onClick={() => setExpanded(open ? null : key)} aria-expanded={open}>
                      <span className="block text-sm font-black text-white/80">{SECTION_META[key].label}</span>
                      <span className="block text-[0.65rem] text-white/30">
                        {section.enabled ? describeRange(section.range) : 'No incluido'}
                        {section.enabled && isEmpty ? ' · sin datos en este rango' : ''}
                      </span>
                    </button>
                    {open ? <ChevronDown size={18} className="text-white/30" /> : <ChevronRight size={18} className="text-white/30" />}
                  </div>
                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                        <SectionSettings sectionKey={key} config={config} onChange={setConfig} muscles={muscles} exercises={exercises} />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Detalle y formato */}
        <Card className="p-5 md:p-8 rounded-3xl border-white/5 bg-white/[0.01] space-y-5">
          <div>
            <span className={labelClass}>Detalle</span>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {DETAIL_LEVELS.map(d => (
                <button key={d.value} type="button" className={chipClass(config.detailLevel === d.value)} onClick={() => setConfig(applyDetailLevel(config, d.value))}>{d.label}</button>
              ))}
            </div>
          </div>
          <div>
            <span className={labelClass}>Formato</span>
            <div className="grid grid-cols-2 gap-2">
              {FORMAT_OPTIONS.map(f => (
                <button key={f.value} type="button" className={chipClass(config.outputFormat === f.value)} onClick={() => setConfig({ ...config, outputFormat: f.value })}>{f.label}</button>
              ))}
            </div>
          </div>
          <FilterCheck checked={config.optimizedForAI} onChange={v => setConfig({ ...config, optimizedForAI: v })}>Optimizado para IA (sin IDs ni campos vacíos)</FilterCheck>
        </Card>
      </div>

      {/* Vista previa */}
      <div className="lg:col-span-2 space-y-4 lg:sticky lg:top-24 self-start">
        <Card className="p-5 md:p-8 rounded-3xl border-white/5 bg-white/[0.01] space-y-4">
          <div className="flex items-center justify-between">
            <span className={labelClass + ' mb-0'}>Vista previa</span>
            <button type="button" className="min-h-11 min-w-11 flex items-center justify-center text-white/40 cursor-pointer" onClick={() => setPreviewOpen(!previewOpen)} aria-label={previewOpen ? 'Ocultar vista previa' : 'Mostrar vista previa'}>
              {previewOpen ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          {issues.length > 0 && (
            <ul className="space-y-2" role="alert">
              {issues.map(i => (
                <li key={i.path + i.message} className="flex gap-2 text-xs font-bold text-amber-400"><AlertTriangle size={14} className="shrink-0 mt-0.5" />{i.message}</li>
              ))}
            </ul>
          )}
          {buildError && <p className="text-xs font-bold text-red-400" role="alert">{buildError}</p>}

          {summary && (
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div><dt className="text-white/30 uppercase tracking-wider text-[0.55rem] font-black">Secciones</dt><dd className="font-black text-white/80">{summary.sections.length}</dd></div>
              <div><dt className="text-white/30 uppercase tracking-wider text-[0.55rem] font-black">Registros de peso</dt><dd className="font-black text-white/80">{summary.weightEntries}</dd></div>
              <div><dt className="text-white/30 uppercase tracking-wider text-[0.55rem] font-black">Entrenamientos</dt><dd className="font-black text-white/80">{summary.workouts}</dd></div>
              <div><dt className="text-white/30 uppercase tracking-wider text-[0.55rem] font-black">Ejercicios</dt><dd className="font-black text-white/80">{summary.exercises}</dd></div>
              <div className="col-span-2"><dt className="text-white/30 uppercase tracking-wider text-[0.55rem] font-black">Tamaño aproximado</dt><dd className="font-black text-white/80">{size.chars.toLocaleString('es-ES')} caracteres · ~{size.approxTokens.toLocaleString('es-ES')} tokens</dd></div>
            </dl>
          )}
          {summary && summary.emptySections.length > 0 && (
            <p className="text-xs text-amber-400/90 font-bold">Sin datos para el rango elegido: {summary.emptySections.map(k => SECTION_META[k]?.label || k).join(', ')}.</p>
          )}

          {previewOpen && canExport && (
            <pre className="max-h-96 overflow-auto rounded-xl bg-black/50 border border-white/10 p-4 text-[0.65rem] leading-relaxed text-white/60 whitespace-pre-wrap break-words">{text.length > 6000 ? `${text.slice(0, 6000)}\n\n… (vista recortada; el archivo completo tiene ${text.length.toLocaleString('es-ES')} caracteres)` : text}</pre>
          )}
          {previewOpen && !canExport && issues.length === 0 && !buildError && (
            <p className="text-xs text-white/30 flex items-center gap-2"><FileText size={14} />Nada que mostrar todavía.</p>
          )}
        </Card>

        <div className="grid grid-cols-2 gap-3">
          <Button onClick={handleDownload} disabled={!canExport} icon={Download} className="h-14">Exportar</Button>
          <Button variant="secondary" onClick={handleCopy} disabled={!canExport} icon={copied ? Check : Copy} className="h-14">{copied ? 'Copiado' : 'Copiar'}</Button>
        </div>
      </div>
    </motion.div>
  );
};

export default ReportBuilder;
