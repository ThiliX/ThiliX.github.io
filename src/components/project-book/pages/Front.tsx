import { projects } from '../../../data/projects'
import Sheet from './Sheet'
import { useBook } from '../BookContext'
import { chapters, pad, techCount } from '../chapters'

/** Page 1: a short editor's note with two real numbers and how to turn the pages. */
export function IntroPage({ index }: { index: number }) {
  return (
    <Sheet index={index} label="Introduction" className="pb-intro">
      <span className="pb-arc pb-arc--intro" aria-hidden="true" />
      <p className="pb-kicker">Editor's note</p>
      <h3 className="pb-display">
        Ideas,
        <br />
        <em>shipped.</em>
      </h3>
      <p className="pb-lede">
        From a self-hostable monitoring tool to a portfolio that boots like a 2000s PC. Each project links to its source code, and
        live demos where available.
      </p>
      <dl className="pb-stats">
        <div>
          <dt>Projects</dt>
          <dd>{pad(projects.length)}</dd>
        </div>
        <div>
          <dt>Technologies</dt>
          <dd>{techCount}</dd>
        </div>
      </dl>
      <p className="pb-hint">
        <span className="pb-fine">Drag a corner</span>
        <span className="pb-fine">Click a page edge</span>
        <span className="pb-coarse">Swipe or tap a page's side</span>
        <span className="pb-coarse">Tap a photo to enlarge it</span>
        <span className="pb-fine">
          <kbd>←</kbd> <kbd>→</kbd>
        </span>
      </p>
    </Sheet>
  )
}

/** Page 2: contents, each entry jumps to its spread. */
export function ContentsPage({ index }: { index: number }) {
  const { goTo } = useBook()
  return (
    <Sheet index={index} label="Contents">
      <p className="pb-kicker">Contents</p>
      <h3 className="pb-display pb-display--sm">In this issue</h3>
      <nav aria-label="Projects in the book">
        <ol className="pb-toc">
          {chapters.map((c) => (
            <li key={c.id}>
              <button type="button" className="pb-toc__entry" onClick={() => goTo(c.page)}>
                <span className="pb-toc__no">{pad(c.no)}</span>
                <span className="pb-toc__text">
                  <span className="pb-toc__title">{c.title}</span>
                  <span className="pb-toc__kicker">{c.kicker}</span>
                </span>
                <span className="pb-toc__page">
                  <span className="sr-only">page </span>
                  {pad(c.page)}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
    </Sheet>
  )
}
