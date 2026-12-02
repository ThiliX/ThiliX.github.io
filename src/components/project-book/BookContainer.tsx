import { useEffect, useImperativeHandle, useRef, useState, forwardRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PageFlip, type Orientation, type PageRect } from 'page-flip/dist/js/page-flip.module.js'
import type { PageSpec } from './chapters'

export interface BookHandle {
  flipTo: (page: number) => void
  next: () => void
  prev: () => void
}

export interface BookState {
  page: number
  orientation: Orientation
  bounds: PageRect | null
  /**
   * Set while the book is being closed onto its front or back cover. 'jump' is a single turn from one
   * cover straight to the other: only that one sheet moves, so no board shows underneath at all.
   */
  closing?: 'front' | 'back' | 'jump' | null
}

interface Props {
  pages: PageSpec[]
  /** Page height ÷ width. Phones use a taller page so more of the screen holds the book. */
  pageRatio: number
  /** Always show one page at a time (phones, portrait tablets). */
  singlePage: boolean
  startPage: number
  reducedMotion: boolean
  renderPage: (spec: PageSpec, index: number) => ReactNode
  onState: (state: BookState) => void
  onTurn: () => void
  /** Rendered above the pages, in the same (shifting) coordinate space: edge zones and tabs. */
  overlay: (state: BookState) => ReactNode
}

/**
 * Wraps StPageFlip. React renders every page through a portal into a plain <div> that this component
 * creates itself, so the library can move those divs around without fighting React over the DOM.
 * The book is rebuilt from scratch whenever the effect re-runs (e.g. in React's StrictMode).
 */
const BookContainer = forwardRef<BookHandle, Props>(function BookContainer(
  { pages, pageRatio, singlePage, startPage, reducedMotion, renderPage, onState, onTurn, overlay },
  ref,
) {
  const mountRef = useRef<HTMLDivElement>(null)
  const flipRef = useRef<PageFlip | null>(null)
  const [state, setState] = useState<BookState>({ page: startPage, orientation: 'landscape', bounds: null })
  // True while a cover is being turned, so the book starts sliding to its new position immediately.
  const [leavingCover, setLeavingCover] = useState(false)
  const [closing, setClosing] = useState<'front' | 'back' | 'jump' | null>(null)
  // During a cover-to-cover jump: the cover the book is closing onto, so it glides straight to that spot.
  const [jumpTo, setJumpTo] = useState<'front' | 'back' | null>(null)
  // A jump requested while a page is still turning; carried out as soon as the turn finishes.
  const pendingRef = useRef<number | null>(null)
  // Off until the book has measured itself and taken its place, so a reload never shows it sliding in.
  const [ready, setReady] = useState(false)

  // One container element per page, owned by this component rather than by React's tree.
  const [pageEls] = useState(() =>
    pages.map((spec, i) => {
      const el = document.createElement('div')
      el.className = `pb-sheet pb-sheet--${spec.kind}`
      if (i === 1) el.classList.add('pb-sheet--inside-front')
      if (i === pages.length - 2) el.classList.add('pb-sheet--inside-back')
      return el
    }),
  )

  // Latest callbacks, so the library's listeners never call stale ones.
  const cb = useRef({ onState, onTurn })
  cb.current = { onState, onTurn }

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return
    const host = document.createElement('div')
    host.className = 'pb-flip'
    mount.appendChild(host)

    const pf = new PageFlip(host, {
      size: 'stretch',
      width: 500,
      height: Math.round(500 * pageRatio),
      // The library switches to single pages when the book is narrower than two minimum-width pages;
      // a huge minimum forces that mode. (Its min-width style on the container is reset below.)
      minWidth: singlePage ? 100000 : 280,
      maxWidth: 640,
      minHeight: 380,
      maxHeight: 1100,
      autoSize: false,
      showCover: true,
      usePortrait: true,
      startPage,
      drawShadow: true,
      maxShadowOpacity: 0.62,
      flippingTime: reducedMotion ? 1 : TURN_MS,
      showPageCorners: !reducedMotion,
      disableFlipByClick: true,
      mobileScrollSupport: false,
      swipeDistance: 24,
    })
    pf.loadFromHTML(pageEls)
    host.style.minWidth = '0'
    host.style.minHeight = '0' // phones held sideways are shorter than the library's minimum

    // A magazine has soft covers. StPageFlip forces the first and last pages to "hard" (rigid boards that
    // swing in exaggerated 3D, and drag the neighbouring page into a hard swing too, so pages looked
    // skewed and pulled apart). Make them soft so every turn is the same natural paper curl.
    const softenCovers = () => {
      for (const i of [0, pf.getPageCount() - 1]) {
        const page = pf.getPage(i) as unknown as { setDensity(d: string): void; setDrawingDensity(d: string): void }
        page.setDensity('soft')
        page.setDrawingDensity('soft')
      }
    }
    softenCovers()

    // The closed book is moved and turned slightly on the desk (a CSS transform on .pb-book). StPageFlip
    // maps the pointer using the page's bounding box, which ignores that rotation, so presses near the
    // cover's edges landed ~20px off and could miss its corner. Map the pointer through the inverse of
    // the book's actual transform instead.
    const ui = pf.getUI() as unknown as { getMousePos(x: number, y: number): { x: number; y: number } }
    ui.getMousePos = (x, y) => {
      const book = mount.parentElement?.parentElement // .pb-mount → .pb-tilt → .pb-book
      const stage = book?.parentElement
      if (!book || !stage) return { x, y }
      const s = stage.getBoundingClientRect()
      const left = s.left + stage.clientLeft + book.offsetLeft // layout box, before the transform
      const top = s.top + stage.clientTop + book.offsetTop
      const ox = left + book.offsetWidth / 2 // transform-origin: centre
      const oy = top + book.offsetHeight / 2
      const m = new DOMMatrixReadOnly(getComputedStyle(book).transform)
      const p = m.inverse().transformPoint(new DOMPoint(x - ox, y - oy))
      return { x: p.x + ox - left, y: p.y + oy - top }
    }
    // StPageFlip 2.0.7 passes an un-offset click position for backward turns, which fails its own
    // "corners only" check (disableFlipByClick). Its swipe handler calls these methods too, so patch
    // them on the instance to lift that check for the duration of the call.
    for (const name of ['flipNext', 'flipPrev'] as const) {
      const original = pf[name].bind(pf)
      pf[name] = (corner) => withClickFlip(pf, () => original(corner))
    }
    const last = pageEls.length - 1
    // StPageFlip assumes hard covers. When a soft cover closes, the page under the curl is the cover
    // itself, so nothing hides the cover's inside page in the area the curl has uncovered (a normal turn
    // paints the next page there); it stays fully drawn, then vanishes at the end. Each frame, cut exactly
    // that uncovered area (the library's own fold geometry) out of the inside page, so it disappears along
    // the fold line like any other page. Works for button turns and for drags.
    const insideFront = pageEls[1]?.firstElementChild as HTMLElement | null
    const insideBack = pageEls[pageEls.length - 2]?.firstElementChild as HTMLElement | null
    let clipped: HTMLElement | null = null
    type Pt = { x: number; y: number } | null
    const fcInternals = pf.getFlipController() as unknown as {
      calc: { getDirection(): number; getBottomClipArea(): Pt[] } | null
    }
    const syncCoverClip = () => {
      const calc = fcInternals.calc
      const cur = pf.getCurrentPageIndex()
      let target: HTMLElement | null = null
      let front = false
      if (calc && pf.getOrientation() === 'landscape') {
        const dir = calc.getDirection()
        if (dir === 1 && (cur === 1 || cur === 2)) {
          target = insideFront
          front = true
        } else if (dir === 0 && cur >= last - 2 && cur < last) target = insideBack
      }
      if (clipped && clipped !== target) {
        clipped.style.clipPath = ''
        clipped = null
      }
      if (!target || !calc) return
      const { pageWidth: w, height: h } = pf.getBoundsRect()
      // Fold geometry is measured from the spine; the front cover's inside page is a left-hand page.
      const pts = calc
        .getBottomClipArea()
        .filter((p): p is { x: number; y: number } => p !== null)
        .map((p) => `${(front ? w - p.x : p.x).toFixed(1)} ${p.y.toFixed(1)}`)
      if (pts.length < 3) return
      target.style.clipPath = `path(evenodd, 'M0 0H${w.toFixed(1)}V${h.toFixed(1)}H0Z M${pts.join(' L')}Z')`
      clipped = target
    }
    const render = pf.getRender() as unknown as { drawFrame(): void }
    const drawFrame = render.drawFrame.bind(render)
    render.drawFrame = () => {
      drawFrame()
      syncCoverClip()
    }
    // A turn that will complete has started (click, key, swipe, or a drag released past the spine).
    // Only now does the book slide off its cover position and the page sound play: a partial drag that
    // springs back leaves the book where it is, and stays silent.
    const onTurnStart = () => {
      const p = pf.getCurrentPageIndex()
      if (p === 0 || p >= last) setLeavingCover(true)
      cb.current.onTurn()
    }
    if (!reducedMotion) naturalTurns(pf, onTurnStart)
    // No hover "peel" on the covers: the closed book shouldn't look like it is trying to open by itself.
    // Inner pages keep it as a hint that their corners can be dragged.
    const fc = pf.getFlipController() as unknown as { showCorner(p: unknown): void }
    const showCorner = fc.showCorner.bind(fc)
    fc.showCorner = (pos) => {
      const page = pf.getCurrentPageIndex()
      if (page === 0 || page >= pf.getPageCount() - 1) return
      showCorner(pos)
    }
    flipRef.current = pf

    const publish = () => {
      const next: BookState = {
        page: pf.getCurrentPageIndex(),
        orientation: pf.getOrientation(),
        bounds: pf.getBoundsRect(),
      }
      setState(next)
      setLeavingCover(false)
      setClosing(null)
      setJumpTo(null)
      cb.current.onState(next)
    }
    pf.on('changeState', (e) => {
      // Reduced motion has no turn animation (and so no onTurnStart); react to the state instead.
      if (reducedMotion && e.data === 'flipping') onTurnStart()
      // Pause demo videos while a page moves, so every frame of the turn is drawn smoothly.
      for (const v of host.querySelectorAll('video')) {
        if (e.data === 'read') {
          if (v.dataset.resume) {
            delete v.dataset.resume
            void v.play().catch(() => {})
          }
        } else if (!v.paused) {
          v.dataset.resume = '1'
          v.pause()
        }
      }
      if (e.data === 'read') {
        setLeavingCover(false)
        setClosing(null)
        setJumpTo(null)
        // A chapter jump clicked mid-turn: do it now that the page has landed.
        const target = pendingRef.current
        pendingRef.current = null
        if (target !== null && target !== pf.getCurrentPageIndex()) setTimeout(() => flipToRef.current(target), 0)
      }
      // Turning back onto the front cover, or forward onto the back cover, in the two-page view. The
      // library sets up the turn right after this event (for drags), so read its direction a tick later.
      if ((e.data === 'flipping' || e.data === 'user_fold') && pf.getOrientation() === 'landscape') {
        queueMicrotask(() => {
          const dir = (pf.getFlipController() as unknown as { calc: { getDirection(): number } | null }).calc?.getDirection()
          const now = pf.getCurrentPageIndex()
          // Keep a closing state already set by flipTo (e.g. 'jump').
          if (dir === 1 && now <= 2) setClosing((c) => c ?? 'front')
          else if (dir === 0 && now >= last - 2 && now < last) setClosing((c) => c ?? 'back')
        })
      }
    })
    pf.on('init', () => {
      publish()
      requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)))
    })
    pf.on('flip', publish)
    pf.on('changeOrientation', () => {
      softenCovers() // the library rebuilds its spreads (and re-hardens the covers) on a layout change
      publish()
    })
    pf.on('update', publish)

    // Touch: the page follows the finger, and the library never sees the touch. Its own handling blocks
    // scrolling everywhere on the book and misreads swipe direction in single-page mode. Sideways moves
    // turn the page; up/down moves are left to the browser, so the website and long pages scroll normally.
    // Thumbs swipe in an arc, so anything up to about 60 degrees off horizontal counts as sideways, and the
    // browser's scroll is stopped for it. A tap near the page's left or right edge turns it too; taps on
    // links, buttons and photos are theirs.
    const turner = pf.getFlipController() as unknown as FlipInternals & { start(p: Point): boolean }
    const renderer = pf.getRender() as unknown as { finishAnimation(): void }
    interface Touch0 {
      x: number
      y: number
      t: number
      /** 1 = forward, -1 = back, 0 = not decided yet. */
      dir: 0 | 1 | -1
      bottom: boolean
      pos: Point
      dx: number
      speed: number
      lastX: number
      lastT: number
    }
    let touch: Touch0 | null = null
    let lastTouchAt = 0

    const settle = (complete: boolean) => {
      const t = touch
      touch = null
      if (!t?.dir || reducedMotion || !turner.calc) return
      const { pageWidth, height } = pf.getBoundsRect()
      turner.animateFlippingTo(t.pos, { x: complete ? -pageWidth : pageWidth, y: t.bottom ? height : 0 }, complete)
    }
    const onTouchStart = (e: TouchEvent) => {
      e.stopPropagation()
      lastTouchAt = Date.now()
      if (e.touches.length !== 1) return settle(false) // a second finger means pinch-zoom
      const { clientX: x, clientY: y } = e.touches[0]
      const now = performance.now()
      touch = { x, y, t: now, dir: 0, bottom: true, pos: { x: 0, y: 0 }, dx: 0, speed: 0, lastX: x, lastT: now }
    }
    const onTouchMove = (e: TouchEvent) => {
      if (!touch) return
      e.stopPropagation()
      const p = e.touches[0]
      const dx = p.clientX - touch.x
      const dy = p.clientY - touch.y
      const now = performance.now()
      if (now > touch.lastT) touch.speed = 0.6 * ((p.clientX - touch.lastX) / (now - touch.lastT)) + 0.4 * touch.speed
      touch.lastX = p.clientX
      touch.lastT = now
      touch.dx = dx
      if (!touch.dir) {
        // The browser commits to scrolling on the first real movement, so decide just as early.
        if (Math.hypot(dx, dy) < 4) return
        // Not cancelable: the page is already scrolling, so this gesture belongs to the scroll.
        if (Math.abs(dx) < Math.abs(dy) * 0.55 || coverFlipRef.current || !e.cancelable) {
          touch = null
          return
        }
        e.preventDefault()
        const dir = dx < 0 ? 1 : -1
        if (!reducedMotion) {
          // Still turning from the last swipe? Land that page now, so quick swipes are never ignored.
          renderer.finishAnimation()
          const b = pf.getBoundsRect()
          const host = mount.getBoundingClientRect()
          touch.bottom = touch.y - host.top - b.top > b.height / 2
          const started = turner.start({
            x: dir === 1 ? b.left + b.pageWidth * 2 - 10 : 10,
            y: b.top + (touch.bottom ? b.height - 2 : 1),
          })
          if (!started) {
            touch = null // already at the first or last page
            return
          }
          turner.setState('user_fold')
        }
        touch.dir = dir
      }
      if (e.cancelable) e.preventDefault() // no scrolling while a page is turning
      if (reducedMotion) return
      const { pageWidth, height } = pf.getBoundsRect()
      const moved = Math.max(0, -dx * touch.dir)
      // One page on screen: the fold stays under the finger. Two pages: the corner does. Turning back with
      // one page, the sheet is off the left edge until halfway, so start there: its edge follows the finger.
      const portrait = pf.getOrientation() === 'portrait'
      const from = portrait && touch.dir === -1 ? 0 : pageWidth - 2
      const gain = portrait && touch.dir === 1 ? 1.8 : 1.15
      const x = Math.max(-pageWidth + 2, from - moved * gain)
      const lift = Math.min(height * 0.22, Math.max(2, moved * 0.16 + (touch.bottom ? -dy : dy) * 0.35))
      touch.pos = { x, y: touch.bottom ? height - lift : lift }
      turner.do(touch.pos)
    }
    const onTouchEnd = (e: TouchEvent) => {
      lastTouchAt = Date.now()
      if (!touch) return
      e.stopPropagation()
      const { dir, dx, speed, x, y, t } = touch
      if (!dir) {
        const el = e.target as HTMLElement
        const end = e.changedTouches[0]
        const tap = performance.now() - t < 350 && Math.hypot(end.clientX - x, end.clientY - y) < 10
        touch = null
        if (!tap || coverFlipRef.current || pf.getState() !== 'read' || el.closest('a, button, video')) return
        if ((window.visualViewport?.scale ?? 1) > 1.05) return // zoomed in to read
        const b = pf.getBoundsRect()
        const at = ui.getMousePos(x, y).x - b.left
        const portrait = pf.getOrientation() === 'portrait'
        const page = pf.getCurrentPageIndex()
        // The visible paper: one page on the right of the spread, except a closed back cover (left) or a spread.
        const left = portrait || page === 0 ? b.pageWidth : 0
        const width = portrait || page === 0 || page >= last ? b.pageWidth : b.pageWidth * 2
        const zone = Math.min(b.pageWidth * 0.26, 130)
        const from = at - left
        if (from < 0 || from > width) return
        if (from > width - zone && page < last) {
          e.preventDefault() // no click on whatever the turn uncovers
          pf.flipNext()
        } else if (from < zone && page > 0) {
          e.preventDefault()
          pf.flipPrev()
        }
        return
      }
      const { pageWidth } = pf.getBoundsRect()
      const toward = -dx * dir
      const flick = -speed * dir
      // A quick flick turns the page; a slow drag must cross a third of it. Flicking back cancels.
      const complete = flick > -0.15 && (toward > pageWidth * 0.25 || (flick > 0.2 && toward > 18))
      if (reducedMotion && complete) {
        touch = null
        if (dir === 1) pf.flipNext()
        else pf.flipPrev()
        return
      }
      settle(complete)
    }
    const onTouchCancel = (e: TouchEvent) => {
      e.stopPropagation()
      settle(false)
    }
    // After a tap, phones send imitation mouse moves; without this they'd leave a page corner folded up.
    const onGhostMouse = (e: MouseEvent) => {
      if (Date.now() - lastTouchAt < 1000) e.stopImmediatePropagation()
    }
    mount.addEventListener('touchstart', onTouchStart, { capture: true, passive: true })
    mount.addEventListener('touchmove', onTouchMove, { capture: true, passive: false })
    mount.addEventListener('touchend', onTouchEnd, { capture: true, passive: false })
    mount.addEventListener('touchcancel', onTouchCancel, { capture: true, passive: true })
    window.addEventListener('mousemove', onGhostMouse, true)
    mount.addEventListener('mousedown', onGhostMouse, true)

    // The library re-measures on window resize; read its new geometry once it has.
    let raf = 0
    const onResize = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(publish)
    }
    window.addEventListener('resize', onResize)
    document.addEventListener('fullscreenchange', onResize)

    return () => {
      mount.removeEventListener('touchstart', onTouchStart, { capture: true })
      mount.removeEventListener('touchmove', onTouchMove, { capture: true })
      mount.removeEventListener('touchend', onTouchEnd, { capture: true })
      mount.removeEventListener('touchcancel', onTouchCancel, { capture: true })
      window.removeEventListener('mousemove', onGhostMouse, true)
      mount.removeEventListener('mousedown', onGhostMouse, true)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('fullscreenchange', onResize)
      cancelAnimationFrame(raf)
      flipRef.current = null
      pf.destroy()
    }
    // Built once; page content updates flow through the portals instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Run a programmatic turn (see withClickFlip). */
  const programmatic = (fn: (pf: PageFlip) => void) => {
    const pf = flipRef.current
    if (pf) withClickFlip(pf, () => fn(pf))
  }

  const tiltRef = useRef<HTMLDivElement>(null)
  const bookRef = useRef<HTMLDivElement>(null)
  const coverFlipRef = useRef(false)

  /**
   * Front cover <-> back cover: a closed book doesn't open into a spread to get there; it is turned
   * over. Rotate the book about the cover's own centre to edge-on, switch cover while it's edge-on
   * (instantly, with no slide), and rotate back flat in the same spot.
   */
  const coverFlip = (pf: PageFlip, page: number) => {
    const tilt = tiltRef.current
    const book = bookRef.current
    const lastPage = pages.length - 1
    const commit = () => {
      const next = { page: pf.getCurrentPageIndex(), orientation: pf.getOrientation(), bounds: pf.getBoundsRect() }
      setState(next)
      setClosing(null)
      setJumpTo(null)
      setLeavingCover(false)
      cb.current.onState(next)
    }
    if (!tilt || !book || reducedMotion) {
      pf.turnToPage(page)
      commit()
      return
    }
    coverFlipRef.current = true
    cb.current.onTurn()
    const b = pf.getBoundsRect()
    const portrait = pf.getOrientation() === 'portrait'
    // Centre of the visible cover, in the book's own coordinates: the front cover (and every page in
    // single-page mode) sits on the right half of the spread, the back cover on the left half.
    const originFor = (p: number) =>
      `${(portrait || p === 0 ? b.left + b.pageWidth * 1.5 : b.left + b.pageWidth / 2).toFixed(1)}px 50%`
    const from = pf.getCurrentPageIndex()
    const sign = page === lastPage ? -1 : 1 // to the back: turn over to the left; to the front: to the right
    const HALF = 360
    tilt.style.transformOrigin = originFor(from)
    const out = tilt.animate(
      [{ transform: 'perspective(2200px) rotateY(0deg)' }, { transform: `perspective(2200px) rotateY(${90 * sign}deg)` }],
      { duration: HALF, easing: 'cubic-bezier(0.55, 0, 0.85, 0.4)', fill: 'forwards' },
    )
    out.onfinish = () => {
      // Edge-on: switch cover without the usual glide, then turn the book back down flat.
      book.style.transition = 'none'
      pf.turnToPage(page)
      commit()
      requestAnimationFrame(() => requestAnimationFrame(() => (book.style.transition = '')))
      tilt.style.transformOrigin = originFor(page)
      const back = tilt.animate(
        [{ transform: `perspective(2200px) rotateY(${-90 * sign}deg)` }, { transform: 'perspective(2200px) rotateY(0deg)' }],
        { duration: HALF, easing: 'cubic-bezier(0.15, 0.6, 0.45, 1)' },
      )
      out.cancel()
      back.onfinish = () => {
        coverFlipRef.current = false
        tilt.style.transformOrigin = ''
      }
    }
  }

  const flipToRef = useRef<(page: number) => void>(() => {})
  useImperativeHandle(ref, () => ({
    flipTo: (page) => flipToRef.current(page),
    next: () => !coverFlipRef.current && programmatic((p) => p.flipNext()),
    prev: () => !coverFlipRef.current && programmatic((p) => p.flipPrev()),
  }))
  flipToRef.current = (page: number) => {
    const pf = flipRef.current
    if (!pf) return
    if (coverFlipRef.current) return
    // Mid-turn, the library would combine the two turns and can land on the wrong page; wait instead.
    if (pf.getState() !== 'read') {
      pendingRef.current = page
      return
    }
    if (page === pf.getCurrentPageIndex()) return
    // Jumping straight onto a cover (e.g. "Back to the cover") closes the book in one turn: show
    // only that cover's half of the book while it swings shut, as for a normal closing turn.
    const lastPage = pages.length - 1
    const from = pf.getCurrentPageIndex()
    if ((page === 0 && from >= lastPage) || (page === lastPage && from === 0)) {
      coverFlip(pf, page)
      return
    }
    if (pf.getOrientation() === 'landscape') {
      if (page === 0) setClosing('front')
      else if (page === lastPage) setClosing('back')
    }
    if (reducedMotion) pf.turnToPage(page)
    else programmatic((p) => p.flip(page))
    if (reducedMotion) {
      const next = { page: pf.getCurrentPageIndex(), orientation: pf.getOrientation(), bounds: pf.getBoundsRect() }
      setState(next)
      setClosing(null)
      setJumpTo(null)
      cb.current.onState(next)
    }
  }

  // On a hard cover the library shows a single page on one side of the spread; slide the whole book
  // so the closed volume sits in the middle, and glides open as the cover turns.
  const last = pages.length - 1
  const pw = state.bounds?.pageWidth ?? 0
  // The closed book (either cover) sits left of centre, leaving the desk visible beside it; it glides
  // to the middle as it opens into a spread. In single-page mode it simply fills the width.
  const onCover = state.orientation === 'landscape' && !leavingCover
  const W = mountRef.current?.clientWidth ?? 0
  // Near the left edge of the desk, with a small margin (at least 40px or 6% of the width).
  const coverCentre = pw / 2 + Math.max(40, W * 0.06)
  const frontShift = coverCentre - (W / 2 + pw / 2)
  const backShift = coverCentre - (W / 2 - pw / 2)
  const shift =
    state.orientation === 'landscape' && jumpTo
      ? jumpTo === 'front'
        ? frontShift
        : backShift
      : onCover
        ? state.page === 0
          ? frontShift
          : state.page >= last
            ? backShift
            : 0
        : 0
  // Lying on the desk, a closed book sits at a slight, casual angle; it straightens as it opens.
  const angle = (onCover && (state.page === 0 || state.page >= last)) || (jumpTo && state.orientation === 'landscape') ? -2.2 : 0

  return (
    <div
      ref={bookRef}
      className={`pb-book ${ready ? 'pb-book--ready' : ''}`}
      style={{ transform: `translateX(${shift}px) rotate(${angle}deg)` }}
    >
      <div ref={tiltRef} className="pb-tilt">
        <div ref={mountRef} className="pb-mount" data-orientation={state.orientation} />
        {overlay({ ...state, closing })}
      </div>
      {pageEls.map((el, i) => createPortal(renderPage(pages[i], i), el, String(i)))}
    </div>
  )
})

/** Length of a full page turn, in ms. A real page takes a little under a second. */
const TURN_MS = 1050

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const easeOut = (t: number) => 1 - (1 - t) ** 3

type Point = { x: number; y: number }
/** The parts of StPageFlip's internal Flip controller that naturalTurns() replaces (names verified in 2.0.7). */
interface FlipInternals {
  calc: { getDirection(): number } | null
  app: { turnToPrevPage(): void; turnToNextPage(): void }
  render: {
    startAnimation(frames: (() => void)[], duration: number, done: () => void): void
    setBottomPage(p: null): void
    setFlippingPage(p: null): void
    clearShadow(): void
    getRect(): { pageWidth: number; height: number }
  }
  do(p: Point): void
  setState(s: string): void
  reset(): void
  animateFlippingTo(start: Point, dest: Point, isTurned: boolean, needReset?: boolean): void
}

/**
 * StPageFlip animates the page corner along a straight line at constant speed, which looks mechanical.
 * This replaces that path: the corner rises in an arc like real paper, a turn eases in and out, a page
 * released after dragging keeps its momentum and settles, and a full turn takes the same time on any
 * screen size. The completion logic is the library's own, unchanged.
 */
function naturalTurns(pf: PageFlip, onTurnStart: () => void) {
  const fc = pf.getFlipController() as unknown as FlipInternals
  const original = fc.animateFlippingTo
  fc.animateFlippingTo = function (start: Point, dest: Point, isTurned: boolean, needReset = true) {
    // The small corner fold shown on hover uses this too (without a reset). It must stay short, or it
    // keeps running after the visitor grabs the page and fights the drag; leave it to the library.
    if (!needReset) return original.call(this, start, dest, isTurned, needReset)
    const { pageWidth, height } = this.render.getRect()
    // Turning back with one page showing: the first half of the path is off screen, so skip it.
    if (isTurned && pf.getOrientation() === 'portrait' && this.calc?.getDirection() === 1 && start.x > 0) {
      start = { x: -1, y: start.y }
    }
    const released = pf.getState() === 'user_fold' // finishing a drag rather than a click or key
    const span = Math.min(1, Math.hypot(dest.x - start.x, dest.y - start.y) / (pageWidth * 2))
    const duration = TURN_MS * Math.max(released ? 0.3 : 0.55, span)
    const ease = released ? easeOut : easeInOut
    if (isTurned) onTurnStart()

    // Arc: the corner bows toward the middle of the page (down from a top corner, up from a bottom one).
    const lift = (start.y < height / 2 ? 1 : -1) * height * 0.16 * span * (released ? 0.5 : 1)
    const ctrl = { x: (start.x + dest.x) / 2, y: (start.y + dest.y) / 2 + lift * 2 }
    const point = (t: number): Point => ({
      x: (1 - t) ** 2 * start.x + 2 * (1 - t) * t * ctrl.x + t ** 2 * dest.x,
      y: (1 - t) ** 2 * start.y + 2 * (1 - t) * t * ctrl.y + t ** 2 * dest.y,
    })

    // One frame per display refresh, positioned along the eased curve.
    const count = Math.max(2, Math.round(duration / (1000 / 60)))
    const frames: (() => void)[] = []
    for (let i = 0; i <= count; i++) {
      const p = point(ease(i / count))
      frames.push(() => this.do(p))
    }

    this.render.startAnimation(frames, duration, () => {
      if (!this.calc) return
      if (isTurned) {
        if (this.calc.getDirection() === 1) this.app.turnToPrevPage()
        else this.app.turnToNextPage()
      }
      if (needReset) {
        this.render.setBottomPage(null)
        this.render.setFlippingPage(null)
        this.render.clearShadow()
        this.setState('read')
        this.reset()
      }
    })
  }
}

/** Lifts the library's "turn from the corners only" rule while `fn` runs. */
function withClickFlip(pf: PageFlip, fn: () => void) {
  const settings = pf.getSettings()
  const before = settings.disableFlipByClick
  settings.disableFlipByClick = false
  try {
    fn()
  } finally {
    settings.disableFlipByClick = before
  }
}

export default BookContainer
