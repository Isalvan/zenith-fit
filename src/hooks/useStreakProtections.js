import { useState, useEffect, useMemo, useCallback } from 'react';
import { authSession } from '../data/session';
import { subscribeProtections, createProtection, updateProtectionDoc, deleteProtectionDoc } from '../data/repos/streakProtections';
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
    const [loading, setLoading] = useState(() => !!authSession.currentUser);

    useEffect(() => {
        if (!authSession.currentUser) return;
        return subscribeProtections(
            authSession.currentUser.uid,
            (list) => {
                setProtections(list);
                setLoading(false);
            },
            (err) => {
                console.error('useStreakProtections error:', err);
                setLoading(false);
            }
        );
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
        if (!authSession.currentUser) throw new Error('AUTH_REQUIRED');
        const dateId = toDateId(date);

        if (!VALID_REASONS.includes(reason)) {
            throw new Error('INVALID_REASON');
        }

        const trimmedNotes = typeof notes === 'string' ? notes.trim() : '';
        if (trimmedNotes.length > 500) {
            throw new Error('NOTES_TOO_LONG');
        }

        // La zona solo tiene sentido en una lesión.
        const trimmedZone = reason === 'injury' && typeof zone === 'string' ? zone.trim() : '';
        if (trimmedZone.length > 100) throw new Error('ZONE_TOO_LONG');

        await createProtection(
            authSession.currentUser.uid,
            { dateId, reason, notes: trimmedNotes, zone: trimmedZone },
            protectionsMap.has(dateId)
        );
        return dateId;
    }, [protectionsMap]);

    const updateProtection = useCallback(async ({ date, reason, notes = '', zone = '' }) => {
        if (!authSession.currentUser) throw new Error('AUTH_REQUIRED');
        const dateId = toDateId(date);

        if (!VALID_REASONS.includes(reason)) {
            throw new Error('INVALID_REASON');
        }

        const trimmedNotes = typeof notes === 'string' ? notes.trim() : '';
        if (trimmedNotes.length > 500) {
            throw new Error('NOTES_TOO_LONG');
        }

        const trimmedZone = reason === 'injury' && typeof zone === 'string' ? zone.trim() : '';
        if (trimmedZone.length > 100) throw new Error('ZONE_TOO_LONG');

        await updateProtectionDoc(authSession.currentUser.uid, { dateId, reason, notes: trimmedNotes, zone: trimmedZone });
        return dateId;
    }, []);

    const deleteProtection = useCallback(async (dateOrId) => {
        if (!authSession.currentUser) throw new Error('AUTH_REQUIRED');
        const dateId = toDateId(dateOrId);
        await deleteProtectionDoc(authSession.currentUser.uid, dateId);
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
