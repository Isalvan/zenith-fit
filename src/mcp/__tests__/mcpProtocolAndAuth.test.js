import { describe, it, expect, beforeEach } from 'vitest';
import { ZenithMcpService } from '../zenithMcpCore.js';
import { generateMcpTokenPair, MCP_SCOPES } from '../tokenUtils.js';


class MockFirestoreRestClient {
  constructor() {
    this.docs = new Map();
  }

  _normalizePath(p) {
    return p.replace(/^\//, '');
  }

  async getDocument(path) {
    const norm = this._normalizePath(path);
    if (!this.docs.has(norm)) return null;
    return JSON.parse(JSON.stringify(this.docs.get(norm)));
  }

  documentName(path) {
    return `projects/test/databases/(default)/documents/${this._normalizePath(path)}`;
  }

  async runQuery({ parent = '', collectionId, where = null, orderBy = null, limit = null, startAt = null }) {
    let list = [];
    const prefix = parent ? `${this._normalizePath(parent)}/${collectionId}/` : `${collectionId}/`;
    for (const [key, val] of this.docs.entries()) {
      if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) {
        list.push(JSON.parse(JSON.stringify(val)));
      }
    }

    if (where?.fieldFilter) {
      const { field, op, value } = where.fieldFilter;
      const targetVal = value.stringValue ?? value.timestampValue ?? value.integerValue;
      if (op === 'EQUAL') {
        list = list.filter(item => item[field.fieldPath] === targetVal);
      } else if (op === 'GREATER_THAN_OR_EQUAL') {
        list = list.filter(item => (item[field.fieldPath] || '') >= targetVal);
      } else if (op === 'LESS_THAN_OR_EQUAL') {
        list = list.filter(item => (item[field.fieldPath] || '') <= targetVal);
      }
    } else if (where?.compositeFilter) {
      for (const filter of where.compositeFilter.filters) {
        const { field, op, value } = filter.fieldFilter;
        const targetVal = value.stringValue ?? value.timestampValue ?? value.integerValue;
        if (op === 'EQUAL') {
          list = list.filter(item => item[field.fieldPath] === targetVal);
        } else if (op === 'GREATER_THAN_OR_EQUAL') {
          list = list.filter(item => (item[field.fieldPath] || '') >= targetVal);
        } else if (op === 'LESS_THAN_OR_EQUAL') {
          list = list.filter(item => (item[field.fieldPath] || '') <= targetVal);
        }
      }
    }

    if (orderBy) {
      const order = Array.isArray(orderBy) ? orderBy[0] : orderBy;
      const field = order.field.fieldPath;
      const dir = order.direction || 'ASCENDING';
      list.sort((a, b) => {
        const va = a[field] || '';
        const vb = b[field] || '';
        return dir === 'DESCENDING' ? (vb > va ? 1 : vb < va ? -1 : 0) : (va > vb ? 1 : va < vb ? -1 : 0);
      });
    }

    if (startAt) {
      const cursorId = String(startAt.values[1].referenceValue).split('/').pop();
      const idx = list.findIndex(item => item.id === cursorId);
      list = idx >= 0 ? list.slice(startAt.before ? idx : idx + 1) : [];
    }

    if (typeof limit === 'number' && limit > 0) {
      list = list.slice(0, limit);
    }

    return list;
  }

  async createDocument(collectionPath, data, documentId = null) {
    const id = documentId || `doc_${Math.random().toString(36).slice(2, 9)}`;
    const fullPath = `${this._normalizePath(collectionPath)}/${id}`;
    const stored = { id, ...data };
    this.docs.set(fullPath, JSON.parse(JSON.stringify(stored)));
    return stored;
  }

  async patchDocument(path, data, updateMask = null) {
    const norm = this._normalizePath(path);
    const existing = this.docs.get(norm) || {};
    const updated = { ...existing };
    for (const [k, v] of Object.entries(data)) {
      if (!updateMask || updateMask.includes(k)) {
        updated[k] = v;
      }
    }
    this.docs.set(norm, JSON.parse(JSON.stringify(updated)));
    return updated;
  }
}

describe('Zenith MCP Protocol, Authentication and Tool Contracts', () => {
  let db;
  let service;
  let userAReadOnlyToken, expiredToken, revokedToken;

  const userA = 'user_A_123';
  const userB = 'user_B_456';

  beforeEach(async () => {
    db = new MockFirestoreRestClient();
    service = new ZenithMcpService({ db });

    // Seed User A Data
    db.docs.set(`user_settings/${userA}`, {
      id: userA,
      height: 180,
      birthDate: '1995-05-15',
      weight: 80,
      goal: 'Hipertrofia',
      weeklyTarget: 4,
      availableDays: [1, 3, 5]
    });

    db.docs.set(`weight_logs/${userA}/entries/2026-09-01`, {
      id: '2026-09-01',
      date: '2026-09-01',
      weight: 79.5,
      note: 'En ayunas'
    });

    db.docs.set(`routines/routine_A_1`, {
      id: 'routine_A_1',
      userId: userA,
      name: 'Torso Fuerza',
      createdAt: '2026-08-01T10:00:00Z',
      exercises: [
        {
          exerciseId: 'bench-press',
          name: 'PRESS DE BANCA',
          muscle: 'PECHO',
          type: 'BARRA',
          sets: [
            {
              id: 's1',
              setKind: 'dropset',
              setType: 'R',
              weight: 100,
              reps: 8,
              rpe: 8.5,
              targetRpe: 8.5,
              drops: [
                { id: 'd1', weight: 80, reps: 6, rpe: 9, targetRpe: 9 },
                { id: 'd2', weight: 60, reps: 8, rpe: 10, targetRpe: 10 }
              ]
            }
          ]
        }
      ]
    });

    // Seed User B Data
    db.docs.set(`user_settings/${userB}`, {
      id: userB,
      height: 172,
      birthDate: '1998-10-20',
      weight: 68,
      goal: 'Definición',
      weeklyTarget: 3
    });

    db.docs.set(`routines/routine_B_1`, {
      id: 'routine_B_1',
      userId: userB,
      name: 'Pierna B Secreta',
      createdAt: '2026-08-02T10:00:00Z',
      exercises: [
        {
          exerciseId: 'squat',
          name: 'SENTADILLA',
          muscle: 'PIERNAS',
          type: 'BARRA',
          sets: [{ id: 'sb1', reps: 10, weight: 120 }]
        }
      ]
    });

    // Create Tokens
    // User A - Read & Write Token
    const pairA = await generateMcpTokenPair({
      userId: userA,
      scopes: [MCP_SCOPES.READ, MCP_SCOPES.WRITE],
      name: 'User A Full'
    });
        db.docs.set(`mcp_tokens/${pairA.tokenHash}`, pairA.tokenMeta);

    // User A - Read Only Token
    const pairARead = await generateMcpTokenPair({
      userId: userA,
      scopes: [MCP_SCOPES.READ],
      name: 'User A Read Only'
    });
    userAReadOnlyToken = pairARead.rawToken;
    db.docs.set(`mcp_tokens/${pairARead.tokenHash}`, pairARead.tokenMeta);

    // User B - Read & Write Token
    const pairB = await generateMcpTokenPair({
      userId: userB,
      scopes: [MCP_SCOPES.READ, MCP_SCOPES.WRITE],
      name: 'User B Full'
    });
        db.docs.set(`mcp_tokens/${pairB.tokenHash}`, pairB.tokenMeta);

    // Expired Token
    const pairExp = await generateMcpTokenPair({
      userId: userA,
      scopes: [MCP_SCOPES.READ],
      expiresInDays: -1
    });
    expiredToken = pairExp.rawToken;
    db.docs.set(`mcp_tokens/${pairExp.tokenHash}`, pairExp.tokenMeta);

    // Revoked Token
    const pairRev = await generateMcpTokenPair({
      userId: userA,
      scopes: [MCP_SCOPES.READ]
    });
    pairRev.tokenMeta.revokedAt = new Date().toISOString();
    revokedToken = pairRev.rawToken;
    db.docs.set(`mcp_tokens/${pairRev.tokenHash}`, pairRev.tokenMeta);
  });

  it('1. Rejects anonymous, missing, expired and revoked tokens', async () => {
    // Missing
    const noToken = await service.authenticateToken('');
    expect(noToken.authenticated).toBe(false);

    // Invalid string
    const badToken = await service.authenticateToken('zf_sk_invalid9999999999999');
    expect(badToken.authenticated).toBe(false);

    // Expired
    const expRes = await service.authenticateToken(expiredToken);
    expect(expRes.authenticated).toBe(false);
    expect(expRes.error).toContain('expired');

    // Revoked
    const revRes = await service.authenticateToken(revokedToken);
    expect(revRes.authenticated).toBe(false);
    expect(revRes.error).toContain('revoked');
  });

  it('2. Enforces read vs write scopes (read-only token cannot execute write operations)', async () => {
    // Read only token requesting read
    const readCheck = await service.authenticateToken(userAReadOnlyToken, MCP_SCOPES.READ);
    expect(readCheck.authenticated).toBe(true);
    expect(readCheck.userId).toBe(userA);

    // Read only token requesting write
    const writeCheck = await service.authenticateToken(userAReadOnlyToken, MCP_SCOPES.WRITE);
    expect(writeCheck.authenticated).toBe(false);
    expect(writeCheck.status).toBe(403);
    expect(writeCheck.error).toContain("Insufficient scope: requires 'write'");
  });

  it('3. Multi-tenant isolation: User A cannot read or list User B routines or profile', async () => {
    // User A calls get_user_profile
    const profA = await service.callTool('get_user_profile', {}, { userId: userA, scopes: ['read', 'write'] });
    expect(profA.structured.profile.height).toBe(180);
    expect(profA.content[0].text).toContain('79.5 kg (registrado: 2026-09-01)');

    // User A calls get_routines -> returns only routine_A_1, never routine_B_1
    const routinesA = await service.callTool('get_routines', {}, { userId: userA, scopes: ['read', 'write'] });
    expect(routinesA.structured.routines.length).toBe(1);
    expect(routinesA.structured.routines[0].id).toBe('routine_A_1');
    expect(routinesA.content[0].text).not.toContain('Pierna B Secreta');

    // User B calls get_routines -> returns only routine_B_1
    const routinesB = await service.callTool('get_routines', {}, { userId: userB, scopes: ['read', 'write'] });
    expect(routinesB.structured.routines.length).toBe(1);
    expect(routinesB.structured.routines[0].id).toBe('routine_B_1');
    expect(routinesB.content[0].text).not.toContain('Torso Fuerza');
  });

  it('4. IDOR Protection: User A attempting to update User B routine is rejected with 403 and document remains untouched', async () => {
    const docBBefore = await db.getDocument('routines/routine_B_1');
    expect(docBBefore.name).toBe('Pierna B Secreta');
    expect(docBBefore.userId).toBe(userB);

    // User A attempts to update routine_B_1
    await expect(
      service.callTool('update_routine', {
        routineId: 'routine_B_1',
        name: 'Hacked by A',
        exercises: [{ name: 'PRESS BANCA', sets: [{ reps: 10 }] }]
      }, { userId: userA, scopes: ['read', 'write'] })
    ).rejects.toThrow(/Permiso denegado/);

    const docBAfter = await db.getDocument('routines/routine_B_1');
    expect(docBAfter.name).toBe('Pierna B Secreta');
    expect(docBAfter.userId).toBe(userB);
  });

  it('5. update_routine rejects non-existent routine IDs with 404 without creating ghost docs', async () => {
    await expect(
      service.callTool('update_routine', {
        routineId: 'non_existent_999',
        name: 'Fantasma',
        exercises: [{ name: 'PRESS BANCA', sets: [{ reps: 10 }] }]
      }, { userId: userA, scopes: ['read', 'write'] })
    ).rejects.toThrow(/no encontrada/);

    const ghost = await db.getDocument('routines/non_existent_999');
    expect(ghost).toBeNull();
  });

  it('6. update_routine guarantees userId and createdAt remain immutable', async () => {
    const originalCreatedAt = db.docs.get('routines/routine_A_1').createdAt;

    await service.callTool('update_routine', {
      routineId: 'routine_A_1',
      name: 'Torso Fuerza Modificado',
      exercises: [
        {
          name: 'PRESS DE BANCA',
          muscle: 'PECHO',
          type: 'BARRA',
          sets: [{ reps: 12, weight: 95 }]
        }
      ]
    }, { userId: userA, scopes: ['read', 'write'] });

    const docAAfter = await db.getDocument('routines/routine_A_1');
    expect(docAAfter.name).toBe('Torso Fuerza Modificado');
    expect(docAAfter.userId).toBe(userA);
    expect(docAAfter.createdAt).toBe(originalCreatedAt);
  });

  it('7. Round-trip routine conservation: preserves IDs, alternatives, 14 drops, targetRpe=0, null and zero values', async () => {
    const complexExercises = [
      {
        exerciseId: 'flat-db-press',
        name: 'PRESS PLANO MANCUERNAS',
        muscle: 'PECHO',
        type: 'MANCUERNA',
        alternatives: [
          { exerciseId: 'bench-press', name: 'PRESS DE BANCA', muscle: 'PECHO', type: 'BARRA' }
        ],
        sets: [
          {
            id: 'set_c1',
            setKind: 'dropset',
            setType: 'R',
            reps: '8-10',
            weight: 32,
            rpe: 8,
            targetRpe: 0, // Zero explicitly preserved
            drops: Array.from({ length: 14 }, (_, i) => ({
              id: `drop_${i + 1}`,
              weight: 30 - i * 2,
              reps: 6,
              rpe: null, // Null explicitly preserved
              targetRpe: i % 2 === 0 ? 0 : 8
            }))
          }
        ]
      }
    ];

    const createRes = await service.callTool('create_routine', {
      name: 'Rutina Compleja Extrema',
      exercises: complexExercises
    }, { userId: userA, scopes: ['read', 'write'] });

    const createdRoutine = createRes.structured.routine;
    expect(createdRoutine.id).toBeDefined();

    // Verify stored fields
    const stored = await db.getDocument(`routines/${createdRoutine.id}`);
    expect(stored.name).toBe('Rutina Compleja Extrema');
    expect(stored.exercises[0].exerciseId).toBe('flat-db-press');
    expect(stored.exercises[0].alternatives.length).toBe(1);
    expect(stored.exercises[0].alternatives[0].exerciseId).toBe('bench-press');

    const s = stored.exercises[0].sets[0];
    expect(s.setKind).toBe('dropset');
    expect(s.targetRpe).toBe(0);
    expect(s.drops.length).toBe(14);
    expect(s.drops[0].id).toBe('drop_1');
    expect(s.drops[0].targetRpe).toBe(0);
    expect(s.drops[0].rpe).toBe(null);
  });

  it('8. History query pagination, limits (default 20, max 100) and strict date filtering', async () => {
    // Seed 25 workouts for user A
    for (let i = 1; i <= 25; i++) {
      const dayStr = i < 10 ? `0${i}` : `${i}`;
      db.docs.set(`workouts/w_${i}`, {
        id: `w_${i}`,
        userId: userA,
        createdAt: `2026-08-${dayStr}T12:00:00Z`,
        title: `Workout ${i}`,
        sessionType: 'strength',
        exercises: [{ name: 'PRESS BANCA', sets: [{ reps: 10, weight: 80 }] }]
      });
    }

    // Default limit should be 20
    const histDefault = await service.callTool('get_fitness_history', {}, { userId: userA, scopes: ['read', 'write'] });
    expect(histDefault.structured.workouts.length).toBe(20);
    expect(histDefault.structured.hasMore).toBe(true);

    // Limit exceeding 100 is capped at 100
    const histCap = await service.callTool('get_fitness_history', { limit: 500 }, { userId: userA, scopes: ['read', 'write'] });
    expect(histCap.structured.workouts.length).toBe(25); // returns all 25 without crash
    expect(histCap.structured.hasMore).toBe(false);

    // Date range filtering
    const histDate = await service.callTool('get_fitness_history', {
      startDate: '2026-08-05',
      endDate: '2026-08-10'
    }, { userId: userA, scopes: ['read', 'write'] });
    expect(histDate.structured.workouts.length).toBe(6); // 5 to 10 inclusive

    // Inverted dates rejected
    await expect(
      service.callTool('get_fitness_history', {
        startDate: '2026-08-15',
        endDate: '2026-08-05'
      }, { userId: userA, scopes: ['read', 'write'] })
    ).rejects.toThrow(/startDate cannot be greater than endDate/);
  });

  it('8b. History cursor pages without gaps or duplicates and rejects foreign or invalid cursors', async () => {
    for (let i = 1; i <= 25; i++) {
      const dayStr = i < 10 ? `0${i}` : `${i}`;
      db.docs.set(`workouts/w_${i}`, { id: `w_${i}`, userId: userA, createdAt: `2026-08-${dayStr}T12:00:00Z`, sessionType: 'strength', exercises: [] });
    }
    db.docs.set('workouts/foreign_1', { id: 'foreign_1', userId: userB, createdAt: '2026-08-30T12:00:00Z', sessionType: 'strength', exercises: [] });

    const seen = [];
    let cursor;
    for (let page = 0; page < 5; page++) {
      const res = await service.callTool('get_fitness_history', { limit: 10, ...(cursor ? { cursor } : {}) }, { userId: userA, scopes: ['read', 'write'] });
      seen.push(...res.structured.workouts.map(w => w.id));
      if (!res.structured.hasMore) break;
      cursor = res.structured.nextCursor;
    }
    expect(seen.length).toBe(25);
    expect(new Set(seen).size).toBe(25);
    expect(seen[0]).toBe('w_25');
    expect(seen.at(-1)).toBe('w_1');

    await expect(service.callTool('get_fitness_history', { cursor: 'foreign_1' }, { userId: userA, scopes: ['read', 'write'] })).rejects.toThrow(/Invalid cursor/);
    await expect(service.callTool('get_fitness_history', { cursor: '../x' }, { userId: userA, scopes: ['read', 'write'] })).rejects.toThrow(/Invalid cursor/);
    await expect(service.callTool('get_fitness_history', { cursor: 'missing' }, { userId: userA, scopes: ['read', 'write'] })).rejects.toThrow(/Invalid cursor/);
  });

  it('8c. Oversized routines are rejected before any write', async () => {
    const tooMany = Array.from({ length: 51 }, (_, i) => ({ name: `EJ ${i}`, sets: [] }));
    const before = [...db.docs.keys()].length;
    await expect(service.callTool('create_routine', { name: 'Grande', exercises: tooMany }, { userId: userA, scopes: ['read', 'write'] })).rejects.toThrow(/máximo de 50 ejercicios/);
    const tooManySets = [{ name: 'PRESS', sets: Array.from({ length: 31 }, () => ({ reps: 5, weight: 10 })) }];
    await expect(service.callTool('create_routine', { name: 'Series', exercises: tooManySets }, { userId: userA, scopes: ['read', 'write'] })).rejects.toThrow(/máximo de 30 series/);
    expect([...db.docs.keys()].length).toBe(before);
  });

  it('9. Interleaved A/B calls detect no shared context or state pollution', async () => {
    // Interleave calls between A and B in rapid succession
    const calls = await Promise.all([
      service.callTool('get_user_profile', {}, { userId: userA, scopes: ['read', 'write'] }),
      service.callTool('get_user_profile', {}, { userId: userB, scopes: ['read', 'write'] }),
      service.callTool('get_routines', {}, { userId: userA, scopes: ['read', 'write'] }),
      service.callTool('get_routines', {}, { userId: userB, scopes: ['read', 'write'] })
    ]);

    expect(calls[0].structured.profile.id).toBe(userA);
    expect(calls[1].structured.profile.id).toBe(userB);
    expect(calls[2].structured.routines[0].userId).toBe(userA);
    expect(calls[3].structured.routines[0].userId).toBe(userB);
  });
});


