# unslop-anything.dev

The landing page, the docs and one page per rule. Built with [Void](https://void.cloud), React and Tailwind into plain HTML files, the same setup as [rustanything.ai](https://rustanything.ai).

```sh
npm install
npm run dev       # while you write
npm run build     # writes dist/client and stops on a broken link
npm run preview   # http://localhost:4310, the built site behind its worker
npm test          # builds, then checks the site against the real scanner
```

## Where things are

| Folder | What is in it |
| --- | --- |
| `pages/` | The pages. The docs are Markdown files in `pages/docs/` |
| `components/` | The header, the search, the sidebar and the parts of the home page |
| `content/rules.mjs` | The text, the flagged example and the better example of every rule |
| `content/data.mjs` | Texts of the home page and the examples page |
| `content/pricing.mjs` | Prices and links to pay |
| `content/nav.mjs` | The menu. The search uses the same names |
| `lib/` | Headings, structured data and small helpers |
| `middleware/` | Titles, share pictures and new tabs for links to other sites |
| `scripts/finish.mjs` | Runs after the build: Markdown copies, files for agents, the search index and the link check |
| `worker/` | The Cloudflare worker: Markdown answers, search and the MCP server |
| `art/` | Scripts that draw the backgrounds and make the pictures |

The rules, the study numbers and the scanner's findings are read from this repository. A new rule stops the build until `content/rules.mjs` has a page for it.

## When you change something

- **Any page:** set `UPDATED` in `lib/site.ts` to today.
- **A new doc:** add the Markdown file and one line in `content/nav.mjs`.
- **A rule that isn't on npm yet:** give its page `after` with the newest released version. The site says "in the next release" until the version in `package.json` changes.
- **Stars and downloads:** `content/numbers.json`.
- **Pictures:** `node art/paint.mjs`, then `node art/export.cjs`, `node art/shots.cjs` and `node art/screens.cjs` with `PLAYWRIGHT` set to a playwright-core folder and `CHROME` to a Chrome program, then `python3 art/encode.py` with Pillow. The results in `public/img/` are committed, so a normal build doesn't need this.

## Deploy

A push to `main` publishes the site: Cloudflare builds this folder and puts it on unslop-anything.dev. If the build fails, the last version stays online.
