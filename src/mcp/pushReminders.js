import { sendWebPush } from './webPush.js';

export const REMINDER_PAYLOAD = {
  title: 'Hora de entrenar', body: 'Tu sesión programada empieza ahora.', url: '/', tag: 'zenith-reminder'
};
export const TEST_PAYLOAD = {
  title: 'Prueba de Zenith', body: 'Las notificaciones funcionan.', url: '/', tag: 'zenith-test'
};

export function localReminderDate(settings, now) {
  if (!settings.notificationEnabled || !/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.notificationTime || '')) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: settings.timeZone || 'Europe/Madrid', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  }).formatToParts(new Date(now)).map(p => [p.type, p.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  const days = settings.notificationDays ?? [0, 1, 2, 3, 4, 5, 6];
  const [hours, minutes] = settings.notificationTime.split(':').map(Number);
  const elapsed = Number(parts.hour) * 60 + Number(parts.minute) - (hours * 60 + minutes);
  return days.includes(day) && elapsed >= 0 && elapsed < 10 ? date : null;
}

export async function sendToDevices(db, uid, payload, env, { sendPush = sendWebPush, fetchFn = fetch, now = Date.now() } = {}) {
  const devices = await db.runQuery({ parent: `push_subscriptions/${uid}`, collectionId: 'devices' });
  const result = { sent: 0, failed: 0, removed: 0 };
  const vapid = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT };
  for (const device of devices) {
    let response;
    try {
      response = await sendPush(device, payload, vapid, { fetchFn, now });
    } catch {
      // Un dispositivo no impide el envío a los demás; nunca registrar sus claves.
      result.failed++;
      continue;
    }
    if (response.ok) result.sent++;
    else result.failed++;
    if (response.gone) {
      try {
        await db.deleteDocument(`push_subscriptions/${uid}/devices/${device.id}`);
        result.removed++;
      } catch {
        console.error(JSON.stringify({ event: 'push_device_cleanup', userId: uid, error: 'delete_failed' }));
      }
    }
  }
  return result;
}

export async function runPushReminders(db, env, options = {}) {
  const now = options.now ?? Date.now();
  const users = await db.runQuery({ collectionId: 'user_settings', where: {
    fieldFilter: { field: { fieldPath: 'notificationEnabled' }, op: 'EQUAL', value: { booleanValue: true } }
  } });
  for (const settings of users) {
    try {
      const date = localReminderDate(settings, now);
      if (!date) continue;
      const statePath = `notification_state/${settings.id}`;
      const state = await db.getDocument(statePath);
      if (state?.lastReminderOn === date) continue;
      const result = await sendToDevices(db, settings.id, REMINDER_PAYLOAD, env, { ...options, now });
      await db.patchDocument(statePath, { lastReminderOn: date });
      console.log(JSON.stringify({ event: 'push_reminder', userId: settings.id, date, ...result }));
    } catch {
      console.error(JSON.stringify({ event: 'push_reminder', userId: settings.id, error: 'reminder_failed' }));
    }
  }
}
