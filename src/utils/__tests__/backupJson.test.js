import { describe, expect, it } from 'vitest';
import { BACKUP_COLLECTIONS, buildBackup, parseBackup, selectNewBackupDocuments } from '../backupJson';

describe('copia JSON', () => {
  it('exporta e restaura los documentos conservando ids y fechas', () => {
    const source = Object.fromEntries(BACKUP_COLLECTIONS.map(name => [name, []]));
    source.workouts = [{ id: 'w1', userId: 'u1', title: 'Día', createdAt: new Date('2025-01-01T10:00:00Z'), ignored: true }];
    const restored = parseBackup(JSON.stringify(buildBackup(source)), 'u2');
    expect(restored.workouts).toEqual([{ id: 'w1', userId: 'u2', title: 'Día', createdAt: new Date('2025-01-01T10:00:00Z') }]);
  });

  it('rechaza JSON inválido, versión incorrecta e ids repetidos', () => {
    expect(() => parseBackup('{', 'u1')).toThrow('JSON válido');
    expect(() => parseBackup({ format: 'zenithfit-backup', version: 99, collections: {} }, 'u1')).toThrow('versión');
    expect(() => parseBackup({ format: 'zenithfit-backup', version: 1, collections: { workouts: [{ id: 'x' }, { id: 'x' }] } }, 'u1')).toThrow('inválido');
  });

  it('fuerza siempre el userId actual', () => {
    const backup = buildBackup({ routines: [{ id: 'r1', userId: 'otro', name: 'Rutina' }] });
    expect(parseBackup(backup, 'actual').routines[0].userId).toBe('actual');
  });

  it('no propone importar por segunda vez documentos ya existentes', () => {
    const restored = parseBackup(buildBackup({ routines: [{ id: 'r1', userId: 'u1' }] }), 'u1');
    expect(selectNewBackupDocuments(restored, {}).routines).toHaveLength(1);
    expect(selectNewBackupDocuments(restored, { routines: new Set(['r1']) }).routines).toHaveLength(0);
  });
});
