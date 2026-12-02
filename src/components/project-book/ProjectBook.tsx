import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Book, BookCheck, ChevronUp, ListTree, Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react'
import BookContainer, { type BookHandle, type BookState } from './BookContainer'
import { BookContext, useBook, type BookApi } from './BookContext'
import { CONTENTS_PAGE, chapterForPage, chapters, pad, pages, type PageSpec } from './chapters'
import { BackCover, FrontCover } from './pages/Covers'
import { ContentsPage, IntroPage } from './pages/Front'
import { NotesPage, ShowcasePage } from './pages/ProjectSpread'
import { LightboxProvider } from './Lightbox'
import { loadSoundPreference, playPageTurn, preloadPageTurn, saveSoundPreference } from './sound'
import './project-book.css'

function renderPage(spec: PageSpec, index: number) {
  switch (spec.kind) {
    case 'cover':
      return <FrontCover />
    case 'intro':
      return <IntroPage index={index} />
    case 'contents':
      return <ContentsPage index={index} />
    case 'showcase':
      return <ShowcasePage index={index} project={spec.project} no={spec.no} />
    case 'notes':
      return <NotesPage index={index} project={spec.project} no={spec.no} />
    case 'back':
      return <BackCover />
  }
}

/** One page at a time on phones and tall screens (portrait tablets), where a spread would be tiny. */
const isCompact = () => {
  const w = window.innerWidth
  const h = window.innerHeight
  return w < 640 || (h > w * 1.15 && w < 1100)
}

const LAST = pages.length - 1

/**
 * The projects as a magazine-style book with realistic page turns.
 * Used in the Projects section ("Things I've built"); the card grid stays available as a list view.
 */
export default function ProjectBook() {
  const bookRef = useRef<BookHandle>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const [reducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [book, setBook] = useState<BookState>({ page: 0, orientation: 'landscape', bounds: null })
  const [sound, setSound] = useState(loadSoundPreference)
  const soundRef = useRef(sound)
  soundRef.current = sound
  const [compact, setCompact] = useState(isCompact)
  const pageRef = useRef(0)

  useEffect(() => {
    const onResize = () => setCompact(isCompact())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const api = useMemo<BookApi>(
    () => ({
      goTo: (page) => bookRef.current?.flipTo(page),
      next: () => bookRef.current?.next(),
      prev: () => bookRef.current?.prev(),
    }),
    [],
  )

  const onState = useCallback((s: BookState) => {
    setBook(s)
    pageRef.current = s.page
  }, [])
  const onTurn = useCallback(() => {
    if (soundRef.current) playPageTurn()
  }, [])

  // Arrow keys turn pages only while the book is mostly on screen, so they never hijack the rest of the page.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    let visible = false
    const io = new IntersectionObserver(([e]) => (visible = e.intersectionRatio >= 0.5), { threshold: [0, 0.5, 1] })
    io.observe(root)
    const onKey = (e: KeyboardEvent) => {
      if (!visible || e.altKey || e.ctrlKey || e.metaKey) return
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"], video')) return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        api.next()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        api.prev()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      io.disconnect()
      window.removeEventListener('keydown', onKey)
    }
  }, [api])

  // Download the recording only for visitors who have the sound on.
  useEffect(() => {
    if (sound) void preloadPageTurn()
  }, [sound])

  const fullscreen = useFullscreen(rootRef)

  // On narrow screens the chapter buttons scroll sideways; keep the current one in view.
  const chipsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = chipsRef.current
    const on = row?.querySelector<HTMLElement>('.pb-chip--on')
    if (!row || !on || row.scrollWidth <= row.clientWidth) return
    row.scrollTo({ left: on.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2, behavior: reducedMotion ? 'auto' : 'smooth' })
  }, [book.page, book.orientation, reducedMotion])

  const toggleSound = () => {
    const on = !sound
    setSound(on)
    saveSoundPreference(on)
    if (on) playPageTurn() // a preview, so the visitor hears what they switched on
  }

  // In a spread, the right-hand page decides which project is "open".
  const current = book.orientation === 'landscape' && book.page > 0 && book.page < LAST ? book.page + 1 : book.page
  const chapter = chapterForPage(current)
  // Fixed-width label in the controls bar, so the bar never changes size between pages.
  const nowLabel = chapter
    ? chapter.title
    : book.page === 0
      ? 'Cover'
      : book.page >= LAST
        ? 'Back cover'
        : 'Contents'
  const status = chapter
    ? `Project ${pad(chapter.no)}: ${chapter.title}`
    : book.page === 0
      ? 'Front cover'
      : book.page >= LAST
        ? 'Back cover'
        : 'Introduction and contents'

  return (
    <BookContext.Provider value={api}>
      <LightboxProvider>
      <div ref={rootRef} className={`pb ${compact ? 'pb--compact' : ''}`} data-reduced-motion={reducedMotion || undefined}>
        <div className="pb-stage">
          <BookContainer
            key={compact ? 'compact' : 'wide'}
            ref={bookRef}
            pages={pages}
            pageRatio={compact ? 1.55 : 1.3}
            singlePage={compact}
            startPage={pageRef.current}
            reducedMotion={reducedMotion}
            renderPage={renderPage}
            onState={onState}
            onTurn={onTurn}
            overlay={(s) => <Overlay state={s} />}
          />
        </div>

        <div className="pb-controls">
          <button type="button" className="pb-round" onClick={api.prev} disabled={book.page <= 0} aria-label="Previous page">
            <ArrowLeft aria-hidden="true" />
          </button>

          <div ref={chipsRef} className="pb-chips" role="group" aria-label="Jump to a part of the book">
            <button
              type="button"
              className={`pb-chip ${book.page === 0 ? 'pb-chip--on' : ''}`}
              onClick={() => api.goTo(0)}
              aria-label="Front cover"
              title="Front cover"
            >
              <Book aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`pb-chip ${!chapter && book.page > 0 && book.page < LAST ? 'pb-chip--on' : ''}`}
              onClick={() => api.goTo(CONTENTS_PAGE)}
              aria-label="Contents"
              title="Contents"
            >
              <ListTree aria-hidden="true" />
            </button>
            {chapters.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`pb-chip ${chapter?.id === c.id ? 'pb-chip--on' : ''}`}
                onClick={() => api.goTo(c.page)}
                aria-current={chapter?.id === c.id ? 'true' : undefined}
                title={c.title}
              >
                <span className="pb-chip__no">{pad(c.no)}</span>
                <span className="sr-only"> {c.title}</span>
              </button>
            ))}
            <button
              type="button"
              className={`pb-chip ${book.page >= LAST ? 'pb-chip--on' : ''}`}
              onClick={() => api.goTo(LAST)}
              aria-label="Back cover"
              title="Back cover"
            >
              <BookCheck aria-hidden="true" />
            </button>
          </div>

          <span className="pb-now" aria-hidden="true" title={nowLabel}>
            {nowLabel}
          </span>
          <PageMenu book={book} onGo={api.goTo} />
          <button
            type="button"
            className="pb-round pb-round--sm"
            onClick={toggleSound}
            aria-pressed={sound}
            aria-label={sound ? 'Turn page sound off' : 'Turn page sound on'}
            title={sound ? 'Page sound: on' : 'Page sound: off'}
          >
            {sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
          </button>
          {fullscreen.supported && (
            <button
              type="button"
              className="pb-round pb-round--sm"
              onClick={fullscreen.toggle}
              aria-pressed={fullscreen.on}
              aria-label={fullscreen.on ? 'Exit full-screen reading' : 'Read full screen'}
              title={fullscreen.on ? 'Exit full screen (Esc)' : 'Read full screen'}
            >
              {fullscreen.on ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
            </button>
          )}
          <button type="button" className="pb-round" onClick={api.next} disabled={book.page >= LAST} aria-label="Next page">
            <ArrowRight aria-hidden="true" />
          </button>
        </div>
        <p className="sr-only" aria-live="polite">
          {status}. Page {book.page + 1} of {pages.length}.
        </p>
      </div>
      </LightboxProvider>
    </BookContext.Provider>
  )
}

/** What each page is, for the page menu. */
function pageLabel(spec: PageSpec): string {
  switch (spec.kind) {
    case 'cover':
      return 'Front cover'
    case 'intro':
      return "Editor's note"
    case 'contents':
      return 'Contents'
    case 'showcase':
      return spec.project.name
    case 'notes':
      return `${spec.project.name}: how it's built`
    case 'back':
      return 'Back cover'
  }
}

/**
 * The page count doubles as a menu of every page: spreads in the two-page view, single pages on
 * phones. Pick one to turn straight to it.
 */
function PageMenu({ book, onGo }: { book: BookState; onGo: (page: number) => void }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const spreads = book.orientation === 'landscape'

  const entries = useMemo(() => {
    const out: { from: number; to: number; label: string; no?: string }[] = []
    if (!spreads) {
      pages.forEach((spec, i) => out.push({ from: i, to: i, label: pageLabel(spec) }))
      return out
    }
    out.push({ from: 0, to: 0, label: 'Front cover' })
    for (let i = 1; i < LAST; i += 2) {
      const a = pages[i]
      const label = a.kind === 'showcase' ? a.project.name : `${pageLabel(a)} · ${pageLabel(pages[i + 1])}`
      out.push({ from: i, to: i + 1, label, no: a.kind === 'showcase' ? pad(a.no) : undefined })
    }
    out.push({ from: LAST, to: LAST, label: 'Back cover' })
    return out
  }, [spreads])

  const isCurrent = (e: { from: number; to: number }) => book.page >= e.from && book.page <= e.to

  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus()
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        rootRef.current?.querySelector<HTMLButtonElement>('.pb-pages__toggle')?.focus()
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const label = spreads && book.page > 0 && book.page < LAST ? `${pad(book.page)}–${pad(book.page + 1)}` : pad(book.page)

  return (
    <div ref={rootRef} className="pb-pages">
      <button
        type="button"
        className="pb-pages__toggle"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Page ${book.page} of ${LAST}. Open the list of all pages`}
        onClick={() => setOpen((o) => !o)}
      >
        <span>
          {label} / {pad(LAST)}
        </span>
        <ChevronUp aria-hidden="true" className={open ? 'pb-pages__chev--open' : ''} />
      </button>
      {open && (
        <div className="pb-pages__panel" role="dialog" aria-label="All pages">
          <p className="pb-pages__title">All pages</p>
          <ul ref={listRef}>
            {entries.map((e) => (
              <li key={e.from}>
                <button
                  type="button"
                  className="pb-pages__item"
                  aria-current={isCurrent(e) ? 'page' : undefined}
                  onClick={() => {
                    setOpen(false)
                    onGo(e.from)
                  }}
                >
                  <span className="pb-pages__no">{e.from === e.to ? pad(e.from) : `${pad(e.from)}–${pad(e.to)}`}</span>
                  <span className="pb-pages__label">
                    {e.no && <span className="pb-pages__chapter">{e.no}</span>}
                    {e.label}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** Full-screen reading: the whole desk takes over the screen; Esc (or the button) exits. */
function useFullscreen(ref: React.RefObject<HTMLDivElement | null>) {
  const supported = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const sync = () => setOn(document.fullscreenElement === ref.current && ref.current !== null)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [ref])
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void ref.current?.requestFullscreen().catch(() => {})
  }
  return { supported, on, toggle }
}

/** Click strips along the outer page edges, plus the board, page edges and shadow behind the pages. */
function Overlay({ state }: { state: BookState }) {
  const { next, prev } = useBook()
  const b = state.bounds
  if (!b) return null
  const portrait = state.orientation === 'portrait'
  // While a cover closes, only that cover's half of the book is still there: the other half becomes
  // bare desk (instead of a dark board) as the cover swings shut.
  const closingFront = !portrait && state.closing === 'front'
  const closingBack = !portrait && state.closing === 'back'
  const single = portrait || state.page === 0 || state.page >= LAST || closingFront || closingBack
  const x0 = portrait || state.page === 0 || closingFront ? b.left + b.pageWidth : b.left
  const width = single ? b.pageWidth : b.pageWidth * 2
  const back = !portrait && !closingFront && (state.page >= LAST || closingBack)

  return (
    <div className="pb-overlay" style={{ left: x0, top: b.top, width, height: b.height }}>
      <div
        className={`pb-block ${single ? 'pb-block--single' : ''} ${back ? 'pb-block--back' : ''} ${
          state.closing === 'jump' ? 'pb-block--hidden' : ''
        }`}
        aria-hidden="true"
      />
      {state.page > 0 && (
        <div className="pb-edge pb-edge--prev" onClick={prev} aria-hidden="true">
          <span />
        </div>
      )}
      {state.page < LAST && (
        <div className="pb-edge pb-edge--next" onClick={next} aria-hidden="true">
          <span />
        </div>
      )}
    </div>
  )
}
