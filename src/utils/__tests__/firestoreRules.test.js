import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
    deleteDoc,
    collection,
    doc,
    documentId,
    getDoc,
    getDocs,
    limit,
    orderBy,
    query,
    serverTimestamp,
    setDoc,
    startAt,
    updateDoc,
    where
} from 'firebase/firestore';

let rulesTesting = null;
try {
    rulesTesting = await import('@firebase/rules-unit-testing');
} catch {
    // Package only required when running emulator tests via test:rules
}

const describeWithEmulator = (process.env.FIRESTORE_EMULATOR_HOST && rulesTesting) ? describe : describe.skip;
const ownerId = 'rules-owner';
const allowedEmail = 'isalvan12345@gmail.com';
// Claims of a real Google sign-in (the only accepted provider)
const googleClaims = { email: allowedEmail, email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const entryId = '2026-09-03';

const assertFails = (promise) => rulesTesting?.assertFails(promise);
const assertSucceeds = (promise) => rulesTesting?.assertSucceeds(promise);

const validProtection = (overrides = {}) => ({
    id: entryId,
    userId: ownerId,
    date: entryId,
    reason: 'sick',
    notes: 'Reposo',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides
});

describeWithEmulator('planes congelados y descarga', () => {
    let env;
    const plan = { weeksCount: 1, startDate: '2026-10-19', manualActiveWeek: null,
        weeks: { 0: { 1: null, deload: true } } };
    beforeAll(async () => {
        env = await rulesTesting.initializeTestEnvironment({ projectId: 'zenithfit-plan-rules-test',
            firestore: { rules: await readFile('firestore.rules', 'utf8') } });
    });
    beforeEach(async () => env.clearFirestore());
    afterAll(async () => env?.cleanup());
    const as = (uid = ownerId) => env.authenticatedContext(uid, googleClaims).firestore();
    const ref = (db, date = '2026-10-19') => doc(db, 'weekly_plans', ownerId, 'versions', date);
    it('permite el plan vigente, pendientes y versiones completas al dueño', async () => {
        const db = as();
        await assertSucceeds(setDoc(doc(db, 'weekly_plans', ownerId), { ...plan,
            pendingPlan: { plan, effectiveFrom: '2026-10-26' } }));
        await assertSucceeds(setDoc(ref(db), { ...plan, createdAt: serverTimestamp() }));
        await assertSucceeds(getDoc(ref(db)));
        await assertSucceeds(deleteDoc(ref(db)));
    });
    it('rechaza campos extra, descarga no booleana, ids inválidos y copias incompletas', async () => {
        const db = as();
        await assertFails(setDoc(ref(db, 'lunes'), { ...plan, createdAt: serverTimestamp() }));
        await assertFails(setDoc(ref(db), { ...plan, extra: true, createdAt: serverTimestamp() }));
        await assertFails(setDoc(ref(db), { ...plan, weeks: { 0: { deload: 'true' } }, createdAt: serverTimestamp() }));
        await assertFails(setDoc(ref(db), { weeks: {}, createdAt: serverTimestamp() }));
        await assertFails(setDoc(doc(db, 'weekly_plans', ownerId), { ...plan, pendingPlan: { plan: {}, effectiveFrom: '2026-10-26' } }));
        await assertFails(setDoc(doc(db, 'weekly_plans', ownerId), { ...plan, weeks: { 0: { extra: true } } }));
    });
    it('impide lecturas y escrituras de versiones ajenas', async () => {
        await assertSucceeds(setDoc(ref(as()), { ...plan, createdAt: serverTimestamp() }));
        await assertFails(getDoc(ref(as('other'))));
        await assertFails(setDoc(ref(as('other')), { ...plan, createdAt: serverTimestamp() }));
        await assertFails(deleteDoc(ref(as('other'))));
    });
});

describeWithEmulator('firestore.rules Web Push', () => {
    let testEnv;
    beforeAll(async () => {
        testEnv = await rulesTesting.initializeTestEnvironment({
            projectId: 'zenithfit-rules-test', firestore: { rules: await readFile('firestore.rules', 'utf8') }
        });
    });
    beforeEach(async () => { await testEnv.clearFirestore(); });
    afterAll(async () => { await testEnv?.cleanup(); });
    const as = (uid = ownerId) => testEnv.authenticatedContext(uid, googleClaims).firestore();
    const device = database => doc(database, 'push_subscriptions', ownerId, 'devices', 'a'.repeat(40));
    const valid = () => ({
        endpoint: 'https://push.example.net/device', keys: { p256dh: 'public', auth: 'secret' },
        userAgent: 'Browser', createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });

    it('el dueño puede crear, leer, listar, actualizar y borrar dispositivos', async () => {
        const database = as();
        await assertSucceeds(setDoc(device(database), valid()));
        await assertSucceeds(getDoc(device(database)));
        await assertSucceeds(getDocs(collection(database, 'push_subscriptions', ownerId, 'devices')));
        await assertSucceeds(updateDoc(device(database), { userAgent: 'Updated', updatedAt: serverTimestamp() }));
        await assertSucceeds(deleteDoc(device(database)));
    });
    it('otro usuario y un cliente anónimo no pueden acceder ni escribir', async () => {
        await assertSucceeds(setDoc(device(as()), valid()));
        for (const database of [as('other-user'), testEnv.unauthenticatedContext().firestore()]) {
            await assertFails(getDoc(device(database)));
            await assertFails(getDocs(collection(database, 'push_subscriptions', ownerId, 'devices')));
            await assertFails(setDoc(device(database), valid()));
            await assertFails(updateDoc(device(database), { userAgent: 'Other' }));
            await assertFails(deleteDoc(device(database)));
        }
    });
    it('rechaza campos extra, tipos incorrectos y tamaños excesivos también en actualizaciones', async () => {
        const ref = device(as());
        for (const changes of [
            { extra: true }, { role: 'admin' }, { endpoint: 12 }, { endpoint: 'x'.repeat(1001) },
            { keys: { p256dh: 'x', auth: 'y', extra: true } },
            { keys: { p256dh: 'x'.repeat(201), auth: 'y' } },
            { keys: { p256dh: 'x', auth: 'y'.repeat(101) } },
            { keys: { p256dh: 'x', auth: 12 } }, { userAgent: 'x'.repeat(301) },
            { userAgent: false }, { createdAt: 'today' }, { updatedAt: null }
        ]) await assertFails(setDoc(ref, { ...valid(), ...changes }));
        await assertSucceeds(setDoc(ref, valid()));
        await assertFails(updateDoc(ref, { extra: true }));
        await assertFails(updateDoc(ref, { keys: { p256dh: 'x', auth: 'y', extra: 1 } }));
    });
    it('acepta los límites exactos y exige todos los campos de la suscripción', async () => {
        await assertSucceeds(setDoc(device(as()), { ...valid(), endpoint: 'x'.repeat(1000), keys: { p256dh: 'x'.repeat(200), auth: 'y'.repeat(100) }, userAgent: 'x'.repeat(300) }));
        for (const key of ['endpoint', 'keys', 'userAgent', 'createdAt', 'updatedAt']) {
            const data = valid();
            delete data[key];
            await assertFails(setDoc(device(as()), data));
        }
    });
    it('restPushEnabled solo admite booleanos y escrituras del dueño', async () => {
        const ref = doc(as(), 'user_settings', ownerId);
        await assertSucceeds(setDoc(ref, { restPushEnabled: true }));
        await assertSucceeds(updateDoc(ref, { restPushEnabled: false }));
        for (const value of [null, 1, 'true', [], {}]) {
            await assertFails(updateDoc(ref, { restPushEnabled: value }));
        }
        await assertFails(setDoc(doc(as('other-user'), 'user_settings', ownerId), { restPushEnabled: true }));
    });
    it('timeZone admite hasta 64 caracteres solo para el dueño sin campos adicionales', async () => {
        const ref = doc(as(), 'user_settings', ownerId);
        await assertSucceeds(setDoc(ref, { notificationEnabled: true, timeZone: 'Europe/Madrid' }));
        await assertSucceeds(updateDoc(ref, { timeZone: 'x'.repeat(64) }));
        await assertFails(updateDoc(ref, { timeZone: 'x'.repeat(65) }));
        await assertFails(updateDoc(ref, { timeZone: 12 }));
        await assertFails(updateDoc(ref, { lastReminderOn: '2026-10-18' }));
        const foreign = doc(as('other-user'), 'user_settings', ownerId);
        await assertFails(getDoc(foreign));
        await assertFails(setDoc(foreign, { timeZone: 'UTC' }));
    });
    it('el peso guardado como texto corto (formularios antiguos) no bloquea los ajustes', async () => {
        const ref = doc(as(), 'user_settings', ownerId);
        await assertSucceeds(setDoc(ref, { weight: '80', notificationEnabled: false }));
        await assertSucceeds(setDoc(ref, { notificationEnabled: true, timeZone: 'Europe/Madrid' }, { merge: true }));
        await assertSucceeds(updateDoc(ref, { weight: 81.5 }));
        await assertFails(updateDoc(ref, { weight: 'x'.repeat(21) }));
        await assertFails(updateDoc(ref, { weight: 1001 }));
    });
    it('notification_state solo lo lee el dueño y ningún cliente puede escribirlo ni borrarlo', async () => {
        await testEnv.withSecurityRulesDisabled(async ctx => {
            await setDoc(doc(ctx.firestore(), 'notification_state', ownerId), { lastReminderOn: '2026-10-18' });
        });
        await assertSucceeds(getDoc(doc(as(), 'notification_state', ownerId)));
        await assertFails(getDoc(doc(as('other-user'), 'notification_state', ownerId)));
        for (const database of [as(), as('other-user'), testEnv.unauthenticatedContext().firestore()]) {
            const ref = doc(database, 'notification_state', ownerId);
            await assertFails(setDoc(ref, { lastReminderOn: '2026-10-19' }));
            await assertFails(updateDoc(ref, { lastReminderOn: '2026-10-19' }));
            await assertFails(deleteDoc(ref));
        }
    });
});

describeWithEmulator('firestore.rules antiguo espejo de multas', () => {
    let testEnv;
    beforeAll(async () => {
        testEnv = await rulesTesting.initializeTestEnvironment({
            projectId: 'zenithfit-rules-test',
            firestore: { rules: await readFile('firestore.rules', 'utf8') }
        });
    });
    beforeEach(async () => {
        await testEnv.clearFirestore();
        await testEnv.withSecurityRulesDisabled(async (context) => {
            await setDoc(doc(context.firestore(), 'penalty_status', ownerId), { userId: ownerId, penaltyAmount: 10 });
            await setDoc(doc(context.firestore(), 'penalty_status', ownerId, 'days', entryId), { date: entryId, status: 'MULTADO', amount: 10 });
        });
    });
    afterAll(async () => { await testEnv?.cleanup(); });
    const refs = (database) => [
        doc(database, 'penalty_status', ownerId),
        doc(database, 'penalty_status', ownerId, 'days', entryId)
    ];

    it('queda cerrado al cliente, también para el dueño', async () => {
        for (const database of [testEnv.authenticatedContext(ownerId, googleClaims).firestore(), testEnv.authenticatedContext('other-user', googleClaims).firestore(), testEnv.unauthenticatedContext().firestore()]) {
            for (const ref of refs(database)) {
                await assertFails(getDoc(ref));
                await assertFails(setDoc(ref, { penaltyAmount: 0 }));
                await assertFails(deleteDoc(ref));
            }
            await assertFails(getDocs(query(collection(database, 'penalty_status', ownerId, 'days'), orderBy('date', 'desc'), limit(180))));
        }
    });
});

describeWithEmulator('firestore.rules streak protections', () => {
    let testEnv;

    beforeAll(async () => {
        testEnv = await rulesTesting.initializeTestEnvironment({
            projectId: 'zenithfit-rules-test',
            firestore: {
                rules: await readFile('firestore.rules', 'utf8')
            }
        });
    });

    beforeEach(async () => {
        await testEnv.clearFirestore();
    });

    afterAll(async () => {
        await testEnv?.cleanup();
    });

    const ownerDb = () => testEnv
        .authenticatedContext(ownerId, googleClaims)
        .firestore();
    const otherDb = () => testEnv
        .authenticatedContext('other-user', googleClaims)
        .firestore();
    const protectionRef = (database = ownerDb(), id = entryId) => doc(
        database,
        'streak_protections',
        ownerId,
        'entries',
        id
    );

    it('allows the owner to create, read, update and delete a valid protection', async () => {
        const ref = protectionRef();
        await assertSucceeds(setDoc(ref, validProtection()));
        await assertSucceeds(getDoc(ref));
        await assertSucceeds(updateDoc(ref, {
            reason: 'vacation',
            notes: 'Viaje',
            updatedAt: serverTimestamp()
        }));
        await assertSucceeds(deleteDoc(ref));
    });

    it('permite lesión con zona opcional y valida sus límites al crear y editar', async () => {
        const ref = protectionRef();
        await assertSucceeds(setDoc(ref, validProtection({ reason: 'injury', zone: 'hombro derecho' })));
        for (const zone of ['', 'a'.repeat(101), 42, null]) {
            await assertFails(updateDoc(ref, { zone, updatedAt: serverTimestamp() }));
        }
        await assertFails(updateDoc(ref, { reason: 'sick', updatedAt: serverTimestamp() }));
        await assertSucceeds(deleteDoc(ref));
        for (const zone of ['', 'a'.repeat(101), 42, null]) {
            await assertFails(setDoc(ref, validProtection({ reason: 'injury', zone })));
        }
        await assertFails(setDoc(ref, validProtection({ reason: 'sick', zone: 'hombro' })));
        await assertSucceeds(setDoc(ref, validProtection({ reason: 'injury' })));
        await assertSucceeds(updateDoc(ref, { zone: 'a'.repeat(100), updatedAt: serverTimestamp() }));
    });

    it('denies access from another user', async () => {
        const ownerRef = protectionRef();
        await assertSucceeds(setDoc(ownerRef, validProtection()));

        const foreignRef = protectionRef(otherDb());
        await assertFails(getDoc(foreignRef));
        await assertFails(updateDoc(foreignRef, {
            reason: 'personal',
            updatedAt: serverTimestamp()
        }));
        await assertFails(deleteDoc(foreignRef));
    });

    it('rejects invalid ids, reasons, oversized notes and unexpected fields', async () => {
        await assertFails(setDoc(
            protectionRef(ownerDb(), 'different-id'),
            validProtection()
        ));
        await assertFails(setDoc(
            protectionRef(),
            validProtection({ reason: 'invalid' })
        ));
        await assertFails(setDoc(
            protectionRef(),
            validProtection({ notes: 'a'.repeat(501) })
        ));
        await assertFails(setDoc(
            protectionRef(),
            validProtection({ premium: true })
        ));
    });

    it('keeps id, userId, date and createdAt immutable', async () => {
        const ref = protectionRef();
        await assertSucceeds(setDoc(ref, validProtection()));
        const snapshot = await getDoc(ref);
        const createdAt = snapshot.data().createdAt;

        await assertFails(setDoc(ref, {
            ...snapshot.data(),
            date: '2026-09-04',
            updatedAt: serverTimestamp()
        }));
        await assertFails(setDoc(ref, {
            ...snapshot.data(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        }));

        expect(createdAt).toBeDefined();
    });
});

describeWithEmulator('firestore.rules strict schema validation', () => {
    let testEnv;

    beforeAll(async () => {
        testEnv = await rulesTesting.initializeTestEnvironment({
            projectId: 'zenithfit-rules-test',
            firestore: {
                rules: await readFile('firestore.rules', 'utf8')
            }
        });
    });

    beforeEach(async () => {
        await testEnv.clearFirestore();
    });

    afterAll(async () => {
        await testEnv?.cleanup();
    });

    const ownerDb = () => testEnv
        .authenticatedContext(ownerId, googleClaims)
        .firestore();
    const otherDb = () => testEnv
        .authenticatedContext('other-user', googleClaims)
        .firestore();

    describe('Workouts', () => {
        const workoutRef = (database = ownerDb(), id = 'w1') => doc(database, 'workouts', id);
        const validWorkout = {
            id: 'w1',
            userId: ownerId,
            title: 'Push Day',
            sessionType: 'strength',
            totalVolume: 1500,
            exercises: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        };

        it('allows an owner to check an absent workout using its ID as a cursor', async () => {
            const database = ownerDb();
            const checkWorkout = query(
                collection(database, 'workouts'),
                where('userId', '==', ownerId),
                orderBy(documentId()),
                startAt('w1'),
                limit(1)
            );
            expect((await assertSucceeds(getDocs(checkWorkout))).empty).toBe(true);
            await assertSucceeds(setDoc(workoutRef(database, 'w2'), { ...validWorkout, id: 'w2' }));
            expect((await assertSucceeds(getDocs(checkWorkout))).docs.map(snapshot => snapshot.id)).toEqual(['w2']);
            await assertSucceeds(setDoc(workoutRef(database), validWorkout));
            expect((await assertSucceeds(getDocs(checkWorkout))).docs.map(snapshot => snapshot.id)).toEqual(['w1']);
        });

        it('allows valid workout creation and update', async () => {
            const ref = workoutRef();
            await assertSucceeds(setDoc(ref, validWorkout));
            await assertSucceeds(updateDoc(ref, { title: 'Push Day Updated', updatedAt: serverTimestamp() }));
        });

        it('valida date y los campos opcionales de rutina al crear y actualizar', async () => {
            const ref = workoutRef();
            await assertSucceeds(setDoc(ref, { ...validWorkout, date: serverTimestamp(), routineId: 'r1', routineName: 'Empuje' }));
            await assertSucceeds(updateDoc(ref, { routineId: 'x'.repeat(200), routineName: 'x'.repeat(200) }));
            for (const field of ['routineId', 'routineName']) {
                for (const value of ['', 'x'.repeat(201), 12, null]) {
                    await assertFails(setDoc(ref, { ...validWorkout, [field]: value }));
                    await assertFails(updateDoc(ref, { [field]: value }));
                }
            }
            for (const date of ['2026-10-21', 123, null, {}]) {
                await assertFails(setDoc(ref, { ...validWorkout, date }));
                await assertFails(updateDoc(ref, { date }));
            }
        });

        it('acota las listas de ejercicios y las series en cualquier posición', async () => {
            const ref = workoutRef();
            const exercises = Array.from({ length: 50 }, () => ({ name: 'Press', sets: Array.from({ length: 30 }, () => ({ weight: 60, reps: 8 })) }));
            await assertSucceeds(setDoc(ref, { ...validWorkout, exercises }));
            await assertFails(updateDoc(ref, { exercises: [...exercises, exercises[0]] }));
            for (const index of [0, 24, 49]) {
                for (const invalid of [null, 12, {}, { sets: null }, { sets: 'series' }, { sets: Array(31).fill({}) }]) {
                    const malformed = exercises.map((exercise, i) => i === index ? invalid : exercise);
                    await assertFails(setDoc(ref, { ...validWorkout, exercises: malformed }));
                    await assertFails(updateDoc(ref, { exercises: malformed }));
                }
            }
            await assertFails(updateDoc(ref, { exercises: null }));
        // ~40 escrituras de un entreno de 1.500 series en el emulador: en CI rozan los 5 s por defecto.
        }, 30000);

        it('rejects workout with unknown fields or invalid types', async () => {
            const ref = workoutRef();
            await assertFails(setDoc(ref, { ...validWorkout, maliciousField: 'hacked' }));
            await assertFails(setDoc(ref, { ...validWorkout, totalVolume: 'invalid-number' }));
            await assertFails(setDoc(ref, { ...validWorkout, totalVolume: -500 }));
        });

        it('rejects userId modification on update', async () => {
            const ref = workoutRef();
            await assertSucceeds(setDoc(ref, validWorkout));
            await assertFails(updateDoc(ref, { userId: 'other-user' }));
        });

        it('denies foreign user writes', async () => {
            const ref = workoutRef(otherDb());
            await assertFails(setDoc(ref, validWorkout));
        });
    });

    describe('Routines', () => {
        const routineRef = (database = ownerDb(), id = 'r1') => doc(database, 'routines', id);
        const validRoutine = {
            id: 'r1',
            userId: ownerId,
            name: 'Full Body',
            exercises: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        };

        it('allows valid routine creation and update', async () => {
            const ref = routineRef();
            await assertSucceeds(setDoc(ref, validRoutine));
            await assertSucceeds(updateDoc(ref, { name: 'Full Body A', updatedAt: serverTimestamp() }));
        });

        it('rejects routine with unknown fields or invalid userId on update', async () => {
            const ref = routineRef();
            await assertFails(setDoc(ref, { ...validRoutine, extraField: 123 }));
            await assertSucceeds(setDoc(ref, validRoutine));
            await assertFails(updateDoc(ref, { userId: 'hacker' }));
        });

        it('accepts rest per set type from 15 to 600 s and rejects the rest', async () => {
            const ref = routineRef();
            await assertSucceeds(setDoc(ref, { ...validRoutine, rest: { W: 15, R: 120, F: 600 } }));
            await assertSucceeds(updateDoc(ref, { rest: null }));
            await assertSucceeds(updateDoc(ref, { rest: { R: 90 } }));
            await assertFails(updateDoc(ref, { rest: { R: 14 } }));
            await assertFails(updateDoc(ref, { rest: { F: 601 } }));
            await assertFails(updateDoc(ref, { rest: { X: 60 } }));
            await assertFails(updateDoc(ref, { rest: { R: '90' } }));
            await assertFails(updateDoc(ref, { rest: 90 }));
        });
    });

    describe('Custom Exercises', () => {
        const customRef = (database = ownerDb(), id = 'ex1') => doc(database, 'custom_exercises', id);
        const validCustom = {
            id: 'ex1',
            userId: ownerId,
            exerciseId: 'ex1',
            name: 'Custom Curl',
            muscle: 'BICEPS',
            type: 'MANCUERNA',
            createdAt: serverTimestamp()
        };

        it('accepts rest per set type from 15 to 600 s and rejects the rest', async () => {
            const ref = customRef();
            await assertSucceeds(setDoc(ref, { ...validCustom, rest: { W: 30, R: 120, F: 180 } }));
            await assertSucceeds(updateDoc(ref, { rest: { R: 600 } }));
            await assertFails(updateDoc(ref, { rest: { R: 10 } }));
            await assertFails(updateDoc(ref, { rest: { Z: 60 } }));
            await assertFails(updateDoc(ref, { rest: 'x' }));
        });

        it('allows valid custom exercise creation and update', async () => {
            const ref = customRef();
            await assertSucceeds(setDoc(ref, validCustom));
            await assertSucceeds(updateDoc(ref, { name: 'Custom Biceps Curl' }));
        });

        it('rejects custom exercise with unknown fields or changed userId', async () => {
            const ref = customRef();
            await assertFails(setDoc(ref, { ...validCustom, extraKey: true }));
            await assertSucceeds(setDoc(ref, validCustom));
            await assertFails(updateDoc(ref, { userId: 'other-user' }));
        });
    });

    describe('User Settings', () => {
        const settingsRef = (database = ownerDb()) => doc(database, 'user_settings', ownerId);
        const validSettings = {
            height: 175,
            weight: 70,
            goal: 'Hipertrofia',
            availableDays: [1, 3, 5],
            unit: 'kg',
            theme: 'dark'
        };

        it('allows valid user settings creation and update', async () => {
            const ref = settingsRef();
            await assertSucceeds(setDoc(ref, validSettings));
            await assertSucceeds(updateDoc(ref, { height: 176 }));
        });

        it('rejects invalid height/weight or unexpected fields', async () => {
            const ref = settingsRef();
            await assertFails(setDoc(ref, { ...validSettings, height: 500 }));
            await assertFails(setDoc(ref, { ...validSettings, role: 'admin' }));
        });
    });

    describe('Weight Logs', () => {
        const entryRef = (database = ownerDb(), entry = '2026-09-01') => doc(database, 'weight_logs', ownerId, 'entries', entry);
        const validWeightEntry = {
            id: '2026-09-01',
            date: '2026-09-01',
            weight: 72.5,
            note: 'Mañana',
            createdAt: serverTimestamp()
        };

        it('allows valid weight log entry creation and update', async () => {
            const ref = entryRef();
            await assertSucceeds(setDoc(ref, validWeightEntry));
            await assertSucceeds(updateDoc(ref, { weight: 72.3 }));
        });

        it('rejects negative weight or unknown fields', async () => {
            const ref = entryRef();
            await assertFails(setDoc(ref, { ...validWeightEntry, weight: -5 }));
            await assertFails(setDoc(ref, { ...validWeightEntry, rogueProp: 'bad' }));
        });

        it('acepta 20 kg y rechaza pesos inferiores también al actualizar', async () => {
            const ref = entryRef();
            await assertSucceeds(setDoc(ref, { ...validWeightEntry, weight: 20 }));
            for (const weight of [0, 19.9, '20']) {
                await assertFails(setDoc(ref, { ...validWeightEntry, weight }));
                await assertFails(updateDoc(ref, { weight }));
            }
        });
    });

    describe('MCP Tokens', () => {
        const HASH = 'a'.repeat(64);
        const tokenRef = (database = ownerDb(), hash = HASH) => doc(database, 'mcp_tokens', hash);
        const inDays = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
        const validToken = () => ({
            tokenId: 'mcp_aaaaaaaaaaaa',
            tokenHash: HASH,
            userId: ownerId,
            name: 'ChatGPT (solo lectura)',
            scopes: ['read'],
            createdAt: serverTimestamp(),
            expiresAt: inDays(90),
            revokedAt: null,
            lastUsedAt: null
        });

        it('allows creating a hashed, expiring token and revoking it once', async () => {
            const ref = tokenRef();
            await assertSucceeds(setDoc(ref, validToken()));
            await assertSucceeds(updateDoc(ref, { revokedAt: serverTimestamp() }));
            // Revocation is one-way
            await assertFails(updateDoc(ref, { revokedAt: null }));
        });

        it('rejects tokens without expiry, too long-lived, already expired or with bad scopes', async () => {
            const ref = tokenRef();
            const { expiresAt: _omit, ...noExpiry } = validToken();
            await assertFails(setDoc(ref, noExpiry));
            await assertFails(setDoc(ref, { ...validToken(), expiresAt: inDays(365) }));
            await assertFails(setDoc(ref, { ...validToken(), expiresAt: inDays(-1) }));
            await assertFails(setDoc(ref, { ...validToken(), expiresAt: '2099-01-01T00:00:00Z' }));
            await assertFails(setDoc(ref, { ...validToken(), scopes: ['write'] }));
            await assertFails(setDoc(ref, { ...validToken(), scopes: ['read', 'admin'] }));
            await assertFails(setDoc(ref, { ...validToken(), scopes: [] }));
        });

        it('rejects hash/id mismatch, plaintext-looking ids, foreign owners and extra fields', async () => {
            await assertFails(setDoc(tokenRef(ownerDb(), 'b'.repeat(64)), validToken()));
            await assertFails(setDoc(tokenRef(ownerDb(), 'zf_sk_plaintext'), { ...validToken(), tokenHash: 'zf_sk_plaintext' }));
            await assertFails(setDoc(tokenRef(), { ...validToken(), userId: 'other-user' }));
            await assertFails(setDoc(tokenRef(), { ...validToken(), rawToken: 'zf_sk_x' }));
            await assertFails(setDoc(tokenRef(), { ...validToken(), lastUsedAt: serverTimestamp() }));
        });

        it('does not allow extending expiry or escalating scopes after creation', async () => {
            const ref = tokenRef();
            await assertSucceeds(setDoc(ref, validToken()));
            await assertFails(updateDoc(ref, { expiresAt: inDays(80) }));
            await assertFails(updateDoc(ref, { scopes: ['read', 'write'] }));
            await assertFails(updateDoc(ref, { revokedAt: serverTimestamp(), scopes: ['read', 'write'] }));
        });

        it('isolates tokens between users', async () => {
            await assertSucceeds(setDoc(tokenRef(), validToken()));
            const foreign = tokenRef(otherDb());
            await assertFails(getDoc(foreign));
            await assertFails(updateDoc(foreign, { revokedAt: serverTimestamp() }));
            await assertFails(deleteDoc(foreign));
        });
    });
});

// Payloads below mirror what the app actually writes (WorkoutLogger, CardioLogger, ProfileView,
// ExportView, RoutinesView, useWeightLog, mergeHelpers) so schema rules cannot silently break saves.
describeWithEmulator('firestore.rules accept real app payloads', () => {
    let testEnv;

    beforeAll(async () => {
        testEnv = await rulesTesting.initializeTestEnvironment({
            projectId: 'zenithfit-rules-test',
            firestore: { rules: await readFile('firestore.rules', 'utf8') }
        });
    });

    beforeEach(async () => {
        await testEnv.clearFirestore();
    });

    afterAll(async () => {
        await testEnv?.cleanup();
    });

    const db = () => testEnv.authenticatedContext(ownerId, googleClaims).firestore();

    it('accepts strength workout, cardio workout and merged workout', async () => {
        await assertSucceeds(setDoc(doc(db(), 'workouts', 'w1'), {
            userId: ownerId, name: 'Lunes 1 sep', startTime: '10:00', endTime: '11:00', notes: null,
            effortScale: 'RPE', exercises: [{ name: 'PRESS', sets: [] }],
            updatedAt: serverTimestamp(), createdAt: serverTimestamp()
        }));
        await assertSucceeds(updateDoc(doc(db(), 'workouts', 'w1'), { notes: null, updatedAt: serverTimestamp() }));
        await assertSucceeds(setDoc(doc(db(), 'workouts', 'w2'), {
            userId: ownerId, name: 'Cardio: Correr', sessionType: 'cardio', startTime: null, endTime: null, notes: null,
            cardioStats: { type: 'Correr', duration: 30, distance: null }, updatedAt: serverTimestamp(), createdAt: serverTimestamp()
        }));
        await assertSucceeds(setDoc(doc(db(), 'workouts', 'w3'), {
            userId: ownerId, name: 'A + B', sessionType: 'strength', startTime: null, endTime: null, notes: 'x | y',
            createdAt: new Date(), exercises: []
        }));
    });

    it('accepts routines created/updated by the app and routines touched by the MCP', async () => {
        await assertSucceeds(setDoc(doc(db(), 'routines', 'r1'), { userId: ownerId, name: 'Push', exercises: [], createdAt: new Date() }));
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
            await setDoc(doc(ctx.firestore(), 'routines', 'r2'), { userId: ownerId, name: 'Pull', exercises: [], mcpModified: true, updatedAt: new Date() });
        });
        await assertSucceeds(updateDoc(doc(db(), 'routines', 'r2'), { exercises: [] }));
    });

    it('accepts user settings written by ProfileView and ExportView', async () => {
        const ref = doc(db(), 'user_settings', ownerId);
        await assertSucceeds(setDoc(ref, {
            height: '180', birthDate: '1990-01-01', targetWeight: null, goal: 'x', availableDays: [1, 3], weeklyTarget: 2,
            injuries: '', description: '', effortScale: 'RPE', updatedAt: new Date()
        }, { merge: true }));
        await assertSucceeds(setDoc(ref, {
            weeklyTarget: 4, notificationEnabled: true, notificationTime: '20:00', notificationDays: [1, 2], mcpKey: 'zf_sk_abc', updatedAt: new Date()
        }, { merge: true }));
    });

    it('accepts weekly plans, templates and weight entries with the app shape', async () => {
        await assertSucceeds(setDoc(doc(db(), 'weekly_plans', ownerId), {
            weeksCount: 2, startDate: '2026-09-01', manualActiveWeek: null, weeks: { 0: { 0: null } }
        }, { merge: true }));
        await assertSucceeds(setDoc(doc(db(), 'weekly_plans', ownerId), { 0: 'r1', 1: null }, { merge: true }));
        await assertSucceeds(setDoc(doc(db(), 'weekly_templates', 't1'), {
            userId: ownerId, name: 'Plan', weeksCount: 1, weeks: { 0: {} }, createdAt: new Date()
        }));
        await assertSucceeds(setDoc(doc(db(), 'weight_logs', ownerId, 'entries', '2026-09-01'), {
            date: '2026-09-01', weight: 80.5, note: '', time: '08:00', updatedAt: serverTimestamp(), createdAt: serverTimestamp()
        }, { merge: true }));
    });

    it('accepts the MCP token document written by UserProfileSettings', async () => {
        const hash = 'c'.repeat(64);
        await assertSucceeds(setDoc(doc(db(), 'mcp_tokens', hash), {
            tokenId: 'mcp_cccccccccccc', tokenHash: hash, userId: ownerId, name: 'ChatGPT (lectura y escritura)',
            scopes: ['read', 'write'], createdAt: serverTimestamp(),
            expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000), revokedAt: null, lastUsedAt: null
        }));
        await assertSucceeds(updateDoc(doc(db(), 'mcp_tokens', hash), { revokedAt: serverTimestamp() }));
    });
});

describeWithEmulator('firestore.rules multi-user isolation (workouts and users)', () => {
    let testEnv;

    beforeAll(async () => {
        testEnv = await rulesTesting.initializeTestEnvironment({
            projectId: 'zenithfit-rules-test',
            firestore: {
                rules: await readFile('firestore.rules', 'utf8')
            }
        });
    });

    beforeEach(async () => {
        await testEnv.clearFirestore();
    });

    afterAll(async () => {
        await testEnv?.cleanup();
    });

    const ownerDb = () => testEnv
        .authenticatedContext(ownerId, googleClaims)
        .firestore();
    const otherDb = () => testEnv
        .authenticatedContext('other-user', googleClaims)
        .firestore();

    it('denies reading and writing a workout belonging to another user', async () => {
        const workoutRef = doc(ownerDb(), 'workouts', 'workout-123');
        await assertSucceeds(setDoc(workoutRef, {
            userId: ownerId,
            name: 'Leg Day'
        }));

        const foreignWorkoutRef = doc(otherDb(), 'workouts', 'workout-123');
        await assertFails(getDoc(foreignWorkoutRef));
        await assertFails(updateDoc(foreignWorkoutRef, { name: 'Hacked Workout' }));
        await assertFails(deleteDoc(foreignWorkoutRef));
    });

    it('denies reading and writing a user profile document belonging to another user', async () => {
        const userRef = doc(ownerDb(), 'users', ownerId);
        await assertSucceeds(setDoc(userRef, {
            displayName: 'Owner'
        }));

        const foreignUserRef = doc(otherDb(), 'users', ownerId);
        await assertFails(getDoc(foreignUserRef));
        await assertFails(updateDoc(foreignUserRef, { displayName: 'Hacker' }));
        await assertFails(deleteDoc(foreignUserRef));
    });

    it('acepta solo el esquema explícito del perfil y los logros', async () => {
        const userRef = doc(ownerDb(), 'users', ownerId);
        await assertSucceeds(setDoc(userRef, { uid: ownerId, email: allowedEmail, displayName: 'Owner', createdAt: new Date(), settings: { unit: 'kg', theme: 'dark' } }));
        await assertFails(setDoc(doc(ownerDb(), 'users', ownerId + '-bad'), { password: 'secreto' }));
        await assertFails(updateDoc(userRef, { isAdmin: true }));
        await assertSucceeds(setDoc(doc(ownerDb(), 'users', ownerId, 'stats', 'achievements'), { seen: { nivel_1: true } }));
        await assertFails(setDoc(doc(ownerDb(), 'users', ownerId, 'stats', 'achievements'), { seen: {}, secrets: ['token'] }));
        await assertFails(setDoc(doc(otherDb(), 'users', ownerId, 'stats', 'achievements'), { seen: {} }));
    });
});

describeWithEmulator('firestore.rules authentication hardening (#21)', () => {
    let testEnv;

    beforeAll(async () => {
        testEnv = await rulesTesting.initializeTestEnvironment({
            projectId: 'zenithfit-rules-test',
            firestore: { rules: await readFile('firestore.rules', 'utf8') }
        });
    });

    beforeEach(async () => {
        await testEnv.clearFirestore();
    });

    afterAll(async () => {
        await testEnv?.cleanup();
    });

    const settingsAs = (claims) => doc(testEnv.authenticatedContext(ownerId, claims).firestore(), 'user_settings', ownerId);

    it('allows a verified Google account on the allowlist', async () => {
        await assertSucceeds(setDoc(settingsAs(googleClaims), { weeklyTarget: 4 }));
    });

    it('rejects an allowlisted email that is not verified (email/password sign-up)', async () => {
        await assertFails(setDoc(settingsAs({ ...googleClaims, email_verified: false }), { weeklyTarget: 4 }));
        await assertFails(getDoc(settingsAs({ email: allowedEmail })));
    });

    it('rejects an allowlisted email coming from a non-Google provider', async () => {
        await assertFails(setDoc(settingsAs({ ...googleClaims, firebase: { sign_in_provider: 'password' } }), { weeklyTarget: 4 }));
        await assertFails(setDoc(settingsAs({ ...googleClaims, firebase: { sign_in_provider: 'anonymous' } }), { weeklyTarget: 4 }));
    });

    it('rejects verified Google accounts outside the allowlist and unauthenticated clients', async () => {
        await assertFails(setDoc(settingsAs({ ...googleClaims, email: 'intruso@gmail.com' }), { weeklyTarget: 4 }));
        await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'user_settings', ownerId)));
    });
});

describeWithEmulator('firestore.rules MCP OAuth consent', () => {
    let testEnv;
    const REQ = 'zfr_' + 'a'.repeat(32);

    beforeAll(async () => {
        testEnv = await rulesTesting.initializeTestEnvironment({
            projectId: 'zenithfit-rules-test',
            firestore: { rules: await readFile('firestore.rules', 'utf8') }
        });
    });

    beforeEach(async () => {
        await testEnv.clearFirestore();
        // Lo que crea el Worker con su credencial de servidor
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
            const adminDb = ctx.firestore();
            await setDoc(doc(adminDb, 'mcp_oauth_requests', REQ), {
                requestId: REQ, issuer: 'https://zenith-mcp.example.workers.dev', clientId: 'zfc_x', clientName: 'ChatGPT',
                redirectUri: 'https://chatgpt.com/cb', scopes: ['read', 'write'],
                expiresAt: new Date(Date.now() + 10 * 60 * 1000),
                decision: null, approvedBy: null, grantedScopes: null, approvedAt: null
            });
            await setDoc(doc(adminDb, 'mcp_oauth_grants', 'zfg_1'), { userId: ownerId, clientName: 'ChatGPT', scopes: ['read'], revokedAt: null });
            await setDoc(doc(adminDb, 'mcp_oauth_codes', 'h1'), { userId: ownerId });
            await setDoc(doc(adminDb, 'mcp_oauth_clients', 'zfc_x'), { clientName: 'ChatGPT' });
        });
    });

    afterAll(async () => {
        await testEnv?.cleanup();
    });

    const as = (claims, uid = ownerId) => testEnv.authenticatedContext(uid, claims).firestore();
    const reqRef = (database) => doc(database, 'mcp_oauth_requests', REQ);

    it('el usuario autorizado puede leer la solicitud y aprobarla en su nombre', async () => {
        const db = as(googleClaims);
        await assertSucceeds(getDoc(reqRef(db)));
        await assertSucceeds(updateDoc(reqRef(db), { decision: 'approve', approvedBy: ownerId, grantedScopes: ['read'], approvedAt: serverTimestamp() }));
        // Solo se decide una vez
        await assertFails(updateDoc(reqRef(db), { decision: 'deny', approvedBy: null, grantedScopes: [], approvedAt: serverTimestamp() }));
    });

    it('no se puede aprobar en nombre de otro ni ampliar permisos ni tocar otros campos', async () => {
        const db = as(googleClaims);
        await assertFails(updateDoc(reqRef(db), { decision: 'approve', approvedBy: 'other-user', grantedScopes: ['read'], approvedAt: serverTimestamp() }));
        await assertFails(updateDoc(reqRef(db), { decision: 'approve', approvedBy: ownerId, grantedScopes: ['read', 'admin'], approvedAt: serverTimestamp() }));
        await assertFails(updateDoc(reqRef(db), { decision: 'approve', approvedBy: ownerId, grantedScopes: ['write'], approvedAt: serverTimestamp() }));
        await assertFails(updateDoc(reqRef(db), { decision: 'approve', approvedBy: ownerId, grantedScopes: ['read'], approvedAt: serverTimestamp(), redirectUri: 'https://evil.example.com' }));
    });

    it('cuentas no autorizadas no pueden leer ni aprobar', async () => {
        for (const claims of [
            { ...googleClaims, email: 'intruso@gmail.com' },
            { ...googleClaims, email_verified: false },
            { ...googleClaims, firebase: { sign_in_provider: 'password' } }
        ]) {
            const db = as(claims);
            await assertFails(getDoc(reqRef(db)));
            await assertFails(updateDoc(reqRef(db), { decision: 'approve', approvedBy: ownerId, grantedScopes: ['read'], approvedAt: serverTimestamp() }));
        }
        await assertFails(getDoc(reqRef(testEnv.unauthenticatedContext().firestore())));
    });

    it('nadie puede crear solicitudes, ni leer códigos o clientes desde el cliente', async () => {
        const db = as(googleClaims);
        await assertFails(setDoc(doc(db, 'mcp_oauth_requests', 'zfr_' + 'b'.repeat(32)), { decision: null }));
        await assertFails(getDoc(doc(db, 'mcp_oauth_codes', 'h1')));
        await assertFails(getDoc(doc(db, 'mcp_oauth_clients', 'zfc_x')));
        await assertFails(deleteDoc(reqRef(db)));
    });

    it('las conexiones solo las ve y revoca su dueño, una vez', async () => {
        const grant = (database) => doc(database, 'mcp_oauth_grants', 'zfg_1');
        await assertFails(getDoc(grant(as(googleClaims, 'other-user'))));
        await assertFails(updateDoc(grant(as(googleClaims, 'other-user')), { revokedAt: serverTimestamp() }));
        const db = as(googleClaims);
        await assertSucceeds(getDoc(grant(db)));
        await assertFails(updateDoc(grant(db), { scopes: ['read', 'write'] }));
        await assertSucceeds(updateDoc(grant(db), { revokedAt: serverTimestamp() }));
        await assertFails(updateDoc(grant(db), { revokedAt: null }));
    });

    it('la lista de cuentas de las reglas coincide con la de la app', async () => {
        const { ALLOWED_EMAILS } = await import('../../shared/allowedUsers.js');
        const rules = await readFile('firestore.rules', 'utf8');
        const inRules = [...rules.matchAll(/request\.auth\.token\.email == "([^"]+)"/g)].map(m => m[1]).sort();
        expect(inRules).toEqual([...ALLOWED_EMAILS].sort());
    });
});

describeWithEmulator('salud diaria de Health Connect', () => {
    let env;
    const day = '2026-12-07';
    const valid = (overrides = {}) => ({
        date: day, steps: 9123, distanceKm: 6.54, activeKcal: 420,
        heartRate: { avg: 72, min: 48, max: 160 }, restingHr: 52, hrv: 41,
        spo2: { avg: 96.4, min: 91 }, respRate: 14.2, vo2max: 44.1,
        sleep: { minutes: 440, inBedMinutes: 480, start: '2026-12-06T22:30:00.000Z', end: '2026-12-07T06:30:00.000Z', deep: 90, rem: 110, light: 240, awake: 40 },
        source: 'health_connect', syncedAt: serverTimestamp(),
        ...overrides,
    });
    beforeAll(async () => {
        env = await rulesTesting.initializeTestEnvironment({ projectId: 'zenithfit-health-rules-test',
            firestore: { rules: await readFile('firestore.rules', 'utf8') } });
    });
    beforeEach(async () => env.clearFirestore());
    afterAll(async () => env?.cleanup());
    const as = (uid = ownerId) => env.authenticatedContext(uid, googleClaims).firestore();
    const ref = (db, uid = ownerId, id = day) => doc(db, 'health_daily', uid, 'days', id);

    it('el dueño guarda, actualiza con merge, lee y borra su día', async () => {
        const db = as();
        await assertSucceeds(setDoc(ref(db), valid()));
        await assertSucceeds(setDoc(ref(db), { date: day, steps: 10000, syncedAt: serverTimestamp() }, { merge: true }));
        await assertSucceeds(getDoc(ref(db)));
        await assertSucceeds(deleteDoc(ref(db)));
    });

    it('nadie más lee ni escribe el día de otro', async () => {
        await env.withSecurityRulesDisabled(async (ctx) => setDoc(ref(ctx.firestore()), valid({ syncedAt: null })));
        const other = env.authenticatedContext('otro', googleClaims).firestore();
        await assertFails(getDoc(ref(other)));
        await assertFails(setDoc(ref(other), valid()));
        await assertFails(getDoc(ref(env.unauthenticatedContext().firestore())));
    });

    it('rechaza claves desconocidas, fechas que no cuadran y valores imposibles', async () => {
        const db = as();
        await assertFails(setDoc(ref(db), valid({ isAdmin: true })));
        await assertFails(setDoc(ref(db), valid({ date: '2026-12-08' })));
        await assertFails(setDoc(ref(db, ownerId, 'hoy'), valid({ date: 'hoy' })));
        await assertFails(setDoc(ref(db), valid({ steps: -1 })));
        await assertFails(setDoc(ref(db), valid({ spo2: { avg: 120 } })));
        await assertFails(setDoc(ref(db), valid({ heartRate: { avg: 70, extra: 1 } })));
        await assertFails(setDoc(ref(db), valid({ sleep: { minutes: 3000 } })));
        await assertFails(setDoc(ref(db), valid({ source: 'otra' })));
    });
});

describeWithEmulator('constantes de cada entreno', () => {
    let env;
    const workoutId = 'w-123';
    const valid = (overrides = {}) => ({
        workoutId, date: '2026-12-10',
        start: '2026-12-10T17:00:00.000Z', end: '2026-12-10T18:00:00.000Z',
        heartRate: { avg: 128, min: 90, max: 172, series: [{ m: 0, v: 95 }, { m: 1, v: 110 }] },
        spo2: { avg: 96.5, min: 94, max: 98, series: [{ m: 30, v: 97 }] },
        exercises: [{ index: 0, name: 'Press banca', avg: 120, max: 150 }],
        source: 'health_connect', syncedAt: serverTimestamp(),
        ...overrides,
    });
    beforeAll(async () => {
        env = await rulesTesting.initializeTestEnvironment({ projectId: 'zenithfit-vitals-rules-test',
            firestore: { rules: await readFile('firestore.rules', 'utf8') } });
    });
    beforeEach(async () => env.clearFirestore());
    afterAll(async () => env?.cleanup());
    const as = (uid = ownerId) => env.authenticatedContext(uid, googleClaims).firestore();
    const ref = (db, uid = ownerId, id = workoutId) => doc(db, 'workout_vitals', uid, 'workouts', id);

    it('el dueño guarda, reescribe, lee y borra las constantes de su entreno', async () => {
        const db = as();
        await assertSucceeds(setDoc(ref(db), valid()));
        await assertSucceeds(setDoc(ref(db), valid({ spo2: null })));
        await assertSucceeds(getDoc(ref(db)));
        await assertSucceeds(deleteDoc(ref(db)));
    });

    it('nadie más las lee ni las escribe', async () => {
        await env.withSecurityRulesDisabled(async (ctx) => setDoc(ref(ctx.firestore()), valid({ syncedAt: null })));
        const other = env.authenticatedContext('otro', googleClaims).firestore();
        await assertFails(getDoc(ref(other)));
        await assertFails(setDoc(ref(other), valid()));
        await assertFails(getDoc(ref(env.unauthenticatedContext().firestore())));
    });

    it('rechaza claves desconocidas, ids que no cuadran, valores imposibles y series enormes', async () => {
        const db = as();
        await assertFails(setDoc(ref(db), valid({ isAdmin: true })));
        await assertFails(setDoc(ref(db), valid({ workoutId: 'otro' })));
        await assertFails(setDoc(ref(db), valid({ date: 'hoy' })));
        await assertFails(setDoc(ref(db), valid({ heartRate: { avg: 400 } })));
        await assertFails(setDoc(ref(db), valid({ spo2: { avg: 96, extra: 1 } })));
        await assertFails(setDoc(ref(db), valid({ heartRate: { avg: 120, series: Array.from({ length: 361 }, (_, m) => ({ m, v: 120 })) } })));
        await assertFails(setDoc(ref(db), valid({ source: 'otra' })));
    });
});
