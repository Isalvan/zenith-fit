import { describe, it, expect } from 'vitest';
import { formatWorkoutsToMarkdown, toValidDate } from '../formatter.js';

describe('MCP formatter robustness', () => {
  it('no se rompe con fechas inválidas o en formato Timestamp', () => {
    const md = formatWorkoutsToMarkdown([
      { createdAt: 'not-a-date', exercises: [] },
      { createdAt: { toDate: () => new Date('2026-08-01T10:00:00Z') }, exercises: [] },
      { createdAt: '2026-08-03T10:00:00Z', exercises: [] }
    ]);
    expect(md).toContain('Fecha desconocida');
    expect(md).toContain('2026-08-01');
    expect(md).toContain('2026-08-03');
    expect(toValidDate('nope')).toBeNull();
    expect(toValidDate(null)).toBeNull();
  });
});
