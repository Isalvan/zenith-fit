/** Horas de la interfaz (Europe/Madrid, como toda la app) ↔ instantes ISO de la API. */
export const ZONE = 'Europe/Madrid'

const parts = (date: Date) => {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const get = (t: string) => p.find((x) => x.type === t)!.value
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
    seconds: get('second'),
  }
}

/** Fecha YYYY-MM-DD en Madrid de un instante. */
export const madridDate = (iso: string | Date) => parts(new Date(iso)).date
/** HH:mm en Madrid de un instante. */
export const madridTime = (iso: string | Date) => parts(new Date(iso)).time

/** Instante ISO de una fecha y hora (HH:mm) de Madrid. */
export function madridIso(date: string, time = '12:00'): string {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = (/^\d{1,2}:\d{2}/.test(time) ? time : '12:00').split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, hh, mm)
  // Diferencia entre lo que marca Madrid en ese instante y lo pedido: es el desfase de la zona.
  const shown = parts(new Date(guess))
  const [sy, sm, sd] = shown.date.split('-').map(Number)
  const [sh, smin] = shown.time.split(':').map(Number)
  const offset = Date.UTC(sy, sm - 1, sd, sh, smin) - guess
  let out = guess - offset
  // Cambio de hora: se comprueba una segunda vez.
  const again = parts(new Date(out))
  if (again.time !== `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`) {
    const [ah, am] = again.time.split(':').map(Number)
    out += (hh * 60 + mm - (ah * 60 + am)) * 60000
  }
  return new Date(out).toISOString()
}
