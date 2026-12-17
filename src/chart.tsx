import { useState } from 'react'
import { fmt, num } from './model'
import { Empty } from './ui'
import './chart.css'
export type Point = { date: string; y: number; label?: string }
export function Chart({
  points,
  unit,
  zero = false,
  goal,
}: {
  points: Point[]
  unit: string
  zero?: boolean
  goal?: number
}) {
  const [active, setActive] = useState(-1)
  if (!points.length) return <Empty title="Sin registros para este periodo" />
  const values = points.map((p) => p.y)
  const hi = Math.max(...values, goal || 0),
    lo = zero ? 0 : Math.min(...values, goal ?? Infinity)
  const step = Math.max(0.1, 10 ** Math.floor(Math.log10(Math.max(0.1, (hi - lo) / 3))))
  const delta = Math.ceil((hi - lo || step) / (step * 3)) * step
  const base = Math.max(0, Math.floor(lo / step) * step - (zero ? 0 : step))
  const span = Math.max(delta * 3, Math.ceil((hi - base) / step) * step)
  const x = (i: number) => (points.length < 2 ? 50 : (i * 100) / (points.length - 1))
  const y = (v: number) => 100 - ((v - base) / span) * 100
  const line = points.map((p, i) => (i ? 'L' : 'M') + x(i) * 8 + ' ' + y(p.y) * 1.6).join(' ')
  const focus = active < 0 || active >= points.length ? points.length - 1 : active
  const p = points[focus]
  return (
    <div className="plot">
      {[0, 1, 2, 3].map((n) => (
        <div key={n} className="gridline" style={{ bottom: (n / 3) * 100 + '%' }}>
          <span>{num(base + (span * n) / 3)}</span>
        </div>
      ))}
      {!!goal && (
        <div className="gridline goal" style={{ top: y(goal) + '%' }}>
          <small>Meta {num(goal)}</small>
        </div>
      )}
      <svg viewBox="0 0 800 160" preserveAspectRatio="none" aria-hidden="true">
        <path d={line + ' L800 160 L0 160 Z'} fill="var(--accent)" opacity=".07" />
        <path
          d={line}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="3"
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        />
      </svg>
      {points.length <= 22 &&
        points.map((q, i) => <i key={i} style={{ top: y(q.y) + '%', left: x(i) + '%' }} />)}
      <i className="active" style={{ top: y(p.y) + '%', left: x(focus) + '%' }} />
      {active >= 0 && (
        <div
          className="plot-tip"
          style={{ left: 'clamp(48px,' + x(focus) + '%,100% - 48px)', top: y(p.y) + '%' }}
        >
          {fmt(p.date)} · {num(p.y)} {unit}
        </div>
      )}
      <input
        type="range"
        min={0}
        max={points.length - 1}
        aria-label="Explorar evolución"
        aria-valuetext={fmt(p.date) + ' ' + num(p.y) + ' ' + unit}
        value={focus}
        onChange={(e) => setActive(+e.target.value)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          setActive(Math.round(((e.clientX - box.left) / box.width) * (points.length - 1)))
        }}
        onPointerLeave={() => setActive(-1)}
        onBlur={() => setActive(-1)}
      />
      {Array.from(
        new Set(Array.from({ length: 5 }, (_, i) => Math.round((i * (points.length - 1)) / 4))),
      ).map((i) => (
        <small key={i} style={{ left: x(i) + '%' }}>
          {points[i].label || fmt(points[i].date)}
        </small>
      ))}
    </div>
  )
}
