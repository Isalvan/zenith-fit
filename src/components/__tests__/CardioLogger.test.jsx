// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ save: vi.fn(async () => 'saved'), update: vi.fn(), settle: vi.fn(async () => 'synced') }));
vi.mock('../../firebase', () => ({ db: {}, auth: { currentUser: { uid: 'u1' } } }));
vi.mock('firebase/firestore', () => ({ serverTimestamp: vi.fn(), doc: vi.fn(), updateDoc: mocks.update }));
vi.mock('../../utils/workoutPersistence', () => ({
  newWorkoutId: () => 'w1', saveNewWorkout: mocks.save, settleOrQueue: mocks.settle
}));
vi.mock('../ui/Toast', () => ({ useToast: () => vi.fn() }));
import CardioLogger from '../CardioLogger';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const fill = (placeholder, value) => fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: /Guardar sesión/ }));

describe('CardioLogger: validación', () => {
  it('rechaza valores fuera de rango y muestra el error junto al campo', () => {
    render(<CardioLogger onBack={vi.fn()} />);
    fill('ej. 30', '2000');
    fill('ej. 135', '10');
    save();
    expect(screen.getByText(/La duración debe estar entre 1 y 1440/)).toBeTruthy();
    expect(screen.getByText(/La frecuencia cardíaca debe estar entre 30 y 250/)).toBeTruthy();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('rechaza negativos y no guarda', () => {
    render(<CardioLogger onBack={vi.fn()} />);
    fill('ej. 30', '30');
    fill('ej. 5.5', '-5');
    save();
    expect(screen.getByText(/La distancia debe estar entre 0 y 500/)).toBeTruthy();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('guarda con valores válidos', () => {
    render(<CardioLogger onBack={vi.fn()} />);
    fill('ej. 30', '45');
    fill('ej. 6000', '200000');
    save();
    expect(mocks.save).toHaveBeenCalledTimes(1);
  });
});

describe('CardioLogger: editar desde el historial', () => {
  const session = { id: 'c1', sessionType: 'cardio', notes: 'ligero', cardioStats: { type: 'Remo', duration: 25, distance: 5, calories: null } };

  it('carga los datos de la sesión y actualiza el mismo documento', async () => {
    const onBack = vi.fn();
    render(<CardioLogger onBack={onBack} editData={session} />);
    expect(screen.getByPlaceholderText('ej. 30').value).toBe('25');
    expect(screen.getByPlaceholderText('ej. 5.5').value).toBe('5');
    fill('ej. 30', '40');
    fireEvent.click(screen.getByRole('button', { name: /Actualizar/ }));
    await vi.waitFor(() => expect(onBack).toHaveBeenCalled());
    expect(mocks.update).toHaveBeenCalledWith(undefined, expect.objectContaining({
      sessionType: 'cardio', cardioStats: expect.objectContaining({ type: 'Remo', duration: 40, distance: 5 })
    }));
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
