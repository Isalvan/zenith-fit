// Vite embeds this list at build time. Firestore enforces access independently.
const emails = (import.meta.env.VITE_ALLOWED_EMAILS ?? '')
  .split(',')
  .map(email => email.trim().toLowerCase())
  .filter(Boolean);

export const ALLOWED_EMAILS = [...new Set(emails)];
