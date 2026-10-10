import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolveAppCheckConfig } from '../appCheckConfig';

describe('App Check configuration (#21)', () => {
  it('se desactiva sin site key (la app funciona igual que antes)', () => {
    expect(resolveAppCheckConfig({}).enabled).toBe(false);
  });

  it('se activa con la site key del entorno de build', () => {
    const cfg = resolveAppCheckConfig({ VITE_RECAPTCHA_ENTERPRISE_SITE_KEY: ' 6LcPUBLICKEY ', PROD: true });
    expect(cfg).toEqual({ enabled: true, siteKey: '6LcPUBLICKEY', debugToken: null });
  });

  it('el debug token solo se usa en desarrollo, nunca en producción', () => {
    const env = { VITE_RECAPTCHA_ENTERPRISE_SITE_KEY: 'k', VITE_APPCHECK_DEBUG_TOKEN: 'dbg-123' };
    expect(resolveAppCheckConfig({ ...env, DEV: true, PROD: false }).debugToken).toBe('dbg-123');
    expect(resolveAppCheckConfig({ ...env, DEV: false, PROD: true }).debugToken).toBeNull();
    expect(resolveAppCheckConfig({ ...env }).debugToken).toBeNull();
  });

  it('App Check se inicializa antes que Auth y Firestore', () => {
    const src = readFileSync(new URL('../../firebase.js', import.meta.url), 'utf8');
    const appCheck = src.indexOf('initializeAppCheck(app');
    expect(appCheck).toBeGreaterThan(0);
    expect(appCheck).toBeLessThan(src.indexOf('getAuth(app)'));
    expect(appCheck).toBeLessThan(src.indexOf('initializeFirestore(app'));
  });

  it('ningún debug token está versionado', () => {
    const src = readFileSync(new URL('../appCheckConfig.js', import.meta.url), 'utf8');
    expect(src).not.toMatch(/FIREBASE_APPCHECK_DEBUG_TOKEN\s*=\s*['"][^'"]+['"]/);
    const gitignore = readFileSync(new URL('../../../.gitignore', import.meta.url), 'utf8');
    expect(gitignore).toMatch(/^\.env\.\*$/m);
  });
});
