import { describe, it, expect } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from '../worker.js';
import { formatWorkoutsToMarkdown } from '../formatter.js';

describe('Datos que llegan al cliente MCP', () => {
  it('los datos estructurados se envían como structuredContent', async () => {
    const service = {
      callTool: async () => ({
        content: [{ type: 'text', text: 'ok' }],
        structured: { workouts: [{ id: 'w1', updatedAt: '2026-10-15T10:00:00.000Z' }] }
      })
    };
    const server = createMcpServer(service, { userId: 'u1', scopes: ['read'] });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(clientTransport);

    const res = await client.callTool({ name: 'get_fitness_history', arguments: {} });
    expect(res.structuredContent.workouts[0].id).toBe('w1');
    expect(res.structured).toBeUndefined();
    await client.close();
  });

  it('el historial en texto incluye workoutId, updatedAt e índices para update_workout', () => {
    const md = formatWorkoutsToMarkdown([{
      id: 'w1', date: '2026-10-15T10:00:00.000Z', updatedAt: '2026-10-15T12:00:00.000Z',
      exercises: [{ name: 'CURL FEMORAL', sets: [{ weight: 40, reps: 10 }, { weight: 40, reps: 8 }] }]
    }]);
    expect(md).toContain('**workoutId:** `w1`');
    expect(md).toContain('**updatedAt:** 2026-10-15T12:00:00.000Z');
    expect(md).toContain('[exerciseIndex 0]');
    expect(md).toContain('Serie 2 [setIndex 1]');
  });
});
