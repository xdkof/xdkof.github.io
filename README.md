# xdkof.me

A plain static personal site. No dependencies, no framework, no build tooling to install — just Python 3 and `make`.

## Publish from Simplenote

The shortest path from a note to the site:

1. In the Simplenote desktop app, add the tag **`publish`** to a note. Add **`start-here`** if it should appear in the featured section. Every other tag becomes a filter chip on the writing page (lowercased and hyphenated).
2. Run `make sync`. It reads your local Simplenote store directly — no login, token, or network — and writes one post per tagged note into `posts/`.
3. Run `make build`, review the result with `make serve`, then commit and push.

The note's first line becomes the title and the rest becomes the body. The publish date comes from when the note was created, and reading time is estimated at 225 words per minute. Editing and re-syncing a note updates the same post file; removing the `publish` tag or trashing the note removes the generated post on the next sync. Notes without the `publish` tag are never touched.

If the store isn't at its usual macOS location, point the tool at it:

```sh
SIMPLENOTE_STORE=/path/to/Simplenote.storedata make sync
# or
python3 tools/simplenote.py --store /path/to/Simplenote.storedata
```

The generated `/writing/` page has an "all" filter, tag chips (collapsing after nine), a "start here" section for `start-here` notes, and an "everything else" section with dates, reading times, and category labels.

## Publish a piece of writing by hand

```sh
make new slug=my-post title="My title"   # creates a dated draft in posts/
# edit posts/YYYY-MM-DD-my-post.md
make build                               # regenerates the writing list and article page
make serve                               # preview at http://localhost:8000
git add . && git commit -m "Add writing: My title" && git push
```

The site is deployed from the repository contents, so commit the generated files along with your post: `index.html`, `posts/`, and `feed.xml`.

## Post format

Posts are Markdown files in `posts/`. A file looks like this:

```markdown
---
title: My title
date: 2026-11-29
description: One sentence that makes someone want to read it.
tags: notes, cs
draft: false
---

The post body starts here.
```

| Field | Required | Notes |
| --- | --- | --- |
| `title` | yes | Shown in the list, on the article page, and in RSS. |
| `date` | yes | `YYYY-MM-DD`. Posts are sorted newest first. |
| `description` | no | Falls back to the first paragraph of the body. |
| `tags` | no | Comma-separated or `[a, b]`. The first tag appears on the list row. |
| `slug` | no | Overrides the URL slug; the filename is the default. |
| `link` | no | Link to an externally hosted post instead of generating an article page. |
| `draft` | no | `true` hides the post until you are ready. |
| `start_here` | no | `true` puts the post in the "start here" section of the writing page. |
| `reading_minutes` | no | Overrides the estimated reading time shown on the writing page. |

`make new` creates a draft with `draft: true` so an unfinished post cannot go live by accident. Flip it to `false` when you are ready.

## Markdown support

Headings (`#`–`######`), paragraphs, `**bold**`, `*italic*`, `~~strike~~`, inline `` `code` ``, fenced code blocks with optional language, links, images, blockquotes, unordered and ordered lists, horizontal rules, and hard line breaks (two trailing spaces). HTML in post bodies is escaped rather than rendered, so posts cannot break the page layout.

Put images in `assets/` and reference them from the site root, for example `![alt text](/assets/diagram.png)`.

## Commands

| Command | What it does |
| --- | --- |
| `make sync` | Pull notes tagged `publish` from the local Simplenote app into `posts/`. |
| `make new slug=… [title="…"]` | Scaffold a dated draft post. |
| `make build` | Regenerate `index.html`, `posts/<slug>/index.html`, and `feed.xml`. |
| `make check` | Validate post frontmatter and the template markers without writing files. |
| `make serve` | Serve the site locally on port 8000. |
| `make clean` | Delete generated post pages and the feed. |

`make build` also hashes `styles.css` and `script.js` into the cache-busting URLs automatically, so you no longer need to bump `?v=` by hand.

## How generation works

`tools/build.py` is the only new machinery. It reads `posts/*.md`, then fills the marked regions in `index.html`:

- `<!-- WRITING:BADGE:START -->` … `<!-- WRITING:BADGE:END -->`
- `<!-- WRITING:NOTE:START -->` … `<!-- WRITING:NOTE:END -->`
- `<!-- WRITING:LIST:START -->` … `<!-- WRITING:LIST:END -->`

When there are no published posts, the original placeholder markup is restored. Article pages and `/writing/index.html` reuse the homepage shell, so header, theme toggle, nav, and footer stay in sync. `/writings/` redirects to `/writing/`. A `.github/workflows/check.yml` runs `make check` on pushes and pull requests to catch broken posts early.
