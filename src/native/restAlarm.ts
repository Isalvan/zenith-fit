/**
 * Aviso de fin de descanso en la app Android: notificación local programada en el
 * propio móvil. Llega sin conexión y con la pantalla apagada (alarma exacta), sin
 * pasar por el servidor ni por Web Push (que en el WebView no existe).
 */
import { LocalNotifications } from '@capacitor/local-notifications';

const NOTIFICATION_ID = 4101;
const CHANNEL_ID = 'zenith-rest';

let ready: Promise<boolean> | null = null;

/** Canal de alta prioridad y permiso de notificaciones (se pide una sola vez). */
function prepare() {
  if (!ready) {
    ready = (async () => {
      try {
        await LocalNotifications.createChannel({
          id: CHANNEL_ID,
          name: 'Fin del descanso',
          description: 'Aviso cuando termina el descanso entre series',
          importance: 5,
          visibility: 1,
          vibration: true,
        });
      } catch { /* El canal ya existe o la versión de Android no lo necesita. */ }
      let { display } = await LocalNotifications.checkPermissions();
      if (display === 'prompt' || display === 'prompt-with-rationale') {
        ({ display } = await LocalNotifications.requestPermissions());
      }
      return display === 'granted';
    })().catch((error) => {
      console.warn('No se pudieron preparar los avisos de descanso.', error);
      ready = null;
      return false;
    });
  }
  return ready;
}

/** Pide el permiso de notificaciones del móvil. Devuelve si está concedido. */
export const requestNativeRestPermission = () => prepare();

export async function scheduleNativeRestAlarm({ fireAt, exerciseName }: { fireAt: number; exerciseName?: string }) {
  if (!(await prepare())) return false;
  await cancelNativeRestAlarm();
  await LocalNotifications.schedule({
    notifications: [{
      id: NOTIFICATION_ID,
      channelId: CHANNEL_ID,
      title: 'Descanso terminado',
      body: exerciseName ? `Siguiente serie: ${exerciseName}` : 'A por la siguiente serie',
      schedule: { at: new Date(fireAt), allowWhileIdle: true },
      autoCancel: true,
    }],
  });
  return true;
}

export async function cancelNativeRestAlarm() {
  try {
    await LocalNotifications.cancel({ notifications: [{ id: NOTIFICATION_ID }] });
  } catch { /* Nada que cancelar */ }
}
