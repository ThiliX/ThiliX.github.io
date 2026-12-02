import { useEffect, useRef, useState } from 'react'

/**
 * For muted demo videos: plays while the video is on screen and pauses when it isn't.
 * Reduced-motion visitors get no autoplay (show controls instead, using the returned flag).
 */
export function usePlayWhenVisible<T extends HTMLVideoElement>() {
  const ref = useRef<T>(null)
  const [reducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const video = ref.current
    if (!video || reducedMotion) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void video.play().catch(() => {})
        else video.pause()
      },
      { threshold: 0.35 },
    )
    observer.observe(video)
    return () => observer.disconnect()
  }, [reducedMotion])

  return { ref, reducedMotion }
}
