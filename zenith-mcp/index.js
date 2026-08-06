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

/**
 * Calcula la edad a partir de una fecha de nacimiento (YYYY-MM-DD)
 */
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

/**
 * Formateador de perfil de usuario a Markdown
 */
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

/**
 * Formateador de entrenamientos a Markdown
 */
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
                md += `- **${ex.name}**: `;
                const sets = ex.sets.map(s => {
                    const weight = Number(s.weight) || 0;
                    const reps = Number(s.reps) || 0;
                    const rpe = Number(s.rpe) || null;
                    sessionVolume += (weight * reps);
                    
                    let rm_estimado = null;
                    if (weight > 0 && reps > 0) {
                        let rir = 0;
                        if (rpe !== null && rpe >= 1 && rpe <= 10) rir = 10 - rpe;
                        const effective_reps = reps + rir;
                        if (effective_reps <= 30) rm_estimado = Math.round(weight * (36 / (37 - effective_reps)));
                    }

                    if (!prs[ex.name]) prs[ex.name] = { weight: 0, rm: 0 };
                    if (weight > prs[ex.name].weight) prs[ex.name].weight = weight;
                    if (rm_estimado > prs[ex.name].rm) prs[ex.name].rm = rm_estimado;

                    let sStr = `${weight}kg x ${reps}${rpe ? ` @RPE${rpe}` : ''}`;
                    if (s.drops && s.drops.length > 0) {
                        const dropsStr = s.drops.map(d => {
                            sessionVolume += (Number(d.weight) || 0) * (Number(d.reps) || 0);
                            return `${d.weight}kg x ${d.reps}`;
                        }).join(' ➔ ');
                        sStr += ` ➔ ${dropsStr}`;
                    }
                    return sStr;
                });
                md += sets.join(", ") + "\n";
            });
        }
        md += `**Volumen:** ${sessionVolume}kg\n`;
        totalVolumeGlobal += sessionVolume;
    });

    md += `\n---\n## 📊 Totales: ${totalVolumeGlobal}kg en ${workouts.length} sesiones.\n`;
    return md;
}

/**
 * Formateador de rutinas a Markdown
 */
function formatRoutinesToMarkdown(routines) {
    if (!routines || routines.length === 0) return "No tienes rutinas creadas.";
    
    let md = "# 📋 Tus Rutinas ZenithFit\n";
    routines.forEach(r => {
        md += `\n## ID: ${r.id} | ${r.name}\n`;
        if (r.exercises) {
            r.exercises.forEach(ex => {
                const muscle = ex.muscle || 'OTROS';
                const type = ex.type || 'N/A';
                md += `- **${ex.name}** (${muscle} | ${type}): `;
                
                if (Array.isArray(ex.sets)) {
                    const setsDesc = ex.sets.map(s => {
                        let sStr = `${s.reps} reps`;
                        if (s.weight) sStr = `${s.weight}kg x ${s.reps}`;
                        if (s.rpe) sStr += ` @RPE${s.rpe}`;
                        if (s.setType === 'W') sStr = `[W] ${sStr}`;
                        if (s.setType === 'F') sStr = `[F] ${sStr}`;
                        return sStr;
                    });
                    md += setsDesc.join(", ") + "\n";
                } else {
                    md += `${ex.sets || '?'} series x ${ex.reps || '?'} reps\n`;
                }
            });
        }
    });
    return md;
}

const server = new Server({
    name: "zenith-mcp",
    version: "1.4.0"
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
                description: "Crea o actualiza una rutina con máximo detalle (series, reps, RPE, grupo muscular).",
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
                                                reps: { type: "string", description: "Rango de reps (ej: '10' o '8-12')." },
                                                weight: { type: "number", description: "Peso sugerido (opcional)." },
                                                rpe: { type: "string", description: "RPE objetivo (ej: '8')." },
                                                setType: { type: "string", description: "'W' para calentamiento, 'R' para efectiva, 'F' para fallo." }
                                            },
                                            required: ["reps"]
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

        case "get_fitness_history":
            let q = db.collection('workouts').where('userId', '==', userId).orderBy('createdAt', 'desc');
            if (request.params.arguments?.startDate) q = q.where('createdAt', '>=', admin.firestore.Timestamp.fromDate(new Date(request.params.arguments.startDate)));
            if (request.params.arguments?.limit) q = q.limit(request.params.arguments.limit);
            
            const wSnap = await q.get();
            return { content: [{ type: "text", text: formatWorkoutsToMarkdown(wSnap.docs.map(d => d.data())) }] };

        case "get_routines":
            const rSnap = await db.collection('routines').where('userId', '==', userId).get();
            const routines = rSnap.docs.map(d => ({ id: d.id, ...d.data() }));
            return { content: [{ type: "text", text: formatRoutinesToMarkdown(routines) }] };

        case "update_routine":
            const { routineId, name, exercises } = request.params.arguments;
            const routineData = {
                userId,
                name,
                exercises,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                mcpModified: true
            };

            await db.collection('mcp_change_logs').add({
                userId,
                routineId: routineId || 'NEW',
                action: routineId ? 'UPDATE' : 'CREATE',
                timestamp: admin.firestore.FieldValue.serverTimestamp(),
                details: { routineName: name, exerciseCount: exercises.length }
            });

            if (routineId) {
                await db.collection('routines').doc(routineId).set(routineData, { merge: true });
            } else {
                await db.collection('routines').add({ ...routineData, createdAt: admin.firestore.FieldValue.serverTimestamp() });
            }

            return { content: [{ type: "text", text: `✅ Rutina '${name}' actualizada con éxito. La IA ha configurado ${exercises.length} ejercicios con sus respectivas series detalladas.` }] };

        default:
            throw new Error("Tool not found");
    }
});

async function run() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("ZenithFit MCP v1.4.0 (Full Schema Routines) running");
}

run().catch(console.error);
