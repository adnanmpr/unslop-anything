# The detector

The detector is the part of unslop-anything that reads code. Want to fix a rule or add one? Read [CONTRIBUTING.md](../CONTRIBUTING.md) first.

Fifty-seven rules that read SwiftUI, UIKit, Compose, Android XML, React Native, Flutter, Ionic, React, Vue, Svelte, Astro, HTML, server-rendered templates (Blade, ERB, Twig, Nunjucks, Liquid, Handlebars, EJS, Phoenix `.heex`), CSS, and Tailwind classes. No model, no network, no dependencies. The skill runs it for you, and it works on its own too:

```bash
npx unslop-anything detect src/
npx unslop-anything detect --json ios/ android/   # for agents and CI
npx unslop-anything detect --sarif out.sarif src/ # for GitHub code scanning
npx unslop-anything detect --list-rules           # every rule and its fix
node ~/.claude/skills/unslop-anything/scripts/detect.js --version # the installed version, for bug reports
npx unslop-anything --version                     # the latest published version
```

It catches purple gradients and the project template's leftover purple, nested cards, decorative status dots, gradient text, glow shadows, emoji icons, unvirtualized lists, text that ignores the user's font size, disabled back gestures, hamburger menus, hover in a touch app, keyboards covering inputs, invented stats, black font weights, and "Oops! Something went wrong". In copy it also reads "Click the button below to...", "No credit card required" on a line of its own, "Plan. Track. Ship." and em dashes.

On the web it adds clickable divs, removed focus rings, controls styled on hover and never on focus, disabled zoom, images without alt text, tracked-caps eyebrows, one accent-colored word in a heading, meta joined with middle dots and "Learn more →" (typed or drawn with an arrow icon), icons in tinted squares, a thick colored stripe down one side of a card, "New" badges that never go away, "01" and "02" over feature cards, spacing like `mt-[13px]`, stats that count up from zero, `transition-all`, animated widths and heights, cards that grow on hover, things that pulse forever, content hidden until a script runs, left and right on a right-to-left page, faces from random-avatar services and Lorem ipsum, and "Trusted by 10,000+ teams".

It reads the nearest `package.json` to tell a phone app from a website, so hover is a problem in your Expo app and fine on your Next.js site. Swift, Kotlin, Dart and Android XML files do not inherit a website platform from that file; mobile and universal package settings still apply. A plain HTML and CSS site with no `package.json` that names a framework gets every rule, phone-only ones included, until you pass `--platform web`. `--platform web`, `--platform mobile`, or `--platform universal` settles it when it guesses wrong. Use `universal` when the project ships to both phone and web (React Native Web, Expo web). Phone-only rules, such as hover-only, are skipped.

Exit code `2` means findings, so it can gate a pull request. Exit code `1` means an error, a file it could not read, or no supported files to scan. `--fail-on critical|noticeable|minor` (default `minor`) raises the bar: findings below the threshold are still printed, but only findings at or above it fail the scan, so start a CI gate at `--fail-on noticeable` to report minor findings without failing on them. No detector rule is currently rated `critical`; `--fail-on critical` still reports findings but does not fail the scan because of them. Silence one line with `// unslop-anything-ignore <rule-id>` (`<!-- unslop-anything-ignore <rule-id> -->` in XML and HTML, `/* unslop-anything-ignore <rule-id> */` in CSS, `{/* unslop-anything-ignore <rule-id> */}` in JSX, `{# unslop-anything-ignore <rule-id> #}` in Twig and Nunjucks, `{% # unslop-anything-ignore <rule-id> %}` in Liquid, `{{-- unslop-anything-ignore <rule-id> --}}` in Blade, `{{!-- unslop-anything-ignore <rule-id> --}}` in Handlebars, `<%# unslop-anything-ignore <rule-id> %>` in EJS and ERB). Several ids can follow the marker, separated by commas or spaces. A rule id that does not exist is not checked in a comment, so a typo silences nothing. Or silence a whole rule in `.unslop-anything/config.json`:

```json
{ "ignoreRules": ["status-dot"], "ignorePaths": ["src/legacy/"] }
```

`ignorePaths` entries are paths from the folder that holds `.unslop-anything/`, matched on whole folder and file names: `src/legacy` skips that folder and what is inside it, and `src` does not skip `mysrc`. An entry can use `*` and `?` inside a name and `**` for any number of folders (`src/legacy/**`, `*.generated.tsx`), and an empty entry is an error that names the config file. It gives the same result from any working directory.

A clean run is not a clean repo. When it scans a folder, the detector does not read dependency and build folders (`node_modules`, `Pods`, `vendor`, `build`, `dist`, `generated`, `__generated__`, `coverage`, `DerivedData`, `Carthage`, `www`, and any folder that starts with a dot), test folders (`test`, `tests`, `testing`, `spec`, `specs`, `__tests__`, `__mocks__`, `__fixtures__`, `fixtures`, `mocks`, `e2e`, `androidTest`, `testDebug`, `UITests`) and test files (a name ending in `.test`, `.spec`, `.stories`, `.preview`, `.fixture`, `.mock`, `.cy` or `.e2e` before the extension, `_test.dart`, and Swift and Kotlin test files (`*Test` and `*Tests`, `*Previews`, and Compose's `*PreviewParameterProvider.kt`)), which `--include-tests` reads, `*.min.js`, `*.min.css` and `*.d.ts` files, or symbolic links, and it does not scan a file over 1,000,000 characters. A path named directly as a target is read even when it matches these exclusions, except that a path in `ignorePaths` is still ignored and a file over that size is still not scanned. A file it does not scan for size is listed in the output, and as `skipped` in `--json`.

`--sarif` writes SARIF 2.1.0 (to stdout, or to the `.sarif` file named after it) so findings show up inline on pull requests through GitHub code scanning: critical is an `error`, noticeable a `warning`, minor a `note`.

```yaml
permissions:
  contents: read           # checkout needs it
  actions: read            # upload-sarif needs it in a private repository
  security-events: write   # upload-sarif needs it
steps:
  - uses: actions/checkout@v4
  - run: npx unslop-anything detect --sarif unslop.sarif .
  - uses: github/codeql-action/upload-sarif@v4
    if: always()   # upload even when findings fail the step above (exit code 2)
    with:
      sarif_file: unslop.sarif
```

Run it from the repository root: the paths in the SARIF are relative to the folder it runs in, and GitHub reads them against the root. A private repository needs code scanning turned on.

It reads code, not screens. Most of what users complain about, a moved button, a popup in the way, a slow list, only shows up in the running app, which is why the skill looks at that first.

## Two companions

`npx unslop-anything record [paths]` saves the wiring of a project before a treatment: every link, form field, event handler, test id, id, route, and file, in `.unslop-anything/wiring.json`. `npx unslop-anything record --check` reads the project again and lists anything that went missing, with where it was. Exit code `2` means something did, and exit code `1` means an error, like no record to check, a record that is not valid JSON, or no supported files to record. A handler that moved to another file still counts as kept. `--file <path>` keeps the record somewhere other than `.unslop-anything/wiring.json`; pass the same path to the record and to the check. `--json` prints the result as JSON: `recorded` (the number of items) and `file` when recording, and the `missing` list when checking, each entry with its `kind`, `value`, how many there were `before` and `after`, and where it `was`.

`npx unslop-anything hook` adds a Claude Code hook to `~/.claude/settings.json` that runs the detector on each file Claude Code writes or edits, in projects that have a `.unslop-anything` folder, and hands the findings back to Claude straight away. `--project` puts it in this project's `.claude/settings.json` instead, for every UI file, with a command your teammates can commit. `--remove` takes it out and leaves your other hooks alone. It needs the skill installed for Claude Code first (`npx unslop-anything --agent claude`, plus `--project` for a project install).
