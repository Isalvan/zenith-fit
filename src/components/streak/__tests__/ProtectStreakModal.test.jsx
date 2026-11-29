// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProtectStreakModal from '../ProtectStreakModal';
import { ToastProvider } from '../../ui/Toast';

afterEach(cleanup);

describe('Protección por lesión', () => {
  it('muestra la zona solo para lesión y la envía recortada', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ToastProvider><ProtectStreakModal isOpen onClose={vi.fn()} onSave={onSave} /></ToastProvider>);
    expect(screen.queryByLabelText('Zona de la lesión (opcional)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Lesión' }));
    fireEvent.change(screen.getByLabelText('Zona de la lesión (opcional)'), { target: { value: ' hombro derecho ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Protección' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ reason: 'injury', zone: 'hombro derecho' })));
  });

  it('recupera la zona existente y la omite al elegir otro motivo', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const date = '2026-10-25';
    render(<ToastProvider><ProtectStreakModal isOpen initialDate={date} onClose={vi.fn()} onSave={onSave}
      existingProtectionsMap={new Map([[date, { date, reason: 'injury', zone: 'rodilla' }]])} /></ToastProvider>);
    expect(screen.getByLabelText('Zona de la lesión (opcional)').value).toBe('rodilla');
    fireEvent.click(screen.getByRole('button', { name: 'Enfermedad' }));
    expect(screen.queryByLabelText('Zona de la lesión (opcional)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar Protección' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ reason: 'sick', isEditing: true });
    expect(onSave.mock.calls[0][0].zone).toBeUndefined();
  });
});
