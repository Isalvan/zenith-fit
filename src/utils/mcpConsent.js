/** El emisor lo escribe el Worker (las reglas impiden que un cliente cree solicitudes). */
export function safeCompletionUrl(issuer, requestId) {
  let url;
  try {
    url = new URL(issuer);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  url.pathname = '/authorize/complete';
  url.search = new URLSearchParams({ request: requestId }).toString();
  url.hash = '';
  return url.toString();
}

