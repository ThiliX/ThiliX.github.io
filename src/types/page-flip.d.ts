// Minimal types for the parts of StPageFlip (page-flip) the Codex uses. The package ships no typings.
declare module 'page-flip/dist/js/page-flip.module.js' {
  export type Orientation = 'portrait' | 'landscape'
  export type FlippingState = 'user_fold' | 'fold_corner' | 'flipping' | 'read'

  export interface FlipSetting {
    startPage?: number
    size?: 'fixed' | 'stretch'
    width: number
    height: number
    minWidth?: number
    maxWidth?: number
    minHeight?: number
    maxHeight?: number
    drawShadow?: boolean
    flippingTime?: number
    usePortrait?: boolean
    startZIndex?: number
    autoSize?: boolean
    maxShadowOpacity?: number
    showCover?: boolean
    mobileScrollSupport?: boolean
    clickEventForward?: boolean
    useMouseEvents?: boolean
    swipeDistance?: number
    showPageCorners?: boolean
    disableFlipByClick?: boolean
  }

  export interface PageRect {
    left: number
    top: number
    width: number
    height: number
    pageWidth: number
  }

  export interface FlipEvent<T> {
    data: T
    object: PageFlip
  }

  export class PageFlip {
    constructor(block: HTMLElement, settings: FlipSetting)
    loadFromHTML(items: HTMLElement[]): void
    destroy(): void
    update(): void
    flipNext(corner?: 'top' | 'bottom'): void
    flipPrev(corner?: 'top' | 'bottom'): void
    flip(page: number, corner?: 'top' | 'bottom'): void
    turnToPage(page: number): void
    getPageCount(): number
    getUI(): unknown
    getPage(index: number): unknown
    getCurrentPageIndex(): number
    getOrientation(): Orientation
    getBoundsRect(): PageRect
    getState(): FlippingState
    getSettings(): FlipSetting
    getFlipController(): unknown
    getRender(): unknown
    on(event: 'flip', cb: (e: FlipEvent<number>) => void): PageFlip
    on(event: 'changeOrientation', cb: (e: FlipEvent<Orientation>) => void): PageFlip
    on(event: 'changeState', cb: (e: FlipEvent<FlippingState>) => void): PageFlip
    on(event: 'init' | 'update', cb: (e: FlipEvent<{ page: number; mode: Orientation }>) => void): PageFlip
  }
}
