import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { num } from './model'

export interface Point {
  label: string
  value: number
  note?: string
}
interface ChartProps {
  points: Point[]
  unit: string
  title: string
  kind?: 'line' | 'bar'
  decimals?: number
  empty?: string
}

/** Gráfica SVG nativa: el SVG solo dibuja geometría; todo el texto es HTML para que no se deforme. */
export function Chart({
  points,
  unit,
  title,
  kind = 'line',
  decimals = 1,
  empty = 'Sin datos suficientes para dibujar la evolución.',
}: ChartProps) {
  const [picked, setPicked] = useState<number | null>(null)
  const n = points.length
  if (!n) return <p className="sc-empty muted small">{empty}</p>
  const active = picked !== null && picked < n ? picked : n - 1
  const values = points.map((p) => p.value),
    max = Math.max(...values),
    min = Math.min(...values)
  const span = max - min || Math.max(1, Math.abs(max) * 0.2)
  const lo = kind === 'bar' ? 0 : Math.max(0, min - span * 0.15),
    hi = max + span * 0.15 || 1
  const y = (v: number) => 100 - ((v - lo) / (hi - lo || 1)) * 100
  const x = (i: number) => (kind === 'bar' ? ((i + 0.5) / n) * 100 : n === 1 ? 50 : (i / (n - 1)) * 100)
  const f = (v: number) => `${num(v, decimals)} ${unit}`.trim()
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(),
      ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / (r.width || 1)))
    setPicked(kind === 'bar' ? Math.min(n - 1, Math.floor(ratio * n)) : Math.round(ratio * (n - 1)))
  }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const map: Record<string, number> = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: n - 1 }
    if (e.key in map) {
      e.preventDefault()
      setPicked(Math.min(n - 1, Math.max(0, map[e.key])))
    }
  }
  const p = points[active],
    prev = active > 0 ? points[active - 1] : undefined,
    delta = prev ? p.value - prev.value : 0
  const ticks = [hi, (hi + lo) / 2, lo]
  const bw = Math.min(8, 70 / n)
  return (
    <figure className="sc">
      <figcaption className="sc-read" aria-live="polite">
        <span className="kicker">{title}</span>
        <span className="sc-value">{f(p.value)}</span>
        <span className="small muted">
          {p.label}
          {p.note ? ` · ${p.note}` : ''}
          {prev && delta !== 0 && (
            <b className={delta > 0 ? 'sc-up' : 'sc-down'}>
              {' '}
              {delta > 0 ? '+' : '−'}
              {num(Math.abs(delta), decimals)}
            </b>
          )}
        </span>
      </figcaption>
      <div className="sc-body">
        <div
          className="sc-plot"
          tabIndex={0}
          role="slider"
          aria-label={`${title}. Usa las flechas para recorrer los puntos`}
          aria-valuemin={1}
          aria-valuemax={n}
          aria-valuenow={active + 1}
          aria-valuetext={`${p.label}: ${f(p.value)}`}
          onPointerMove={pick}
          onPointerDown={pick}
          onKeyDown={key}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {[0, 50, 100].map((v) => (
              <line
                key={v}
                x1="0"
                x2="100"
                y1={v}
                y2={v}
                className="sc-grid"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {kind === 'bar' ? (
              points.map((pt, i) => (
                <rect
                  key={i}
                  x={x(i) - bw / 2}
                  width={bw}
                  y={y(pt.value)}
                  height={Math.max(0, 100 - y(pt.value))}
                  className={i === active ? 'sc-bar on' : 'sc-bar'}
                />
              ))
            ) : (
              <>
                <line
                  x1={x(active)}
                  x2={x(active)}
                  y1="0"
                  y2="100"
                  className="sc-cursor"
                  vectorEffect="non-scaling-stroke"
                />
                <polyline
                  points={points.map((pt, i) => `${x(i)},${y(pt.value)}`).join(' ')}
                  className="sc-line"
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
          </svg>
          {kind === 'line' &&
            points.map(
              (pt, i) =>
                (n <= 40 || i === active) && (
                  <span
                    key={i}
                    className={i === active ? 'sc-dot on' : 'sc-dot'}
                    style={{ left: `${x(i)}%`, top: `${y(pt.value)}%` }}
                  />
                ),
            )}
        </div>
        <div className="sc-y" aria-hidden="true">
          {ticks.map((t, i) => (
            <span key={i} style={{ top: `${y(t)}%` }}>
              {num(t, t >= 100 ? 0 : decimals)}
            </span>
          ))}
        </div>
      </div>
      <div className="sc-x small muted" aria-hidden="true">
        <span>{points[0].label}</span>
        {n > 2 && <span>{points[Math.floor((n - 1) / 2)].label}</span>}
        {n > 1 && <span>{points[n - 1].label}</span>}
      </div>
    </figure>
  )
}

export function Meter({ value, label }: { value: number; label: string }) {
  const v = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div
      className="sc-meter"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={v}
    >
      <span style={{ width: `${v}%` }} />
    </div>
  )
}
