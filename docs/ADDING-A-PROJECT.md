# Adding a new project

Every project lives in one file: [`src/data/projects.ts`](../src/data/projects.ts). Add an entry there and the
site builds the rest automatically:

- a **two-page spread in the projects book** (the left page shows the title, screenshot or video and the
  headline; the right page shows the story, features, technologies and links),
- an entry in the book's **contents page**, a **chapter button** and a line in the **All pages** menu,
- a **card in the List view** (with the technology filter).

## The easy way: `npm run new-project`

```bash
npm run new-project
```

Answer the questions. Press Enter to skip anything optional or keep a suggested answer.

1. **GitHub link**: paste the repository link first. For a public repository it pre-fills the name,
   description, year, languages and website.
2. **Name, category, year, status**: the status is optional and should be short ("MVP complete", "In progress").
3. **Summary**: 2–4 sentences. Start with **one short sentence** (it becomes the headline line on the left page).
   The rest becomes the story on the right page.
4. **Key features**: one per line, empty line to finish. **Up to 5** fit on the page; keep each under ~170 characters.
5. **Technologies**: comma-separated, e.g. `React, TypeScript, Docker`.
6. **Media**: drag a file into the terminal to paste its path.
   - **Main screenshot**: about 16:10 works best (e.g. 1600×1000). It is converted to WebP automatically.
   - **Demo video** (optional): a short, muted MP4 under ~4 MB. The screenshot becomes its poster.
   - **Extra screenshots** (optional, up to 3): shown as thumbnails that open full size.
7. **Position**: where the chapter goes in the book (1 = first).

The command writes the entry, saves the images in `public/projects/`, and runs the checker. If the checker
finds a problem, `projects.ts` is put back exactly as it was.

Then:

```bash
npm run dev          # open http://localhost:5173 → Projects, and look at the new spread
```

Commit and push to `main`: GitHub Pages publishes the site automatically.

> Preview first: `npm run new-project -- --dry-run` shows the entry without changing anything.

## By hand

Copy this into the `projects` list in `src/data/projects.ts`, at the position you want in the book:

```ts
  {
    id: 'my-project', // lowercase-with-dashes, unique; also the link #my-project
    name: 'My Project',
    category: 'Full-stack · Open source',
    year: '2026',
    status: 'In progress', // optional, a few words
    summary:
      'One short headline sentence. Then two or three sentences about what it does and why you built it.',
    features: [
      'Up to five key features',
      'Each under about 170 characters',
    ],
    tech: ['React', 'TypeScript', 'Docker'],
    image: 'projects/my-project.webp', // optional; file in public/projects/, no leading slash
    imageAlt: 'One sentence describing the screenshot',
    video: 'projects/my-project-demo.mp4', // optional; muted clip, `image` is its poster
    gallery: [
      // optional, up to 3 extra screenshots
      { src: 'projects/my-project-preview-1.webp', alt: 'What it shows', caption: 'Short caption' },
    ],
    repoUrl: 'https://github.com/ThiliX/my-project',
    demoUrl: 'https://example.com', // optional
    links: [{ label: 'Docker Hub', href: 'https://hub.docker.com/r/…' }], // optional extra buttons
  },
```

Then run:

```bash
npm run check-projects
```

## The safety net: `npm run check-projects`

The checker runs on every `npm run build`, and so on **every GitHub Pages deploy**. A broken entry stops the
deploy instead of breaking the live site.

| Stops the build (error) | Only warns |
|---|---|
| Missing `id`, `name`, `category`, `year` or `summary` | More than 5 features, or very long ones (may not fit the page) |
| Duplicate id, or an id that isn't lowercase-with-dashes | Very long name or summary |
| An image, video or gallery file that isn't in `public/` | Large images (over ~400 KB) or videos (over ~4 MB) |
| A file path starting with `/` | A screenshot without `imageAlt` |
| A link that isn't a full `https://` link | A project with no links at all |

## Tips for a great spread

- **Screenshots:** 1600×1000 (16:10), cropped to the most telling part of the app.
- **Headline:** the first sentence of the summary is shown large; make it a crisp one-liner.
- **Order:** chapters follow the order of the list. Put your strongest work first.
- **No screenshot yet?** Leave `image` out: the book shows a "Built with" plate of the first three technologies.
