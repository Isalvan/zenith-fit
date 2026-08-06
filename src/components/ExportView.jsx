import React, { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, getDocs, orderBy, doc, getDoc, setDoc } from 'firebase/firestore';
import { Settings2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// UI Components
import { Badge } from './ui/Badge';
import { EXERCISES } from '../db/exercises';

// Modular Components
import UserProfileSettings from './settings/UserProfileSettings';
import DataLab from './settings/DataLab';
import LibraryManager from './settings/LibraryManager';
import { useToast } from './ui/Toast';
import { getSetCompletionTimestamp, getEligiblePREntries } from '../utils/setMetrics';

const ExportView = () => {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('preferences');
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setIsExporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  const [weeklyTarget, setWeeklyTarget] = useState(4);
  const [notificationEnabled, setNotificationEnabled] = useState(false);
  const [notificationTime, setNotificationTime] = useState('18:00');
  const [notificationDays, setNotificationDays] = useState([1, 2, 3, 4, 5, 6, 0]); // 0=Sun, 1=Mon...
  const [mcpKey, setMcpKey] = useState('');
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [dateRange, setDateRange] = useState('all');
  const [lastNCount, setLastNCount] = useState('5');
  const [selectedMuscles, setSelectedMuscles] = useState([...Object.keys(EXERCISES), 'OTROS']);
  const [selectedStats, setSelectedStats] = useState(['volumen_total', 'repeticiones_totales', 'rpe_promedio', 'frecuencia_semanal']);
  const [selectedExercises, setSelectedExercises] = useState([]);

  const [presets, setPresets] = useState([]);
  const [activePresetName, setActivePresetName] = useState('');
  const [weightEntries, setWeightEntries] = useState([]);

  const [customExercises, setCustomExercises] = useState([]);

  useEffect(() => {
    const fetchData = async () => {
      if (!auth.currentUser) return;
      try {
        const settingsRef = doc(db, 'user_settings', auth.currentUser.uid);
        const settingsSnap = await getDoc(settingsRef);

        // Fetch custom exercises to map muscle groups & types correctly
        const qCustom = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
        const customSnap = await getDocs(qCustom);
        const customDocs = customSnap.docs.map(d => d.data());
        setCustomExercises(customDocs);

        const q = query(collection(db, 'workouts'), where('userId', '==', auth.currentUser.uid), orderBy('createdAt', 'desc'));
        const querySnapshot = await getDocs(q);
        const data = querySnapshot.docs.map(document => ({
          id: document.id,
          ...document.data(),
          createdAt: document.data().createdAt?.toDate() || new Date()
        }));
        setWorkouts(data);

        try {
          const weightRef = collection(db, 'weight_logs', auth.currentUser.uid, 'entries');
          const weightSnap = await getDocs(query(weightRef, orderBy('date', 'asc')));
          setWeightEntries(weightSnap.docs.map(d => ({ id: d.id, ...d.data() })));
        } catch (err) {
          console.warn('No weight log entries:', err);
        }

        const uniqueEx = new Set();
        const uniqueMuscles = new Set(Object.keys(EXERCISES));

        // Pre-map for fallback (static + custom)
        const exerciseToMuscleMap = {};
        Object.values(EXERCISES).flat().forEach(ex => exerciseToMuscleMap[ex.name.toUpperCase()] = ex.muscle);
        customDocs.forEach(ex => {
          if (ex.name) exerciseToMuscleMap[ex.name.toUpperCase()] = ex.muscle;
        });

        data.forEach(w => w.exercises?.forEach(ex => {
            if (ex.name) uniqueEx.add(ex.name.trim());
            const exNameClean = ex.name ? ex.name.trim() : '';
            const m = ex.muscle || ex.muscleGroup || exerciseToMuscleMap[exNameClean.toUpperCase()] || 'OTROS';
            uniqueMuscles.add(m);
        }));

        setSelectedExercises(Array.from(uniqueEx));
        setSelectedMuscles(Array.from(uniqueMuscles));

        const savedPresets = JSON.parse(localStorage.getItem('zenith_export_presets') || '[]');
        setPresets(savedPresets);
        if (settingsSnap.exists()) {
            const data = settingsSnap.data();
            if (data.weeklyTarget) setWeeklyTarget(data.weeklyTarget);
            if (data.notificationEnabled !== undefined) setNotificationEnabled(data.notificationEnabled);
            if (data.notificationTime) setNotificationTime(data.notificationTime);
            if (data.notificationDays) setNotificationDays(data.notificationDays);
            if (data.mcpKey) setMcpKey(data.mcpKey);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const savePreferences = async () => {
      if (!auth.currentUser) return;
      setSavingPrefs(true);
      try {
          const settingsRef = doc(db, 'user_settings', auth.currentUser.uid);
          await setDoc(settingsRef, {
              weeklyTarget: Number(weeklyTarget) || 4,
              notificationEnabled,
              notificationTime,
              notificationDays,
              mcpKey,
              updatedAt: new Date()
          }, { merge: true });
          toast('Preferencias guardadas.', 'success');
      } catch (e) {
          console.error(e);
      } finally {
          setSavingPrefs(false);
      }
  };

  const toggleSelection = (list, setList, item) => {
    if (list.includes(item)) setList(list.filter(i => i !== item));
    else setList([...list, item]);
  };

  const generateExportData = () => {
    const now = new Date();
    const SET_TYPE_MAP = { W: 'calentamiento', R: 'efectiva', F: 'al_fallo' };

    // Lunes 00:00 de la semana ISO actual (para 'this_week')
    const isoMonday = new Date(now);
    const dow = isoMonday.getDay();
    const diffToMonday = dow === 0 ? 6 : dow - 1;
    isoMonday.setDate(isoMonday.getDate() - diffToMonday);
    isoMonday.setHours(0, 0, 0, 0);

    // workouts viene desc por createdAt (ver fetchData)
    let filtered = [...workouts];
    if (dateRange === '30d') {
        filtered = filtered.filter(w => (now - w.createdAt) < 30 * 86400000);
    } else if (dateRange === '90d') {
        filtered = filtered.filter(w => (now - w.createdAt) < 90 * 86400000);
    } else if (dateRange === 'this_week') {
        filtered = filtered.filter(w => w.createdAt >= isoMonday);
    } else if (dateRange === 'lastN') {
        const parsed = parseInt(lastNCount, 10);
        const n = !isNaN(parsed) && parsed >= 1 ? parsed : 5;
        filtered = filtered.slice(0, n);
    }

    filtered.sort((a, b) => a.createdAt - b.createdAt);
    const firstWorkoutDate = filtered.length > 0 ? filtered[0].createdAt : now;

    const exerciseToMuscle = {};
    const exerciseToType = {};
    Object.values(EXERCISES).flat().forEach(ex => {
        exerciseToMuscle[ex.name.toUpperCase()] = ex.muscle;
        exerciseToType[ex.name.toUpperCase()] = ex.type;
    });
    customExercises.forEach(ex => {
        if (ex.name) {
            exerciseToMuscle[ex.name.toUpperCase()] = ex.muscle;
            exerciseToType[ex.name.toUpperCase()] = ex.type;
        }
    });

    // Índice de pesos corporales ordenado asc por fecha (YYYY-MM-DD)
    const weightsSorted = [...weightEntries]
        .map(e => ({ date: e.date, kg: Number(e.weight) || null }))
        .filter(e => e.date && e.kg)
        .sort((a, b) => a.date.localeCompare(b.date));
    const weightForDate = (isoDate) => {
        let match = null;
        for (const e of weightsSorted) {
            if (e.date <= isoDate) match = e; else break;
        }
        return match ? match.kg : null;
    };

    const parseTs = (ts) => {
        if (!ts) return null;
        if (typeof ts === 'number') return ts;
        if (ts instanceof Date) return ts.getTime();
        if (typeof ts === 'string') {
            if (ts.includes(':')) {
                const parts = ts.split(':').map(Number);
                if (parts.length >= 2) return (parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0)) * 1000;
            }
            const d = new Date(ts);
            if (!isNaN(d.getTime())) return d.getTime();
        }
        return null;
    };

    let totalVolumeGlobal = 0;
    let totalRepsGlobal = 0;
    const prs_historicos = {};

    const sesiones_detalle = filtered.map(w => {
        const diffTime = Math.abs(w.createdAt - firstWorkoutDate);
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        const weekNum = Math.floor(diffDays / 7) + 1;
        const fechaIsoStr = w.createdAt.toISOString().split('T')[0];

        const isCardio = w.sessionType === 'cardio';

        let exercises = [];
        if (!isCardio) {
            exercises = w.exercises?.filter(ex => {
                const exNameClean = ex.name ? ex.name.trim() : '';
                const muscle = ex.muscle || ex.muscleGroup || exerciseToMuscle[exNameClean.toUpperCase()] || 'OTROS';
                const isMuscleSelected = selectedMuscles.includes(muscle);
                const isExerciseSelected = selectedExercises.some(sEx => sEx && sEx.trim().toUpperCase() === exNameClean.toUpperCase());
                return isMuscleSelected && isExerciseSelected;
            }) || [];
        }

        let sessionVolume = 0;
        let sessionRpeSum = 0;
        let sessionRpeCount = 0;

        const ejercicios_procesados = exercises.map(ex => {
            const rawSets = ex.sets || [];
            const series_procesadas = rawSets.map((s, idx) => {
                const peso = Number(s.weight) || 0;
                const reps = Number(s.reps) || 0;
                const rpe = Number(s.rpe) || null;
                const tipo_serie = SET_TYPE_MAP[s.setType] || 'efectiva';

                if (rpe !== null && rpe >= 1 && rpe <= 10) {
                    sessionRpeSum += rpe;
                    sessionRpeCount += 1;
                }

                let rm_estimado = null;
                if (peso > 0 && reps > 0) {
                    let rir = 0;
                    if (rpe !== null && rpe >= 1 && rpe <= 10) rir = 10 - rpe;
                    const repeticiones_efectivas = reps + rir;
                    if (repeticiones_efectivas <= 30) rm_estimado = Math.round(peso * (36 / (37 - repeticiones_efectivas)));
                }

                if (!prs_historicos[ex.name]) {
                    prs_historicos[ex.name] = { peso_max_kg: 0, entrada_peso_max: 'Principal', "1rm_max_kg": 0, entrada_1rm_max: 'Principal', ultima_vez: "" };
                }

                const eligibleEntries = getEligiblePREntries(s);
                eligibleEntries.forEach(entry => {
                    const e_peso = entry.weight;
                    const e_reps = entry.reps;
                    let e_rm = null;
                    if (e_peso > 0 && e_reps > 0) {
                        let rir = 0;
                        if (entry.rpe !== null && entry.rpe >= 1 && entry.rpe <= 10) rir = 10 - entry.rpe;
                        const effReps = e_reps + rir;
                        if (effReps <= 30) e_rm = Math.round(e_peso * (36 / (37 - effReps)));
                    }
                    if (e_peso > prs_historicos[ex.name].peso_max_kg) {
                        prs_historicos[ex.name].peso_max_kg = e_peso;
                        prs_historicos[ex.name].entrada_peso_max = entry.label;
                    }
                    if (e_rm > prs_historicos[ex.name]["1rm_max_kg"]) {
                        prs_historicos[ex.name]["1rm_max_kg"] = e_rm;
                        prs_historicos[ex.name].entrada_1rm_max = entry.label;
                    }
                    prs_historicos[ex.name].ultima_vez = fechaIsoStr;
                });

                const drops_procesadas = (s.drops || []).map((d, dIdx) => {
                    const d_peso = Number(d.weight) || 0;
                    const d_reps = Number(d.reps) || 0;
                    const d_rpe = Number(d.rpe) || null;
                    if (d_rpe !== null && d_rpe >= 1 && d_rpe <= 10) {
                        sessionRpeSum += d_rpe;
                        sessionRpeCount += 1;
                    }
                    sessionVolume += (d_peso * d_reps);
                    totalRepsGlobal += d_reps;

                    let d_rm = null;
                    if (d_peso > 0 && d_reps > 0) {
                        let rir = 0;
                        if (d_rpe !== null && d_rpe >= 1 && d_rpe <= 10) rir = 10 - d_rpe;
                        const effReps = d_reps + rir;
                        if (effReps <= 30) d_rm = Math.round(d_peso * (36 / (37 - effReps)));
                    }

                    return {
                        id: d.id,
                        peso_kg: d_peso,
                        repeticiones_completadas: d_reps,
                        esfuerzo: d_rpe,
                        escala_esfuerzo: s.effortScale || w.effortScale || 'RPE',
                        target_rpe: d.targetRpe || null,
                        "1rm_estimado_kg": d_rm
                    };
                });

                sessionVolume += (peso * reps);
                totalRepsGlobal += reps;

                let descanso_previo_segundos = null;
                if (idx > 0) {
                    const prevTimestamp = getSetCompletionTimestamp(rawSets[idx - 1]);
                    const tPrev = parseTs(prevTimestamp);
                    const tCurr = parseTs(s.timestamp);
                    if (tPrev && tCurr && tCurr > tPrev) {
                        const diffSec = Math.round((tCurr - tPrev) / 1000);
                        if (diffSec > 0 && diffSec < 3600) descanso_previo_segundos = diffSec;
                    }
                }

                const activeScale = s.effortScale || w.effortScale || 'RPE';

                return {
                    setKind: s.setKind || (drops_procesadas.length > 0 ? 'dropset' : 'normal'),
                    setType: s.setType || 'R',
                    tipo_serie,
                    peso_kg: peso,
                    repeticiones_completadas: reps,
                    esfuerzo: rpe,
                    target_rpe: s.targetRpe || null,
                    escala_esfuerzo: activeScale,
                    esfuerzo_rpe: rpe,
                    "1rm_estimado_kg": rm_estimado,
                    hora_registro: s.timestamp || null,
                    descanso_previo_segundos,
                    ...(drops_procesadas.length > 0 ? { drops: drops_procesadas } : {})
                };
            });

            // Calcular hora de fin del ejercicio y descansos
            let hora_fin = null;
            if (rawSets.length > 0) {
                hora_fin = getSetCompletionTimestamp(rawSets[rawSets.length - 1]);
            }

            return {
                nombre_ejercicio: ex.name,
                grupo_muscular: ex.muscle || ex.muscleGroup || exerciseToMuscle[ex.name.toUpperCase()] || 'OTROS',
                etiqueta_equipo: ex.type || exerciseToType[ex.name.toUpperCase()] || null,
                hora_finalizacion: hora_fin,
                series: series_procesadas
            };
        });

        totalVolumeGlobal += sessionVolume;

        const duracion_minutos = (() => {
            if (w.startTime && w.endTime) {
                const [sh, sm] = w.startTime.split(':').map(Number);
                const [eh, em] = w.endTime.split(':').map(Number);
                let diff = (eh * 60 + em) - (sh * 60 + sm);
                if (diff < 0) diff += 24 * 60;
                return diff;
            }
            return w.duration || (isCardio ? w.cardioStats?.duration : null) || null;
        })();

        const rpe_promedio_sesion = sessionRpeCount > 0 ? Math.round((sessionRpeSum / sessionRpeCount) * 10) / 10 : null;
        const densidad_volumen_kg_min = (duracion_minutos && duracion_minutos > 0 && sessionVolume > 0) ? Math.round((sessionVolume / duracion_minutos) * 10) / 10 : null;

        return {
            id_sesion: w.id,
            fecha: fechaIsoStr,
            sessionType: w.sessionType || 'strength',
            etiqueta_temporal: `Semana ${weekNum}`,
            mesociclo_relativo: weekNum,
            contexto: {
                hora_entrada: w.startTime || null,
                hora_salida: w.endTime || null,
                duracion_minutos,
                rpe_promedio_sesion,
                densidad_volumen_kg_min,
                notas_atleta: w.notes || null,
                volumen_sesion_kg: sessionVolume,
                peso_corporal_kg: weightForDate(fechaIsoStr)
            },
            cardioStats: isCardio ? w.cardioStats || null : null,
            ejercicios: isCardio ? [] : ejercicios_procesados
        };
    }).filter(w => w.sessionType === 'cardio' || w.ejercicios.length > 0);

    // Cutoff para weight_logs alineado con el rango
    let weightCutoffDate = null;
    if (dateRange === '30d') weightCutoffDate = new Date(now - 30 * 86400000);
    else if (dateRange === '90d') weightCutoffDate = new Date(now - 90 * 86400000);
    else if (dateRange === 'this_week') weightCutoffDate = isoMonday;
    else if (dateRange === 'lastN') {
        if (sesiones_detalle.length > 0) {
            const [y, m, d] = sesiones_detalle[0].fecha.split('-').map(Number);
            weightCutoffDate = new Date(y, m - 1, d);
        } else {
            weightCutoffDate = now;
        }
    }

    const filteredWeights = weightEntries.filter(e => {
        if (!weightCutoffDate) return true;
        const [y, m, d] = (e.date || '').split('-').map(Number);
        if (!y) return false;
        return new Date(y, m - 1, d) >= weightCutoffDate;
    }).map(e => ({ fecha: e.date, peso_kg: Number(e.weight) || null, nota: e.note || null }));

    // Cálculo de peso tendencial de los últimos 7 días
    let pesoTendencial7d = null;
    if (weightEntries.length > 0) {
        const sortedAll = [...weightEntries].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        const lastEntry = sortedAll[sortedAll.length - 1];
        if (lastEntry && lastEntry.date) {
            const [ly, lm, ld] = lastEntry.date.split('-').map(Number);
            const lastDate = new Date(ly, lm - 1, ld);
            const cutoff7d = new Date(lastDate);
            cutoff7d.setDate(cutoff7d.getDate() - 7);

            const last7dDocs = sortedAll.filter(e => {
                const [ey, em, ed] = (e.date || '').split('-').map(Number);
                if (!ey) return false;
                const d = new Date(ey, em - 1, ed);
                return d >= cutoff7d && d <= lastDate;
            });
            if (last7dDocs.length > 0) {
                const sum = last7dDocs.reduce((acc, curr) => acc + (Number(curr.weight) || 0), 0);
                pesoTendencial7d = Number((sum / last7dDocs.length).toFixed(1));
            }
        }
    }

    const exportObject = {
        meta: {
            formato: "Zenith_AI_Context_V2",
            generado_el: new Date().toISOString(),
            filtros_aplicados: {
                rango: dateRange,
                lastN_count: dateRange === 'lastN' ? Number(lastNCount) || null : null,
                musculos: selectedMuscles
            }
        },
        configuracion_atleta: {
            objetivo_sesiones_semanales: Number(weeklyTarget) || 4,
            notificaciones_activadas: !!notificationEnabled,
            hora_notificacion: notificationTime || '18:00',
            dias_notificacion: notificationDays || [1, 2, 3, 4, 5, 6, 0]
        },
        resumen_historico: { total_sesiones_analizadas: sesiones_detalle.length, fecha_inicio: sesiones_detalle.length > 0 ? sesiones_detalle[0].fecha : null, fecha_fin: sesiones_detalle.length > 0 ? sesiones_detalle[sesiones_detalle.length - 1].fecha : null, prs_historicos: prs_historicos },
        sesiones_detalle: sesiones_detalle,
        peso_corporal: {
            total_registros: filteredWeights.length,
            primer_registro: filteredWeights[0] || null,
            ultimo_registro: filteredWeights[filteredWeights.length - 1] || null,
            peso_tendencial_7d_kg: pesoTendencial7d,
            historial: filteredWeights,
        }
    };

    if (selectedStats.includes('volumen_total')) exportObject.resumen_historico.volumen_acumulado_kg = totalVolumeGlobal;
    if (selectedStats.includes('repeticiones_totales')) exportObject.resumen_historico.repeticiones_totales = totalRepsGlobal;

    return exportObject;
  };

  const generateMarkdownExport = () => {
    const exportObject = generateExportData();
    const { meta, configuracion_atleta, resumen_historico, sesiones_detalle, peso_corporal } = exportObject;

    let md = `# ZenithFit — Reporte de Entrenamiento\n\n`;

    // Cabecera meta
    const headerParts = [
      `Generado: ${new Date(meta.generado_el).toLocaleString()}`,
      `Sesiones: ${resumen_historico.total_sesiones_analizadas}`,
      `Rango: ${meta.filtros_aplicados.rango}`
    ];
    if (meta.filtros_aplicados.lastN_count) headerParts.push(`Últimos N: ${meta.filtros_aplicados.lastN_count}`);
    md += headerParts.join(' | ') + `\n`;
    if (resumen_historico.fecha_inicio && resumen_historico.fecha_fin) {
      md += `Periodo: ${resumen_historico.fecha_inicio} → ${resumen_historico.fecha_fin}\n`;
    }
    if (meta.filtros_aplicados.musculos?.length) {
      md += `Músculos: ${meta.filtros_aplicados.musculos.join(', ')}\n`;
    }
    md += `\n`;

    // Configuración del atleta
    if (configuracion_atleta) {
      md += `## Configuración del Atleta\n`;
      md += `- Objetivo semanal: ${configuracion_atleta.objetivo_sesiones_semanales} sesiones\n`;
      md += `- Notificaciones: ${configuracion_atleta.notificaciones_activadas ? `Activadas (${configuracion_atleta.hora_notificacion})` : 'Desactivadas'}\n\n`;
    }

    // Resumen histórico
    md += `## Resumen histórico\n`;
    if (resumen_historico.volumen_acumulado_kg !== undefined) md += `- Volumen acumulado: ${resumen_historico.volumen_acumulado_kg}kg\n`;
    if (resumen_historico.repeticiones_totales !== undefined) md += `- Repeticiones totales: ${resumen_historico.repeticiones_totales}\n`;
    md += `\n`;

    // Peso corporal
    if (peso_corporal?.historial?.length) {
      md += `## Peso corporal\n`;
      const pcLine = [`Registros: ${peso_corporal.total_registros}`];
      if (peso_corporal.primer_registro) pcLine.push(`Inicial: ${peso_corporal.primer_registro.peso_kg}kg (${peso_corporal.primer_registro.fecha})`);
      if (peso_corporal.ultimo_registro) pcLine.push(`Último: ${peso_corporal.ultimo_registro.peso_kg}kg (${peso_corporal.ultimo_registro.fecha})`);
      if (peso_corporal.peso_tendencial_7d_kg) pcLine.push(`Tendencial (7D): ${peso_corporal.peso_tendencial_7d_kg}kg`);
      md += pcLine.join(' | ') + `\n\n`;
      md += `| Fecha | Peso | Nota |\n| :--- | :--- | :--- |\n`;
      peso_corporal.historial.forEach(w => {
        md += `| ${w.fecha} | ${w.peso_kg}kg | ${w.nota || ''} |\n`;
      });
      md += `\n`;
    }

    // PRs
    if (Object.keys(resumen_historico.prs_historicos || {}).length) {
      md += `## Récords (PRs)\n`;
      md += `| Ejercicio | Peso Máx | Origen Peso | 1RM Est. | Origen 1RM | Última Vez |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n`;
      Object.entries(resumen_historico.prs_historicos).forEach(([name, pr]) => {
        md += `| ${name} | ${pr.peso_max_kg}kg | ${pr.entrada_peso_max || 'Principal'} | ${pr["1rm_max_kg"]}kg | ${pr.entrada_1rm_max || 'Principal'} | ${pr.ultima_vez} |\n`;
      });
      md += `\n`;
    }

    // Detalle de sesiones
    md += `## Detalle de Sesiones\n\n`;
    sesiones_detalle.forEach(s => {
      md += `### ${s.fecha} — ${s.etiqueta_temporal} (Mesociclo ${s.mesociclo_relativo})\n`;
      md += `ID: ${s.id_sesion}\n`;

      const ctxLine = [];
      if (s.contexto.duracion_minutos != null) ctxLine.push(`Duración: ${s.contexto.duracion_minutos} min`);
      ctxLine.push(`Volumen: ${s.contexto.volumen_sesion_kg}kg`);
      if (s.contexto.rpe_promedio_sesion != null) ctxLine.push(`RPE Medio: ${s.contexto.rpe_promedio_sesion}`);
      if (s.contexto.densidad_volumen_kg_min != null) ctxLine.push(`Densidad: ${s.contexto.densidad_volumen_kg_min} kg/min`);
      if (s.contexto.peso_corporal_kg != null) ctxLine.push(`Peso corporal: ${s.contexto.peso_corporal_kg}kg`);
      md += ctxLine.join(' | ') + `\n`;
      if (s.contexto.notas_atleta) md += `Notas: ${s.contexto.notas_atleta}\n`;
      md += `\n`;

      if (s.sessionType === 'cardio' && s.cardioStats) {
        md += `#### Sesión de Cardio: ${s.cardioStats.type || 'General'}\n`;
        md += `| Métrica | Valor |\n`;
        md += `| :--- | :--- |\n`;
        if (s.cardioStats.duration) md += `| Duración | ${s.cardioStats.duration} min |\n`;
        if (s.cardioStats.distance) md += `| Distancia | ${s.cardioStats.distance} km |\n`;
        if (s.cardioStats.calories) md += `| Calorías | ${s.cardioStats.calories} kcal |\n`;
        if (s.cardioStats.heartRate) md += `| Frecuencia Cardíaca | ${s.cardioStats.heartRate} ppm |\n`;
        if (s.cardioStats.steps) md += `| Pasos | ${s.cardioStats.steps} |\n`;
        md += `\n`;
      } else {
        s.ejercicios.forEach(ex => {
          const tag = ex.etiqueta_equipo ? ` [${ex.etiqueta_equipo}]` : '';
          const horaFinTag = ex.hora_finalizacion ? ` (Fin: ${ex.hora_finalizacion})` : '';
          const escalaHeader = s.effortScale || 'Esfuerzo';
          md += `#### ${ex.nombre_ejercicio} — ${ex.grupo_muscular}${tag}${horaFinTag}\n`;
          md += `| # | Tipo | Hora | Peso | Reps | ${escalaHeader} | 1RM Est. | Descanso Prev. |\n`;
          md += `| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |\n`;
          (ex.series || []).forEach((ser, i) => {
            const descStr = ser.descanso_previo_segundos != null ? `${ser.descanso_previo_segundos}s` : '-';
            const valEsfuerzo = ser.esfuerzo != null ? `${ser.esfuerzo} (${ser.escala_esfuerzo || 'RPE'})` : (ser.esfuerzo_rpe ?? '');
            md += `| ${i + 1} | ${ser.tipo_serie} | ${ser.hora_registro ?? '-'} | ${ser.peso_kg}kg | ${ser.repeticiones_completadas} | ${valEsfuerzo} | ${ser["1rm_estimado_kg"] ?? ''}${ser["1rm_estimado_kg"] != null ? 'kg' : ''} | ${descStr} |\n`;

            if (ser.drops && ser.drops.length > 0) {
                ser.drops.forEach((d, dIdx) => {
                    const dValEsfuerzo = d.esfuerzo != null ? `${d.esfuerzo} (${d.escala_esfuerzo || 'RPE'})` : '';
                    const dRmStr = d["1rm_estimado_kg"] != null ? `${d["1rm_estimado_kg"]}kg` : '';
                    md += `| ↳ D${dIdx + 1} | drop | - | ${d.peso_kg}kg | ${d.repeticiones_completadas} | ${dValEsfuerzo} | ${dRmStr} | - |\n`;
                });
            }
          });
          md += `\n`;
        });
      }

      md += `---\n\n`;
    });

    return md;
  };

  const handleExportMarkdown = () => {
    setIsExporting(true);
    const md = generateMarkdownExport();
    const dataStr = "data:text/markdown;charset=utf-8," + encodeURIComponent(md);
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `zenith_ai_export_${new Date().getTime()}.md`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
    setIsExporting(false);
  };

  const handleExport = () => {
    setIsExporting(true);
    const exportObject = generateExportData();
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportObject, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `zenith_ai_export_${new Date().getTime()}.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
    setIsExporting(false);
  };

  const handleCopy = async () => {
    setIsExporting(true);
    const exportObject = generateExportData();
    try {
        await navigator.clipboard.writeText(JSON.stringify(exportObject, null, 2));
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    } catch (err) {
        console.error(err);
    } finally { setIsExporting(false); }
  };

  const handleCopyMarkdown = async () => {
    setIsExporting(true);
    const md = generateMarkdownExport();
    try {
        await navigator.clipboard.writeText(md);
        setCopiedMarkdown(true);
        setTimeout(() => setCopiedMarkdown(false), 2000);
    } catch (err) {
        console.error(err);
    } finally { setIsExporting(false); }
  };

  const savePreset = () => {
    if (!activePresetName) return toast("Escribe un nombre para el preset.", 'warning');
    const newPreset = { name: activePresetName, dateRange, lastNCount, selectedMuscles, selectedStats, selectedExercises };
    const updatedPresets = [...presets.filter(p => p.name !== activePresetName), newPreset];
    setPresets(updatedPresets);
    localStorage.setItem('zenith_export_presets', JSON.stringify(updatedPresets));
  };

  const loadPreset = (p) => {
    setDateRange(p.dateRange);
    if (p.lastNCount) setLastNCount(p.lastNCount);
    setSelectedMuscles(p.selectedMuscles);
    setSelectedStats(p.selectedStats);
    setSelectedExercises(p.selectedExercises);
    setActivePresetName(p.name);
  };

  const getAllUniqueExercises = () => {
    const set = new Set();
    workouts.forEach(w => w.exercises?.forEach(ex => {
      if (ex.name) set.add(ex.name.trim());
    }));
    return Array.from(set).sort();
  };

  const getAllUniqueMuscles = () => {
    const set = new Set(Object.keys(EXERCISES));
    const exerciseToMuscleMap = {};
    Object.values(EXERCISES).flat().forEach(ex => exerciseToMuscleMap[ex.name.trim().toUpperCase()] = ex.muscle);
    customExercises.forEach(ex => {
      if (ex.name) exerciseToMuscleMap[ex.name.trim().toUpperCase()] = ex.muscle;
    });

    workouts.forEach(w => w.exercises?.forEach(ex => {
        const exNameClean = ex.name ? ex.name.trim() : '';
        const m = ex.muscle || ex.muscleGroup || exerciseToMuscleMap[exNameClean.toUpperCase()] || 'OTROS';
        set.add(m);
    }));
    return Array.from(set);
  };

  if (loading) return null;

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-[5%] py-8 md:py-16 pb-32 select-none text-left">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8 md:mb-12 text-center md:text-left">
        <div className="flex items-center justify-center md:justify-start gap-2 mb-4">
            <Settings2 size={14} className="text-accent" />
            <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] font-black uppercase">System Preferences</Badge>
        </div>
        <h1 className="text-4xl md:text-8xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
          CONTROL<br/>CENTER.
        </h1>
      </motion.div>

      <div className="flex bg-white/5 p-1.5 rounded-2xl mb-8 md:mb-12 max-w-lg mx-auto md:mx-0">
        <button onClick={() => setActiveTab('preferences')} className={`flex-1 py-3 text-[0.65rem] md:text-xs font-black uppercase tracking-widest rounded-xl transition-all ${activeTab === 'preferences' ? 'bg-accent text-black shadow-[0_0_20px_rgba(var(--accent-rgb),0.3)]' : 'text-white/40 hover:text-white'}`}>Atleta</button>
        <button onClick={() => setActiveTab('library')} className={`flex-1 py-3 text-[0.65rem] md:text-xs font-black uppercase tracking-widest rounded-xl transition-all ${activeTab === 'library' ? 'bg-accent text-black shadow-[0_0_20px_rgba(var(--accent-rgb),0.3)]' : 'text-white/40 hover:text-white'}`}>Biblioteca</button>
        <button onClick={() => setActiveTab('export')} className={`flex-1 py-3 text-[0.65rem] md:text-xs font-black uppercase tracking-widest rounded-xl transition-all ${activeTab === 'export' ? 'bg-accent text-black shadow-[0_0_20px_rgba(var(--accent-rgb),0.3)]' : 'text-white/40 hover:text-white'}`}>Data Lab</button>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'preferences' ? (
            <UserProfileSettings
                weeklyTarget={weeklyTarget}
                setWeeklyTarget={setWeeklyTarget}
                notificationEnabled={notificationEnabled}
                setNotificationEnabled={setNotificationEnabled}
                notificationTime={notificationTime}
                setNotificationTime={setNotificationTime}
                notificationDays={notificationDays}
                setNotificationDays={setNotificationDays}
                mcpKey={mcpKey}
                setMcpKey={setMcpKey}
                onSave={savePreferences}
                isSaving={savingPrefs}
            />
        ) : activeTab === 'library' ? (
            <LibraryManager />
        ) : (
            <DataLab
                dateRange={dateRange} setDateRange={setDateRange}
                lastNCount={lastNCount} setLastNCount={setLastNCount}
                selectedStats={selectedStats} toggleStat={(s) => toggleSelection(selectedStats, setSelectedStats, s)}
                availableMuscles={getAllUniqueMuscles()}
                selectedMuscles={selectedMuscles} toggleMuscle={(m) => toggleSelection(selectedMuscles, setSelectedMuscles, m)}
                uniqueExercises={getAllUniqueExercises()}
                selectedExercises={selectedExercises} toggleExercise={(e) => toggleSelection(selectedExercises, setSelectedExercises, e)}
                onExport={handleExport}
                onExportMarkdown={handleExportMarkdown}
                onCopy={handleCopy}
                onCopyMarkdown={handleCopyMarkdown}
                exporting={exporting}
                copied={copied}
                copiedMarkdown={copiedMarkdown}
                activePresetName={activePresetName} setActivePresetName={setActivePresetName} onSavePreset={savePreset}
                presets={presets} onLoadPreset={loadPreset}
                onRemovePreset={(n) => {
                    const upd = presets.filter(pr => pr.name !== n);
                    setPresets(upd);
                    localStorage.setItem('zenith_export_presets', JSON.stringify(upd));
                }}
                exercisesMap={EXERCISES}
            />
        )}
      </AnimatePresence>
    </div>
  );
};

export default ExportView;
