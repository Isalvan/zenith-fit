function getValOrFallback(val, fallback = null) {
    if (val === null || val === undefined || val === '') return fallback;
    return val;
}

function calculateAge(birthDate) {
    if (!birthDate) return null;
    const today = new Date();
    const birth = new Date(birthDate);
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
        age--;
    }
    return age;
}

function formatProfileToMarkdown(profile) {
    if (!profile) return "No se ha configurado el perfil de usuario.";

    let md = "# 👤 Perfil del Atleta ZenithFit\n";
    const age = calculateAge(profile.birthDate);

    md += `\n### 🧬 Datos Físicos\n`;
    md += `- **Edad:** ${age ? `${age} años` : 'No especificada'} (${profile.birthDate || 'N/A'})\n`;
    md += `- **Peso:** ${profile.weight || 'N/A'} kg\n`;
    md += `- **Altura:** ${profile.height || 'N/A'} cm\n`;

    md += `\n### 🎯 Objetivos y Planificación\n`;
    md += `- **Meta Principal:** ${profile.goal || 'No definida'}\n`;

    const daysMap = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 0: 'Domingo' };
    const availableDays = profile.availableDays?.map(d => daysMap[d]).join(', ') || 'No especificados';
    md += `- **Días disponibles para entrenar:** ${availableDays}\n`;
    md += `- **Objetivo semanal de sesiones:** ${profile.weeklyTarget || 'No definido'}\n`;

    md += `\n### ⚠️ Salud y Restricciones\n`;
    md += `- **Lesiones / Molestias:** ${profile.injuries || 'Ninguna reportada.'}\n`;

    md += `\n### 📝 Notas Adicionales\n`;
    md += `> ${profile.description || 'Sin notas adicionales.'}\n`;

    return md;
}

function normalizeMcpSet(s) {
    if (!s) return null;
    let rawDrops = Array.isArray(s.drops) ? s.drops : [];
    let drops = rawDrops.map(d => ({
        targetRpe: getValOrFallback(d.targetRpe, getValOrFallback(d.rpe, null)),
        weight: d.weight !== undefined ? d.weight : null,
        reps: d.reps !== undefined ? d.reps : null,
        rpe: d.rpe !== undefined ? d.rpe : null
    }));

    if (drops.length > 14) {
        drops = drops.slice(0, 14);
    }

    let setKind = s.setKind;
    if (setKind !== 'normal' && setKind !== 'dropset') {
        setKind = drops.length > 0 ? 'dropset' : 'normal';
    }

    if (setKind === 'dropset' && drops.length === 0) {
        drops = [{ targetRpe: getValOrFallback(s.targetRpe, getValOrFallback(s.rpe, null)) }];
    }

    let setType = s.setType || 'R';
    if (setKind === 'dropset' && setType === 'W') {
        setType = 'R';
    }

    const targetRpe = getValOrFallback(s.targetRpe, getValOrFallback(s.rpe, null));

    return {
        ...s,
        setKind,
        setType,
        targetRpe,
        reps: s.reps || '',
        weight: s.weight !== undefined ? s.weight : null,
        rpe: s.rpe !== undefined ? s.rpe : null,
        drops
    };
}

function formatWorkoutsToMarkdown(workouts) {
    if (!workouts || workouts.length === 0) return "No hay entrenamientos registrados para este periodo.";

    let md = "# 🚀 ZenithFit Workout History\n";
    workouts.sort((a, b) => (a.createdAt?.toDate?.() || 0) - (b.createdAt?.toDate?.() || 0));

    let totalVolumeGlobal = 0;
    const prs = {};

    workouts.forEach(w => {
        const date = w.createdAt?.toDate?.() ? w.createdAt.toDate().toISOString().split('T')[0] : "Fecha desconocida";
        let sessionVolume = 0;
        md += `\n### 🗓️ ${date}${w.duration ? ` (${w.duration}m)` : ''}\n`;
        if (w.notes) md += `> ${w.notes}\n`;

        if (w.exercises) {
            w.exercises.forEach(ex => {
                md += `- **${ex.name}**:\n`;
                (ex.sets || []).forEach((s, setIdx) => {
                    const weight = Number(s.weight) || 0;
                    const reps = Number(s.reps) || 0;
                    const rpe = s.rpe !== '' && s.rpe !== null && s.rpe !== undefined ? Number(s.rpe) : null;
                    const timestamp = s.timestamp || null;

                    sessionVolume += (weight * reps);

                    const entriesToCompare = [
                        { label: 'Principal', weight, reps, rpe },
                        ...(s.drops || []).map((d, dIdx) => ({
                            label: `D${dIdx + 1}`,
                            weight: Number(d.weight) || 0,
                            reps: Number(d.reps) || 0,
                            rpe: d.rpe !== '' && d.rpe !== null && d.rpe !== undefined ? Number(d.rpe) : null
                        }))
                    ];

                    entriesToCompare.forEach(e => {
                        if (e.weight > 0 && e.reps > 0 && s.setType !== 'W') {
                            let rir = 0;
                            if (e.rpe !== null && e.rpe >= 1 && e.rpe <= 10) rir = 10 - e.rpe;
                            const effReps = e.reps + rir;
                            const rmEst = effReps <= 30 ? Math.round(e.weight * (36 / (37 - effReps))) : e.weight;
                            if (!prs[ex.name]) {
                                prs[ex.name] = { weight: 0, weightOrigin: 'Principal', rm: 0, rmOrigin: 'Principal' };
                            }
                            if (e.weight > prs[ex.name].weight) {
                                prs[ex.name].weight = e.weight;
                                prs[ex.name].weightOrigin = e.label;
                            }
                            if (rmEst > prs[ex.name].rm) {
                                prs[ex.name].rm = rmEst;
                                prs[ex.name].rmOrigin = e.label;
                            }
                        }
                    });

                    const tsStr = timestamp ? ` [${timestamp}]` : '';
                    const rpeStr = rpe !== null ? ` @RPE${rpe}` : '';
                    md += `  - Serie ${setIdx + 1} (Principal): ${weight}kg x ${reps}${rpeStr}${tsStr}\n`;

                    if (s.drops && s.drops.length > 0) {
                        s.drops.forEach((d, dIdx) => {
                            const dWeight = Number(d.weight) || 0;
                            const dReps = Number(d.reps) || 0;
                            const dRpe = d.rpe !== '' && d.rpe !== null && d.rpe !== undefined ? Number(d.rpe) : null;
                            sessionVolume += (dWeight * dReps);
                            const dRpeStr = dRpe !== null ? ` @RPE${dRpe}` : '';
                            md += `    ↳ D${dIdx + 1}: ${dWeight}kg x ${dReps}${dRpeStr}\n`;
                        });
                    }
                });
            });
        }
        md += `**Volumen de la sesión:** ${sessionVolume}kg\n`;
        totalVolumeGlobal += sessionVolume;
    });

    if (Object.keys(prs).length > 0) {
        md += `\n### 🏆 Mapa de PRs Históricos\n`;
        Object.entries(prs).forEach(([exName, data]) => {
            md += `- **${exName}**: Peso máximo: ${data.weight}kg (${data.weightOrigin}) | 1RM estimado: ${data.rm}kg (${data.rmOrigin})\n`;
        });
    }

    md += `\n---\n## 📊 Totales: ${totalVolumeGlobal}kg en ${workouts.length} sesiones.\n`;
    return md;
}

function formatRoutinesToMarkdown(routines) {
    if (!routines || routines.length === 0) return "No tienes rutinas creadas.";

    let md = "# 📋 Tus Rutinas ZenithFit\n";
    routines.forEach(r => {
        md += `\n## ID: ${r.id} | ${r.name}\n`;
        if (r.exercises) {
            r.exercises.forEach(ex => {
                const muscle = ex.muscle || 'OTROS';
                const type = ex.type || 'N/A';
                md += `- **${ex.name}** (${muscle} | ${type}):\n`;

                if (Array.isArray(ex.sets)) {
                    ex.sets.forEach((s, setIdx) => {
                        const norm = normalizeMcpSet(s);
                        const isDropset = norm.setKind === 'dropset';
                        const kindTag = isDropset ? `Dropset (${1 + norm.drops.length} entradas)` : 'Normal';
                        const typeTag = norm.setType === 'W' ? 'W' : norm.setType === 'F' ? 'F' : 'R';
                        const targetRpe = norm.targetRpe !== null && norm.targetRpe !== undefined && norm.targetRpe !== '' ? `@RPE${norm.targetRpe}` : '';

                        md += `  - Serie ${setIdx + 1} [${kindTag}, ${typeTag}]: Principal ${norm.reps ? `${norm.reps} reps ` : ''}${targetRpe}\n`;

                        if (isDropset && norm.drops.length > 0) {
                            norm.drops.forEach((d, dIdx) => {
                                const dTargetRpe = d.targetRpe !== null && d.targetRpe !== undefined && d.targetRpe !== '' ? `@RPE${d.targetRpe}` : '';
                                md += `    ↳ D${dIdx + 1}: ${d.reps ? `${d.reps} reps ` : ''}${dTargetRpe}\n`;
                            });
                        }
                    });
                } else {
                    md += `  ${ex.sets || '?'} series x ${ex.reps || '?'} reps\n`;
                }
            });
        }
    });
    return md;
}

module.exports = {
    getValOrFallback,
    calculateAge,
    formatProfileToMarkdown,
    normalizeMcpSet,
    formatWorkoutsToMarkdown,
    formatRoutinesToMarkdown
};
