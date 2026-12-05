import { useEffect, useState } from 'react';
import { isApiMode } from './source';
import { api } from './api/client';
import { getApiUser } from './api/session';

/**
 * Enlace a Aether Hub sin URL fija en el código:
 * 1. Con aether-backend y sesión, el frontend_url de la aplicación `aether-hub` del catálogo.
 * 2. Si no, la variable de build VITE_AETHER_HUB_URL.
 * Sin ninguna de las dos no se muestra el enlace.
 */
export const BUILD_HUB_URL = (import.meta.env.VITE_AETHER_HUB_URL ?? '').trim() || null;

let catalogPromise = null;

export function fetchCatalogHubUrl() {
  if (!catalogPromise) {
    catalogPromise = api.get('/applications')
      .then((res) => {
        const hub = (res?.data ?? []).find((app) => app.key === 'aether-hub');
        return typeof hub?.frontend_url === 'string' && hub.frontend_url ? hub.frontend_url : null;
      })
      .catch(() => {
        catalogPromise = null;
        return null;
      });
  }
  return catalogPromise;
}

export function useHubUrl() {
  const [url, setUrl] = useState(BUILD_HUB_URL);
  useEffect(() => {
    if (!isApiMode() || !getApiUser()) return undefined;
    let cancelled = false;
    fetchCatalogHubUrl().then((fromCatalog) => {
      if (!cancelled && fromCatalog) setUrl(fromCatalog);
    });
    return () => { cancelled = true; };
  }, []);
  return url;
}
