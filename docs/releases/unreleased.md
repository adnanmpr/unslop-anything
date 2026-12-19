# Unreleased

## Added

- Two new rules, so the detector has 57:
  - `default-accent`: Tailwind's indigo, violet or purple at 500 to 700 (v3 hex or v4 oklch), or a color a few steps from one, used as the accent: a `--primary`, `--accent`, `--brand` or `--main` token, `<meta name="theme-color">`, Next.js `themeColor`, a Tailwind config's `primary`, a button or call-to-action background, or `bg-indigo-600` on a button or link. Once per file. Gradients, blobs, logo and brand files, and files template-theme already reports stay quiet.
  - `token-sprawl`: nine or more corner radii or seven or more font weights in one file's CSS, once per file. Pills and circles, percentages, `var()` values and `@font-face` weight ranges do not count.

## Changed

- The README's examples are now real: twelve Claude Opus 5.5 builds (four apps, three runs each, no skill) and their treatments, with every brief, before, after and report in docs/examples/opus-5.5. They replace the three illustrations, whose befores were drawn to look generated.

## Fixed

- decorative-blob reads a plain CSS blob shaped in one rule and colored in the next, like `.hero::before, .hero::after { ... }` followed by `.hero::before { background: ... }`.
- icon-tile reads a tile written in plain CSS: a 28-56px rounded square centered with flex or grid, on a pale tint, a faint `rgba()` or `color-mix()` wash, or a `var()` the stylesheet defines as one, when the selector names an icon or holds an `svg`, `img` or `i`.
- edge-stripe reads a stripe drawn by an absolute `::before` or `::after` bar, 3 to 8px thick, along one whole side of a rounded or filled card, also when the bar and its color sit in separate rules.
