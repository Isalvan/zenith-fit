// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ toast: vi.fn(), setDoc: vi.fn() }));
vi.mock('../../firebase', () => ({ db: {}, auth: { currentUser: { uid: 'u1' } } }));
vi.mock('firebase/firestore', async importOriginal => ({
  ...await importOriginal(),
  doc: vi.fn(), collection: vi.fn(), query: vi.fn(), where: vi.fn(),
  setDoc: mocks.setDoc, addDoc: vi.fn(), deleteDoc: vi.fn(), updateDoc: vi.fn(), getDocs: vi.fn(),
  onSnapshot: vi.fn((ref, callback) => { callback({ exists: () => false, docs: [] }); return vi.fn(); })
}));
vi.mock('../ui/Toast', () => ({ useToast: () => mocks.toast }));
vi.mock('../ui/ConfirmDialog', () => ({ useConfirm: () => vi.fn(async () => true) }));
import RoutinesView from '../RoutinesView';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('plan semanal: guardado', () => {
  it('si falla el guardado no muestra éxito y revierte el estado local', async () => {
    mocks.setDoc.mockRejectedValue(new Error('denegado'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<RoutinesView onStartRoutine={vi.fn()} onEditRoutine={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /2 Semanas/ }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Error al guardar planificación', 'error'));
    expect(mocks.toast).not.toHaveBeenCalledWith(expect.stringContaining('Plan cambiado'), 'success');
    // El plan vuelve a 1 semana: no aparece la pestaña de la semana 2.
    expect(screen.queryByText('Semana 2')).toBeNull();
  });

  it('si el guardado va bien muestra el aviso de éxito', async () => {
    mocks.setDoc.mockResolvedValue(undefined);
    render(<RoutinesView onStartRoutine={vi.fn()} onEditRoutine={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /2 Semanas/ }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Plan cambiado a 2 semana(s)', 'success'));
  });
});
