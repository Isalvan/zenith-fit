// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import ReportBuilder from '../settings/ReportBuilder';
import { ToastProvider } from '../ui/Toast';

const today = new Date();
const daysAgo = (n) => new Date(today.getTime() - n * 86400000);
const iso = (d) => d.toISOString().slice(0, 10);

const workouts = [1, 2, 3, 4].map(i => ({
  id: `w${i}`,
  createdAt: daysAgo(i),
  notes: i === 1 ? 'Buena sesión' : '',
  exercises: [{ name: 'PRESS BANCA', muscle: 'PECHO', type: 'BARRA', sets: [{ weight: '60', reps: '8', rpe: '8', setType: 'R' }] }]
}));
const weightEntries = [{ id: 'a', date: iso(daysAgo(2)), weight: '80', note: '' }, { id: 'b', date: iso(daysAgo(60)), weight: '82', note: '' }];

const setup = () => render(
  <ToastProvider>
    <ReportBuilder
      workouts={workouts}
      weightEntries={weightEntries}
      customExercises={[]}
      athleteConfig={{ weeklyTarget: 4 }}
      muscles={['PECHO', 'ESPALDA']}
      exercises={['PRESS BANCA']}
    />
  </ToastProvider>
);

describe('ReportBuilder UI', () => {
  beforeEach(() => { window.localStorage.clear(); });
  afterEach(() => cleanup());

  test('1. Muestra el preset inicial con vista previa y conteos', () => {
    setup();
    expect(screen.getByLabelText('Preset').value).toBe('builtin:chatgpt-weekly');
    expect(screen.getByText('Registros de peso')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Exportar' }).disabled).toBe(false);
    expect(document.querySelector('pre').textContent).toContain('# ZenithFit');
  });

  test('2. "Solo peso" genera un reporte solo de peso sin entrenamientos', () => {
    setup();
    fireEvent.change(screen.getByLabelText('Preset'), { target: { value: 'builtin:only-weight' } });
    const pre = document.querySelector('pre').textContent;
    expect(pre).toContain('## Peso Corporal');
    expect(pre).not.toContain('Entrenamientos');
    expect(screen.getByLabelText('Incluir Entrenamientos').checked).toBe(false);
  });

  test('3. Sin secciones activas se señala el error y se bloquea exportar', () => {
    setup();
    fireEvent.change(screen.getByLabelText('Preset'), { target: { value: 'builtin:only-weight' } });
    fireEvent.click(screen.getByLabelText('Incluir Peso'));
    expect(screen.getByRole('alert').textContent).toMatch(/al menos una sección/);
    expect(screen.getByRole('button', { name: 'Exportar' }).disabled).toBe(true);
  });

  test('4. El input de "Últimos N" se puede vaciar y bloquea exportar mientras está vacío', () => {
    setup();
    fireEvent.change(screen.getByLabelText('Preset'), { target: { value: 'builtin:last-workouts' } });
    fireEvent.click(screen.getByText('Entrenamientos', { selector: 'span' }));
    const input = screen.getByLabelText('Últimos N');
    expect(input.value).toBe('5');
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    expect(screen.getByRole('alert').textContent).toMatch(/entero entre 1 y/);
    expect(screen.getByRole('button', { name: 'Exportar' }).disabled).toBe(true);
    fireEvent.change(input, { target: { value: '2' } });
    expect(screen.getByRole('button', { name: 'Exportar' }).disabled).toBe(false);
    expect(screen.getByText('Entrenamientos', { selector: 'dt' }).nextSibling.textContent).toBe('2');
  });

  test('5. Rangos distintos para peso y entrenamientos en el mismo reporte', () => {
    setup();
    fireEvent.change(screen.getByLabelText('Preset'), { target: { value: 'builtin:chatgpt-weekly' } });
    // Peso: 30 días (1 registro), entrenamientos: esta semana
    const weightDd = screen.getByText('Registros de peso').nextSibling;
    expect(weightDd.textContent).toBe('1');
    expect(screen.getByText(/Esta semana/)).toBeTruthy();
    expect(screen.getAllByText(/30 días/).length).toBeGreaterThanOrEqual(1);
  });

  test('6. Guardar, cargar, duplicar y eliminar un preset', async () => {
    setup();
    fireEvent.change(screen.getByLabelText('Nombre del preset'), { target: { value: 'Mi reporte' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    const select = screen.getByLabelText('Preset');
    expect(within(select).getByText('Mi reporte')).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem('zenith_report_presets_v1')).presets).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /Duplicar/ }));
    expect(within(select).getByText('Mi reporte (copia)')).toBeTruthy();

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: /Eliminar/ }));
    await waitFor(() => {
      expect(within(select).queryByText('Mi reporte (copia)')).toBeNull();
    });
    expect(within(select).getByText('Mi reporte')).toBeTruthy();
  });

  test('7. Cambiar a JSON y modo IA actualiza la vista previa sin exportar', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'JSON' }));
    expect(document.querySelector('pre').textContent).toContain('"schemaVersion": "zenith.report.v1"');
    expect(document.querySelector('pre').textContent).not.toContain('id_sesion');
  });

  test('8. Los controles principales tienen altura táctil mínima (48px)', () => {
    setup();
    expect(screen.getByLabelText('Preset').className).toContain('h-12');
    expect(screen.getByLabelText('Nombre del preset').className).toContain('h-12');
  });
});
