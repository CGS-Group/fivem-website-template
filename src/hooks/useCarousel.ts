import { useState, useEffect, useCallback } from 'react'

const AUTO_ADVANCE_MS = 6000

export default function useCarousel(itemCount: number) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [progress, setProgress] = useState(0)
  const [paused, setPaused] = useState(false)

  const next = useCallback(() => {
    setActiveIndex((i) => (i + 1) % itemCount)
    setProgress(0)
  }, [itemCount])

  const goTo = (i: number) => {
    setActiveIndex(i)
    setProgress(0)
    setPaused(false)
  }

  useEffect(() => {
    if (paused) return
    const interval = 50
    const step = (interval / AUTO_ADVANCE_MS) * 100

    const timer = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          next()
          return 0
        }
        return p + step
      })
    }, interval)

    return () => clearInterval(timer)
  }, [paused, activeIndex, next])

  return { activeIndex, progress, paused, setPaused, goTo }
}
