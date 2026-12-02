/**
 * Page plan for the projects book, built from src/data/projects.ts.
 *
 * Every project gets a two-page spread (a showcase page and a notes page), so adding a project to the
 * data file adds a spread, a contents entry and a chapter button automatically.
 *
 * Page indices start at 0 (the front cover). In the two-page view odd pages sit on the left and even
 * pages on the right. The total is always even, as the page-flip library needs for hard covers.
 */
import { projects, type Project } from '../../data/projects'

export type PageSpec =
  | { kind: 'cover' }
  | { kind: 'intro' }
  | { kind: 'contents' }
  | { kind: 'showcase'; project: Project; no: number }
  | { kind: 'notes'; project: Project; no: number }
  | { kind: 'back' }

export interface Chapter {
  id: string
  no: number
  title: string
  kicker: string
  page: number
}

export const pad = (n: number, width = 2) => String(n).padStart(width, '0')

const pages: PageSpec[] = [{ kind: 'cover' }, { kind: 'intro' }, { kind: 'contents' }]
const chapters: Chapter[] = []

projects.forEach((project, i) => {
  const no = i + 1
  chapters.push({ id: project.id, no, title: project.name, kicker: project.category, page: pages.length })
  pages.push({ kind: 'showcase', project, no }, { kind: 'notes', project, no })
})
pages.push({ kind: 'back' })

export { pages, chapters }

export const CONTENTS_PAGE = 2

/** The project chapter a page belongs to, or null for the cover, intro, contents and back cover. */
export function chapterForPage(page: number): Chapter | null {
  let found: Chapter | null = null
  for (const c of chapters) if (c.page <= page && page <= c.page + 1) found = c
  return found
}

/** Distinct technologies across all projects (a real number for the intro page). */
export const techCount = new Set(projects.flatMap((p) => p.tech)).size
