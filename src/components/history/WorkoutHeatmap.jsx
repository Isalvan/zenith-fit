import React, { useMemo, useState } from 'react';
import { ShieldCheck, Flame } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { toDateId } from '../../utils/dateUtils';
import { getExerciseVolume } from '../../utils/setMetrics';
import { REASON_LABELS } from '../../hooks/useStreakProtections';

const MONTH_NAMES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export const WorkoutHeatmap = ({
    workouts = [],
    protections = [],
    onSelectWorkout,
    onSelectProtection
}) => {
    const [hoveredDay, setHoveredDay] = useState(null);
    const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
    const [selectedDayData, setSelectedDayData] = useState(null);

    // Mapear entrenamientos y protecciones por fecha YYYY-MM-DD
    const activityMap = useMemo(() => {
        const map = new Map();

        // Workouts
        workouts.forEach((w) => {
            const dateStr = toDateId(w.createdAt);
            if (!map.has(dateStr)) {
                map.set(dateStr, { workouts: [], protection: null });
            }
            map.get(dateStr).workouts.push(w);
        });

        // Protections
        protections.forEach((p) => {
            const dateStr = p.date;
            if (!map.has(dateStr)) {
                map.set(dateStr, { workouts: [], protection: null });
            }
            map.get(dateStr).protection = p;
        });

        return map;
    }, [workouts, protections]);

    // Construir la cuadrícula de 53 semanas (371 días) alineada de Lunes a Domingo
    const { weeks, monthLabels, statsSummary } = useMemo(() => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        // El último día es el domingo de la semana en curso (o hoy)
        // Para consistencia con GitHub, la última columna termina en el domingo de la semana actual
        const currentDayOfWeek = today.getDay(); // 0 = Domingo, 1 = Lunes, ...
        const daysToSunday = currentDayOfWeek === 0 ? 0 : 7 - currentDayOfWeek;
        const endGridDate = new Date(today);
        endGridDate.setDate(today.getDate() + daysToSunday);

        // 53 semanas para cubrir 1 año completo (53 * 7 = 371 días)
        const totalDays = 53 * 7;
        const startGridDate = new Date(endGridDate);
        startGridDate.setDate(endGridDate.getDate() - totalDays + 1);

        const generatedWeeks = [];
        let currentWeek = [];
        const months = [];
        let lastMonth = -1;

        let totalWorkoutsCount = 0;
        let totalProtectedDays = 0;
        let totalTonnage = 0;

        const iterDate = new Date(startGridDate);
        for (let i = 0; i < totalDays; i++) {
            const dateStr = toDateId(iterDate);
            const isFuture = iterDate > today;
            const isToday = iterDate.toDateString() === today.toDateString();
            const dayOfWeek = (iterDate.getDay() + 6) % 7; // 0 = Lunes, ..., 6 = Domingo

            const entry = activityMap.get(dateStr) || { workouts: [], protection: null };
            const count = entry.workouts.length;
            const hasProtection = Boolean(entry.protection);

            let dayVolume = 0;
            entry.workouts.forEach((w) => {
                if (w.sessionType !== 'cardio') {
                    dayVolume += w.exercises?.reduce((acc, ex) => acc + getExerciseVolume(ex), 0) || 0;
                }
            });

            if (!isFuture) {
                totalWorkoutsCount += count;
                totalTonnage += dayVolume;
                if (hasProtection) totalProtectedDays++;
            }

            // Calcular nivel de intensidad de 0 a 4
            let level = 0;
            if (count > 0) {
                if (dayVolume > 15000 || count >= 2) level = 4;
                else if (dayVolume > 8000) level = 3;
                else if (dayVolume > 3000) level = 2;
                else level = 1;
            }

            const dayInfo = {
                date: new Date(iterDate),
                dateStr,
                dayOfWeek,
                isFuture,
                isToday,
                workouts: entry.workouts,
                protection: entry.protection,
                count,
                volume: dayVolume,
                level,
                hasProtection
            };

            currentWeek.push(dayInfo);

            if (currentWeek.length === 7) {
                generatedWeeks.push(currentWeek);
                // Si la semana cambia de mes o es inicio
                const firstDayOfWeekMonth = currentWeek[0].date.getMonth();
                if (firstDayOfWeekMonth !== lastMonth) {
                    months.push({
                        name: MONTH_NAMES[firstDayOfWeekMonth],
                        weekIndex: generatedWeeks.length - 1
                    });
                    lastMonth = firstDayOfWeekMonth;
                }
                currentWeek = [];
            }

            iterDate.setDate(iterDate.getDate() + 1);
        }

        return {
            weeks: generatedWeeks,
            monthLabels: months,
            statsSummary: {
                totalWorkoutsCount,
                totalProtectedDays,
                totalTonnage
            }
        };
    }, [activityMap]);

    // Función para asignar estilos exactos según nivel y protección
    const getCellClass = (day) => {
        if (day.isFuture) {
            return 'bg-white/[0.01] border border-white/[0.02] opacity-30 cursor-not-allowed';
        }

        // Si tiene entrenamiento
        if (day.count > 0) {
            switch (day.level) {
                case 4:
                    return 'bg-accent text-black border-accent shadow-[0_0_12px_rgba(var(--accent-rgb),0.6)] cursor-pointer hover:scale-125 z-10';
                case 3:
                    return 'bg-accent/75 border-accent/80 text-black shadow-[0_0_8px_rgba(var(--accent-rgb),0.4)] cursor-pointer hover:scale-125 z-10';
                case 2:
                    return 'bg-accent/45 border-accent/60 text-accent cursor-pointer hover:scale-125 z-10';
                case 1:
                default:
                    return 'bg-accent/20 border-accent/35 text-accent cursor-pointer hover:scale-125 z-10';
            }
        }

        // Si es día protegido (sin entrenamiento)
        if (day.hasProtection) {
            return 'bg-accent/15 border-dashed border-accent/70 text-accent shadow-[0_0_8px_rgba(var(--accent-rgb),0.2)] cursor-pointer hover:scale-125 z-10';
        }

        // Día vacío sin entrenamiento
        return 'bg-white/[0.03] border border-white/5 hover:border-white/20 hover:bg-white/[0.07] cursor-pointer';
    };

    const handleMouseEnter = (day, e) => {
        if (day.isFuture) return;
        const rect = e.currentTarget.getBoundingClientRect();
        setTooltipPos({
            x: rect.left + rect.width / 2,
            y: rect.top
        });
        setHoveredDay(day);
    };

    return (
        <Card className="p-6 md:p-8 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01] text-left">
            {/* Header del Heatmap */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/5">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <Flame size={16} className="text-accent animate-pulse" />
                        <span className="text-[0.6rem] font-black text-white/40 uppercase tracking-[0.2em]">
                            Registro Anual de Actividad
                        </span>
                    </div>
                    <h3 className="text-xl md:text-2xl font-display font-black uppercase text-white tracking-tight">
                        Matriz de Entrenamiento
                    </h3>
                </div>

                {/* Métricas rápidas del año */}
                <div className="flex flex-wrap items-center gap-4 md:gap-6">
                    <div className="flex flex-col">
                        <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest">Sesiones Anuales</span>
                        <span className="text-lg md:text-xl font-display font-black text-accent italic">
                            {statsSummary.totalWorkoutsCount} <span className="text-xs text-white/20 font-sans not-italic">sesiones</span>
                        </span>
                    </div>
                    <div className="flex flex-col">
                        <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest">Días Blindados</span>
                        <span className="text-lg md:text-xl font-display font-black text-white italic">
                            {statsSummary.totalProtectedDays} <span className="text-xs text-accent font-sans not-italic">protegidos</span>
                        </span>
                    </div>
                    <div className="flex flex-col">
                        <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest">Carga Total</span>
                        <span className="text-lg md:text-xl font-display font-black text-white italic">
                            {(statsSummary.totalTonnage / 1000).toFixed(1)} <span className="text-xs text-white/20 font-sans not-italic">TON</span>
                        </span>
                    </div>
                </div>
            </div>

            {/* Contenedor con scroll horizontal suave */}
            <div className="overflow-x-auto py-6 no-scrollbar">
                <div className="inline-block min-w-[780px]">
                    {/* Fila de etiquetas de meses */}
                    <div className="flex text-[0.6rem] font-black text-white/30 uppercase tracking-wider mb-2 pl-6 relative h-4">
                        {monthLabels.map((m, idx) => (
                            <span
                                key={idx}
                                className="absolute"
                                style={{ left: `${m.weekIndex * 14.5 + 24}px` }}
                            >
                                {m.name}
                            </span>
                        ))}
                    </div>

                    {/* Matriz de semanas x días */}
                    <div className="flex gap-1">
                        {/* Etiquetas laterales de días de la semana */}
                        <div className="flex flex-col justify-between py-0.5 pr-2 text-[0.55rem] font-bold text-white/20 select-none">
                            <span>L</span>
                            <span>M</span>
                            <span>X</span>
                            <span>J</span>
                            <span>V</span>
                            <span>S</span>
                            <span>D</span>
                        </div>

                        {/* Columnas de semanas */}
                        <div className="flex gap-[3.5px]">
                            {weeks.map((week, weekIdx) => (
                                <div key={weekIdx} className="flex flex-col gap-[3.5px]">
                                    {week.map((day) => {
                                        const cellStyle = getCellClass(day);
                                        return (
                                            <button
                                                type="button"
                                                key={day.dateStr}
                                                onClick={() => {
                                                    if (!day.isFuture) {
                                                        setSelectedDayData(day);
                                                    }
                                                }}
                                                onMouseEnter={(e) => handleMouseEnter(day, e)}
                                                onMouseLeave={() => setHoveredDay(null)}
                                                className={`w-3 h-3 rounded-[3px] transition-all relative flex items-center justify-center ${cellStyle}`}
                                                aria-label={`${day.dateStr}: ${day.count} entrenamientos`}
                                            >
                                                {/* Mini icono o punto distintivo para días protegidos */}
                                                {day.hasProtection && (
                                                    <span className={`block w-1 h-1 rounded-full ${day.count > 0 ? 'bg-black' : 'bg-accent'}`} />
                                                )}
                                                {day.isToday && (
                                                    <span className="absolute -inset-0.5 rounded-[4px] border border-white/60 pointer-events-none" />
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Leyenda inferior */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/5 text-[0.6rem] font-bold uppercase tracking-wider text-white/30">
                <div className="flex items-center gap-2">
                    <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-[2px] bg-accent/15 border-dashed border border-accent/70 inline-block" />
                        <span>Día Protegido</span>
                    </span>
                    <span className="text-white/10">•</span>
                    <span>Haz clic en un día para ver detalle</span>
                </div>

                {/* Escala de intensidad */}
                <div className="flex items-center gap-1.5">
                    <span>Menos</span>
                    <span className="w-2.5 h-2.5 rounded-[2px] bg-white/[0.03] border border-white/5" />
                    <span className="w-2.5 h-2.5 rounded-[2px] bg-accent/20 border border-accent/35" />
                    <span className="w-2.5 h-2.5 rounded-[2px] bg-accent/45 border border-accent/60" />
                    <span className="w-2.5 h-2.5 rounded-[2px] bg-accent/75 border border-accent/80" />
                    <span className="w-2.5 h-2.5 rounded-[2px] bg-accent border border-accent shadow-[0_0_8px_rgba(var(--accent-rgb),0.5)]" />
                    <span>Más</span>
                </div>
            </div>

            {/* Tooltip flotante */}
            <AnimatePresence>
                {hoveredDay && (
                    <div
                        className="fixed z-[300] pointer-events-none -translate-x-1/2 -translate-y-full mb-2"
                        style={{ left: `${tooltipPos.x}px`, top: `${tooltipPos.y - 8}px` }}
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9, y: 5 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: 5 }}
                            className="bg-black/95 border border-accent/30 rounded-xl px-3 py-2 shadow-[0_10px_25px_rgba(0,0,0,0.8)] backdrop-blur-xl text-left min-w-[160px]"
                        >
                            <p className="text-[0.6rem] font-black text-white/40 uppercase tracking-wider mb-1">
                                {hoveredDay.date.toLocaleDateString('es-ES', {
                                    weekday: 'short',
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric'
                                }).toUpperCase()}
                            </p>

                            {hoveredDay.count > 0 ? (
                                <div className="space-y-0.5">
                                    <p className="text-xs font-black text-accent uppercase">
                                        {hoveredDay.count} {hoveredDay.count === 1 ? 'Sesión' : 'Sesiones'}
                                    </p>
                                    {hoveredDay.volume > 0 && (
                                        <p className="text-[0.65rem] text-white/70 font-mono">
                                            {(hoveredDay.volume / 1000).toFixed(1)} TON de volumen
                                        </p>
                                    )}
                                </div>
                            ) : hoveredDay.hasProtection ? (
                                <p className="text-xs font-black text-accent uppercase">
                                    Día Protegido
                                </p>
                            ) : (
                                <p className="text-xs font-bold text-white/30 uppercase">
                                    Sin entrenamiento
                                </p>
                            )}

                            {hoveredDay.hasProtection && (
                                <div className="mt-1 pt-1 border-t border-white/10 flex items-center gap-1.5 text-[0.6rem] font-bold text-accent">
                                    <ShieldCheck size={12} />
                                    <span>{REASON_LABELS[hoveredDay.protection.reason] || 'Protegido'}</span>
                                </div>
                            )}
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Modal / Panel rápido de día seleccionado */}
            <AnimatePresence>
                {selectedDayData && (
                    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 15 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 15 }}
                            className="relative w-full max-w-lg bg-[#0B0B0C] border border-white/10 rounded-3xl p-6 md:p-8 text-left shadow-[0_25px_60px_rgba(0,0,0,0.9)] max-h-[85vh] overflow-y-auto"
                        >
                            {/* Header del día */}
                            <div className="flex items-center justify-between pb-4 border-b border-white/5">
                                <div>
                                    <Badge variant="primary" className="text-[0.55rem] font-black uppercase">
                                        {selectedDayData.isToday ? 'HOY' : 'ACTIVIDAD'}
                                    </Badge>
                                    <h4 className="text-xl md:text-2xl font-display font-black uppercase text-white mt-1">
                                        {selectedDayData.date.toLocaleDateString('es-ES', {
                                            weekday: 'long',
                                            day: 'numeric',
                                            month: 'long',
                                            year: 'numeric'
                                        })}
                                    </h4>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSelectedDayData(null)}
                                    className="p-2 text-white/30 hover:text-white rounded-xl bg-white/5 transition-colors cursor-pointer"
                                >
                                    ✕
                                </button>
                            </div>

                            {/* Contenido del día */}
                            <div className="py-6 space-y-4">
                                {/* Sección de Entrenamientos */}
                                {selectedDayData.workouts.length > 0 ? (
                                    <div className="space-y-3">
                                        <p className="text-[0.6rem] font-black text-white/40 uppercase tracking-[0.2em]">
                                            Entrenamientos Registrados ({selectedDayData.workouts.length})
                                        </p>
                                        {selectedDayData.workouts.map((w) => (
                                            <div
                                                key={w.id}
                                                onClick={() => {
                                                    setSelectedDayData(null);
                                                    if (onSelectWorkout) onSelectWorkout(w);
                                                }}
                                                className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 hover:border-accent/40 hover:bg-accent/[0.02] transition-all cursor-pointer flex items-center justify-between group"
                                            >
                                                <div className="space-y-1">
                                                    <p className="text-sm font-black uppercase text-white group-hover:text-accent transition-colors">
                                                        {w.name}
                                                    </p>
                                                    <p className="text-[0.65rem] text-white/40 font-bold uppercase">
                                                        {w.sessionType === 'cardio'
                                                            ? `${w.cardioStats?.duration || 0} min cardio`
                                                            : `${w.exercises?.length || 0} ejercicios`}
                                                    </p>
                                                </div>
                                                <Badge variant="primary" className="text-[0.55rem] font-black">
                                                    VER DETALLE →
                                                </Badge>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 text-center text-white/30 text-xs font-bold uppercase">
                                        No hubo entrenamientos este día
                                    </div>
                                )}

                                {/* Sección de Día Protegido */}
                                {selectedDayData.hasProtection && (
                                    <div className="p-4 rounded-2xl bg-accent/10 border border-accent/30 space-y-2">
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-2 text-accent font-black text-xs uppercase">
                                                <ShieldCheck size={16} />
                                                <span>Día Protegido Registrado</span>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const prot = selectedDayData.protection;
                                                    setSelectedDayData(null);
                                                    if (onSelectProtection) onSelectProtection(prot.date);
                                                }}
                                                className="text-[0.6rem] font-black uppercase text-accent hover:underline cursor-pointer"
                                            >
                                                Editar / Eliminar
                                            </button>
                                        </div>
                                        <p className="text-sm font-bold text-white uppercase">
                                            Motivo: {REASON_LABELS[selectedDayData.protection.reason] || selectedDayData.protection.reason}
                                        </p>
                                        {selectedDayData.protection.notes && (
                                            <p className="text-xs text-white/60 italic">
                                                "{selectedDayData.protection.notes}"
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={() => setSelectedDayData(null)}
                                className="w-full py-3 bg-white/5 hover:bg-white/10 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer"
                            >
                                Cerrar
                            </button>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </Card>
    );
};

export default WorkoutHeatmap;
