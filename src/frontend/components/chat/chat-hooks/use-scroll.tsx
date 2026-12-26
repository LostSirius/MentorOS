import { useCallback, useEffect, useRef, useState } from "react"

export const useScroll = (ready: boolean) => {
  const viewport = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const lastHeight = useRef(0)
  const lastWidth = useRef(0)
  const [isAtTop, setIsAtTop] = useState(true)
  const [isAtBottom, setIsAtBottom] = useState(true)
  const [isOverflowing, setIsOverflowing] = useState(false)

  const measure = useCallback((el: HTMLDivElement) => {
    const bottom = el.scrollHeight - el.clientHeight - el.scrollTop <= 2
    pinned.current = bottom
    lastWidth.current = el.clientWidth
    lastHeight.current = el.clientHeight
    setIsAtBottom(bottom)
    setIsAtTop(el.scrollTop <= 1)
    setIsOverflowing(el.scrollHeight > el.clientHeight + 2)
  }, [])

  const handleScroll = useCallback(() => {
    const el = viewport.current
    // A hidden tab has no size. A resize is reconciled by the observer, so
    // neither should be mistaken for the reader deliberately scrolling up.
    if (
      !el ||
      !el.clientHeight ||
      el.clientWidth !== lastWidth.current ||
      el.clientHeight !== lastHeight.current
    )
      return
    measure(el)
  }, [measure])

  useEffect(() => {
    const el = viewport.current
    const body = content.current
    if (!ready || !el || !body) return
    pinned.current = true
    const adjust = () => {
      if (!el.clientHeight) return
      if (pinned.current) el.scrollTop = el.scrollHeight
      measure(el)
    }
    adjust()
    // This also covers delayed images, streaming replies, orientation changes
    // and a growing composer without scheduling work for each incoming token.
    const observer = new ResizeObserver(adjust)
    observer.observe(el)
    observer.observe(body)
    return () => observer.disconnect()
  }, [ready, measure])

  const scrollToTop = useCallback(() => {
    if (viewport.current) viewport.current.scrollTop = 0
  }, [])
  const scrollToBottom = useCallback(() => {
    const el = viewport.current
    if (el) el.scrollTop = el.scrollHeight
  }, [])

  return {
    viewport,
    content,
    isAtTop,
    isAtBottom,
    isOverflowing,
    handleScroll,
    scrollToTop,
    scrollToBottom
  }
}
