// Fails when first-party production code references loopback origins (issue #32).
// Third-party vendor chunks (e.g. the Firebase SDK's emulator helpers) are skipped.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const root = process.argv[2] || 'dist';
const pattern = /(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(?::\d+)?/i;
const textExt = /\.(html|js|mjs|css|json|webmanifest|svg|txt)$/i;
const hits = [];

const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (textExt.test(name) && !/^vendor-/.test(name)) {
      const m = readFileSync(full, 'utf8').match(pattern);
      if (m) hits.push(`${full}: ${m[0]}`);
    }
  }
};

walk(root);
if (hits.length) {
  console.error('Loopback origins found in production build:\n' + hits.join('\n'));
  process.exit(1);
}
console.log(`No loopback origins in ${root}/`);
