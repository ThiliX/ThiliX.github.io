import { ArrowRight, RotateCcw } from 'lucide-react'
import { profile } from '../../../data/profile'
import { useBook } from '../BookContext'

/** Front cover: an editorial composition with the title as the hero. */
export function FrontCover() {
  const { next } = useBook()
  return (
    <div className="pb-cover">
      <span className="pb-cover__ring" aria-hidden="true" />
      <span className="pb-cover__dots" aria-hidden="true" />
      <div className="pb-cover__inner">
        <p className="pb-cover__top">
          <span>{profile.brand}</span>
          <span>Vol. 01</span>
        </p>
        <h3 className="pb-cover__title">
          <span className="pb-cover__the">The</span>
          ThiliX
          <br />
          Codex
        </h3>
        <p className="pb-cover__sub">Software projects by {profile.name}, 2026 — present</p>
        <button type="button" className="pb-cover__open" onClick={next}>
          Open the codex <ArrowRight aria-hidden="true" />
        </button>
      </div>
      <span className="pb-cover__vert" aria-hidden="true">
        Full-stack · AI · Cloud · DevOps
      </span>
    </div>
  )
}

/** Back cover. */
export function BackCover() {
  const { goTo } = useBook()
  return (
    <div className="pb-cover pb-cover--back">
      <span className="pb-cover__dots pb-cover__dots--back" aria-hidden="true" />
      <div className="pb-cover__inner pb-cover__inner--back">
        <p className="pb-cover__end">Every project has a story.</p>
        <p className="pb-cover__top pb-cover__top--center">
          <span>{profile.brand}</span>
          <span>The ThiliX Codex · Vol. 01</span>
        </p>
        <button type="button" className="pb-cover__open pb-cover__open--ghost" onClick={() => goTo(0)}>
          <RotateCcw aria-hidden="true" /> Back to the cover
        </button>
      </div>
    </div>
  )
}
