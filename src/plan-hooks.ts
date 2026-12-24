import { useEffect, useRef, type RefObject } from 'react'

/**
 * Invokes `onHide` when the section container transitions from visible
 * (`width > 0`) to hidden (`display: none`, `width === 0`), so any open
 * `<dialog>` modals are cleanly unmounted when the parent navigates away.
 */
export function useCloseOnHide(onHide: () => void): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement | null>(null)
  const cbRef = useRef(onHide)
  cbRef.current = onHide

  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let wasVisible = el.getBoundingClientRect().width > 0
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? el.getBoundingClientRect().width
      const isVisible = width > 0
      if (wasVisible && !isVisible) cbRef.current()
      wasVisible = isVisible
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return ref
}
