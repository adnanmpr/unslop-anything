# Decisions

The Rust port of unslop-anything, made with Rust Anything. Ported from commit
`129a45e2b3206fc3a97777e73ff37f93091fac74` (2026-12-20). The JavaScript stays the reference and the
shipped product; this crate is not published.

## D1. What is ported

Ported: `skills/unslop-anything/scripts/detect.js`, `record.js`, `hook.js`, `cli/install.js` and
`cli/hook.js`. Not ported: `scripts/dom-probe.js` (it runs in a browser page through
`window.unslopProbe`) and `research/` (a private package of data scripts, not shipped).

## D2. Faithful translation on a JS runtime

Every function is translated line by line, with the original's structure and error paths, on
`js-compat` (Rust Anything's runtime crate): JS strings are UTF-16 (`Vec<u16>`), indexes are `i64`
code-unit offsets, regexes run on `jsre`, an engine with V8's semantics. `jsre` has no `u` flag, so
the regexes that need it (`\p{...}`) run on `regress` (rust-anything#2788). A JS `throw` is a
`js::throw` panic caught where the JS catches it (`js::try_js`).

## D3. One crate, one binary per entry point

`unslop-anything` (cli/install.js), `unslop-detect`, `unslop-record` and `unslop-hook` take the same
arguments and give the same output and exit codes as the scripts. The installer copies the skill
folder from `UNSLOP_ANYTHING_ROOT`, else from the folder above the binary when it holds
`skills/unslop-anything`, else from this checkout.

## D4. The npm package does not change

`package.json` ships `skills` and `cli` only, so `rust/` never reaches npm. Whether to ship a binary
is left to the maintainer.

## D5. How behaviour is proven

1. Every `rule.find(ctx)` call the JS test suite makes, recorded with its result
   (`examples/finds.rs` replays them).
2. The unchanged JS test suite, run against the binaries through `compat/preload.js`.
3. `rust-anything app record` / `app replay` of the CLI (`app-cases/`).
4. A CLI differential and a corpus of real repositories, comparing stdout, stderr and exit code.

## D6. Speed work keeps results exact

`jsre` and `regress` run each regex step several times slower than V8, which has fast paths
for literal prefixes and long greedy runs (rust-anything#2790, #2791). Inputs that are quadratic
in the JS too (the "stays fast on hostile input" tests) therefore needed these changes. Each one
gives the same matches, and each is covered by the recorded `find` replay and a fuzz test against
the plain form.

In the runtime (`src/js/mod.rs`):

- `indexOf` / `lastIndexOf` scan for the first unit in blocks before comparing.
- `indexOf` on the text being scanned remembers its last answer per search string: a search from
  `f` that found `k` (or nothing) answers every later start in `f..=k`. The text is "pinned"
  (`js::pin`) for the length of a scan, so the memo and the helper caches never compare whole
  texts or outlive them.
- A regex that starts with a lookbehind gives `jsre` no first characters to skip to. When every
  alternative must start with a known ASCII character, the wrapper skips to those characters and
  runs the unchanged regex sticky there.
- `regress` has no sticky search, so a sticky `u` regex is emulated by a search from `lastIndex`
  that rejects a match elsewhere, which reads the rest of the input on every failure. When the
  source has no `^`, `\b`, `\B`, lookbehind or `m` flag, the wrapper runs `^(?:source)` on the
  input from `lastIndex` instead, which fails at the first character.

In the rules:

- `read_ui_text_runs` (h4): candidates from the keyword part of `UI_TEXT_ATTRIBUTE`, then the full
  regex sticky at each candidate.
- sparkle-icon (r2): without `auto_fix_` in the code, the same regex without the one alternative
  that needs that text (it has no capture groups).
- emoji-icon (r2): without any emoji or pictograph character no match is possible.
- `collect_tagged` (r1, r3, r4): the line end is looked up only for quotes, where it is used.
- status-dot (r1, `dot_badges`) and gradient-text (r1, `gradient_matches`): a failed lazy or greedy
  scan from one tag fails for every later tag before the same `>` or `)`, so those tags are skipped;
  the unchanged regex runs sticky everywhere else. gradient-text splits its regex into three
  ordered parts and merges them leftmost-first, the earlier part winning a tie.
- template-punctuation (r6): the separator and arrow regexes run only when the code holds one of
  the separators or arrows they look for, in character or entity form.
- record.rs: the 43 regexes anchored with `^` also carry `y`, so a failed anchored test stops at
  its start.

## D7. Uncaught errors

Where Node would crash with a stack trace (an unexpected file system error while writing settings,
for example), the binaries print `Error: <message>` and exit 1. Nothing the tests or the recorded
cases reach takes this path.

## D8. Obligations

`rust-anything obligations` lists the exports of `research/` although `analyze` leaves that private
package out (rust-anything#2789). Those 117 are waived (ADR-001). Twenty-two error paths are bound
to recorded cases in `obligations-bindings.toml`: the "Cannot read" errors, every config error and
the installer's exits. The 32 left stay listed rather than waived:

- 26 exports of detect.js, record.js and cli/hook.js. The ledger wants a bridged unit crate for
  each; here they are checked by the JS test suite run against the binaries and by the `find`
  replay, which the ledger does not read.
- 6 error paths a recorded case cannot reach: a link where the skill goes (the case format cannot
  make links), installing into the package's own folder, and the rethrows in `copySkill` and
  `swap`. The JS tests cover the first two; the Rust unit test
  `a_failed_swap_puts_the_installed_copy_back` covers `swap`.

The gate does not apply: it checks crates made by `rust-anything bridge`, and this crate is a hand
translation checked with `app replay`.

## ADR-001: Waive 117 obligations
Status: accepted (2026-12-20)
Context: no recorded case exercises 117 obligations: `env:UNSLOP_DATA`, `env:UNSLOP_RESULTS`, `error:research/1-apps.mjs#guardAppsFile:throw new Error(`${file} already exists; running this step a`, `error:research/1-apps.mjs#playChart:throw new Error(`play chart ${category} failed`);`, `error:research/3-collect-play.mjs#page:throw err;`, `error:research/6-validate.mjs#main:throw new Error(`${highFile} was not made with the current s`, `error:research/6-validate.mjs#main:throw new Error(`labels.jsonl.gz was not made with the curre`, `error:research/7-analyze.mjs#main:throw new Error("no reference labels found in data/gold (lab`, `error:research/7-analyze.mjs#readGold:throw new Error(`${file} line ${i + 1}: ${err.message}`);`, `error:research/lib/claude.mjs#adoptPending:throw err;` and 107 more, listed in rust/obligations-decisions.toml
Decision: waived, because research/ is a private data package (app store review collection and analysis), not in the npm files list and not ported; see D1.
Consequences: `app lift` no longer stops on them, and nothing proves the lifted program reproduces them; delete the entry from the decisions file to make them block again, which a change in the code of the function one names does too, for that one
