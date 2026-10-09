#!/usr/bin/env node
'use strict';

/**
 * ZenithFit MCP — adaptador stdio.
 *
 * Para clientes MCP locales (Claude Desktop, etc.). No accede a Firebase ni necesita
 * cuentas de servicio: reenvía cada mensaje al Worker de ZenithFit con tu token personal.
 *
 *   ZENITH_MCP_URL    https://zenith-mcp.<tu-subdominio>.workers.dev/mcp
 *   ZENITH_MCP_TOKEN  zf_sk_... (Ajustes > Zenith AI Sync; solo lectura por defecto)
 */

const readline = require('node:readline');
const { createProxy } = require('./proxy.cjs');

function fail(message) {
  process.stderr.write(`[zenith-mcp] ${message}\n`);
  process.exit(1);
}

let forward;
try {
  forward = createProxy({ url: process.env.ZENITH_MCP_URL || '', token: process.env.ZENITH_MCP_TOKEN || '' });
} catch (err) {
  fail(err.message);
}

const write = (payload) => {
  if (payload) process.stdout.write(`${JSON.stringify(payload)}\n`);
};

// Las respuestas se envían en el mismo orden en que llegan las peticiones.
let queue = Promise.resolve();
const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let message;
  try {
    message = JSON.parse(trimmed);
  } catch {
    write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  queue = queue.then(() => forward(message)).then(write, (err) => {
    process.stderr.write(`[zenith-mcp] ${err?.message || 'Error inesperado'}\n`);
  });
});

rl.on('close', () => {
  queue.finally(() => process.exit(0));
});
