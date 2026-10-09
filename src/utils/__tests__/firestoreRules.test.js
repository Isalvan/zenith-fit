import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
    deleteDoc,
    doc,
    getDoc,
    serverTimestamp,
    setDoc,
    updateDoc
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

        it('allows valid workout creation and update', async () => {
            const ref = workoutRef();
            await assertSucceeds(setDoc(ref, validWorkout));
            await assertSucceeds(updateDoc(ref, { title: 'Push Day Updated', updatedAt: serverTimestamp() }));
        });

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

    describe('Personal Bests', () => {
        const pbRef = (database = ownerDb(), id = 'pb1') => doc(database, 'personalBests', id);
        const validPb = {
            id: 'pb1',
            userId: ownerId,
            exerciseName: 'Bench Press',
            maxWeight: 100,
            maxVolume: 2000,
            createdAt: serverTimestamp()
        };

        it('allows valid personal best creation and update', async () => {
            const ref = pbRef();
            await assertSucceeds(setDoc(ref, validPb));
            await assertSucceeds(updateDoc(ref, { maxWeight: 105 }));
        });

        it('rejects personal best with negative weight or unexpected fields', async () => {
            const ref = pbRef();
            await assertFails(setDoc(ref, { ...validPb, maxWeight: -10 }));
            await assertFails(setDoc(ref, { ...validPb, injectAdmin: true }));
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
