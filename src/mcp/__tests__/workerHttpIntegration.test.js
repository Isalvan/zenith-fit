import { describe, it, expect } from 'vitest';
import worker from '../worker.js';

describe('Cloudflare Worker MCP HTTP Transport Integration', () => {
  it('1. GET /health returns 200 OK and health json', async () => {
    const req = new Request('https://zenith-mcp.workers.dev/health');
    const res = await worker.fetch(req, {}, {});
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('healthy');
    expect(body.server).toBe('zenith-mcp');
  });

  it('2. OPTIONS /mcp returns CORS preflight 204', async () => {
    const req = new Request('https://zenith-mcp.workers.dev/mcp', {
      method: 'OPTIONS',
      headers: {
        'Origin': 'https://chatgpt.com',
        'Access-Control-Request-Method': 'POST'
      }
    });
    const res = await worker.fetch(req, {}, {});
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('3. POST /mcp initialize handshake succeeds', async () => {
    const initPayload = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'ChatGPT-Client', version: '1.0.0' }
      }
    };

    const req = new Request('https://zenith-mcp.workers.dev/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream'
      },
      body: JSON.stringify(initPayload)
    });

    const res = await worker.fetch(req, {}, {});
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.result.serverInfo.name).toBe('zenith-mcp');
    expect(data.result.serverInfo.version).toBe('2.0.0');
    expect(data.result.capabilities.tools).toBeDefined();
  });

  it('4. POST /mcp tools/list without token is rejected with 401', async () => {
    const listPayload = {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {}
    };

    const req = new Request('https://zenith-mcp.workers.dev/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream'
      },
      body: JSON.stringify(listPayload)
    });

    const res = await worker.fetch(req, {}, {});
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe(-32001);
  });
});

