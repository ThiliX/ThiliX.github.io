import { lazy, Suspense, useMemo, useState } from 'react'
import { ArrowUpRight, BookOpen, LayoutGrid } from 'lucide-react'
import { projects } from '../data/projects'
import { profile } from '../data/profile'
import Section from '../components/Section'
import Reveal from '../components/Reveal'
import ProjectCard from '../components/ProjectCard'

// The book (and its page-flip library) loads only when the section needs it.
const ProjectBook = lazy(() => import('../components/project-book/ProjectBook'))

const ALL = 'All'
type View = 'book' | 'list'
const VIEW_KEY = 'projects-view'

function loadView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'book'
  } catch {
    return 'book'
  }
}

const GITHUB_LINK = (
  <Reveal className="mt-10 flex justify-center">
    <a
      href={`${profile.links.github}?tab=repositories`}
      target="_blank"
      rel="noopener noreferrer"
      className="group inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-accent"
    >
      See all my repositories on GitHub
      <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  </Reveal>
)

export default function Projects() {
  const [filter, setFilter] = useState(ALL)
  const [view, setView] = useState<View>(loadView)

  const chooseView = (v: View) => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // Storage can be blocked; the choice still applies for this visit.
    }
  }

  // Only offer technologies shared by at least two projects, most used first.
  const technologies = useMemo(() => {
    const counts = new Map<string, number>()
    for (const t of projects.flatMap((p) => p.tech)) counts.set(t, (counts.get(t) ?? 0) + 1)
    return [...counts]
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([t]) => t)
  }, [])
  const showFilter = view === 'list' && technologies.length >= 2

  const visible = filter === ALL ? projects : projects.filter((p) => p.tech.includes(filter))
  const featured = visible.filter((p) => p.featured)
  const others = visible.filter((p) => !p.featured)

  return (
    <Section
      id="projects"
      index="02"
      eyebrow="Projects"
      title="Things I've built"
      lead="From a self-hostable monitoring tool to a portfolio that boots like a 2000s PC. Each project links to its source code, and live demos where available."
      after={
        view === 'book' && (
          <>
            {/* The desk spans the full page width and one screen height. */}
            <Suspense fallback={<div className="h-[calc(100svh-4rem)] min-h-[560px] bg-surface-2" aria-hidden="true" />}>
              <ProjectBook />
            </Suspense>
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">{GITHUB_LINK}</div>
          </>
        )
      }
    >
      <Reveal className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div role="group" aria-label="Project view" className="inline-flex rounded-full border border-line p-1">
          {(
            [
              ['book', 'Book', BookOpen],
              ['list', 'List', LayoutGrid],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => chooseView(v)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                view === v ? 'bg-accent text-accent-fg' : 'text-muted hover:text-fg'
              }`}
            >
              <Icon className="size-3.5" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
        {view === 'book' && (
          <p className="text-xs text-subtle">
            <span className="[@media(pointer:coarse)]:hidden">Turn the pages: drag a corner, click an edge or use ← →</span>
            <span className="hidden [@media(pointer:coarse)]:inline">Swipe sideways, or tap the left or right side of a page</span>
          </p>
        )}
      </Reveal>

      {view === 'book' ? null : (
        <>
          {showFilter && (
            <div role="group" aria-label="Filter projects by technology" className="mb-8 flex flex-wrap gap-2">
              {[ALL, ...technologies].map((tech) => {
                const active = filter === tech
                return (
                  <button
                    key={tech}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(tech)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      active ? 'border-accent bg-accent text-accent-fg' : 'border-line text-muted hover:border-line-strong hover:text-fg'
                    }`}
                  >
                    {tech}
                  </button>
                )
              })}
            </div>
          )}

          {featured.length > 0 && (
            <ul className="mb-6 grid gap-6">
              {featured.map((project) => (
                <li key={project.id}>
                  <ProjectCard project={project} />
                </li>
              ))}
            </ul>
          )}

          {others.length > 0 && (
            <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {others.map((project) => (
                <li key={project.id}>
                  <ProjectCard project={project} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {view === 'list' && GITHUB_LINK}

    </Section>
  )
}
