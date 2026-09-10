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
        .authenticatedContext(ownerId, { email: allowedEmail })
        .firestore();
    const otherDb = () => testEnv
        .authenticatedContext('other-user', { email: allowedEmail })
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
        .authenticatedContext(ownerId, { email: allowedEmail })
        .firestore();
    const otherDb = () => testEnv
        .authenticatedContext('other-user', { email: allowedEmail })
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
        const tokenRef = (database = ownerDb(), hash = 'hash123') => doc(database, 'mcp_tokens', hash);
        const validToken = {
            tokenHash: 'hash123',
            userId: ownerId,
            name: 'ChatGPT Token',
            scopes: ['read', 'write'],
            createdAt: '2026-09-01T00:00:00Z',
            expiresAt: '2027-09-01T00:00:00Z'
        };

        it('allows valid MCP token creation and update', async () => {
            const ref = tokenRef();
            await assertSucceeds(setDoc(ref, validToken));
            await assertSucceeds(updateDoc(ref, { name: 'ChatGPT Token Updated' }));
        });

        it('rejects MCP token with unexpected fields or invalid userId', async () => {
            const ref = tokenRef();
            await assertFails(setDoc(ref, { ...validToken, isAdminToken: true }));
            await assertFails(setDoc(ref, { ...validToken, userId: 'other-user' }));
        });
    });
});
