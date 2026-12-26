import { useEffect, useRef, useState } from 'react'
import { Check, ChevronRight, Pill } from 'lucide-react'
import { DEFAULT_CREATINE, creatineLog, markCreatine } from './creatine-logic'
import { type Data, type Patch, fmt, now, today } from './model'
import { isNativeApp } from './native/platform'
import { mode } from './repository'
import { Modal } from './ui'
import './creatine.css'

const toggle = (data: Data, patch: Patch, date: string) => {
  const list = data.creatine ?? []
  if (list.some((x) => x.date === date))
    return patch({ creatine: list.filter((x) => x.date !== date) }, 'Creatina desmarcada')
  patch({ creatine: markCreatine(list, date, date === today() ? now() : undefined) }, 'Creatina apuntada')
}

/** Mantiene al día los avisos del móvil y atiende su botón «Tomada». */
export function useCreatine(data: Data, patch: Patch) {
  const settings = data.profile.creatine
  const intakes = data.creatine
  const latest = useRef({ data, patch })
  useEffect(() => {
    latest.current = { data, patch }
  })
  const [resumed, resume] = useState(0)
  useEffect(() => {
    if (!isNativeApp() || mode === 'demo') return
    const visible = () => !document.hidden && resume((n) => n + 1)
    document.addEventListener('visibilitychange', visible)
    let off: (() => void) | undefined
    let gone = false
    void import('./native/creatine').then((m) => {
      if (gone) return
      off = m.onCreatineTaken(() => {
        const { data, patch } = latest.current
        // La fecha es la de ahora: pasada la medianoche cuenta para el día nuevo.
        if (!data.creatine?.some((x) => x.date === today())) toggle(data, patch, today())
      })
    })
    return () => {
      gone = true
      off?.()
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
  useEffect(() => {
    // Sin ajustes aún (no leídos del servidor) no se toca lo que haya programado.
    if (!settings || !isNativeApp() || mode === 'demo') return
    void import('./native/creatine').then((m) => m.scheduleCreatine(settings, intakes ?? []))
  }, [settings, intakes, resumed])
}

export function CreatineLog({ data, patch, close }: { data: Data; patch: Patch; close: () => void }) {
  const log = creatineLog((data.profile.creatine ?? DEFAULT_CREATINE).periods, data.creatine ?? [], today())
  return (
    <Modal title="Registro de creatina" onClose={close}>
      <p className="small muted">Toca un día para corregirlo.</p>
      <div className="line-list">
        {log.map((d) => (
          <button key={d.date} className="line-item" aria-pressed={d.taken} onClick={() => toggle(data, patch, d.date)}>
            {d.taken ? <Check /> : <span className="creatine-none" />}
            {d.date === today() ? 'Hoy' : fmt(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}
            <span className="creatine-state">
              {d.taken ? 'Tomada' + (d.time ? ' · ' + d.time : '') : d.date === today() ? 'Pendiente' : 'No tomada'}
            </span>
          </button>
        ))}
        {!log.length && <p>Aún no hay días apuntados.</p>}
      </div>
    </Modal>
  )
}

/** Cuadro de la portada: marcar la de hoy y abrir el registro. */
export function CreatineCard({ data, patch }: { data: Data; patch: Patch }) {
  const [open, show] = useState(false)
  if (!data.profile.creatine?.on) return null
  const taken = data.creatine?.find((x) => x.date === today())
  return (
    <section className="creatine-card">
      <button className="creatine-info" onClick={() => show(true)}>
        <Pill />
        <span>
          <b>Creatina</b>
          <small>{taken ? 'Tomada hoy' + (taken.time ? ' a las ' + taken.time : '') : 'Hoy sin marcar'}</small>
        </span>
        <ChevronRight />
      </button>
      <button className={taken ? 'btn' : 'btn primary'} onClick={() => toggle(data, patch, today())}>
        {taken ? 'Deshacer' : 'Tomada'}
      </button>
      {open && <CreatineLog data={data} patch={patch} close={() => show(false)} />}
    </section>
  )
}
