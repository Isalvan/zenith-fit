import { useState } from 'react'
import { Sun, Moon, Monitor } from 'lucide-react'
const storage = 'zenith-fit.appearance'
const options = [
  ['light', 'Claro', Sun],
  ['dark', 'Oscuro', Moon],
  ['auto', 'Sistema', Monitor],
] as const
const media = window.matchMedia('(prefers-color-scheme: dark)')
function current() {
  try {
    return options.find(([key]) => key === localStorage.getItem(storage))?.[0] ?? 'auto'
  } catch {
    return 'auto'
  }
}
function apply(key: string) {
  const dark = key === 'dark' || (key === 'auto' && media.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#121315' : '#f6f6f4')
}
apply(current())
media.addEventListener('change', () => apply(current()))
window.addEventListener('storage', (e) => {
  if (e.key === storage) apply(current())
})
export function Appearance() {
  const [active, select] = useState(current)
  return (
    <div className="theme-settings">
      <div className="kicker muted">Apariencia</div>
      <div role="group" aria-label="Apariencia" className="theme-buttons">
        {options.map(([key, label, Icon]) => (
          <button
            type="button"
            key={key}
            aria-pressed={key === active}
            onClick={() => {
              select(key)
              apply(key)
              try {
                localStorage.setItem(storage, key)
              } catch {
                /* Se mantiene durante esta visita. */
              }
            }}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
