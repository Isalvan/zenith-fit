const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { CallToolRequestSchema, ListToolsRequestSchema } = require("@modelcontextprotocol/sdk/types.js");
const admin = require("firebase-admin");
const {
    formatProfileToMarkdown,
    normalizeMcpSet,
    formatWorkoutsToMarkdown,
    formatRoutinesToMarkdown
} = require("./dropSetUtils.cjs");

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
                name: "create_routine",
                description: "Crea una nueva rutina de entrenamiento asociada al usuario autenticado.",
                inputSchema: {
                    type: "object",
                    properties: {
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
            },
            {
                name: "update_routine",
                description: "Actualiza una rutina existente verificando propiedad de forma atómica.",
                inputSchema: {
                    type: "object",
                    properties: {
                        routineId: { type: "string", description: "ID de la rutina a modificar." },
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
                    required: ["routineId", "name", "exercises"]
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
        case "get_user_profile": {
            return { content: [{ type: "text", text: formatProfileToMarkdown(userSettings) }] };
        }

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

        case "create_routine": {
            const { name, exercises } = request.params.arguments;

            const normalizedExercises = (exercises || []).map(ex => ({
                ...ex,
                sets: (ex.sets || []).map(s => normalizeMcpSet(s))
            }));

            const now = admin.firestore.FieldValue.serverTimestamp();
            const routineData = {
                userId,
                name,
                exercises: normalizedExercises,
                createdAt: now,
                updatedAt: now,
                mcpModified: true
            };

            const docRef = await db.collection('routines').add(routineData);

            await db.collection('mcp_change_logs').add({
                userId,
                routineId: docRef.id,
                action: 'CREATE',
                timestamp: now,
                details: { routineName: name, exerciseCount: normalizedExercises.length }
            });

            return { content: [{ type: "text", text: `✅ Rutina '${name}' creada exitosamente con ID [${docRef.id}] y ${normalizedExercises.length} ejercicios.` }] };
        }

        case "update_routine": {
            const { routineId, name, exercises } = request.params.arguments;

            if (!routineId || typeof routineId !== "string") {
                return { content: [{ type: "text", text: "Error 400: routineId es obligatorio para actualizar una rutina." }], isError: true };
            }

            const normalizedExercises = (exercises || []).map(ex => ({
                ...ex,
                sets: (ex.sets || []).map(s => normalizeMcpSet(s))
            }));

            const routineRef = db.collection('routines').doc(routineId);

            try {
                await db.runTransaction(async (transaction) => {
                    const doc = await transaction.get(routineRef);
                    if (!doc.exists) {
                        const err = new Error("NOT_FOUND");
                        err.code = 404;
                        throw err;
                    }

                    const existingData = doc.data();
                    if (existingData.userId !== userId) {
                        const err = new Error("FORBIDDEN");
                        err.code = 403;
                        throw err;
                    }

                    // Actualizar estrictamente solo los campos permitidos en una allowlist
                    transaction.update(routineRef, {
                        name,
                        exercises: normalizedExercises,
                        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                        mcpModified: true
                    });
                });

                await db.collection('mcp_change_logs').add({
                    userId,
                    routineId,
                    action: 'UPDATE',
                    timestamp: admin.firestore.FieldValue.serverTimestamp(),
                    details: { routineName: name, exerciseCount: normalizedExercises.length }
                });

                return { content: [{ type: "text", text: `✅ Rutina '${name}' (${routineId}) actualizada con éxito con ${normalizedExercises.length} ejercicios normalizados.` }] };
            } catch (error) {
                if (error.code === 404 || error.message === "NOT_FOUND") {
                    return { content: [{ type: "text", text: `Error 404: Rutina con ID '${routineId}' no encontrada.` }], isError: true };
                }
                if (error.code === 403 || error.message === "FORBIDDEN") {
                    console.warn(`[DENIED] Intento no autorizado de modificación de rutina ${routineId} por el usuario ${userId}`);
                    await db.collection('mcp_change_logs').add({
                        userId,
                        routineId,
                        action: 'UPDATE_DENIED_UNAUTHORIZED',
                        timestamp: admin.firestore.FieldValue.serverTimestamp()
                    });
                    return { content: [{ type: "text", text: `Error 403: Permiso denegado. La rutina no pertenece al usuario autenticado.` }], isError: true };
                }
                throw error;
            }
        }

        default:
            throw new Error("Tool not found");
    }
});

const transport = new StdioServerTransport();
server.connect(transport);
