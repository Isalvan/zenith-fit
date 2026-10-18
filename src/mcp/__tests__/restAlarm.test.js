import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../pushReminders.js', () => ({ sendToDevices: vi.fn() }));
vi.mock('../resolveDb.js', () => ({ resolveDb: vi.fn(() => ({ db: 'db' })) }));
import { RestAlarm } from '../restAlarm.js';
import { sendToDevices } from '../pushReminders.js';

const data = { uid: 'u1', fireAt: 1800000120000, exerciseName: 'Press', targetSeconds: 120 };
function setup() {
  const values = new Map();
  const storage = {
    put: vi.fn(async (key, value) => values.set(key, value)),
    get: vi.fn(async key => values.get(key)), delete: vi.fn(async key => values.delete(key)),
    setAlarm: vi.fn(), deleteAlarm: vi.fn()
  };
  const env = {};
  const alarm = new RestAlarm({ storage, blockConcurrencyWhile: fn => fn() }, env);
  return { alarm, storage, values, env };
}
beforeEach(() => { vi.clearAllMocks(); sendToDevices.mockResolvedValue({ sent: 1, failed: 0, removed: 0 }); });
describe('RestAlarm', () => {
  it('schedule sustituye el descanso y la alarma anteriores', async () => {
    const { alarm, storage, values } = setup();
    await alarm.schedule(data);
    await alarm.schedule({ ...data, fireAt: data.fireAt + 15000 });
    expect(values.get('rest').fireAt).toBe(data.fireAt + 15000);
    expect(storage.setAlarm).toHaveBeenLastCalledWith(data.fireAt + 15000);
  });
  it('cancel elimina la alarma y sus datos', async () => {
    const { alarm, storage, values } = setup();
    await alarm.schedule(data);
    await alarm.cancel();
    expect(storage.deleteAlarm).toHaveBeenCalledTimes(1);
    expect(values.size).toBe(0);
    await alarm.alarm();
    expect(sendToDevices).not.toHaveBeenCalled();
  });
  it('envía el payload y limpia el estado; una segunda invocación no envía', async () => {
    const { alarm, values, env } = setup();
    await alarm.schedule(data);
    await alarm.alarm();
    expect(sendToDevices).toHaveBeenCalledWith('db', 'u1', {
      title: 'Descanso terminado', body: 'Press · 2:00 — a por la siguiente serie', url: '/', tag: 'zenith-rest'
    }, env);
    expect(values.size).toBe(0);
    await alarm.alarm();
    expect(sendToDevices).toHaveBeenCalledTimes(1);
  });
  it('no envía sin datos', async () => {
    await setup().alarm.alarm();
    expect(sendToDevices).not.toHaveBeenCalled();
  });
  it('usa el texto genérico sin ejercicio y no filtra secretos en logs', async () => {
    const { alarm } = setup();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await alarm.schedule({ ...data, exerciseName: '', uid: 'SECRET_UID' });
    await alarm.alarm();
    expect(sendToDevices).toHaveBeenCalledWith('db', 'SECRET_UID', expect.objectContaining({ body: 'A por la siguiente serie' }), {});
    expect(JSON.stringify(log.mock.calls)).not.toContain('SECRET');
    log.mockRestore();
  });
  it('conserva datos si falla la consulta para permitir el reintento de Cloudflare', async () => {
    const { alarm, values } = setup();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    sendToDevices.mockRejectedValueOnce(new Error('SECRET_ENDPOINT'));
    await alarm.schedule(data);
    await expect(alarm.alarm()).rejects.toThrow();
    expect(values.get('rest')).toEqual(data);
    expect(JSON.stringify(log.mock.calls)).not.toContain('SECRET');
    log.mockRestore();
  });
});
