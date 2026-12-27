---
title: "Scan a project"
description: "Run the Unslop Anything scanner from the command line, choose what fails and silence what you want to keep."
---

The scanner reads source code and prints patterns with file and line. It uses no model, makes no network calls and has no dependencies. Version {{version}} has [{{released}} rules](/rules/).

```bash
npx unslop-anything detect src
```

It prints one line per finding, with the file, the line, the level and the name of the rule. A finding is a hint, so look at the line before you change it.

## Options

| Option | What it does |
| --- | --- |
| `--platform web` | Use the rules for the `web`, for `mobile` or for `universal` |
| `--fail-on noticeable` | Only findings of this level or higher fail the run: `minor` (default), `noticeable` or `critical` |
| `--ignore rule,rule` | Leave out these rules |
| `--include-tests` | Read test and story files too |
| `--json` | Print JSON, for agents and scripts |
| `--sarif out.sarif` | Write a file for GitHub code scanning |
| `--list-rules` | Print every rule and its fix |

The run ends with exit code `0` when it is clean, `2` when it found something and `1` for an error, such as a file it could not read.

## Web or phone

Hover is fine on a website and a problem in a phone app. The scanner reads the nearest `package.json` to tell them apart. A plain HTML site has none, so it gets every rule until you add `--platform web`. Use `universal` for a project that ships to both, such as React Native Web.

## Silence a line

Put a comment with the rule’s name on the line above, or on the same line:

```tsx
// unslop-anything-ignore status-dot
```

| Files | Comment |
| --- | --- |
| TSX, inside JSX | `{/* unslop-anything-ignore status-dot */}` |
| HTML, Vue, Svelte, Android XML | `<!-- unslop-anything-ignore status-dot -->` |
| CSS | `/* unslop-anything-ignore status-dot */` |
| Twig, Nunjucks | `{# unslop-anything-ignore status-dot #}` |
| Liquid | `{% # unslop-anything-ignore status-dot %}` |
| Blade | `{{-- unslop-anything-ignore status-dot --}}` |
| Handlebars | `{{!-- unslop-anything-ignore status-dot --}}` |
| EJS, ERB | `<%# unslop-anything-ignore status-dot %>` |

Several names can follow, separated by commas. A misspelled name silences nothing.

## Silence a rule or a folder

Create `.unslop-anything/config.json`:

```json
{ "ignoreRules": ["status-dot"], "ignorePaths": ["src/legacy/", "*.generated.tsx"] }
```

Paths start at the folder that holds `.unslop-anything`. `*` matches inside a name and `**` matches any number of folders.

## What it leaves out

When you give it a folder, it skips dependencies and build output (`node_modules`, `dist`, `build`, `Pods` and others), test and story files, minified scripts, symbolic links and files over 1,000,000 characters. It tells you when it skipped a file for its size. A file you name directly is always read, unless your config ignores it.

A clean scan doesn’t mean the app is good. [What it can’t see](/docs/limits/)
