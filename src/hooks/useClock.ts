import { useEffect, useState } from 'react'

export function useClock(serverNow: number | null): number {
  const [offset, setOffset] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (serverNow == null) {
      setOffset(0)
      return
    }
    setOffset(serverNow - Date.now())
  }, [serverNow])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now())
    }, 50)
    return () => window.clearInterval(timer)
  }, [])

  return now + offset
}
