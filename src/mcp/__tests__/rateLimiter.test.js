import { describe, it, expect } from 'vitest';
import { createRateLimiter } from '../rateLimiter.js';
import worker, { RATE_LIMITS } from '../worker.js';

describe('MCP rate limiting (#21)', () => {
  it('permite hasta el límite, bloquea después y se reinicia con la ventana', () => {
    let t = 0;
    const rl = createRateLimiter({ limit: 3, windowMs: 1000, now: () => t });
    expect([1, 2, 3].map(() => rl.check('a').allowed)).toEqual([true, true, true]);
    const blocked = rl.check('a');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(1);
    expect(rl.check('b').allowed).toBe(true); // claves independientes
    t = 1000;
    expect(rl.check('a').allowed).toBe(true);
  });

  it('no crece sin límite en memoria', () => {
    let t = 0;
    const rl = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 50, now: () => t });
    for (let i = 0; i < 500; i++) rl.check(`k${i}`);
    expect(rl.size()).toBeLessThanOrEqual(50);
  });

  it('el Worker devuelve 429 con Retry-After a una IP que excede el límite, sin afectar a otras', async () => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const send = (ip) => worker.fetch(new Request('https://zenith-mcp.workers.dev/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'CF-Connecting-IP': ip },
      body
    }), {}, {});

    let last;
    for (let i = 0; i <= RATE_LIMITS.perIpPerMinute; i++) last = await send('203.0.113.7');
    expect(last.status).toBe(429);
    expect(Number(last.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await last.json()).error.code).toBe(-32029);

    const other = await send('198.51.100.9');
    expect(other.status).not.toBe(429); // otra IP no está limitada (401: sin credenciales)
  });
});
