// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ setDoc: vi.fn(async () => {}), snapshot: [] }));
vi.mock('../../firebase', () => ({ db: {}, auth: { currentUser: { uid: 'u1' } } }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), query: vi.fn(), orderBy: vi.fn(), doc: vi.fn(() => 'ref'),
  deleteDoc: vi.fn(), serverTimestamp: () => 'SERVER_TIME', setDoc: mocks.setDoc,
  onSnapshot: vi.fn((q, onNext) => { onNext({ docs: mocks.snapshot }); return vi.fn(); })
}));
import { useWeightLog } from '../useWeightLog';

const entry = (id) => ({ id, data: () => ({ date: id, weight: 80 }) });

describe('useWeightLog.upsertEntry', () => {
  it('al crear fija createdAt y updatedAt', async () => {
    mocks.snapshot = [];
    const { result } = renderHook(() => useWeightLog());
    await act(() => result.current.upsertEntry({ date: '2026-10-01', weight: 80 }));
    expect(mocks.setDoc.mock.calls[0][1]).toMatchObject({ createdAt: 'SERVER_TIME', updatedAt: 'SERVER_TIME' });
  });

  it('al editar no reescribe createdAt y actualiza updatedAt', async () => {
    mocks.snapshot = [entry('2026-10-01')];
    mocks.setDoc.mockClear();
    const { result } = renderHook(() => useWeightLog());
    await act(() => result.current.upsertEntry({ date: '2026-10-01', weight: 79.5 }));
    const data = mocks.setDoc.mock.calls[0][1];
    expect(data).not.toHaveProperty('createdAt');
    expect(data.updatedAt).toBe('SERVER_TIME');
  });
});
