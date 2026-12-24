// Before deploying to Hosting: adds aether-backend (VITE_API_BASE_URL, VITE_REVERB_*, AETHER_CSP_CONNECT_SRC)
// to the connect-src of the CSP header in firebase.json. Without those variables nothing changes.
import { readFileSync, writeFileSync } from 'node:fs';
import { backendConnectSources, firebaseJsonWithBackend } from './backend-csp.mjs';

const sources = backendConnectSources(process.env);
if (sources.length) {
  writeFileSync('firebase.json', firebaseJsonWithBackend(readFileSync('firebase.json', 'utf8'), sources));
  console.log(`CSP: connect-src + ${sources.join(' ')}`);
} else {
  console.log('CSP sin cambios (sin URL del backend).');
}
