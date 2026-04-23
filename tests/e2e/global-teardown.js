import { readFileSync, existsSync, unlinkSync } from 'fs';

export default async function globalTeardown() {
  const pidFile = '/tmp/zenithfit-emulator.pid';
  try {
    if (existsSync(pidFile)) {
      const pid = Number(readFileSync(pidFile, 'utf-8').trim());
      process.kill(pid, 'SIGTERM');
      unlinkSync(pidFile);
    }
  } catch {
    // process may have already exited
  }
}
