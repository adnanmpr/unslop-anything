# unslop-anything.dev

The landing page, the docs and one page per rule. Plain Node, with no packages to install.

```sh
npm run build     # writes dist/ and stops on a broken link
npm run preview   # http://localhost:4310, after a build
npm test          # builds, then checks the site against the real scanner
```

## Where things are

| Folder | What is in it |
| --- | --- |
| `pages/` | One file per kind of page |
| `content/docs/` | The docs, in Markdown |
| `content/rules.mjs` | The text, the flagged example and the better example of every rule |
| `content/data.mjs` | Numbers and texts of the home page |
| `lib/` | The page frame, the Markdown renderer and the files for agents |
| `worker/` | The Cloudflare worker: Markdown answers, search and the MCP server |
| `art/` | Scripts that draw the backgrounds and make the pictures |

The rules, the study numbers and the scanner in the playground are read from this repository. A new rule stops the build until `content/rules.mjs` has a page for it.

## When you change something

- **Any page:** set `updated` in `lib/site.mjs` to today.
- **A rule that isn't on npm yet:** give its page `after` with the newest released version. The site says "in the next release" until the version in `package.json` changes.
- **Stars and downloads:** `content/numbers.json`.
- **Pictures:** `node art/paint.mjs`, then `node art/export.cjs` and `node art/shots.cjs` with `PLAYWRIGHT` set to a playwright-core folder and `CHROME` to a Chrome program, then `python3 art/encode.py` with Pillow. The results in `public/img/` are committed, so a normal build doesn't need this.

## Deploy

A push to `main` publishes the site: Cloudflare builds this folder and puts it on unslop-anything.dev. If the build fails, the last version stays online.
