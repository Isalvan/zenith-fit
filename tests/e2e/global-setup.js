import { spawn } from 'child_process';
import { writeFileSync } from 'fs';

async function waitForEmulator(url, timeoutMs = 40000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // emulator not ready yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Firebase Auth Emulator not ready at ${url} after ${timeoutMs}ms`);
}

export default async function globalSetup() {
  const emulator = spawn(
    'npx',
    ['firebase', 'emulators:start', '--only', 'auth', '--project', 'zenithfit-gym'],
    {
      cwd: process.cwd(),
      stdio: 'pipe',
      detached: false,
    }
  );

  // Persist PID so globalTeardown can kill the process
  writeFileSync('/tmp/zenithfit-emulator.pid', String(emulator.pid));

  await waitForEmulator('http://127.0.0.1:9099');
}
