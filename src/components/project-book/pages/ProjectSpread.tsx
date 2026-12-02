import { ArrowUpRight, Maximize2, Play } from 'lucide-react'
import type { Project } from '../../../data/projects'
import { asset } from '../../../lib/asset'
import { usePlayWhenVisible } from '../../../hooks/usePlayWhenVisible'
import { GitHubIcon } from '../../BrandIcons'
import Sheet from './Sheet'
import { pad } from '../chapters'
import { mediaFor, useLightbox } from '../Lightbox'

/** Splits a summary into its first sentence (the lede) and the rest. */
function splitSummary(text: string): [string, string] {
  const m = text.match(/^(.*?[.!?])\s+(.*)$/s)
  return m ? [m[1], m[2]] : [text, '']
}

function Video({ project }: { project: Project }) {
  const { ref } = usePlayWhenVisible()
  return (
    <video
      ref={ref}
      src={asset(project.video!)}
      poster={project.image ? asset(project.image) : undefined}
      aria-hidden="true"
      width={1920}
      height={1080}
      muted
      loop
      playsInline
      preload="none"
      tabIndex={-1}
    />
  )
}

/** The main visual. Clicking it opens the full-size viewer. */
function Visual({ project, no }: { project: Project; no: number }) {
  const openLightbox = useLightbox()
  const media = mediaFor(project)

  if (media.length === 0) {
    return (
      <figure className="pb-figure">
        <div className="pb-plate" aria-hidden="true">
          <span className="pb-plate__disc" />
          <span className="pb-plate__label">Built with</span>
          <span className="pb-plate__stack">
            {project.tech.slice(0, 3).map((t) => (
              <span key={t}>{t}</span>
            ))}
          </span>
        </div>
        <figcaption>
          <span>Plate {pad(no)}</span> {project.category}
        </figcaption>
      </figure>
    )
  }

  return (
    <figure className="pb-figure">
      <button
        type="button"
        className={`pb-figure__frame ${project.video ? 'pb-figure__frame--video' : ''}`}
        onClick={() => openLightbox(media, 0)}
        aria-label={`View ${media[0].caption} full size`}
      >
        {project.video ? (
          <Video project={project} />
        ) : (
          <img src={asset(project.image!)} alt="" width={1600} height={1000} loading="lazy" decoding="async" />
        )}
        <span className="pb-zoom" aria-hidden="true">
          {project.video ? <Play /> : <Maximize2 />}
          {project.video ? 'Watch' : 'View'}
        </span>
      </button>

      {media.length > 1 && (
        <ul className="pb-thumbs" aria-label={`More from ${project.name}`}>
          {media.slice(1).map((m, i) => (
            <li key={m.src}>
              <button type="button" onClick={() => openLightbox(media, i + 1)} aria-label={`View ${m.caption} full size`}>
                <img src={m.src} alt="" loading="lazy" decoding="async" width={960} height={600} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <figcaption>
        <span>Fig. {pad(no)}</span> {project.video ? 'Demo recording' : 'Screenshot'} ·{' '}
          <span className="pb-fine">click</span>
          <span className="pb-coarse">tap</span> to enlarge
      </figcaption>
    </figure>
  )
}

/** Left page: the big number, the title, the visual and the lede. */
export function ShowcasePage({ index, project, no }: { index: number; project: Project; no: number }) {
  const [lede] = splitSummary(project.summary)
  return (
    <Sheet index={index} label={project.name} className="pb-showcase" aside={project.category}>
      <article aria-labelledby={`pb-${project.id}`}>
        <header className="pb-showcase__head">
          <span className="pb-bignum" aria-hidden="true">
            {pad(no)}
          </span>
          <div className="pb-showcase__titles">
            <p className="pb-kicker">
              {project.year}
              {project.status ? ` · ${project.status}` : ''}
            </p>
            <h3 className={`pb-title ${project.name.length > 16 ? 'pb-title--long' : ''}`} id={`pb-${project.id}`}>
              {project.name}
            </h3>
          </div>
        </header>
        <Visual project={project} no={no} />
        <p className="pb-quote">{lede}</p>
      </article>
    </Sheet>
  )
}

/** Right page: the story, how it's built, technology and links. */
export function NotesPage({ index, project, no }: { index: number; project: Project; no: number }) {
  const [, rest] = splitSummary(project.summary)
  return (
    <Sheet index={index} label={project.category} className="pb-notes">
      <span className="pb-arc" aria-hidden="true" />
      {rest && <p className="pb-story">{rest}</p>}

      {project.features.length > 0 && (
        <section aria-label={`${project.name} key features`}>
          <h4 className="pb-label">How it's built</h4>
          <ol className="pb-feats">
            {project.features.map((f, i) => (
              <li key={f}>
                <span className="pb-feats__no" aria-hidden="true">
                  {pad(i + 1)}
                </span>
                <span>{f}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {project.tech.length > 0 && (
        <ul className="pb-tags" aria-label={`${project.name} technology`}>
          {project.tech.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}

      <div className="pb-links">
        {project.repoUrl && (
          <a className="pb-btn" href={project.repoUrl} target="_blank" rel="noopener noreferrer">
            <GitHubIcon className="pb-btn__icon" /> Source
            <span className="sr-only"> code for {project.name} on GitHub (opens in a new tab)</span>
          </a>
        )}
        {project.demoUrl && (
          <a className="pb-btn pb-btn--accent" href={project.demoUrl} target="_blank" rel="noopener noreferrer">
            Live demo <ArrowUpRight className="pb-btn__icon" aria-hidden="true" />
            <span className="sr-only"> of {project.name} (opens in a new tab)</span>
          </a>
        )}
        {project.links?.map((l) => (
          <a key={l.href} className="pb-btn pb-btn--ghost" href={l.href} target="_blank" rel="noopener noreferrer">
            {l.label} <ArrowUpRight className="pb-btn__icon" aria-hidden="true" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ))}
      </div>
      <span className="sr-only">End of project {pad(no)}.</span>
    </Sheet>
  )
}
