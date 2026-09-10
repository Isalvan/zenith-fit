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
        .authenticatedContext(ownerId, { email: allowedEmail })
        .firestore();
    const otherDb = () => testEnv
        .authenticatedContext('other-user', { email: allowedEmail })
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
