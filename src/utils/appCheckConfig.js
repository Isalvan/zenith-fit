/**
 * Firebase App Check configuration (#21).
 *
 * The reCAPTCHA Enterprise *site key* is public (it ships in the bundle), so it can live
 * here or come from VITE_RECAPTCHA_ENTERPRISE_SITE_KEY at build time. While it is empty,
 * App Check stays off and the app behaves exactly as before.
 *
 * Debug tokens are secrets for local development only: they are read from
 * VITE_APPCHECK_DEBUG_TOKEN (e.g. in a git-ignored .env.local) and are ignored in
 * production builds.
 */
export const RECAPTCHA_ENTERPRISE_SITE_KEY = '';

export function resolveAppCheckConfig(env = {}) {
  const siteKey = String(env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY || RECAPTCHA_ENTERPRISE_SITE_KEY || '').trim();
  const isDev = env.DEV === true && env.PROD !== true;
  const rawDebug = isDev ? String(env.VITE_APPCHECK_DEBUG_TOKEN || '').trim() : '';
  return {
    enabled: siteKey.length > 0,
    siteKey,
    debugToken: rawDebug || null
  };
}
