/**
 * Avisos de creatina en la app Android: notificaciones locales programadas en el móvil, así que
 * llegan sin conexión y con la app cerrada. Se dejan puestos 60 días y se rehacen con cada cambio.
 */
import { LocalNotifications } from '@capacitor/local-notifications'
import { type Creatine, type CreatineIntake, creatineNotices } from '../creatine-logic'
import { add, now, today } from '../model'
import { insideAether } from './platform'
import { standaloneInstalled } from './standalone'

const CHANNEL = 'zenith-creatine'
const ACTION = 'zenith-creatine'
/** Un id por día y aviso, para no tocar los de otros avisos ni los ya entregados otros días. */
const BASE = 100000
const idOf = (date: string, second: boolean) => BASE + (Date.parse(date) / 86400000) * 2 + (second ? 1 : 0)

/** Pide el permiso de notificaciones. */
export async function requestCreatinePermission() {
  let { display } = await LocalNotifications.checkPermissions()
  if (display !== 'granted') ({ display } = await LocalNotifications.requestPermissions())
  return display === 'granted'
}

/** Quita los programados y, de lo ya entregado, lo de hoy si ya está marcada. */
async function cancel(extra: number[] = []) {
  const { notifications } = await LocalNotifications.getPending()
  const ids = [...new Set([...notifications.map((n) => n.id).filter((id) => id >= BASE), ...extra])]
  if (ids.length) await LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) })
}

async function apply(c: Creatine, intakes: CreatineIntake[]) {
  // Dentro de Aether, con la app de Zenith instalada, avisa solo ella (HUB-APP-MOVIL-4).
  if (insideAether() && (await standaloneInstalled())) return
  const day = today()
  const done = !c.on || intakes.some((x) => x.date === day)
  // Al abrir después de medianoche, el aviso de ayer ya no vale (ZENITH-CREATINA-4).
  const old = [add(day, -1), ...(done ? [day] : [])].flatMap((d) => [idOf(d, false), idOf(d, true)])
  await cancel(old)
  const list = creatineNotices(c, intakes, day, now())
  if (!list.length || (await LocalNotifications.checkPermissions()).display !== 'granted') return
  await LocalNotifications.createChannel({
    id: CHANNEL,
    name: 'Creatina',
    description: 'Recordatorio para tomar la creatina',
    importance: 4,
    visibility: 1,
    vibration: true,
  })
  await LocalNotifications.registerActionTypes({ types: [{ id: ACTION, actions: [{ id: 'taken', title: 'Tomada' }] }] })
  await LocalNotifications.schedule({
    notifications: list.map((n) => ({
      id: idOf(n.date, n.second),
      channelId: CHANNEL,
      actionTypeId: ACTION,
      title: n.second ? 'Se acaba el día: creatina' : 'Toca la creatina',
      body: n.second ? 'Todavía no la has marcado hoy.' : 'Márcala cuando la tomes.',
      schedule: { at: new Date(`${n.date}T${n.time}:00`), allowWhileIdle: true },
      autoCancel: true,
    })),
  })
}

// De uno en uno: dos cambios seguidos no deben mezclarse.
let queue: Promise<unknown> = Promise.resolve()
const run = (task: () => Promise<unknown>) => {
  queue = queue.then(task).catch(() => console.warn('No se pudieron actualizar los avisos de creatina.'))
  return queue
}
export const scheduleCreatine = (c: Creatine, intakes: CreatineIntake[]) => run(() => apply(c, intakes))
export const cancelCreatine = () => run(() => cancel())

/** El botón «Tomada» del aviso. Si la app estaba cerrada, el toque llega al registrarse aquí. */
export function onCreatineTaken(taken: () => void) {
  const handle = LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
    if (e.actionId === 'taken' && e.notification.actionTypeId === ACTION) taken()
  })
  return () => void handle.then((h) => h.remove())
}
