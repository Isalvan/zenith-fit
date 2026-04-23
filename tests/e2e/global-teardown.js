import { readFileSync, existsSync, unlinkSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { execSync } from 'child_process';

export default async function globalTeardown() {
  const pidFile = join(tmpdir(), 'zenithfit-emulator.pid');
  try {
    if (existsSync(pidFile)) {
      const pid = Number(readFileSync(pidFile, 'utf-8').trim());
      if (process.platform === 'win32') {
        try { execSync(`taskkill /pid ${pid} /T /F`); } catch (e) {}
      } else {
        process.kill(pid, 'SIGTERM');
      }
      unlinkSync(pidFile);
    }
  } catch {
    // process may have already exited
  }
}
