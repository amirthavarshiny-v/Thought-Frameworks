import { useEffect, useRef, useState } from 'react'

export function useTheme() {
  useEffect(() => {
    document.documentElement.classList.remove('dark')
    try {
      localStorage.setItem('tf-theme', 'light')
    } catch {}
  }, [])

  return {
    dark: false,
    toggle: () => {},
  }
}

/** Eases a number up from 0 on mount / when the target changes. */
export function useCountUp(target: number, duration = 900) {
  const [value, setValue] = useState(0)
  const from = useRef(0)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target)
      return
    }
    const start = performance.now()
    const begin = from.current
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      const v = Math.round(begin + (target - begin) * eased)
      setValue(v)
      from.current = v
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])

  return value
}

/**
 * Loads data from the API on mount (and whenever `refreshKey` changes).
 * `load` must be a stable reference (module-level function or useCallback).
 */
export function useRemote<T>(load: (signal: AbortSignal) => Promise<T>, initial: T, refreshKey = 0) {
  const [data, setData] = useState<T>(initial)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const ctrl = new AbortController()
    setLoading(true)
    load(ctrl.signal)
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Request failed')
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false)
      })
    return () => ctrl.abort()
  }, [load, refreshKey])

  return { data, loading, error }
}
