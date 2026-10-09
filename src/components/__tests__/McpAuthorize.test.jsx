// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const store = vi.hoisted(() => ({ docs: {}, updates: [] }));

vi.mock('../../firebase', () => ({ db: {}, auth: { currentUser: { uid: 'uid-alice', email: 'isalvan12345@gmail.com' } } }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, collection, id) => ({ path: `${collection}/${id}` }),
  getDoc: async (ref) => ({ exists: () => ref.path in store.docs, data: () => store.docs[ref.path] }),
  updateDoc: async (ref, data) => { store.updates.push({ path: ref.path, data }); },
  serverTimestamp: () => 'SERVER_TS'
}));

import McpAuthorize from '../McpAuthorize';
import { safeCompletionUrl } from '../../utils/mcpConsent';

const REQ = 'zfr_' + 'a'.repeat(32);
const baseRequest = {
  issuer: 'https://zenith-mcp.example.workers.dev',
  clientName: 'ChatGPT',
  redirectUri: 'https://chatgpt.com/connector_platform_oauth_redirect',
  scopes: ['read', 'write'],
  decision: null
};

const open = (requestId = REQ) => {
  window.history.pushState({}, '', `/mcp-authorize?request=${requestId}`);
  const onNavigate = vi.fn();
  render(<McpAuthorize onNavigate={onNavigate} />);
  return onNavigate;
};

describe('McpAuthorize (consentimiento OAuth)', () => {
  beforeEach(() => {
    store.docs = { [`mcp_oauth_requests/${REQ}`]: { ...baseRequest } };
    store.updates = [];
  });
  afterEach(() => cleanup());

  test('1. Muestra quién pide acceso y a dónde volverás', async () => {
    open();
    expect(await screen.findByText('ChatGPT')).toBeTruthy();
    expect(screen.getByText('chatgpt.com')).toBeTruthy();
    expect(screen.getByText(/Crear y modificar rutinas/)).toBeTruthy();
  });

  test('2. Permitir sin marcar escritura concede solo lectura y vuelve al Worker', async () => {
    const navigate = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Permitir' }));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(store.updates[0]).toEqual({
      path: `mcp_oauth_requests/${REQ}`,
      data: { decision: 'approve', approvedBy: 'uid-alice', grantedScopes: ['read'], approvedAt: 'SERVER_TS' }
    });
    expect(navigate).toHaveBeenCalledWith(`https://zenith-mcp.example.workers.dev/authorize/complete?request=${REQ}`);
  });

  test('3. La escritura hay que marcarla explícitamente', async () => {
    const navigate = open();
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Permitir' }));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(store.updates[0].data.grantedScopes).toEqual(['read', 'write']);
  });

  test('4. Cancelar registra la denegación sin identidad aprobada', async () => {
    const navigate = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(store.updates[0].data).toEqual({ decision: 'deny', approvedBy: null, grantedScopes: [], approvedAt: 'SERVER_TS' });
  });

  test('5. Si no se pidió escritura, no se ofrece', async () => {
    store.docs[`mcp_oauth_requests/${REQ}`].scopes = ['read'];
    open();
    await screen.findByText('ChatGPT');
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  test('6. Enlaces inválidos, solicitudes inexistentes o ya respondidas no muestran botones', async () => {
    open('nope');
    expect((await screen.findByRole('alert')).textContent).toMatch(/no es válido/);
    cleanup();
    open('zfr_' + 'b'.repeat(32));
    expect((await screen.findByRole('alert')).textContent).toMatch(/no existe o ha caducado/);
    cleanup();
    store.docs[`mcp_oauth_requests/${REQ}`].decision = 'approve';
    open();
    expect((await screen.findByRole('alert')).textContent).toMatch(/ya se ha respondido/);
    expect(screen.queryByRole('button', { name: 'Permitir' })).toBeNull();
  });

  test('7. Nunca redirige a un emisor no seguro', async () => {
    store.docs[`mcp_oauth_requests/${REQ}`].issuer = 'http://evil.example.com';
    open();
    expect((await screen.findByRole('alert')).textContent).toMatch(/no es válida/);
    expect(safeCompletionUrl('javascript:alert(1)', REQ)).toBeNull();
    expect(safeCompletionUrl('https://x.workers.dev/some/path?a=1#h', REQ)).toBe(`https://x.workers.dev/authorize/complete?request=${REQ}`);
    expect(safeCompletionUrl('http://localhost:8787', REQ)).toBeNull();
  });
});
