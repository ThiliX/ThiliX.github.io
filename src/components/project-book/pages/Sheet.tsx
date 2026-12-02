import type { ReactNode } from 'react'

/**
 * Shared frame for inner pages: matte black stock, a running label and a page number.
 * Odd pages are left-hand pages in the two-page view; the gutter shading and folio follow in CSS.
 */
export default function Sheet({
  index,
  label,
  className = '',
  aside,
  children,
}: {
  index: number
  label?: string
  className?: string
  /** Sideways caption in the page's outer margin. */
  aside?: string
  children: ReactNode
}) {
  return (
    <div className={`pb-leaf ${index % 2 ? 'pb-leaf--odd' : 'pb-leaf--even'} ${className}`}>
      <div className="pb-leaf__inner">
        {aside && (
          <span className="pb-vert" aria-hidden="true">
            {aside}
          </span>
        )}
        <div className="pb-leaf__body">{children}</div>
        <div className="pb-leaf__foot" aria-hidden="true">
          <span>{String(index).padStart(2, '0')}</span>
          {label && <span>{label}</span>}
        </div>
      </div>
    </div>
  )
}
