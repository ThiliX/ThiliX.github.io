#!/usr/bin/env node
/**
 * Add a new project to the portfolio (and so to the projects book) by answering a few questions.
 *
 *   npm run new-project
 *
 * It will:
 *  - pre-fill the name, description, year, languages and website from a public GitHub repository, if you
 *    give its link (you can change every answer);
 *  - turn your screenshot(s) into fast-loading WebP files in public/projects/ (and copy a demo video);
 *  - write a correctly formatted entry into src/data/projects.ts at the position you choose;
 *  - run "npm run check-projects" to make sure everything is in order.
 *
 * Options:
 *   --answers <file.json>  take answers from a JSON file instead of asking (keys as in `ask()` below)
 *   --dry-run              show the entry it would add, without changing any files
 *
 * To undo before you commit:  git checkout src/data/projects.ts   (and delete the new files in public/projects)
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import readline from 'node:readline/promises'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(root, 'src/data/projects.ts')
const PUBLIC_PROJECTS = path.join(root, 'public/projects')

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const answersFile = args.includes('--answers') ? args[args.indexOf('--answers') + 1] : null
const preset = answersFile ? JSON.parse(readFileSync(answersFile, 'utf8')) : null

const { projects } = await import(pathToFileURL(DATA).href)

// ---------- helpers ----------

const c = {
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  orange: (s) => `\x1b[38;5;208m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
}
const rl = preset ? null : readline.createInterface({ input: process.stdin, output: process.stdout })

/** Ask a question (or read it from --answers). Empty input keeps the default. */
async function ask(key, question, { def = '', required = false, check } = {}) {
  for (;;) {
    let answer
    if (preset) answer = preset[key] ?? def
    else {
      const hint = def ? c.dim(` (${def})`) : required ? '' : c.dim(' (optional, Enter to skip)')
      answer = (await rl.question(`${c.orange('?')} ${question}${hint}: `)).trim() || def
    }
    answer = typeof answer === 'string' ? answer.trim() : answer
    if (required && !answer) {
      if (preset) throw new Error(`"${key}" is required`)
      console.log(c.red('  This one is required.'))
      continue
    }
    const problem = answer && check ? check(answer) : null
    if (problem) {
      if (preset) throw new Error(`"${key}": ${problem}`)
      console.log(c.red(`  ${problem}`))
      continue
    }
    return answer
  }
}

/** Ask for several lines; an empty line finishes. */
async function askList(key, question, { def = [], max = 99 } = {}) {
  if (preset) return preset[key] ?? def
  console.log(`${c.orange('?')} ${question} ${c.dim('(one per line, empty line to finish)')}`)
  if (def.length) console.log(c.dim(`  Press Enter on the first line to keep: ${def.join(' | ')}`))
  const out = []
  for (let i = 1; i <= max; i++) {
    const line = (await rl.question(c.dim(`  ${i}. `))).trim()
    if (!line) break
    out.push(line)
  }
  return out.length ? out : def
}

async function askYesNo(key, question, def = false) {
  const a = await ask(key, `${question} [${def ? 'Y/n' : 'y/N'}]`, { def: def ? 'y' : 'n' })
  return /^y/i.test(String(a))
}

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
const titleCase = (s) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase())
const isHttps = (s) => (/^https:\/\/\S+\.\S+/.test(s) ? null : 'Use a full link starting with https://')
const fileExists = (s) => (existsSync(path.resolve(unquote(s))) ? null : `File not found: ${s}`)
const unquote = (s) => s.replace(/^["']|["']$/g, '')

/** Public GitHub info, to pre-fill answers. Best effort: never blocks if offline or rate-limited. */
async function fromGitHub(url) {
  const m = url.match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/)
  if (!m) return {}
  const [, owner, repo] = m
  const get = async (p) => {
    const r = await fetch(`https://api.github.com/repos/${owner}/${repo.replace(/\.git$/, '')}${p}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'portfolio-new-project-script' },
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) throw new Error(String(r.status))
    return r.json()
  }
  try {
    const [info, langs] = await Promise.all([get(''), get('/languages').catch(() => ({}))])
    console.log(c.green(`  Found ${info.full_name} on GitHub; using it to pre-fill the answers.`))
    return {
      name: titleCase(info.name),
      summary: info.description ?? '',
      year: info.created_at?.slice(0, 4) ?? '',
      // GitHub's languages, minus build/script noise, as a starting point for "Technologies".
      tech: [
        ...new Set(
          Object.keys(langs)
            .filter((l) => !['Shell', 'PowerShell', 'Batchfile', 'Makefile', 'Procfile', 'Smarty', 'Roff'].includes(l))
            .map((l) => ({ Dockerfile: 'Docker', 'C#': 'C#', HCL: 'Terraform' })[l] ?? l),
        ),
      ].slice(0, 6),
      demoUrl: info.homepage || '',
    }
  } catch {
    console.log(c.dim('  (Could not read the repository from GitHub; you can type everything in.)'))
    return {}
  }
}

/** Screenshot → WebP in public/projects (resized, never enlarged). Returns the path used in projects.ts. */
async function toWebp(source, name, width) {
  const sharp = (await import('sharp')).default
  mkdirSync(PUBLIC_PROJECTS, { recursive: true })
  const img = sharp(path.resolve(unquote(source)))
  const meta = await img.metadata()
  const ratio = meta.width / meta.height
  if (Math.abs(ratio - 1.6) > 0.25) {
    console.log(c.dim(`  Note: ${path.basename(source)} is ${meta.width}×${meta.height}; screenshots look best at about 16:10 (e.g. 1600×1000).`))
  }
  const out = path.join(PUBLIC_PROJECTS, `${name}.webp`)
  if (!dryRun) await img.resize({ width, withoutEnlargement: true }).webp({ quality: 82 }).toFile(out)
  const kb = dryRun ? '' : ` (${Math.round(statSync(out).size / 1024)} KB)`
  console.log(c.green(`  ✓ public/projects/${name}.webp${kb}`))
  return `projects/${name}.webp`
}

/** A TypeScript string literal. */
const lit = (s) => (s.includes("'") ? JSON.stringify(s) : `'${s.replace(/\\/g, '\\\\')}'`)

function entrySource(p) {
  const L = []
  const add = (line) => L.push(`    ${line}`)
  add(`id: ${lit(p.id)},`)
  add(`name: ${lit(p.name)},`)
  add(`category: ${lit(p.category)},`)
  add(`year: ${lit(p.year)},`)
  if (p.featured) add('featured: true,')
  add(`summary:\n      ${lit(p.summary)},`)
  if (p.features.length) {
    add('features: [')
    for (const f of p.features) add(`  ${lit(f)},`)
    add('],')
  } else add('features: [],')
  add(`tech: [${p.tech.map(lit).join(', ')}],`)
  if (p.image) add(`image: ${lit(p.image)},`)
  if (p.video) add(`video: ${lit(p.video)},`)
  if (p.status) add(`status: ${lit(p.status)},`)
  if (p.gallery?.length) {
    add('gallery: [')
    for (const g of p.gallery) add(`  { src: ${lit(g.src)}, alt: ${lit(g.alt)}, caption: ${lit(g.caption)} },`)
    add('],')
  }
  if (p.imageAlt) add(`imageAlt: ${lit(p.imageAlt)},`)
  if (p.repoUrl) add(`repoUrl: ${lit(p.repoUrl)},`)
  if (p.demoUrl) add(`demoUrl: ${lit(p.demoUrl)},`)
  return `  {\n${L.join('\n')}\n  },`
}

/** Insert an entry into the `projects` array at a 0-based position. */
function insertEntry(source, entry, position) {
  const lines = source.split('\n')
  const start = lines.findIndex((l) => /^export const projects\b.*=\s*\[\s*$/.test(l))
  if (start < 0) throw new Error('Could not find "export const projects = [" in src/data/projects.ts')
  const starts = []
  let end = -1
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '  {') starts.push(i)
    if (lines[i] === ']') {
      end = i
      break
    }
  }
  if (end < 0) throw new Error('Could not find the end of the projects list')
  const at = position < starts.length ? starts[position] : end
  // The entry before the insertion point must end with a comma.
  if (at === end && lines[end - 1] === '  }') lines[end - 1] = '  },'
  lines.splice(at, 0, ...entry.split('\n'))
  return lines.join('\n')
}

// ---------- questions ----------

console.log(`\n${c.bold('Add a project to the portfolio')} ${c.dim('· it gets its own two-page spread in the book')}\n`)

const repoUrl = await ask('repoUrl', 'GitHub repository link', { check: isHttps })
const gh = repoUrl ? await fromGitHub(repoUrl) : {}

const name = await ask('name', 'Project name', { def: gh.name, required: true })
const ids = new Set(projects.map((p) => p.id))
const id = await ask('id', 'Short id for links (lowercase-with-dashes)', {
  def: slug(name),
  required: true,
  check: (s) =>
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) ? 'Use lowercase letters, numbers and dashes, e.g. my-project' : ids.has(s) ? `"${s}" is already used` : null,
})
const category = await ask('category', 'Category, e.g. "Full-stack · Open source" or "Team project · Backend"', { required: true })
const year = await ask('year', 'Year', {
  def: gh.year || String(new Date().getFullYear()),
  required: true,
  check: (s) => (/^\d{4}$/.test(s) ? null : 'Four digits, e.g. 2026'),
})
const status = await ask('status', 'Status, e.g. "MVP complete" or "In progress"')
console.log(c.dim('  Tip: start the summary with one short sentence; the book shows it as the headline line.'))
const summary = await ask('summary', 'Summary (2–4 sentences)', { def: gh.summary, required: true })
const features = await askList('features', 'Key features (up to 5 fit on the page)', { max: 8 })
const techAnswer = await ask('tech', 'Technologies, comma-separated', { def: (gh.tech ?? []).join(', ') })
const tech = (Array.isArray(techAnswer) ? techAnswer : techAnswer.split(','))
  .map((t) => t.trim())
  .filter(Boolean)
const demoUrl = await ask('demoUrl', 'Live demo link', { def: gh.demoUrl, check: isHttps })

console.log(`\n${c.bold('Media')} ${c.dim('· drag a file into this window to paste its path')}`)
const shot = await ask('screenshot', 'Main screenshot (png/jpg/webp)', { check: fileExists })
const image = shot ? await toWebp(shot, id, 1600) : undefined
const imageAlt = image ? await ask('imageAlt', 'Describe the screenshot in one sentence (for screen readers)', { required: true }) : undefined
const videoSrc = await ask('video', 'Demo video (mp4, muted clip, optional)', { check: fileExists })
let video
if (videoSrc) {
  video = `projects/${id}-demo${path.extname(unquote(videoSrc)).toLowerCase() || '.mp4'}`
  if (!dryRun) copyFileSync(path.resolve(unquote(videoSrc)), path.join(root, 'public', video))
  console.log(c.green(`  ✓ public/${video}`))
}
const gallery = []
for (let i = 1; i <= 3; i++) {
  const g = preset ? preset.gallery?.[i - 1]?.file : await ask(`gallery${i}`, `Extra screenshot ${i} of 3`, { check: fileExists })
  if (!g) break
  const src = await toWebp(g, `${id}-preview-${i}`, 960)
  const caption = preset ? preset.gallery[i - 1].caption : await ask(`caption${i}`, '  Short caption', { required: true })
  const alt = preset ? preset.gallery[i - 1].alt || caption : await ask(`alt${i}`, '  Describe it in one sentence', { def: caption })
  gallery.push({ src, alt, caption })
}

console.log(`\n${c.bold('Where in the book?')}`)
projects.forEach((p, i) => console.log(c.dim(`  ${String(i + 1).padStart(2)}. ${p.name}`)))
const posAnswer = await ask('position', `Position (1 = first chapter, ${projects.length + 1} = last)`, {
  def: String(projects.length + 1),
  check: (s) => (/^\d+$/.test(s) && +s >= 1 && +s <= projects.length + 1 ? null : `A number from 1 to ${projects.length + 1}`),
})
const featured = await askYesNo('featured', 'Show it as a large card in the List view too?', false)
rl?.close()

// ---------- write ----------

const project = { id, name, category, year, status, summary, features, tech, image, imageAlt, video, gallery, repoUrl, demoUrl, featured }
const entry = entrySource(project)
console.log(`\n${c.bold('New entry')}\n${c.dim(entry)}\n`)

if (dryRun) {
  console.log(c.orange('Dry run: nothing was changed.'))
  process.exit(0)
}

const before = readFileSync(DATA, 'utf8')
writeFileSync(DATA, insertEntry(before, entry, Number(posAnswer) - 1))
console.log(c.green(`✓ Added "${name}" to src/data/projects.ts as chapter ${posAnswer}`))

const check = spawnSync(process.execPath, [path.join(root, 'scripts/check-projects.mjs')], { stdio: 'inherit' })
if (check.status !== 0) {
  writeFileSync(DATA, before)
  console.log(c.red('\nThe check found a problem, so projects.ts was put back as it was. Nothing else needs undoing except the new files in public/projects.'))
  process.exit(1)
}

console.log(`
${c.bold('Done.')} Next:
  1. ${c.orange('npm run dev')} and open the Projects section to see the new spread.
  2. Polish the wording any time in ${c.dim('src/data/projects.ts')}.
  3. Commit and push to main; GitHub Pages publishes it automatically.
`)
