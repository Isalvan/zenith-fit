// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ExerciseLibrary from '../workout-logger/ExerciseLibrary';

afterEach(cleanup);

it('filtra por grupo muscular, combina búsqueda y permite volver a Todos', () => {
  const fullLibrary = {
    PECHO: [{ id: 'bench', name: 'PRESS BANCA', muscle: 'PECHO', type: 'BARRA' }],
    ESPALDA: [{ id: 'row', name: 'REMO', muscle: 'ESPALDA', type: 'BARRA' }]
  };
  const onAddExercise = vi.fn();
  const props = { isOpen: true, onClose: vi.fn(), searchQuery: '', setSearchQuery: vi.fn(), fullLibrary, onAddExercise, onCreateNew: vi.fn() };
  const { rerender } = render(<ExerciseLibrary {...props} />);
  const chest = screen.getByRole('button', { name: 'Pecho' });
  fireEvent.click(chest);
  expect(chest.getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByRole('button', { name: /Remo/i })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Press banca/i }));
  expect(onAddExercise).toHaveBeenCalledWith(fullLibrary.PECHO[0]);
  rerender(<ExerciseLibrary {...props} searchQuery="remo" fullLibrary={{ ESPALDA: fullLibrary.ESPALDA }} muscleGroups={['PECHO', 'ESPALDA']} />);
  expect(screen.getByText('No se encontraron resultados')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Todos' }));
  expect(screen.getByRole('button', { name: /Remo/i })).toBeTruthy();
  expect(screen.getByPlaceholderText('Buscar ejercicio...').className).toContain('text-base');
});
