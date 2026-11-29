import { describe, expect, it } from 'vitest';
import { resolveDataSource } from '../source';

describe('resolveDataSource', () => {
  it('usa Firestore por defecto', () => {
    expect(resolveDataSource({})).toBe('firestore');
  });
  it('la URL manda sobre lo guardado y sobre el build', () => {
    expect(resolveDataSource({ search: '?source=api', stored: 'firestore', env: { VITE_DATA_SOURCE: 'firestore' } })).toBe('api');
  });
  it('lo guardado manda sobre el build', () => {
    expect(resolveDataSource({ stored: 'api', env: { VITE_DATA_SOURCE: 'firestore' } })).toBe('api');
  });
  it('ignora valores desconocidos', () => {
    expect(resolveDataSource({ search: '?source=mongo', stored: 'x', env: { VITE_DATA_SOURCE: 'api' } })).toBe('api');
  });
});
