// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const calls = vi.hoisted(() => []);

vi.mock('../../firebase', () => ({ db: {}, auth: { currentUser: null } }));
vi.mock('../../data/source', () => ({ isApiMode: () => true }));
vi.mock('../../data/session', () => ({ authSession: { currentUser: { uid: 'u1', email: 'persona@example.com' } } }));
vi.mock('../../data/api/client', () => ({
  apiErrorMessage: (err, fallback) => err?.message || fallback,
  api: {
    post: vi.fn(async (path, body) => {
      calls.push({ path, body });
      if (path.endsWith('/preview')) return { data: { application: 'zenith', client_name: 'ChatGPT', scopes: ['zenith:read', 'zenith:write'], redirect_host: 'chatgpt.com' } };
      return { data: { redirect_to: 'https://chatgpt.com/cb?code=abc&state=s1' } };
    }),
  },
}));

import McpAuthorize from '../McpAuthorize';

describe('McpAuthorize con la API', () => {
  afterEach(() => { cleanup(); calls.length = 0; });

  test('describe la petición con la query de /oauth/authorize y aprueba con escritura', async () => {
    window.history.pushState({}, '', '/mcp-authorize?client_id=c1&state=s1&scope=zenith%3Aread+zenith%3Awrite');
    const onNavigate = vi.fn();
    render(<McpAuthorize onNavigate={onNavigate} />);
    await screen.findByText('ChatGPT');
    expect(screen.getByText('chatgpt.com')).toBeTruthy();
    expect(calls[0]).toEqual({ path: '/account/mcp-oauth/preview', body: { params: { client_id: 'c1', state: 's1', scope: 'zenith:read zenith:write' } } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByText('Permitir'));
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('https://chatgpt.com/cb?code=abc&state=s1'));
    expect(calls[1].body).toMatchObject({ approve: true, write: true, params: { client_id: 'c1' } });
  });
});
