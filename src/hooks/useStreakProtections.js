import { useState, useEffect, useMemo, useCallback } from 'react';
import {
    collection,
    doc,
    onSnapshot,
    orderBy,
    query,
    updateDoc,
    deleteDoc,
    deleteField,
    runTransaction,
    serverTimestamp
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { COLLECTIONS } from '../db/models';
import { toDateId } from '../utils/dateUtils';

export const VALID_REASONS = ['sick', 'injury', 'vacation', 'personal', 'other'];

export const REASON_LABELS = {
    sick: 'Enfermedad',
    injury: 'Lesión',
    vacation: 'Vacaciones',
    personal: 'Motivo personal',
    other: 'Otro'
};

export const useStreakProtections = () => {
    const [protections, setProtections] = useState([]);
    const [loading, setLoading] = useState(() => !!auth.currentUser);

    useEffect(() => {
        if (!auth.currentUser) return;
        const ref = collection(
            db,
            COLLECTIONS.STREAK_PROTECTIONS,
            auth.currentUser.uid,
            'entries'
        );
        const q = query(ref, orderBy('date', 'desc'));
        const unsub = onSnapshot(
            q,
            (snap) => {
                const list = snap.docs.map((d) => {
                    const data = d.data();
                    return {
                        id: d.id,
                        ...data,
                        date: data.date || d.id
                    };
                });
                setProtections(list);
                setLoading(false);
            },
            (err) => {
                console.error('useStreakProtections error:', err);
                setLoading(false);
            }
        );
        return () => unsub();
    }, []);

    const protectionsMap = useMemo(() => {
        const map = new Map();
        protections.forEach((p) => {
            if (p.date) {
                map.set(p.date, p);
            }
        });
        return map;
    }, [protections]);

    const addProtection = useCallback(async ({ date, reason, notes = '', zone = '' }) => {
        if (!auth.currentUser) throw new Error('AUTH_REQUIRED');
        const dateId = toDateId(date);

        if (!VALID_REASONS.includes(reason)) {
            throw new Error('INVALID_REASON');
        }

        const trimmedNotes = typeof notes === 'string' ? notes.trim() : '';
        if (trimmedNotes.length > 500) {
            throw new Error('NOTES_TOO_LONG');
        }

        const ref = doc(
            db,
            COLLECTIONS.STREAK_PROTECTIONS,
            auth.currentUser.uid,
            'entries',
            dateId
        );

        const data = {
            id: dateId,
            userId: auth.currentUser.uid,
            date: dateId,
            reason,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        };

        if (trimmedNotes.length > 0) {
            data.notes = trimmedNotes;
        }

        // La zona solo tiene sentido en una lesión.
        const trimmedZone = reason === 'injury' && typeof zone === 'string' ? zone.trim() : '';
        if (trimmedZone.length > 100) throw new Error('ZONE_TOO_LONG');
        if (trimmedZone.length > 0) data.zone = trimmedZone;

        await runTransaction(db, async (transaction) => {
            const existing = await transaction.get(ref);
            if (existing.exists()) throw new Error('PROTECTION_ALREADY_EXISTS');
            transaction.set(ref, data);
        });
        return dateId;
    }, []);

    const updateProtection = useCallback(async ({ date, reason, notes = '', zone = '' }) => {
        if (!auth.currentUser) throw new Error('AUTH_REQUIRED');
        const dateId = toDateId(date);

        if (!VALID_REASONS.includes(reason)) {
            throw new Error('INVALID_REASON');
        }

        const trimmedNotes = typeof notes === 'string' ? notes.trim() : '';
        if (trimmedNotes.length > 500) {
            throw new Error('NOTES_TOO_LONG');
        }

        const ref = doc(
            db,
            COLLECTIONS.STREAK_PROTECTIONS,
            auth.currentUser.uid,
            'entries',
            dateId
        );

        const updates = {
            reason,
            updatedAt: serverTimestamp()
        };

        if (trimmedNotes.length > 0) {
            updates.notes = trimmedNotes;
        } else {
            // Delete notes field if emptied
            updates.notes = deleteField();
        }

        const trimmedZone = reason === 'injury' && typeof zone === 'string' ? zone.trim() : '';
        if (trimmedZone.length > 100) throw new Error('ZONE_TOO_LONG');
        updates.zone = trimmedZone.length > 0 ? trimmedZone : deleteField();

        await updateDoc(ref, updates);
        return dateId;
    }, []);

    const deleteProtection = useCallback(async (dateOrId) => {
        if (!auth.currentUser) throw new Error('AUTH_REQUIRED');
        const dateId = toDateId(dateOrId);
        const ref = doc(
            db,
            COLLECTIONS.STREAK_PROTECTIONS,
            auth.currentUser.uid,
            'entries',
            dateId
        );
        await deleteDoc(ref);
        return dateId;
    }, []);

    const getProtectionForDate = useCallback(
        (dateOrId) => {
            const dateId = toDateId(dateOrId);
            return protectionsMap.get(dateId) || null;
        },
        [protectionsMap]
    );

    return {
        protections,
        protectionsMap,
        loading,
        addProtection,
        updateProtection,
        deleteProtection,
        getProtectionForDate
    };
};
