#!/usr/bin/env node
/**
 * Checks src/data/projects.ts before the site is built, so a broken project never reaches the live site.
 *
 *   npm run check-projects
 *
 * Errors (the build stops):   missing required fields, duplicate or malformed ids, files that don't
 *                             exist in /public, links that aren't https, a leading slash in file paths.
 * Warnings (the build goes on): things that will look worse in the book, e.g. very long text that
 *                             won't fit on a page, or large images and videos that slow the site down.
 *
 * Also runs automatically as part of `npm run build` (and so on every GitHub Pages deploy).
 */
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// Node 22.18+ reads the TypeScript data file directly (type stripping).
const { projects } = await import(pathToFileURL(path.join(root, 'src/data/projects.ts')).href)

const errors = []
const warnings = []
const kb = (bytes) => `${Math.round(bytes / 1024)} KB`

function checkFile(where, file, { maxBytes, kinds }) {
  if (typeof file !== 'string' || !file) return errors.push(`${where}: file path is empty`)
  if (file.startsWith('/')) errors.push(`${where}: "${file}" must not start with "/" (write "${file.slice(1)}")`)
  const ext = path.extname(file).toLowerCase()
  if (kinds && !kinds.includes(ext)) warnings.push(`${where}: "${file}" is ${ext || 'not'} a usual ${kinds.join('/')} file`)
  const full = path.join(root, 'public', file.replace(/^\//, ''))
  if (!existsSync(full)) return errors.push(`${where}: "${file}" was not found in /public`)
  const size = statSync(full).size
  if (maxBytes && size > maxBytes) warnings.push(`${where}: "${file}" is ${kb(size)} (aim for under ${kb(maxBytes)} so the book loads quickly)`)
}

const checkUrl = (where, url) => {
  if (typeof url !== 'string' || !/^https:\/\/[^\s]+\.[^\s]+/.test(url)) errors.push(`${where}: "${url}" is not a full https:// link`)
}

if (!Array.isArray(projects) || projects.length === 0) errors.push('projects.ts exports no projects')

const seen = new Set()
projects.forEach((p, i) => {
  const at = `Project ${i + 1}${p?.name ? ` (${p.name})` : ''}`

  // Required fields
  for (const key of ['id', 'name', 'category', 'year', 'summary']) {
    if (typeof p[key] !== 'string' || !p[key].trim()) errors.push(`${at}: "${key}" is required`)
  }
  if (!Array.isArray(p.features)) errors.push(`${at}: "features" must be a list (it can be empty: [])`)
  if (!Array.isArray(p.tech)) errors.push(`${at}: "tech" must be a list (it can be empty: [])`)

  // id: used for links like #servora, so it must be unique and URL-friendly
  if (typeof p.id === 'string') {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.id)) errors.push(`${at}: id "${p.id}" should be lowercase-with-dashes, e.g. "my-project"`)
    if (seen.has(p.id)) errors.push(`${at}: id "${p.id}" is used by another project`)
    seen.add(p.id)
  }
  if (typeof p.year === 'string' && !/^\d{4}$/.test(p.year)) errors.push(`${at}: year "${p.year}" should be four digits, e.g. "2026"`)

  // Fits on a book page
  if (p.name?.length > 30) warnings.push(`${at}: the name is ${p.name.length} characters; titles over ~30 get small in the book`)
  if (p.summary?.length > 420) warnings.push(`${at}: the summary is ${p.summary.length} characters; over ~420 may not fit on the page`)
  const firstSentence = p.summary?.match(/^.*?[.!?](\s|$)/)?.[0] ?? ''
  if (p.summary && !firstSentence) warnings.push(`${at}: start the summary with one short sentence (it becomes the headline line in the book)`)
  if (Array.isArray(p.features)) {
    if (p.features.length > 5) warnings.push(`${at}: ${p.features.length} features; the book page fits about 5`)
    p.features.forEach((f, j) => {
      if (typeof f !== 'string' || !f.trim()) errors.push(`${at}: feature ${j + 1} is empty`)
      else if (f.length > 170) warnings.push(`${at}: feature ${j + 1} is ${f.length} characters; keep features under ~170`)
    })
  }
  if (Array.isArray(p.tech) && p.tech.length > 12) warnings.push(`${at}: ${p.tech.length} technologies; ~10 fit nicely`)
  if (p.status && p.status.length > 24) warnings.push(`${at}: status "${p.status}" is long; keep it to a few words`)

  // Media
  if (p.image) checkFile(`${at} image`, p.image, { maxBytes: 400 * 1024, kinds: ['.webp', '.jpg', '.jpeg', '.png', '.avif'] })
  if (p.image && !p.imageAlt) warnings.push(`${at}: add "imageAlt" (a sentence describing the screenshot) for screen readers`)
  if (p.video) {
    checkFile(`${at} video`, p.video, { maxBytes: 4 * 1024 * 1024, kinds: ['.mp4', '.webm'] })
    if (!p.image) warnings.push(`${at}: add an "image" too; it is the video's poster and what reduced-motion visitors see`)
  }
  ;(p.gallery ?? []).forEach((g, j) => {
    checkFile(`${at} gallery ${j + 1}`, g?.src, { maxBytes: 300 * 1024, kinds: ['.webp', '.jpg', '.jpeg', '.png', '.avif'] })
    if (!g?.caption) errors.push(`${at}: gallery ${j + 1} needs a "caption"`)
    if (!g?.alt) warnings.push(`${at}: gallery ${j + 1} needs an "alt" description`)
  })
  if ((p.gallery ?? []).length > 3) warnings.push(`${at}: ${p.gallery.length} gallery images; the book shows 3 thumbnails per row`)

  // Links
  if (p.repoUrl) checkUrl(`${at} repoUrl`, p.repoUrl)
  if (p.demoUrl) checkUrl(`${at} demoUrl`, p.demoUrl)
  ;(p.links ?? []).forEach((l, j) => {
    if (!l?.label) errors.push(`${at}: link ${j + 1} needs a "label"`)
    checkUrl(`${at} link ${j + 1}`, l?.href)
  })
  if (!p.repoUrl && !p.demoUrl && !(p.links ?? []).length) warnings.push(`${at}: no links; add "repoUrl" or "demoUrl" so visitors can see it`)
})

const total = projects.length
for (const w of warnings) console.warn(`  ⚠ ${w}`)
for (const e of errors) console.error(`  ✖ ${e}`)
if (errors.length) {
  console.error(`\ncheck-projects: ${errors.length} error(s) in src/data/projects.ts. Fix them and run "npm run check-projects" again.`)
  process.exit(1)
}
console.log(`check-projects: ${total} projects OK${warnings.length ? ` (${warnings.length} warning(s) above)` : ''}`)
