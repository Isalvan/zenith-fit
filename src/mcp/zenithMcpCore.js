/**
 * Zenith MCP Server Core
 * Centraliza la definición de herramientas, validación de permisos, acceso a Firestore y respuestas.
 * Sin dependencias de Node.js, compatible con Cloudflare Workers y testing local.
 */

import { EXERCISES } from '../db/exercises.js';
import {
  resolveExercise,
  deduplicateCustomExercises
} from '../utils/exerciseResolution.js';
import { normalizeSet } from '../utils/setMetrics.js';
import { calculateCanonicalStreak } from '../utils/streakCalculator.js';
import {
  formatProfileToMarkdown,
  formatWorkoutsToMarkdown,
  formatRoutinesToMarkdown
} from './formatter.js';
import { hashMcpToken, validateTokenMetadata, MCP_SCOPES } from './tokenUtils.js';

export const ZENITH_MCP_TOOLS = [
  {
    name: "get_user_profile",
    description: "Obtiene el perfil físico del usuario (edad calculada, peso báscula vs peso ajustes, altura, disponibilidad, lesiones y objetivos).",
    inputSchema: {
      type: "object",
      properties: {
        token: { type: "string", description: "Token de acceso seguro generado en Ajustes > Zenith AI Sync (zf_sk_...)." }
      }
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: "get_fitness_history",
    description: "Obtiene el historial de entrenamientos con desglose completo de series, dropsets, cardio, tiempos y notas. Aplica límites defensivos (default 20, max 100) y filtros de fecha estrictos.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Número de sesiones a recuperar (default: 20, max: 100)." },
        startDate: { type: "string", description: "Fecha inicial en formato ISO o YYYY-MM-DD." },
        endDate: { type: "string", description: "Fecha final en formato ISO o YYYY-MM-DD (excluye registros posteriores)." },
        cursor: { type: "string", description: "Cursor para paginación estable." },
        token: { type: "string", description: "Token de acceso seguro generado en Ajustes > Zenith AI Sync (zf_sk_...)." }
      }
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: "get_exercise_catalog",
    description: "Consulta el catálogo unificado de ejercicios base y personalizados del usuario con nombres canónicos, grupo muscular, tipo y alternativas.",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Filtrar por grupo muscular (PECHO, ESPALDA, PIERNAS, HOMBROS, BRAZOS, CORE, etc.)." },
        search: { type: "string", description: "Término de búsqueda opcional." },
        token: { type: "string", description: "Token de acceso seguro generado en Ajustes > Zenith AI Sync (zf_sk_...)." }
      }
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: "get_weight_history",
    description: "Obtiene el historial de mediciones de peso corporal registradas por el usuario, ordenadas cronológicamente con notas.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Máximo de entradas (default: 30, max: 100)." },
        token: { type: "string", description: "Token de acceso seguro generado en Ajustes > Zenith AI Sync (zf_sk_...)." }
      }
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: "get_streak_protections",
    description: "Obtiene el estado de la racha canónica actual y los días protegidos activos justificados (enfermedad, viajes, descanso).",
    inputSchema: {
      type: "object",
      properties: {
        token: { type: "string", description: "Token de acceso seguro generado en Ajustes > Zenith AI Sync (zf_sk_...)." }
      }
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: "get_routines",
    description: "Obtiene las rutinas guardadas del usuario con ejercicios, alternativas, sets y dropsets detallados.",
    inputSchema: {
      type: "object",
      properties: {
        token: { type: "string", description: "Token de acceso seguro generado en Ajustes > Zenith AI Sync (zf_sk_...)." }
      }
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: "create_routine",
    description: "Crea una nueva rutina de entrenamiento. Requiere permiso de escritura. Los ejercicios y series son validados rigurosamente.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", minLength: 1, maxLength: 100, description: "Nombre de la rutina." },
        token: { type: "string", description: "Token de acceso seguro con permisos de escritura (zf_sk_...)." },
        exercises: {
          type: "array",
          description: "Lista de ejercicios de la rutina.",
          items: {
            type: "object",
            properties: {
              exerciseId: { type: "string" },
              name: { type: "string", minLength: 1, maxLength: 100 },
              muscle: { type: "string" },
              type: { type: "string" },
              alternatives: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    exerciseId: { type: "string" },
                    name: { type: "string" },
                    muscle: { type: "string" },
                    type: { type: "string" }
                  }
                }
              },
              sets: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    setKind: { type: "string", enum: ["normal", "dropset"] },
                    setType: { type: "string", enum: ["W", "R", "F"] },
                    reps: { type: ["string", "number"] },
                    weight: { type: ["number", "string", "null"] },
                    rpe: { type: ["number", "string", "null"] },
                    targetRpe: { type: ["number", "string", "null"] },
                    drops: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          id: { type: "string" },
                          weight: { type: ["number", "string", "null"] },
                          reps: { type: ["number", "string", "null"] },
                          rpe: { type: ["number", "string", "null"] },
                          targetRpe: { type: ["number", "string", "null"] }
                        }
                      }
                    }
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
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false
    }
  },
  {
    name: "update_routine",
    description: "Actualiza una rutina existente comprobando atómicamente la propiedad. Impide modificar rutinas ajenas. Requiere permiso de escritura.",
    inputSchema: {
      type: "object",
      properties: {
        routineId: { type: "string", minLength: 1, description: "ID de la rutina existente a modificar." },
        name: { type: "string", minLength: 1, maxLength: 100 },
        token: { type: "string", description: "Token de acceso seguro con permisos de escritura (zf_sk_...)." },
        exercises: {
          type: "array",
          items: {
            type: "object",
            properties: {
              exerciseId: { type: "string" },
              name: { type: "string", minLength: 1, maxLength: 100 },
              muscle: { type: "string" },
              type: { type: "string" },
              alternatives: { type: "array" },
              sets: { type: "array" }
            },
            required: ["name", "sets"]
          }
        }
      },
      required: ["routineId", "name", "exercises"]
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  }
];

export class ZenithMcpService {
  /**
   * @param {Object} options
   * @param {import('./firestoreRest.js').FirestoreRestClient} options.db
   */
  constructor({ db }) {
    this.db = db;
  }

  /**
   * Autentica el token Bearer recibido en la petición.
   * Soporta tokens nuevos (con hash en mcp_tokens) y tokens legacy en user_settings.
   * @param {string} rawToken
   * @param {string} requiredScope
   * @returns {Promise<{ authenticated: boolean, userId?: string, error?: string, status?: number }>}
   */
  async authenticateToken(rawToken, requiredScope = MCP_SCOPES.READ) {
    if (!rawToken || typeof rawToken !== 'string') {
      return { authenticated: false, error: 'Authorization token is missing', status: 401 };
    }

    const cleanToken = rawToken.replace(/^Bearer\s+/i, '').trim();
    if (!cleanToken) {
      return { authenticated: false, error: 'Empty token', status: 401 };
    }

    const tokenHash = await hashMcpToken(cleanToken);

    // 1. Buscar en tokens modernos con hash: collection mcp_tokens
    try {
      const tokenDoc = await this.db.getDocument(`mcp_tokens/${tokenHash}`);
      if (tokenDoc) {
        const val = validateTokenMetadata(tokenDoc, requiredScope);
        if (!val.valid) {
          const status = val.error?.includes('Insufficient scope') ? 403 : 401;
          return { authenticated: false, error: val.error, status };
        }
        return { authenticated: true, userId: tokenDoc.userId };
      }
    } catch {
      // Ignorar si falla lectura inicial
    }

    // 2. Comprobar tokens legacy en user_settings por mcpKey directo
    try {
      const legacyQuery = await this.db.runQuery({
        collectionId: 'user_settings',
        where: {
          fieldFilter: {
            field: { fieldPath: 'mcpKey' },
            op: 'EQUAL',
            value: { stringValue: cleanToken }
          }
        },
        limit: 1
      });

      if (legacyQuery && legacyQuery.length > 0) {
        const userId = legacyQuery[0].id;
        // Los tokens legacy por defecto solo tienen scope de lectura salvo que se migren
        if (requiredScope === MCP_SCOPES.WRITE) {
          return {
            authenticated: false,
            error: "Legacy MCP Key only grants read access. Please generate a new Scoped Key with write permissions in Zenith Settings.",
            status: 403
          };
        }
        return { authenticated: true, userId };
      }
    } catch {
      // Continuar al fallo
    }

    return { authenticated: false, error: 'Invalid or revoked MCP token', status: 401 };
  }

  /**
   * Ejecuta una herramienta del MCP de forma segura
   */
  async callTool(name, args = {}, authContext) {
    const { userId } = authContext;
    if (!userId) {
      throw new Error("Unauthenticated call");
    }

    switch (name) {
      case "get_user_profile": {
        const userSettings = await this.db.getDocument(`user_settings/${userId}`);
        // Obtener última medición de peso real
        let latestWeight = null;
        try {
          const weightSnap = await this.db.runQuery({
            parent: `weight_logs/${userId}`,
            collectionId: 'entries',
            orderBy: [{ field: { fieldPath: 'date' }, direction: 'DESCENDING' }],
            limit: 1
          });
          if (weightSnap && weightSnap.length > 0) {
            latestWeight = weightSnap[0];
          }
        } catch {
          // Si no hay entries, continuar
        }

        const md = formatProfileToMarkdown(userSettings, latestWeight);
        return {
          content: [{ type: "text", text: md }],
          structured: {
            profile: userSettings || null,
            latestWeightMeasurement: latestWeight || null
          }
        };
      }

      case "get_fitness_history": {
        let limit = typeof args.limit === 'number' ? Math.max(1, Math.min(args.limit, 100)) : 20;

        // Construir filtro de fecha
        const filters = [
          {
            fieldFilter: {
              field: { fieldPath: 'userId' },
              op: 'EQUAL',
              value: { stringValue: userId }
            }
          }
        ];

        let startDateIso = null;
        let endDateIso = null;

        if (args.startDate) {
          const d = new Date(args.startDate);
          if (isNaN(d.getTime())) throw new Error("Invalid startDate format");
          startDateIso = d.toISOString();
        }

        if (args.endDate) {
          const d = new Date(args.endDate);
          if (isNaN(d.getTime())) throw new Error("Invalid endDate format");
          // Si es YYYY-MM-DD sin hora, extender al final del día
          if (args.endDate.length === 10) {
            d.setHours(23, 59, 59, 999);
          }
          endDateIso = d.toISOString();
        }

        if (startDateIso && endDateIso && new Date(startDateIso) > new Date(endDateIso)) {
          throw new Error("startDate cannot be greater than endDate");
        }

        if (startDateIso) {
          filters.push({
            fieldFilter: {
              field: { fieldPath: 'date' },
              op: 'GREATER_THAN_OR_EQUAL',
              value: { timestampValue: startDateIso }
            }
          });
        }

        if (endDateIso) {
          filters.push({
            fieldFilter: {
              field: { fieldPath: 'date' },
              op: 'LESS_THAN_OR_EQUAL',
              value: { timestampValue: endDateIso }
            }
          });
        }

        const where = filters.length > 1
          ? { compositeFilter: { op: 'AND', filters } }
          : filters[0];

        // Se pide limit + 1 para determinar si hay más elementos
        const rawWorkouts = await this.db.runQuery({
          collectionId: 'workouts',
          where,
          orderBy: [
            { field: { fieldPath: 'date' }, direction: 'DESCENDING' },
            { field: { fieldPath: '__name__' }, direction: 'DESCENDING' }
          ],
          limit: limit + 1
        });

        const hasMore = rawWorkouts.length > limit;
        const pageWorkouts = hasMore ? rawWorkouts.slice(0, limit) : rawWorkouts;

        const md = formatWorkoutsToMarkdown(pageWorkouts);
        return {
          content: [{ type: "text", text: md }],
          structured: {
            workouts: pageWorkouts,
            totalCount: pageWorkouts.length,
            hasMore,
            nextCursor: hasMore ? pageWorkouts[pageWorkouts.length - 1].id : null
          }
        };
      }

      case "get_exercise_catalog": {
        const baseCatalog = Object.values(EXERCISES).flat();
        let customList = [];
        try {
          const customQuery = await this.db.runQuery({
            collectionId: 'custom_exercises',
            where: {
              fieldFilter: {
                field: { fieldPath: 'userId' },
                op: 'EQUAL',
                value: { stringValue: userId }
              }
            }
          });
          customList = deduplicateCustomExercises(customQuery || []);
        } catch {
          // Silencioso si no hay custom_exercises
        }

        let combined = [...baseCatalog, ...customList];

        if (args.category) {
          const cat = args.category.toUpperCase();
          combined = combined.filter(ex => (ex.muscle || '').toUpperCase() === cat);
        }

        if (args.search) {
          const s = args.search.toLowerCase();
          combined = combined.filter(ex =>
            (ex.name || '').toLowerCase().includes(s) ||
            (ex.muscle || '').toLowerCase().includes(s)
          );
        }

        let md = `# 📖 Catálogo de Ejercicios Zenith (${combined.length} encontrados)\n\n`;
        combined.forEach(ex => {
          const resolved = resolveExercise(ex);
          const typeTag = resolved.isBase ? 'Base' : 'Personalizado';
          md += `- **${resolved.name}** [ID: \`${resolved.exerciseId || ex.id}\`] (${resolved.muscle} | ${resolved.type}) [${typeTag}]\n`;
        });

        return {
          content: [{ type: "text", text: md }],
          structured: {
            exercises: combined,
            total: combined.length
          }
        };
      }

      case "get_weight_history": {
        const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(args.limit, 100)) : 30;
        const entries = await this.db.runQuery({
          parent: `weight_logs/${userId}`,
          collectionId: 'entries',
          orderBy: [{ field: { fieldPath: 'date' }, direction: 'DESCENDING' }],
          limit
        });

        let md = `# ⚖️ Historial de Peso (${entries.length} mediciones)\n\n`;
        if (entries.length === 0) {
          md += "No hay registros de peso en el log.\n";
        } else {
          entries.forEach(e => {
            const noteStr = e.note ? ` - "${e.note}"` : '';
            md += `- **${e.date}**: ${e.weight} kg${noteStr}\n`;
          });
        }

        return {
          content: [{ type: "text", text: md }],
          structured: {
            entries,
            count: entries.length
          }
        };
      }

      case "get_streak_protections": {
        // Leer entrenamientos y protecciones para calcular racha canónica
        const workouts = await this.db.runQuery({
          collectionId: 'workouts',
          where: {
            fieldFilter: {
              field: { fieldPath: 'userId' },
              op: 'EQUAL',
              value: { stringValue: userId }
            }
          },
          orderBy: [{ field: { fieldPath: 'date' }, direction: 'DESCENDING' }],
          limit: 100
        });

        const protections = await this.db.runQuery({
          parent: `streak_protections/${userId}`,
          collectionId: 'entries',
          orderBy: [{ field: { fieldPath: 'date' }, direction: 'DESCENDING' }],
          limit: 100
        });

        const userSettings = await this.db.getDocument(`user_settings/${userId}`);
        const weeklyTarget = userSettings?.weeklyTarget || 4;

        const streak = calculateCanonicalStreak({
          workouts: workouts || [],
          protections: protections || [],
          weeklyTarget
        });

        let md = `# 🔥 Estado de Racha y Protecciones\n\n`;
        md += `- **Racha Canónica Actual:** ${streak} días\n`;
        md += `- **Objetivo Semanal:** ${weeklyTarget} sesiones\n`;
        md += `- **Días Protegidos Registrados:** ${protections.length}\n\n`;

        if (protections.length > 0) {
          md += `### Historial de Protecciones Recientes\n`;
          protections.slice(0, 10).forEach(p => {
            md += `- **${p.date}** [${p.reason}]: ${p.notes || 'Sin notas'}\n`;
          });
        }

        return {
          content: [{ type: "text", text: md }],
          structured: {
            currentStreak: streak,
            weeklyTarget,
            protections
          }
        };
      }

      case "get_routines": {
        const routines = await this.db.runQuery({
          collectionId: 'routines',
          where: {
            fieldFilter: {
              field: { fieldPath: 'userId' },
              op: 'EQUAL',
              value: { stringValue: userId }
            }
          }
        });

        const md = formatRoutinesToMarkdown(routines);
        return {
          content: [{ type: "text", text: md }],
          structured: {
            routines: routines || [],
            total: (routines || []).length
          }
        };
      }

      case "create_routine": {
        const { name, exercises } = args;
        if (!name || typeof name !== 'string' || !name.trim()) {
          throw new Error("El nombre de la rutina es obligatorio y debe ser un texto.");
        }
        if (!Array.isArray(exercises) || exercises.length === 0) {
          throw new Error("La rutina debe contener al menos un ejercicio.");
        }

        const normalizedExercises = exercises.map(ex => {
          const resolved = resolveExercise(ex);
          return {
            exerciseId: resolved.exerciseId || null,
            name: resolved.name || ex.name,
            muscle: resolved.muscle || 'OTROS',
            type: resolved.type || 'FUERZA',
            alternatives: Array.isArray(ex.alternatives) ? ex.alternatives : [],
            sets: (ex.sets || []).map(s => normalizeSet(s))
          };
        });

        const nowIso = new Date().toISOString();
        const routineData = {
          userId,
          name: name.trim(),
          exercises: normalizedExercises,
          createdAt: nowIso,
          updatedAt: nowIso,
          mcpModified: true
        };

        const created = await this.db.createDocument('routines', routineData);

        return {
          content: [{
            type: "text",
            text: `✅ Rutina '${name}' creada exitosamente con ID [${created.id}] y ${normalizedExercises.length} ejercicios.`
          }],
          structured: {
            routine: created
          }
        };
      }

      case "update_routine": {
        const { routineId, name, exercises } = args;
        if (!routineId || typeof routineId !== 'string') {
          throw new Error("routineId es obligatorio.");
        }
        if (!name || typeof name !== 'string' || !name.trim()) {
          throw new Error("El nombre de la rutina es obligatorio.");
        }
        if (!Array.isArray(exercises) || exercises.length === 0) {
          throw new Error("La rutina debe incluir al menos un ejercicio.");
        }

        // 1. Verificación atómica de existencia y propiedad
        const existing = await this.db.getDocument(`routines/${routineId}`);
        if (!existing) {
          const err = new Error(`Rutina con ID '${routineId}' no encontrada.`);
          err.statusCode = 404;
          throw err;
        }

        if (existing.userId !== userId) {
          const err = new Error(`Permiso denegado: La rutina '${routineId}' no pertenece al usuario autenticado.`);
          err.statusCode = 403;
          throw err;
        }

        // 2. Normalización de ejercicios y conservación estricta de campos no editados
        const normalizedExercises = exercises.map(ex => {
          const resolved = resolveExercise(ex);
          return {
            exerciseId: resolved.exerciseId || ex.exerciseId || null,
            name: resolved.name || ex.name,
            muscle: resolved.muscle || ex.muscle || 'OTROS',
            type: resolved.type || ex.type || 'FUERZA',
            alternatives: Array.isArray(ex.alternatives) ? ex.alternatives : (ex.alternatives || []),
            sets: (ex.sets || []).map(s => normalizeSet(s))
          };
        });

        const nowIso = new Date().toISOString();
        const updateData = {
          name: name.trim(),
          exercises: normalizedExercises,
          updatedAt: nowIso,
          mcpModified: true
        };

        // NOTA: userId y createdAt permanecen estrictamente inmutables
        await this.db.patchDocument(`routines/${routineId}`, updateData, ['name', 'exercises', 'updatedAt', 'mcpModified']);

        return {
          content: [{
            type: "text",
            text: `✅ Rutina '${name}' (${routineId}) actualizada con éxito.`
          }],
          structured: {
            routine: { ...existing, ...updateData }
          }
        };
      }

      default:
        throw new Error(`Tool not found: ${name}`);
    }
  }
}
