const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { CallToolRequestSchema, ListToolsRequestSchema } = require("@modelcontextprotocol/sdk/types.js");
const admin = require("firebase-admin");

// Initialize Firebase Admin
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error("Falta GOOGLE_APPLICATION_CREDENTIALS en el entorno.");
    process.exit(1);
}

if (!process.env.ZENITH_MCP_KEY) {
    console.error("Falta ZENITH_MCP_KEY en el entorno. Genera una desde los Ajustes de ZenithFit.");
    process.exit(1);
}

try {
    admin.initializeApp({
        credential: admin.credential.applicationDefault()
    });
} catch (error) {
    console.error("Error inicializando Firebase Admin:", error);
    process.exit(1);
}

const db = admin.firestore();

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
        targetRpe: d.targetRpe || d.rpe || null,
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
        drops = [{ targetRpe: s.targetRpe || s.rpe || null }];
    }

    let setType = s.setType || 'R';
    if (setKind === 'dropset' && setType === 'W') {
        setType = 'R';
    }

    return {
        ...s,
        setKind,
        setType,
        targetRpe: s.targetRpe || s.rpe || null,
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
                    const rpe = Number(s.rpe) || null;
                    const timestamp = s.timestamp || null;

                    sessionVolume += (weight * reps);

                    const entriesToCompare = [
                        { label: 'Principal', weight, reps, rpe },
                        ...(s.drops || []).map((d, dIdx) => ({ label: `D${dIdx + 1}`, weight: Number(d.weight) || 0, reps: Number(d.reps) || 0, rpe: Number(d.rpe) || null }))
                    ];

                    entriesToCompare.forEach(e => {
                        if (e.weight > 0 && e.reps > 0 && s.setType !== 'W') {
                            let rir = 0;
                            if (e.rpe !== null && e.rpe >= 1 && e.rpe <= 10) rir = 10 - e.rpe;
                            const effReps = e.reps + rir;
                            const rmEst = effReps <= 30 ? Math.round(e.weight * (36 / (37 - effReps))) : e.weight;
                            if (!prs[ex.name]) prs[ex.name] = { weight: 0, rm: 0, origin: 'Principal' };
                            if (e.weight > prs[ex.name].weight) {
                                prs[ex.name].weight = e.weight;
                                prs[ex.name].origin = e.label;
                            }
                            if (rmEst > prs[ex.name].rm) prs[ex.name].rm = rmEst;
                        }
                    });

                    const tsStr = timestamp ? ` [${timestamp}]` : '';
                    md += `  - Serie ${setIdx + 1} (Principal): ${weight}kg x ${reps}${rpe ? ` @RPE${rpe}` : ''}${tsStr}\n`;

                    if (s.drops && s.drops.length > 0) {
                        s.drops.forEach((d, dIdx) => {
                            const dWeight = Number(d.weight) || 0;
                            const dReps = Number(d.reps) || 0;
                            const dRpe = Number(d.rpe) || null;
                            sessionVolume += (dWeight * dReps);
                            md += `    ↳ D${dIdx + 1}: ${dWeight}kg x ${dReps}${dRpe ? ` @RPE${dRpe}` : ''}\n`;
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
            md += `- **${exName}**: ${data.weight}kg (${data.origin}) | 1RM Est: ${data.rm}kg\n`;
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
                        const targetRpe = norm.targetRpe ? `@RPE${norm.targetRpe}` : '';

                        md += `  - Serie ${setIdx + 1} [${kindTag}, ${typeTag}]: Principal ${norm.reps ? `${norm.reps} reps ` : ''}${targetRpe}\n`;

                        if (isDropset && norm.drops.length > 0) {
                            norm.drops.forEach((d, dIdx) => {
                                const dTargetRpe = d.targetRpe ? `@RPE${d.targetRpe}` : '';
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

const server = new Server({
    name: "zenith-mcp",
    version: "1.5.0"
}, {
    capabilities: {
        tools: {}
    }
});

server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
        tools: [
            {
                name: "get_user_profile",
                description: "Obtiene el perfil físico del usuario (peso, altura, edad), sus objetivos, lesiones y disponibilidad semanal.",
                inputSchema: { type: "object", properties: {} }
            },
            {
                name: "get_fitness_history",
                description: "Obtiene el historial de entrenamientos.",
                inputSchema: {
                    type: "object",
                    properties: {
                        limit: { type: "number" },
                        startDate: { type: "string" },
                        endDate: { type: "string" }
                    }
                }
            },
            {
                name: "get_routines",
                description: "Obtiene la lista de tus rutinas guardadas.",
                inputSchema: { type: "object", properties: {} }
            },
            {
                name: "update_routine",
                description: "Crea o actualiza una rutina con máximo detalle (series normales/dropsets, reps, targetRpe, grupo muscular).",
                inputSchema: {
                    type: "object",
                    properties: {
                        routineId: { type: "string", description: "ID de la rutina a modificar (dejar vacío para nueva)." },
                        name: { type: "string", description: "Nombre de la rutina." },
                        exercises: {
                            type: "array",
                            items: {
                                type: "object",
                                properties: {
                                    name: { type: "string" },
                                    muscle: { type: "string", description: "Grupo muscular (PECHO, ESPALDA, etc)." },
                                    type: { type: "string", description: "Tipo de equipo (BARRA, MANCUERNA, etc)." },
                                    sets: {
                                        type: "array",
                                        items: {
                                            type: "object",
                                            properties: {
                                                setKind: { type: "string", description: "'normal' o 'dropset'" },
                                                setType: { type: "string", description: "'W' para calentamiento, 'R' para efectiva, 'F' para fallo." },
                                                reps: { type: "string", description: "Rango de reps (ej: '10' o '8-12')." },
                                                weight: { type: "number", description: "Peso sugerido (opcional)." },
                                                rpe: { type: "string", description: "RPE u objetivo (ej: '8')." },
                                                targetRpe: { type: "string", description: "Target RPE de la serie principal." },
                                                drops: {
                                                    type: "array",
                                                    items: {
                                                        type: "object",
                                                        properties: {
                                                            targetRpe: { type: "string", description: "Target RPE de este drop." },
                                                            weight: { type: "number" },
                                                            reps: { type: "string" },
                                                            rpe: { type: "string" }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                },
                                required: ["name", "sets"]
                            }
                        }
                    },
                    required: ["name", "exercises"]
                }
            }
        ]
    };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const mcpKey = process.env.ZENITH_MCP_KEY;

    const settingsSnapshot = await db.collection('user_settings').where('mcpKey', '==', mcpKey).limit(1).get();
    if (settingsSnapshot.empty) return { content: [{ type: "text", text: "Error: API Key inválida." }], isError: true };
    const userId = settingsSnapshot.docs[0].id;
    const userSettings = settingsSnapshot.docs[0].data();

    switch (request.params.name) {
        case "get_user_profile":
            return { content: [{ type: "text", text: formatProfileToMarkdown(userSettings) }] };

        case "get_fitness_history": {
            let q = db.collection('workouts').where('userId', '==', userId).orderBy('createdAt', 'desc');
            if (request.params.arguments?.startDate) q = q.where('createdAt', '>=', admin.firestore.Timestamp.fromDate(new Date(request.params.arguments.startDate)));
            if (request.params.arguments?.limit) q = q.limit(request.params.arguments.limit);

            const wSnap = await q.get();
            return { content: [{ type: "text", text: formatWorkoutsToMarkdown(wSnap.docs.map(d => d.data())) }] };
        }

        case "get_routines": {
            const rSnap = await db.collection('routines').where('userId', '==', userId).get();
            const routines = rSnap.docs.map(d => ({ id: d.id, ...d.data() }));
            return { content: [{ type: "text", text: formatRoutinesToMarkdown(routines) }] };
        }

        case "update_routine": {
            const { routineId, name, exercises } = request.params.arguments;

            const normalizedExercises = (exercises || []).map(ex => ({
                ...ex,
                sets: (ex.sets || []).map(s => normalizeMcpSet(s))
            }));

            const routineData = {
                userId,
                name,
                exercises: normalizedExercises,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                mcpModified: true
            };

            await db.collection('mcp_change_logs').add({
                userId,
                routineId: routineId || 'NEW',
                action: routineId ? 'UPDATE' : 'CREATE',
                timestamp: admin.firestore.FieldValue.serverTimestamp(),
                details: { routineName: name, exerciseCount: normalizedExercises.length }
            });

            if (routineId) {
                await db.collection('routines').doc(routineId).set(routineData, { merge: true });
            } else {
                await db.collection('routines').add({ ...routineData, createdAt: admin.firestore.FieldValue.serverTimestamp() });
            }

            return { content: [{ type: "text", text: `✅ Rutina '${name}' actualizada con éxito con ${normalizedExercises.length} ejercicios normalizados.` }] };
        }

        default:
            throw new Error("Tool not found");
    }
});

const transport = new StdioServerTransport();
server.connect(transport);
