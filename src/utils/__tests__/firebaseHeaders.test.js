import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import process from 'node:process';

describe('Firebase Hosting Headers configuration', () => {
  const firebaseJsonPath = path.resolve(process.cwd(), 'firebase.json');
  const rawConfig = fs.readFileSync(firebaseJsonPath, 'utf-8');
  const firebaseConfig = JSON.parse(rawConfig);

  it('should have headers configured under hosting', () => {
    expect(firebaseConfig.hosting).toBeDefined();
    expect(firebaseConfig.hosting.headers).toBeInstanceOf(Array);
    expect(firebaseConfig.hosting.headers.length).toBeGreaterThan(0);
  });

  it('should apply security headers to path **', () => {
    const globalHeaderConfig = firebaseConfig.hosting.headers.find(
      (h) => h.source === '**'
    );
    expect(globalHeaderConfig).toBeDefined();

    const headersMap = new Map(
      globalHeaderConfig.headers.map((h) => [h.key, h.value])
    );

    expect(headersMap.has('Content-Security-Policy')).toBe(true);
    expect(headersMap.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headersMap.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(headersMap.get('Permissions-Policy')).toBe('camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    expect(headersMap.get('X-Frame-Options')).toBe('DENY');
    expect(headersMap.get('Strict-Transport-Security')).toBe('max-age=31536000; includeSubDomains');
  });

  it('should contain robust CSP directives', () => {
    const globalHeaderConfig = firebaseConfig.hosting.headers.find(
      (h) => h.source === '**'
    );
    const cspValue = globalHeaderConfig.headers.find(
      (h) => h.key === 'Content-Security-Policy'
    )?.value;

    expect(cspValue).toBeDefined();
    expect(cspValue).toContain("frame-ancestors 'none'");
    expect(cspValue).toContain("object-src 'none'");
    expect(cspValue).toContain("base-uri 'self'");
    expect(cspValue).toContain("default-src 'self'");
    expect(cspValue).not.toContain("script-src *");
    expect(cspValue).not.toContain("default-src *");
  });

  it('allows the reCAPTCHA Enterprise origins App Check needs (#21)', () => {
    const cspValue = firebaseConfig.hosting.headers.find((h) => h.source === '**')
      .headers.find((h) => h.key === 'Content-Security-Policy').value;
    const directive = (name) => (cspValue.split(';').map(d => d.trim()).find(d => d.startsWith(`${name} `)) || '');
    expect(directive('script-src')).toContain('https://www.google.com');
    expect(directive('frame-src')).toContain('https://www.google.com');
    expect(directive('connect-src')).toContain('https://*.googleapis.com');
  });
});
