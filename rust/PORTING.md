# How the JavaScript is translated

The Rust port is a line-by-line translation of the JavaScript at the commit named in `DECISIONS.md`.
It keeps the original's functions, names (in snake_case), order, branches and local variables, so a
diff of `detect.js` upstream maps to one place in Rust. It is not a rewrite.

## Layout

| JavaScript | Rust |
| --- | --- |
| `detect.js` lines 1 to 4105 (helpers, constants) | `src/detect/helpers/h1.rs` to `h4.rs`, shared types in `types.rs` |
| `detect.js` rules array (lines 4106 to 10307) | `src/detect/rules/r1.rs` to `r7.rs`, the table in `rules/mod.rs` |
| `detect.js` lines 10308 to the end (config, walk, scan, output, `main`) | `src/detect/scan.rs` |
| `record.js` | `src/record.rs` |
| `scripts/hook.js` | `src/hook.rs` |
| `cli/install.js`, `cli/hook.js` | `src/cli.rs` |
| JS semantics (strings, regexes, JSON, `path`) | `src/js/` |

## Strings

- A JS string is UTF-16: `S` (`Vec<u16>`) when owned, `&[u16]` when borrowed. Never Rust `String`
  for JS text: offsets, `length` and slicing are in UTF-16 units, as rule hits and lines are.
  The stack name (`"js"`, `"web"`, ...) is the one exception: it is a `&str`.
- Literals: `w!("text")` gives `&'static [u16]`; `s("text")` an owned `S`.
- Indexes, lengths and counts are `i64` (JS uses -1 for "not found"). Use `f64` only where the JS
  does fractional arithmetic.
- `text[i]` is `ch(text, i)` (`Option<u16>`, `None` is `undefined`); `text[i] === "x"` is
  `is(text, i, 'x')`. Where the JS passes `text[i]` to a regex or a string function, use
  `ch_str(text, i)`, which is `"undefined"` out of range, as JS converts it.
- `slice(a, b)` is `slice(text, a, b)` (owned) or `sub(text, a, b)` (borrowed), with JS's
  negative and out-of-range handling. `substring` is `substring`. `indexOf`, `lastIndexOf`,
  `includes`, `startsWith`, `endsWith`, `trim`, `trimStart`, `trimEnd`, `toLowerCase`,
  `toUpperCase`, `split(string)`, `join`, `repeat`, `padStart` have functions of the same name
  in `js`. `lastIndexOf(x, from)` is `last_index_of_from`.
- Template literals and `+` are `cat(&[a, b, c])`.
- Keep `undefined`, `null` and `""` apart wherever the JS tells them apart (`??` against `||`,
  `=== undefined`): use `Option`.

## Regular expressions

- A literal `/source/flags` becomes `re!(r"source", "flags")`, the source copied character for
  character (use `r#"..."#` when it holds a quote). Each evaluation gives a fresh object with
  `lastIndex` 0, as a JS literal does. Never rewrite a pattern into another dialect, never
  simplify one: the engine (`js_compat::jsre`, and `regress` for the `u` flag) is JS's own.
- `new RegExp(text, flags)` is `Re::new(&text, "flags")` (cached by source and flags).
- `re.test(s)` is `.test(&s)`, `re.exec(s)` is `.exec(&s)` (`Option<M>`), both moving `lastIndex`
  for `g` and `y` as JS does. `M`: `.s()` the match, `.g(i)` a group (`None` is `undefined`),
  `.index` / `.idx()`, `.end`, `.named("name")`.
- `s.match(re)` is `match_first(s, &mut re)` without `g` and `match_global(s, &mut re)` with it.
  `s.matchAll(re)` is `match_all(s, &re)`, `s.search(re)` is `search`, `s.replace(re, text)` is
  `replace` (with `$1`, `$&`, `$<name>`), `s.replace(re, fn)` is `replace_fn`, `s.split(re)` is
  `split_re` (`split_re_full` keeps `undefined` captures as `None`).
- The `matches(re, text)` generator of detect.js is `js::matches(&re, text)`.
- A module-level regex constant that never carries `lastIndex` between uses becomes a function
  returning `re!(...)`, named after the constant in snake_case. One whose `g` or `y` state
  matters across calls is a `thread_local!` `RefCell<Re>`, reset exactly where the JS resets it.

## Values

- Arrays are `Vec`. A `Set` or `Map` that is iterated is `IndexSet` / `IndexMap` (insertion
  order); one only looked up may be `HashSet` / `HashMap`. Objects of fixed shape are structs.
- `arr.sort(cmp)` is `js::sort_by` (stable, as V8's). `arr.sort()` without a comparator sorts by
  UTF-16 string order, numbers included.
- `Number(x)` / `+x` is `to_number`, `parseInt` is `parse_int`, `parseFloat` is `parse_float`,
  `Math.round` is `math_round`, `String(n)` is `num(n)`.
- `throw new Error(m)` is `js::throw(m)`, which `main` catches and reports as JS would.
- Generators become functions returning a `Vec` or an iterator: the results must be the same.
- Module-level caches (`let cache = { code: null, ... }`) become `thread_local!` `RefCell`s keyed
  the same way.

## Checking a translation

`node rust/compat/inspect.js <name> '<json args>'` prints what any top-level function or constant
of detect.js returns; `rust/compat/load.js` gives all of them to a script. Put the cases in
`#[cfg(test)]` tests next to the code, with non-ASCII input too (emoji, surrogate pairs, `İ`, the
Kelvin sign, U+2028).

## Catching up with the JavaScript

The port follows commit `129a45e2` (see `DECISIONS.md`). To bring in later changes, from the
repository root:

1. List them: `git diff 129a45e2 -- skills/unslop-anything/scripts cli`.
2. Find each changed function by its snake_case name (`grep -rn "fn <name>" rust/src`); a rule's
   `find` is listed by id in `src/detect/rules/mod.rs`. A new rule goes in the `rN.rs` file of
   its neighbours and in that table, in the same order as the JS array.
3. Translate the hunk by the rules above. Keep the speed changes listed in `DECISIONS.md` D6 in
   step: a rule rewritten there (status-dot, gradient-text, template-punctuation, sparkle-icon,
   emoji-icon) still holds its regex verbatim, so copy the new regex into the same place.
4. Record every `rule.find` call the JS tests make, then replay them against Rust:

   ```bash
   NODE_OPTIONS="--require $PWD/rust/compat/record-finds.js" UNSLOP_RECORD_FINDS=/path/finds.jsonl node --test test/*.test.js
   cargo run --release --manifest-path rust/Cargo.toml --example finds -- /path/finds.jsonl
   ```

5. Run the JS tests against the Rust binaries (build them first, then point the adapter at them):

   ```bash
   cargo build --release --manifest-path rust/Cargo.toml --bins --example call
   NODE_OPTIONS="--require $PWD/rust/compat/preload.js" node --test test/*.test.js
   ```

   The four tests that patch `fs` or `fs.renameSync` inside the test process cannot reach a
   separate binary; everything else should pass.
6. Record the CLI cases again and replay them. The install cases hold a copy of the installed
   skill, so any change under `skills/` changes them:

   ```bash
   rust-anything app record --fresh test/fixtures --name unslop-anything --inputs rust/compat/app-inputs.jsonl . -- node cli/install.js
   rust-anything app replay --build rust/target/release/unslop-anything .
   ```

Set `UNSLOP_RUST_BIN_DIR` (or `CARGO_TARGET_DIR`) when the binaries are not in `rust/target/release`.
