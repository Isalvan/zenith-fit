// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AppLock from '../AppLock';
import { cleanup } from '@testing-library/react';
import { enableLock } from '../../../utils/appLock';

describe('AppLock', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(cleanup);

  it('no pinta nada si el bloqueo está desactivado', () => {
    const { container } = render(<AppLock onForgotPin={() => {}} />);
    expect(container.innerHTML).toBe('');
  });

  it('con el bloqueo activo tapa el contenido y el PIN correcto desbloquea', async () => {
    await enableLock({ pin: '1234' });
    render(<AppLock onForgotPin={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'App bloqueada' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '9999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Desbloquear' }));
    expect((await screen.findByRole('alert')).textContent).toContain('PIN incorrecto');
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Desbloquear' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
