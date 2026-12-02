import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { Project } from '../../data/projects'
import { asset } from '../../lib/asset'

export interface MediaItem {
  kind: 'image' | 'video'
  src: string
  poster?: string
  alt: string
  caption: string
}

/** Everything viewable for a project: the main visual first, then its preview images. */
export function mediaFor(project: Project): MediaItem[] {
  const items: MediaItem[] = []
  if (project.video)
    items.push({
      kind: 'video',
      src: asset(project.video),
      poster: project.image ? asset(project.image) : undefined,
      alt: project.imageAlt ?? `Demo of ${project.name}`,
      caption: `${project.name}: demo recording`,
    })
  else if (project.image)
    items.push({
      kind: 'image',
      src: asset(project.image),
      alt: project.imageAlt ?? `Screenshot of ${project.name}`,
      caption: `${project.name}: screenshot`,
    })
  for (const g of project.gallery ?? []) items.push({ kind: 'image', src: asset(g.src), alt: g.alt, caption: `${project.name}: ${g.caption}` })
  return items
}

const LightboxContext = createContext<(items: MediaItem[], index: number) => void>(() => {})
export const useLightbox = () => useContext(LightboxContext)

/** A full-screen viewer for screenshots and demo videos, opened from the book's pages. */
export function LightboxProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ items: MediaItem[]; index: number } | null>(null)
  const close = useCallback(() => setState(null), [])
  const open = useCallback((items: MediaItem[], index: number) => setState({ items, index }), [])
  return (
    <LightboxContext.Provider value={open}>
      {children}
      {state && <Viewer items={state.items} start={state.index} onClose={close} />}
    </LightboxContext.Provider>
  )
}

function Viewer({ items, start, onClose }: { items: MediaItem[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start)
  const closeRef = useRef<HTMLButtonElement>(null)
  const item = items[index]
  const many = items.length > 1
  // In full screen the browser shows only the full-screen element, so the viewer must live inside it.
  const [host] = useState<Element>(() => document.fullscreenElement ?? document.body)
  const touchRef = useRef<{ x: number; y: number } | null>(null)
  const go = useCallback((d: number) => setIndex((i) => (i + d + items.length) % items.length), [items.length])

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      // Handled here, so the book behind doesn't turn its pages too.
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (many) go(e.key === 'ArrowRight' ? 1 : -1)
      } else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = overflow
      opener?.focus()
    }
  }, [onClose, go, many])

  // Entering or leaving full screen closes the viewer, so it's never left behind on the page. While it is
  // open in full screen, Esc closes just the photo where the browser allows it (Chrome, Edge).
  useEffect(() => {
    const keyboard = (navigator as { keyboard?: { lock?(keys: string[]): Promise<void>; unlock?(): void } }).keyboard
    if (document.fullscreenElement) void keyboard?.lock?.(['Escape']).catch(() => {})
    document.addEventListener('fullscreenchange', onClose)
    return () => {
      document.removeEventListener('fullscreenchange', onClose)
      keyboard?.unlock?.()
    }
  }, [onClose])

  // Touch: swipe sideways for the next image, swipe down to close. Ignored while zoomed in or on a video's controls.
  const onTouchStart = (e: React.TouchEvent) => {
    const zoomed = (window.visualViewport?.scale ?? 1) > 1.05
    const t = e.touches[0]
    touchRef.current = e.touches.length === 1 && !zoomed ? { x: t.clientX, y: t.clientY } : null
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchRef.current
    touchRef.current = null
    if (!start || (e.target as HTMLElement).closest('video, button')) return
    const dx = e.changedTouches[0].clientX - start.x
    const dy = e.changedTouches[0].clientY - start.y
    if (many && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) go(dx < 0 ? 1 : -1)
    else if (dy > 70 && dy > Math.abs(dx) * 1.4) onClose()
  }

  return createPortal(
    <div
      className="pb-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={item.caption}
      onClick={onClose}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <figure className="pb-lightbox__figure" onClick={(e) => e.stopPropagation()}>
        {item.kind === 'video' ? (
          <video key={item.src} src={item.src} poster={item.poster} aria-label={item.alt} controls autoPlay muted loop playsInline />
        ) : (
          <img key={item.src} src={item.src} alt={item.alt} />
        )}
        <figcaption>
          <span>{item.caption}</span>
          {many && (
            <span className="pb-lightbox__count">
              {index + 1} / {items.length}
            </span>
          )}
        </figcaption>
      </figure>
      <button ref={closeRef} type="button" className="pb-lightbox__btn pb-lightbox__close" onClick={onClose} aria-label="Close viewer">
        <X aria-hidden="true" />
      </button>
      {many && (
        <>
          <button
            type="button"
            className="pb-lightbox__btn pb-lightbox__prev"
            onClick={(e) => {
              e.stopPropagation()
              go(-1)
            }}
            aria-label="Previous image"
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            className="pb-lightbox__btn pb-lightbox__next"
            onClick={(e) => {
              e.stopPropagation()
              go(1)
            }}
            aria-label="Next image"
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </>
      )}
    </div>,
    host,
  )
}
