# The Constitution of God

Official author site for **Mark H Steffen**. The public pages cover two books, a fourteen-chapter table of contents, journal essays, blog posts, an audiobook, editorial reviews, a reader quiz, and contact forms.

Live domain used on several pages: [https://authormarksteffen.com](https://authormarksteffen.com)

## Books

| Title | Role on the site |
| --- | --- |
| *The Constitution of God* | Main manuscript. Fourteen chapters on divine order, Christ, and America. |
| *A Guidebook for Living and Dying* | Companion volume on living, dying, and purpose. |

Purchase links sit in `books.js` and `site-content.json`.

## Public pages

| Path | File | Purpose |
| --- | --- | --- |
| `/` | `index.html` | Home / author hub |
| `/books` | `books.html` | Book catalog |
| `/chapters` | `chapters.html` | Fourteen-chapter contents |
| `/journal` | `journal.html` | Author journal |
| `/blogs` | `blogs.html` | Blog index |
| `/post` | `post.html` | Single blog post |
| `/music` | `music.html` | Audiobook samples |
| `/reviews` | `reviews.html` | Editorial reviews |
| `/author` | `author.html` | About the author |
| `/contact` | `contact.html` | Contact and signed-copy requests |
| `/quiz` | `quiz.html` | Which chapter to start with |
| `/resources` | `resources.html` | Study and reference material |
| `/admin` or `/backend` | `admin.html` | Private editorial desk |

Journal essays also have dedicated article pages, for example `/article-divine-order` and `/article-america`.

Clean URLs (no `.html`) work through `serve.py` locally, `netlify.toml` on Netlify, and `vercel.json` on Vercel.

## Tech

This is a static HTML/CSS/JS site with a small content API.

- **Pages:** HTML, `styles.css`, page scripts (`script.js`, `content.js`, `books.js`, `journal.js`, and others)
- **Content:** JSON files in the project root
- **Local server:** `serve.py` (Python 3, no extra packages)
- **Hosted API:** Netlify Function at `netlify/functions/api.mjs`, using `@netlify/blobs`
- **SEO:** `sitemap.xml`, `rss.xml`, `robots.txt`, Open Graph tags, and JSON-LD on the home page

`content.js` loads published copy from `/api/site`, `/api/pages`, and `/api/blogs`. If those routes are missing, it falls back to the JSON files.

## Run locally

Python 3 is enough for the public site and the admin desk.

```bash
python3 serve.py
```

Then open:

- Site: [http://127.0.0.1:8782/](http://127.0.0.1:8782/)
- Desk: [http://127.0.0.1:8782/admin](http://127.0.0.1:8782/admin)

Change the port with `PORT`:

```bash
PORT=9000 python3 serve.py
```

The desk login is stored in `credentials.json`. That file is gitignored. You can also set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before the first run. After sign-in, the desk can change the email and password.

Opening the HTML files with a plain static server will show the public pages, but blog publishing, leads, and the desk need `serve.py` or the Netlify function.

## Admin desk

`/admin` (also `/backend`) is a private website manager. After login it can:

- Edit theme colors, header, footer, and page copy
- Manage the book catalog, chapters, quiz, reviews, resources, and contact page
- Write, draft, and publish blog posts, including cover images
- Review contact and newsletter leads
- Update SEO titles and descriptions
- Change the desk login

Saved local edits write back to the JSON files and, for journal posts, `rss.xml`.

On Netlify, the same desk talks to `/api/*`. Content then lives in Netlify Blobs (`desk` store). Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the Netlify environment before the first login.

`robots.txt` and Netlify headers keep `/admin` and `/backend` out of search indexes.

## Content files

| File | What it holds |
| --- | --- |
| `site-content.json` | Theme, header, footer, and page copy used by the desk |
| `pages.json` | Page titles, headings, leads, and meta descriptions |
| `blogs.json` | Blog posts (draft and published) |
| `journal.json` | Journal index entries |
| `books.js` | Book catalog fallback; comments show how to add a title |
| `sitemap.xml` | Public URLs for search engines |
| `rss.xml` | Journal feed |

Images, fonts, audio, and the trailer live under `assets/`.

## Deploy

### Netlify

`netlify.toml` publishes the project root, maps clean URLs, and sends `/api/*` to the function.

```bash
npm install
```

Then deploy the site on Netlify. The function needs `@netlify/blobs`. `.netlifyignore` keeps local-only files such as `serve.py`, `credentials.json`, `leads.json`, and `node_modules` out of the upload.

### Vercel

`vercel.json` enables clean URLs for the public pages. The admin API in this repo is written for `serve.py` and Netlify. A Vercel deploy serves the static site; desk saves need a matching API if you host there.

## Project layout

```text
.
├── index.html, books.html, ...     Public pages
├── admin.html, admin.js            Editorial desk
├── styles.css, script.js, ...      Shared front-end
├── site-content.json, pages.json   Editable site copy
├── blogs.json, journal.json        Posts
├── serve.py                        Local server + API
├── netlify/functions/api.mjs       Hosted API
├── netlify.toml, vercel.json       Hosting config
├── sitemap.xml, rss.xml, robots.txt
└── assets/                         Images, fonts, audio, video
```

## Notes

- Contact and newsletter forms post to `/api/leads`. Locally those entries go to `leads.json` (gitignored).
- `credentials.json`, `.desk-tokens`, and `leads.json` stay off git. Do not commit them.
- After CSS or JS edits, bump the `?v=` query on the stylesheet or script tags so browsers pick up the new files.
- Google Tag Manager and Search Console tags are already on the public HTML pages.
