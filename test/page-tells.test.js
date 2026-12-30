"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { scanSource } = require("../skills/unslop-anything/scripts/detect.js");

const linesFor = (rule, src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === rule).map((f) => f.line);

test("tracked-caps-label flags text typed in capitals with tracking, not sentence case, display sizes or table heads", () => {
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<p class="text-[11px] tracking-[0.14em] text-gray-500">NAVIGATION</p>\n', "a.html"), [1]);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<p className="text-xs tracking-widest">\n  BUILT ON\n</p>\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<p class="text-xs tracking-widest">\u{1F4B0} PAID THIS MONTH</p>\n', "a.html"), [1]);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<p class="text-xs tracking-widest">Navigation</p>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<h1 class="text-5xl tracking-wide">LAUNCH</h1>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<p class="text-[22px] tracking-wide">LAUNCH</p>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<th class="text-xs tracking-wider">NAME</th>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<p class="text-xs tracking-[0.02em]">NAVIGATION</p>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<p class="text-xs tracking-widest">OK</p>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<p class="text-xs tracking-widest">{label}</p>\n', "a.tsx"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", ".eyebrow { text-transform: uppercase; letter-spacing: 0.1em; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("tracked-caps-label", ".eyebrow { text-transform: uppercase; --eyebrow-letter-spacing: 0.1em; }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", ".eyebrow { --eyebrow-text-transform: uppercase; letter-spacing: 0.1em; }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<p class="text-xs my-uppercase my-tracking-widest">NAV</p>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<p class="text-[11px] my-tracking-wider">NAVIGATION</p>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<Text data-textTransform="uppercase" data-letterSpacing="0.1em">x</Text>\n', "a.tsx"), []);
});

test("tracked-caps-label leaves a button, a field, a key and a wordmark alone, as none is a section label", () => {
  for(const [src, file] of [
    ['<button className="text-sm uppercase tracking-wide">Buy now</button>\n', "Buy.tsx"],
    ['<Button className="uppercase tracking-wide">Buy now</Button>\n', "Buy.tsx"],
    ['<input className="uppercase tracking-widest" maxLength={6} />\n', "RoomCode.tsx"],
    ['<Input className={cn("uppercase tracking-widest", className)} />\n', "RoomCode.tsx"],
    ['<kbd class="text-xs uppercase tracking-wide">esc</kbd>\n', "search.html"],
    ['const buttonVariants = cva(\n  "inline-flex h-9 uppercase tracking-wide",\n);\n', "button.tsx"],
    ["const styles = StyleSheet.create({\n  buttonText: { fontSize: 14, textTransform: 'uppercase', letterSpacing: 1 },\n});\n", "Buy.tsx"],
    ["const Buy = styled.button`\n  text-transform: uppercase;\n  letter-spacing: 0.05em;\n`;\n", "Buy.tsx"],
    [".btn { text-transform: uppercase; letter-spacing: 0.05em; }\n", "theme.css"],
    [".navbar-brand { font-size: 14px; text-transform: uppercase; letter-spacing: 0.0625em; }\n", "theme.css"],
    [".form input[type=text], kbd { text-transform: uppercase; letter-spacing: 0.1em; }\n", "theme.css"],
    [".btn-buy { @apply uppercase tracking-wide; }\n", "theme.css"],
  ]) {
    assert.deepStrictEqual(linesFor("tracked-caps-label", src, file), [], src);
  }

  for(const [src, file] of [
    ['<p className="text-sm uppercase tracking-wide">Buy now</p>\n', "Buy.tsx"],
    ['<button type="button"><span className="text-xs uppercase tracking-wide">Overview</span></button>\n', "Buy.tsx"],
    ["const styles = StyleSheet.create({ overview: { textTransform: 'uppercase', letterSpacing: 1 } });\n", "Buy.tsx"],
    [".btn-group .label { text-transform: uppercase; letter-spacing: 0.05em; }\n", "theme.css"],
    [".btn, .eyebrow { text-transform: uppercase; letter-spacing: 0.05em; }\n", "theme.css"],
  ]) {
    assert.deepStrictEqual(linesFor("tracked-caps-label", src, file), [1], src);
  }
});

test("tracked-caps-label leaves menu links, tabs and links drawn as buttons alone, but not a title among them", () => {
  for(const [src, file] of [
    [".navbar-nav > li.nav-item > a.nav-link { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.0625em; }\n", "theme.css"],
    ["nav ul li a { text-transform: uppercase; letter-spacing: 1px; }\n", "theme.css"],
    ["#mainNav a, .site-menu li { text-transform: uppercase; letter-spacing: 1px; }\n", "theme.css"],
    [".tabs .tab { text-transform: uppercase; letter-spacing: 0.08em; }\n", "theme.css"],
    [".menu__link { @apply uppercase tracking-wide; }\n", "theme.css"],
    ['<nav className="text-xs uppercase tracking-wide"><a href="/work">Work</a></nav>\n', "Header.tsx"],
    ['<nav><a className="text-xs uppercase tracking-wide" href="/work">Work</a></nav>\n', "Header.tsx"],
    ['<nav><Link className="text-xs uppercase tracking-wide" href="/work">Work</Link></nav>\n', "Header.tsx"],
    ['<NavLink className="text-xs uppercase tracking-wide" to="/work">Work</NavLink>\n', "Header.tsx"],
    ['<nav><router-link class="text-xs uppercase tracking-wide" to="/work">Work</router-link></nav>\n', "Header.vue"],
    ['<TabsTrigger value="week" className="text-xs uppercase tracking-wide">Week</TabsTrigger>\n', "Report.tsx"],
    ['<a className="rounded-full bg-black px-6 py-3 text-xs uppercase tracking-wide text-white" href="/work">See the work</a>\n', "Hero.tsx"],
    ['<Link className={cn("inline-flex h-11 border border-black px-8 text-xs uppercase tracking-wide", className)} href="/work">See the work</Link>\n', "Hero.tsx"],
    [".project-link { background: #111; padding: 0.8rem 1.5rem; text-transform: uppercase; letter-spacing: 1px; }\n", "theme.css"],
    ["const styles = StyleSheet.create({\n  navLink: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 1 },\n});\n", "Header.tsx"],
  ]) {
    assert.deepStrictEqual(linesFor("tracked-caps-label", src, file), [], src);
  }

  for(const [src, file] of [
    ['<nav><h3 className="text-xs uppercase tracking-wide">Solutions</h3><a href="/work">Work</a></nav>\n', "Footer.tsx"],
    ['<nav><a href="/">Home</a></nav><a className="text-xs uppercase tracking-wide" href="/blog/design">Design</a>\n', "Card.tsx"],
    ['<a className="rounded-full border bg-white px-3 py-1 text-xs uppercase tracking-wide" href="/changelog">New in May</a>\n', "Hero.tsx"],
    [".topic-link { background: #eee; padding: 2px 8px; text-transform: uppercase; letter-spacing: 1px; }\n", "theme.css"],
    [".nav-title { text-transform: uppercase; letter-spacing: 0.08em; }\n", "theme.css"],
    ["nav h4 { text-transform: uppercase; letter-spacing: 0.08em; }\n", "theme.css"],
    [".card a { text-transform: uppercase; letter-spacing: 0.08em; }\n", "theme.css"],
    [".table a { text-transform: uppercase; letter-spacing: 0.08em; }\n", "theme.css"],
  ]) {
    assert.deepStrictEqual(linesFor("tracked-caps-label", src, file), [1], src);
  }
});

test("hover-no-focus flags a control styled on hover in a file with no focus style", () => {
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn:hover { background: #222; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hover-no-focus", "<style>\n.x { color: red }\na:hover { color: #222 }\n</style>\n", "a.vue"), [3]);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn:hover { background: #222; }\n.btn:focus-visible { outline: 2px solid #222; }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".nav-link:hover { color: #222 }\n:focus { outline-offset: 2px }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn:hover { transform: scale(0.98); }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".title:hover { color: #222; }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hover-no-focus", 'const css = ".btn:hover { color: red }";\n', "a.tsx"), []);
});

test("hover-no-focus counts a data-highlighted or data-focus-visible style as focus", () => {
  assert.deepStrictEqual(linesFor("hover-no-focus", ".menu-item {\n  &[data-highlighted],\n  &:hover {\n    background: #eee;\n  }\n}\n", "a.scss"), []);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn:hover { background: #222; }\n.btn[data-focus-visible] { outline: 2px solid; }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".menu-item {\n  &:hover {\n    background: #eee;\n  }\n}\n", "a.scss"), [2]);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn:hover { background: #222; }\n.btn[data-highlighted-row] { color: red; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn:hover { background: #222; }\n.item:not([data-highlighted]) { opacity: 0.8; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hover-no-focus", '.btn:hover { background: #222; }\n.item[data-highlighted="false"] { opacity: 0.8; }\n', "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hover-no-focus", '.btn:hover { background: #222; }\n.btn[data-state="open"] { color: red; }\n', "a.css"), [1]);
});

test("hover-no-focus counts a focus style from a mixin, @apply, a utility class or a state class", () => {
  for(const [src, file] of [
    [".link {\n  @include focus-visible();\n  &:hover { color: #222; }\n}\n", "a.scss"],
    [".link {\n  @extend %focus-ring;\n  &:hover { color: #222; }\n}\n", "a.scss"],
    [".link {\n  .focus-ring();\n  &:hover { color: #222; }\n}\n", "a.less"],
    [".btn { @apply px-4 focus-visible:ring-2; }\n.btn:hover { background: #222; }\n", "a.css"],
    ['<template><button class="btn focus-visible:ring-2">Save</button></template>\n<style scoped>\n.btn:hover { background: #222; }\n</style>\n', "a.vue"],
    [".btn:hover { background: #222; }\n.btn.cdk-keyboard-focused { outline: 2px solid; }\n", "a.css"],
    [".btn:hover { background: #222; }\n.btn.focus-visible { outline: 2px solid; }\n", "a.css"],
    [".btn:hover { background: #222; }\n.btn[data-focused] { outline: 2px solid; }\n", "a.css"],
  ]) {
    assert.deepStrictEqual(linesFor("hover-no-focus", src, file), [], src);
  }

  for(const [src, file, line] of [
    [".link {\n  @include no-focus-outline;\n  &:hover { color: #222; }\n}\n", "a.scss", 3],
    [".link {\n  @include button-reset;\n  &:hover { color: #222; }\n}\n", "a.scss", 3],
    [".btn { @apply px-4 hover:underline; }\n.btn:hover { background: #222; }\n", "a.css", 2],
    [".btn:hover { background: #222; }\n.btn.focus-group { gap: 4px; }\n", "a.css", 1],
    [".btn:hover { background: #222; }\n.btn:not(.focus-visible) { outline: none; }\n", "a.css", 1],
    ['<script setup>\nconst opts = { focus: true };\n</script>\n<style scoped>\n.btn:hover { background: #222; }\n</style>\n', "a.vue", 5],
  ]) {
    assert.deepStrictEqual(linesFor("hover-no-focus", src, file), [line], src);
  }
});

test("hover-no-focus leaves a hover that looks like the control at rest alone", () => {
  for(const [src, file] of [
    ["a,\na:visited,\na:hover {\n  color: #1976d2;\n  text-decoration: none;\n}\n", "a.css"],
    ["a:active,\na:hover {\n  outline: 0;\n}\n", "a.css"],
    ["a:hover { outline-width: 0; }\n", "a.css"],
    ["a { color: var(--accent); }\na:hover { color: var(--accent); }\n", "a.css"],
    [".btn.primary { color: #fff; background: #111; }\n.btn.primary:hover { color: #fff; }\n", "a.css"],
    [".nav-link {\n  color: inherit;\n  text-decoration: none;\n  &:hover { text-decoration: none; }\n}\n", "a.scss"],
  ]) {
    assert.deepStrictEqual(linesFor("hover-no-focus", src, file), [], src);
  }

  for(const [src, file, line] of [
    ["a, a:visited { color: #1976d2; }\na:hover { color: #115293; }\n", "a.css", 2],
    ["a, .btn:hover { color: #1976d2; }\n", "a.css", 1],
    ["a:hover { outline: 0; color: #115293; }\n", "a.css", 1],
    ["a { color: #111; }\na:hover { color: #111; opacity: 0.8; }\n", "a.css", 2],
    [".nav a { color: #111; }\n.menu a:hover { color: #111; }\n", "a.css", 2],
    ["a { color: #111; }\na:hover { color: #111; }\n.btn:hover { background: #222; }\n", "a.css", 3],
    [".nav-link {\n  color: #111;\n  span { color: #222; }\n  &:hover { color: #222; }\n}\n", "a.scss", 4],
  ]) {
    assert.deepStrictEqual(linesFor("hover-no-focus", src, file), [line], src);
  }
});

test("hover-no-focus counts opacity and background-image on a control (issue #1201)", () => {
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn:hover { opacity: 0.8; }\n", "buttons.css"), [1]);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn:hover { background-image: linear-gradient(#4f46e5, #4338ca); }\n", "buttons.css"), [1]);
  assert.deepStrictEqual(linesFor("hover-no-focus", "a:hover { opacity: .7; }\n", "buttons.css"), [1]);
  assert.deepStrictEqual(linesFor("hover-no-focus", "button:hover { stroke: #4f46e5; }\n", "buttons.css"), [1]);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn:hover { opacity: 0.8; }\n.btn:focus-visible { outline: 2px solid #4338ca; }\n", "buttons.css"), []);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".card:hover { opacity: 0.8; }\n", "buttons.css"), []);
});

test("hover-no-focus leaves a scrollbar's hover alone", () => {
  assert.deepStrictEqual(linesFor("hover-no-focus", ".side-nav-body::-webkit-scrollbar-thumb:hover {\n  background-color: #ccc;\n}\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".nav-list::-webkit-scrollbar:hover { background: #eee; }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".nav::-webkit-scrollbar-thumb:hover,\n.nav a:hover {\n  color: #222;\n}\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".nav-link:hover { color: #222; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".menu-link:hover .scroller::-webkit-scrollbar-thumb { background: red; }\n", "a.css"), [1]);
});

test("hover-no-focus reads tab as a whole word in a class name (issue #1029)", () => {
  const hover = (sel) => linesFor("hover-no-focus", `${sel}:hover { color: #222; }
`, "a.css");
  for (const sel of [".table-row", ".data-table tr", ".stable-list li", ".tablet", ".dataTable"]) assert.deepStrictEqual(hover(sel), [], sel);
  for (const sel of [".tab", ".tabs", ".tab-item", ".tabs__trigger", ".nav-tab", ".tabTrigger", ".settingsTab", ".tablist", ".TABTrigger", ".TABOn", ".TABs",'[role="menuItem" i]']) assert.deepStrictEqual(hover(sel), [1], sel);
});

test("hover-no-focus reads nav, link and cta as words in a class name", () => {
  const hover = (sel) => linesFor("hover-no-focus", `${sel}:hover { background: #222; }\n`, "a.css");
  for (const sel of [".rectangle", ".rectangle-12", ".octagon", ".spectacle", ".unavailable", ".navy-box", ".bg-navy", ".blink", ".blinking-dot", ".item--with-link", ".card.has-menu"]) assert.deepStrictEqual(hover(sel), [], sel);
  for (const sel of [".cta", ".heroCtaBox", ".hero-cta", ".herocta", ".navbar", ".sidenav", ".topNavItem", ".weblink", ".permalink", ".linkedin", ".submenu-item", ".rectangle .btn", ".rectangle a"]) assert.deepStrictEqual(hover(sel), [1], sel);
});

test("hover-no-focus reads a nested &:hover with its parent selector (issue #1150)", () => {
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn {\n  background: #111;\n  &:hover { background: #222; }\n}\n", "button.scss"), [3]);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn {\n  background: #111;\n  &:hover { background: #222; }\n}\n", "button.css"), [3]);
  assert.deepStrictEqual(linesFor("hover-no-focus", "<style lang=\"scss\">\n.nav-link {\n  &:hover { color: #222; }\n}\n</style>\n", "Nav.vue"), [3]);
  // A nested focus style stays quiet, and so does a hover on a class that is not a control.
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn {\n  &:hover { background: #222; }\n  &:focus-visible { outline: 2px solid #222; }\n}\n", "button.scss"), []);
  assert.deepStrictEqual(linesFor("hover-no-focus", ".title {\n  &:hover { color: #222; }\n}\n", "title.scss"), []);
});

test("hover-no-focus reports the hover ancestor's line when :hover is nested (issue #1180)", () => {
  // The :hover is on line 2; the leaf .title is on line 4.
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn {\n  &:hover {\n    background: #222;\n    .title { color: #eee; }\n  }\n}\n", "a.css"), [2]);
  // The :hover is on the outermost rule, two levels above the leaf.
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn:hover {\n  .wrap {\n    .title { color: #eee; }\n  }\n}\n", "a.css"), [1]);
  // A leaf that carries its own :hover still reports on its own line.
  assert.deepStrictEqual(linesFor("hover-no-focus", ".btn {\n  background: #111;\n  &:hover { background: #222; }\n}\n", "button.scss"), [3]);
});

test("hover-no-focus does not expand deeply nested comma selectors without :hover (issue #1180)", () => {
  // 30 nested `.x, .y` blocks would make 2^30 selectors if expanded.
  let deep = ".title { color: #222; }";
  for (let i = 0; i < 30; i++) deep = `.x, .y {\n${deep}\n}`;
  assert.deepStrictEqual(linesFor("hover-no-focus", deep, "a.css"), []);
  // The same nesting around a real hovered control still reports, on the
  // hover's own line, even though the expansion is capped.
  let hovered = ".btn:hover { background: #222; }";
  for (let i = 0; i < 30; i++) hovered = `.x, .y {\n${hovered}\n}`;
  assert.deepStrictEqual(linesFor("hover-no-focus", hovered, "a.css"), [31]);
});

test("accent-word reads an underlined word in a heading", () => {
  const rulesFor = (src) => scanSource(src, "Hero.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor("<h1>Our <u>fast</u> platform</h1>\n"), ["accent-word"]);
  // A plain heading, and a note outside the heading, stay quiet.
  assert.deepStrictEqual(rulesFor("<h1>Our fast platform</h1>\n"), []);
  assert.deepStrictEqual(rulesFor("<p>See <u>note</u>.</p>\n"), []);
});

test("accent-word flags one colored, italic or highlighted phrase inside a heading", () => {
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Ship invoices <span class="text-indigo-600">faster</span></h1>\n', "a.html"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Ship invoices <span onClick={() => open(true)} className="text-indigo-600">faster</span></h1>\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Ship invoices <span className={cn("font-semibold", "text-indigo-600")}>faster</span></h1>\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Ship invoices <span className={`font-semibold ${tone} text-indigo-600`}>faster</span></h1>\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", "<h2>Built for <em>busy</em> teams</h2>\n", "a.html"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", '<h1 className="text-5xl">\n  Plan <mark>less</mark> today\n</h1>\n', "a.tsx"), [2]);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Good <span style="color: #e11d48">bread</span> daily</h1>\n', "a.html"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Good <span style={{ "color": "#e11d48" }}>bread</span> daily</h1>\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Good <span style={ { color: "#e11d48" } }>bread</span> daily</h1>\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", '<h1><span class="text-indigo-600">The whole heading</span></h1>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Ship <span class="bg-clip-text text-transparent bg-gradient-to-r from-sky-500 to-teal-500">faster</span></h1>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Orders <span class="sr-only">for today</span></h1>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Favorites <i class="fa fa-star"></i></h1>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Total <span class="tabular-nums">$9</span></h1>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("accent-word", '<h4>Ship <span class="text-indigo-600">faster</span></h4>\n', "a.html"), []);
});

test("accent-word leaves a muted note in a heading alone, such as (optional) or 12 members", () => {
  for(const [src, file] of [
    ['<h3>Address <span className="text-sm text-gray-500">(optional)</span></h3>\n', "Form.tsx"],
    ['<h2 className="text-2xl">Team <span className="ml-2 text-base font-normal text-zinc-500 dark:text-zinc-400">12 members</span></h2>\n', "Team.tsx"],
    ['<h1 className="text-4xl">Pro <span className="text-lg text-neutral-500">per month</span></h1>\n', "Plan.tsx"],
    ['<h1 className="text-4xl">Pro <span className="text-gray-500">/month</span></h1>\n', "Plan.tsx"],
    ['<h2>Address <span class="text-muted">optional</span></h2>\n', "form.html"],
    ["<h2>Address <em>(optional)</em></h2>\n", "form.html"],
    ['<Title order={3}>Address <Text span c="dimmed">optional</Text></Title>\n', "Form.tsx"],
    ['<Heading>Address <Text as="span" color="gray.500" fontSize="sm">optional</Text></Heading>\n', "Form.tsx"],
    ['<Typography variant="h2">Address <Box component="span" color="text.secondary">optional</Box></Typography>\n', "Form.tsx"],
  ]) {
    assert.deepStrictEqual(linesFor("accent-word", src, file), [], src);
  }

  for(const [src, file] of [
    ['<h1 className="text-6xl">Build faster. <span className="text-gray-400">Ship sooner.</span></h1>\n', "Hero.tsx"],
    ['<h1 className="text-6xl">Build <span className="text-lg text-indigo-600">faster</span></h1>\n', "Hero.tsx"],
    ['<Heading>Build <Text as="span" color="blue.500" fontSize="sm">faster</Text></Heading>\n', "Hero.tsx"],
    ['<Typography variant="h1">Build <Box component="span" color="secondary.main">faster</Box></Typography>\n', "Hero.tsx"],
  ]) {
    assert.deepStrictEqual(linesFor("accent-word", src, file), [1], src);
  }
});

test("accent-word leaves the name of an icon in a ligature font alone", () => {
  for(const src of [
    '<h2><i class="material-icons">settings</i> Settings</h2>\n',
    '<h2><i class="material-icons-outlined text-indigo-600">credit_card</i> Billing</h2>\n',
    '<h1><span class="material-symbols-outlined text-indigo-600" aria-hidden="true">rocket_launch</span> Releases</h1>\n',
    '<h3>Rooms <i class="icon f7-icons">house</i></h3>\n',
  ]) {
    assert.deepStrictEqual(linesFor("accent-word", src, "settings.html"), [], src);
  }

  assert.deepStrictEqual(linesFor("accent-word", '<h1><i class="material-icons">bolt</i> Ship <span class="text-indigo-600">faster</span></h1>\n', "a.html"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Our <i class="material">finest</i> cloth</h1>\n', "a.html"), [1]);
});

test("accent-word reads MUI's Typography h1 with a colored Box span (issue #1365)", () => {
  const flagged = [
    '<Typography variant="h1">Ship <Box component="span" color="primary.main">faster</Box></Typography>\n',
    '<Typography variant="h2">Ship <Box component={"span"} color={"secondary.main"}>faster</Box></Typography>\n',
    '<Typography variant={"h3"}>Ship <Box component="span" color="primary.main">faster</Box> today</Typography>\n',
    '<Typography component="h1" variant="h4">Ship <Box component="span" color="primary.main">faster</Box></Typography>\n',
    '<Typography variant="h1">Ship <Box component="span" sx={{ color: "primary.main" }}>faster</Box></Typography>\n',
  ];
  for (const src of flagged) assert.deepStrictEqual(linesFor("accent-word", src, "Hero.tsx"), [1], src);
  const quiet = [
    // body1 and h4 to h6 are not this heading, and a Box with no colour is not an accent.
    '<Typography variant="body1">Ship <Box component="span" color="primary.main">faster</Box></Typography>\n',
    '<Typography variant="h4">Ship <Box component="span" color="primary.main">faster</Box></Typography>\n',
    '<Typography variant="h1">Ship <Box component="span">faster</Box></Typography>\n',
  ];
  for (const src of quiet) assert.deepStrictEqual(linesFor("accent-word", src, "Hero.tsx"), [], src);
});

test("accent-word reads Mantine's Title with a colored Text span (issue #1414)", () => {
  const flagged = [
    '<Title order={1}>Plan your week <Text span c="blue" inherit>faster</Text></Title>\n',
    '<Title>Plan your week <Text span c="blue">faster</Text></Title>\n',
    '<Title order={3}>Plan your week <Text component="span" c="blue">faster</Text></Title>\n',
  ];
  for(const src of flagged) {
    assert.deepStrictEqual(linesFor("accent-word", src, "Hero.tsx"), [1], src);
  }

  const quiet = [
    '<Title order={4}>Plan your week <Text span c="blue">faster</Text></Title>\n',
    '<Title order={1}>Plan your week <Text span inherit>faster</Text></Title>\n',
    '<Title order={1} c="blue">Plan your week faster</Title>\n',
  ];
  for(const src of quiet) {
    assert.deepStrictEqual(linesFor("accent-word", src, "Hero.tsx"), [], src);
  }
});

test("accent-word reads Chakra UI's Heading with a colored Text as span (issue #1194)", () => {
  const flagged = [
    '<Heading fontSize="5xl">Meditation for the <Text as="span" color="green.400">sleepless</Text></Heading>\n',
    '<Heading as="h1">Build <Text as={"span"} color={"purple.500"}>faster</Text> today</Heading>\n',
    "<Heading as='h2'>Build <Text as={'span'} color='purple.500'>faster</Text> today</Heading>\n",
    '<h1>Build <Text as="span" color="purple.500">faster</Text> today</h1>\n',
    // An `as` in another prop's value does not make the Heading an h4, and a comparison in color={...}
    // does not end the Text tag.
    "<Heading title='Render as=\"h4\"'>Build <Text as=\"span\" color=\"green.400\">faster</Text> today</Heading>\n",
    '<h1>Build <Text as="span" color={score > 0 ? "green.400" : "red.400"}>faster</Text> today</h1>\n',
  ];
  for (const src of flagged) assert.deepStrictEqual(linesFor("accent-word", src, "Hero.tsx"), [1], src);
  const quiet = [
    // Bold only: not counted for <strong> either.
    '<Heading>Build faster <Text as="span" fontWeight="bold">today</Text></Heading>\n',
    // A heading level below h3, and a Text that is not a span.
    '<Heading as="h4">Build <Text as="span" color="purple.500">faster</Text> today</Heading>\n',
    '<Heading as={"h6"}>Build <Text as="span" color="purple.500">faster</Text> today</Heading>\n',
    '<Heading>Build <Text color="purple.500">faster</Text> today</Heading>\n',
    // Nothing else in the heading, and a lower-case tag of the same name.
    '<Heading><Text as="span" color="purple.500">Faster</Text></Heading>\n',
    '<heading>Build <Text as="span" color="purple.500">faster</Text> today</heading>\n',
    // `color` and `as` written inside another prop's value are not props of the Text.
    '<h1>Build <Text as="span" title=\'Use color="green.400"\' fontWeight="bold">faster</Text> today</h1>\n',
    '<h1>Build <Text title=\'as="span" color="green.400"\'>faster</Text> today</h1>\n',
    // A Text outside any heading.
    '<Text>Build <Text as="span" color="purple.500">faster</Text> today</Text>\n',
  ];
  for (const src of quiet) assert.deepStrictEqual(linesFor("accent-word", src, "Hero.tsx"), [], src);
});

test("accent-word reads an accent class from a CSS module (issue #1152)", () => {
  const h1 = (span) => `<h1>Ship ${span}faster</span> today</h1>\n`;
  // The issue's repro: a module member counts like the plain class of the same name.
  assert.deepStrictEqual(linesFor("accent-word", h1("<span className={styles.accent}>"), "Hero.tsx"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", h1("<span className={styles.highlight}>"), "Hero.tsx"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", h1('<span className={styles["brand"]}>'), "Hero.tsx"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", h1("<span className={heroStyles.primary}>"), "Hero.tsx"), [1]);
  assert.deepStrictEqual(linesFor("accent-word", '<template>\n  <h1>Ship <span :class="$style.accent">faster</span> today</h1>\n</template>\n', "Hero.vue"), [2]);
  // The plain class still reports.
  assert.deepStrictEqual(linesFor("accent-word", h1('<span className="accent">'), "Hero.tsx"), [1]);
  // A module class that is not a color word, or a member of something that is not a module, stays quiet.
  assert.deepStrictEqual(linesFor("accent-word", h1("<span className={styles.nowrap}>"), "Hero.tsx"), []);
  assert.deepStrictEqual(linesFor("accent-word", h1("<span className={theme.accent}>"), "Hero.tsx"), []);
  // Static classes next to a module member are kept.
  assert.deepStrictEqual(linesFor("accent-word", '<template>\n  <h1>Ship <span class="text-accent" :class="$style.nowrap">faster</span> today</h1>\n</template>\n', "Hero.vue"), [2]);
  // Only the tag's own className / :class counts.
  assert.deepStrictEqual(linesFor("accent-word", h1("<span data-className={styles.accent}>"), "Hero.tsx"), []);
  assert.deepStrictEqual(linesFor("accent-word", h1('<span data-style="color: #e11d48">'), "Hero.tsx"), []);
  assert.deepStrictEqual(linesFor("accent-word", h1('<span data-style={{ color: "#e11d48" }}>'), "Hero.tsx"), []);
  assert.deepStrictEqual(linesFor("accent-word", '<template>\n  <h1>Ship <span title="x :class=\'$style.accent\'">faster</span> today</h1>\n</template>\n', "Hero.vue"), []);
});

test("accent-word reads a Tailwind arbitrary color that is not hex (issue #1028)", () => {
  const heading = (cls) => `<h1>Ship <span className="${cls}">faster</span> today</h1>\n`;
  for (const cls of [
    "text-[#6366f1]",
    "text-[hsl(var(--primary))]",
    "text-[hsla(240,5%,10%,0.8)]",
    "text-[rgb(99,102,241)]",
    "text-[rgba(99,102,241,0.9)]",
    "text-[oklch(0.62_0.19_275)]",
    "text-[color-mix(in_oklch,var(--brand),white)]",
    "text-[color:var(--brand)]",
    "text-[var(--brand)]",
    "text-(--color-brand)",
    "text-(color:--brand)",
    "md:text-[hsl(var(--primary))]",
    "font-bold text-[rgb(99,102,241)]/80",
  ]) {
    assert.deepStrictEqual(linesFor("accent-word", heading(cls), "Hero.tsx"), [1], cls);
  }
  // Sizes and other non-color values set nothing apart.
  for (const cls of [
    "text-[2rem]",
    "text-[clamp(2rem,5vw,4rem)]",
    "text-[length:var(--size)]",
    "text-(length:--size)",
    "text-[calc(1rem+2px)]",
  ]) {
    assert.deepStrictEqual(linesFor("accent-word", heading(cls), "Hero.tsx"), [], cls);
  }
});

test("template-punctuation flags meta joined by middle dots and arrows glued to a label", () => {
  assert.deepStrictEqual(linesFor("template-punctuation", '<p class="meta">Design · Engineering · Product</p>\n', "a.html"), [1]);
  assert.deepStrictEqual(linesFor("template-punctuation", "<p>5 min &middot; 70k reads &middot; Tuesday</p>\n", "a.html"), [1]);
  assert.deepStrictEqual(linesFor("template-punctuation", '<a href="/docs">Read the docs →</a>\n', "a.html"), [1]);
  assert.deepStrictEqual(linesFor("template-punctuation", '<Button onClick={go}>\n  Get started →\n</Button>\n', "a.tsx"), [2]);
  assert.deepStrictEqual(linesFor("template-punctuation", 'const cta = "Get started →";\n', "a.ts"), [1]);
  assert.deepStrictEqual(linesFor("template-punctuation", "<p>By Ana · 5 min read</p>\n", "a.html"), []);
  assert.deepStrictEqual(linesFor("template-punctuation", "<p>Lisbon → Porto in three hours</p>\n", "a.html"), []);
  assert.deepStrictEqual(linesFor("template-punctuation", '<input type="password" value="••••">\n', "a.html"), []);
});

test("template-punctuation reads an arrow glued to a Vuetify, Element Plus or Ionic button label (issue #1435)", () => {
  const lines = (src) => linesFor("template-punctuation", src, "Hero.vue");
  assert.deepStrictEqual(lines('<template>\n  <v-btn to="/docs">Read the docs →</v-btn>\n  <el-button>Get started →</el-button>\n  <ion-button>See plans →</ion-button>\n  <q-btn>Go →</q-btn>\n  <UButton>Open →</UButton>\n</template>\n'), [2, 3, 4, 5, 6]);
  assert.deepStrictEqual(lines('<template>\n  <VBtn>Read the docs →</VBtn>\n  <ElButton>Get started →</ElButton>\n  <IonButton>See plans →</IonButton>\n</template>\n'), [2, 3, 4]);
  // The icon form reads the same tags, and a direction word stays quiet.
  assert.deepStrictEqual(lines('<template>\n  <v-btn>Read the docs <ArrowRight /></v-btn>\n  <el-button>Next <ArrowRight /></el-button>\n</template>\n'), [2]);
});

test("template-punctuation reads an arrow that an icon font or an icon element draws after a label", () => {
  for(const [src, file] of [
    ['<a class="btn" href="/docs">Read the docs <i class="fa-solid fa-arrow-right"></i></a>\n', "index.html"],
    ['<a class="btn" href="/docs">Read the docs <i class="fas fa-long-arrow-alt-right"></i></a>\n', "index.html"],
    ['<a href="/docs">Read the docs <i class="bi bi-arrow-right-short" aria-hidden="true"></i></a>\n', "index.html"],
    ['<a href="/docs">Read the docs <span class="material-symbols-outlined">arrow_forward</span></a>\n', "index.html"],
    ['<a mat-button href="/docs">Read the docs <mat-icon iconPositionEnd>arrow_forward</mat-icon></a>\n', "hero.component.html"],
    ['<a href="/docs">Read the docs <ng-icon name="heroArrowRight" /></a>\n', "hero.component.html"],
    ['<a href="/docs">Read the docs <svg lucideArrowRight></svg></a>\n', "hero.component.html"],
    ['<ion-button>Read the docs <ion-icon slot="end" name="arrow-forward"></ion-icon></ion-button>\n', "hero.page.html"],
    ['<NuxtLink to="/docs">Read the docs <Icon name="lucide:arrow-right" /></NuxtLink>\n', "Hero.vue"],
    ['<UButton to="/docs">Read the docs <UIcon name="i-heroicons-arrow-right-20-solid" /></UButton>\n', "Hero.vue"],
    ['<a href="/docs"><span>Read the docs</span> <FontAwesomeIcon icon={faArrowRight} /></a>\n', "Hero.tsx"],
    ["<Link href=\"/docs\">Read the docs <ArrowRight></ArrowRight></Link>\n", "Hero.tsx"],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [1], src);
  }

  for(const src of [
    '<a href="/blog/2">Next <i class="bi bi-arrow-right"></i></a>\n',
    '<a href="/logout">Log out <i class="bi bi-box-arrow-right"></i></a>\n',
    '<a href="/logout">Log out <i class="fa-solid fa-arrow-right-from-bracket"></i></a>\n',
    '<a href="/account">Account <i class="bi bi-chevron-right"></i></a>\n',
    '<a href="/trip">Oslo <i class="bi bi-arrow-right"></i> Bergen</a>\n',
    '<a href="/docs" aria-label="Read the docs"><i class="bi bi-arrow-right"></i></a>\n',
    '<a href="/docs">Read the docs <mat-icon>menu_book</mat-icon></a>\n',
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, "index.html"), [], src);
  }
});

test("template-punctuation reads an arrow in the trailing icon prop of a library's button", () => {
  for(const [src, file] of [
    ["<Button endIcon={<ArrowForwardIcon />}>Read the docs</Button>\n", "Hero.tsx"],
    ['<Button rightIcon={<ArrowForwardIcon />} variant="outline">\n  Read the docs\n</Button>\n', "Hero.tsx"],
    ["<Button rightSection={<IconArrowRight size={14} />}>Read the docs</Button>\n", "Hero.tsx"],
    ['<UButton trailing-icon="i-lucide-arrow-right">Read the docs</UButton>\n', "Hero.vue"],
    ['<UButton to="/docs" label="Read the docs" trailing-icon="i-lucide-arrow-right" />\n', "Hero.vue"],
    ['<v-btn append-icon="mdi-arrow-right">Read the docs</v-btn>\n', "Hero.vue"],
    ['<q-btn icon-right="arrow_forward" label="Read the docs" />\n', "Hero.vue"],
    ['<Button label="Read the docs" icon="pi pi-arrow-right" iconPos="right" />\n', "Hero.vue"],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [1], src);
  }

  for(const [src, file] of [
    ["<Button endIcon={<ArrowForwardIcon />}>Next</Button>\n", "Pager.tsx"],
    ["<Button endIcon={<SendIcon />}>Send message</Button>\n", "Contact.tsx"],
    ["<Button startIcon={<ArrowForwardIcon />}>Read the docs</Button>\n", "Hero.tsx"],
    ["<Select rightSection={<IconArrowRight size={14} />}>Read the docs</Select>\n", "Hero.tsx"],
    ['<UButton trailing-icon="i-lucide-arrow-right" aria-label="Read the docs" />\n', "Hero.vue"],
    ['<Button label="Read the docs" icon="pi pi-arrow-right" />\n', "Hero.vue"],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [], src);
  }
});

test("template-punctuation reads meta pieces written as expressions (issue #1101)", () => {
  for (const [src, file, line] of [
    ["<p>{post.date} · {post.readTime} · {post.author}</p>\n", "PostCard.tsx", 1],
    ["<p>{post.date} · 5 min read · {post.author}</p>\n", "PostCard.tsx", 1],
    ["<p>May 4 · {post.readTime} · Design</p>\n", "PostCard.tsx", 1],
    ["<p>{post.date} • {post.readTime} min read • {post.author}</p>\n", "PostCard.tsx", 1],
    ["<template>\n  <p>{{ post.date }} · {{ post.readTime }} · {{ post.author }}</p>\n</template>\n", "PostCard.vue", 2],
    ["<p>{date} &middot; {readTime} &middot; {author}</p>\n", "PostCard.svelte", 1],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [line], src);
  }
  for (const [src, file] of [
    // One dot between two pieces is still fine.
    ["<p>{post.date} · {post.readTime}</p>\n", "PostCard.tsx"],
    ["<p>By {post.author} · {post.readTime}</p>\n", "PostCard.tsx"],
    ["<template>\n  <p>{{ post.date }} · {{ post.readTime }}</p>\n</template>\n", "PostCard.vue"],
    ["<p>{date} &middot; {readTime}</p>\n", "PostCard.svelte"],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [], src);
  }
});

test("template-punctuation leaves dots in a page title, an option and an alt text alone", () => {
  for(const [src, file] of [
    ["<title>Issues · acme/billing · Forge</title>\n", "index.html"],
    ["<Head>\n  <title>{page} · {section} · Forge</title>\n</Head>\n", "Page.tsx"],
    ["document.title = `${page} · ${section} · Forge`;\n", "title.ts"],
    ['this.title.setTitle("Orders • Settings • Forge");\n', "title.service.ts"],
    ['export const metadata: Metadata = {\n  title: "Docs · API · Forge",\n};\n', "layout.tsx"],
    ['<meta name="description" content="Invoices · Receipts · Taxes">\n', "index.html"],
    ["<option value={city.id}>{city.name} · {city.region} · {city.country}</option>\n", "CitySelect.tsx"],
    ['<img src="/map.png" alt="Oslo · Bergen · Tromsø">\n<svg aria-label="Oslo · Bergen · Tromsø"></svg>\n', "index.html"],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [], src);
  }

  assert.deepStrictEqual(linesFor("template-punctuation", "<title>Post</title>\n<p>Design · 5 min read · Mar 16</p>\n", "index.html"), [2]);
  assert.deepStrictEqual(linesFor("template-punctuation", '<PostCard subtitle="Design · 5 min read · Mar 16" />\n', "Blog.tsx"), [1]);
  assert.deepStrictEqual(linesFor("template-punctuation", 'const posts = [{ title: "Design · 5 min read · Mar 16" }];\n', "Blog.tsx"), [1]);
  assert.deepStrictEqual(linesFor("template-punctuation", '<img alt="Oslo" />\n<p>Design · 5 min read · Mar 16</p>\n', "Blog.tsx"), [2]);
});

test("template-punctuation leaves the arrow of a pager link alone", () => {
  for(const [src, file] of [
    ['<a href="/blog?page=2" rel="next">Next &raquo;</a>\n', "index.html"],
    ['<Link href="/blog/2">Next page →</Link>\n', "Pager.tsx"],
    ['<a href="/blog/2">Older posts <span aria-hidden="true">&rarr;</span></a>\n', "index.html"],
    ['<Button onClick={next}>\n  Next month <ChevronRight />\n</Button>\n', "Calendar.tsx"],
    ['export const labels = { previous: "← Previous", next: "Next →" };\n', "pager.ts"],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [], src);
  }

  for(const src of [
    '<a href="/start">Next generation →</a>\n',
    '<a href="/start">See what is next →</a>\n',
    '<a href="/start">Next read <span aria-hidden="true">→</span></a>\n',
    '<Link href="/start">Older releases <ArrowRight /></Link>\n',
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, "Post.tsx"), [1], src);
  }
});

test("template-punctuation reads an arrow typed after a label that comes from an expression", () => {
  for(const [src, file] of [
    ['<Link href="/docs">{t("docs")} →</Link>\n', "Nav.tsx"],
    ['<Link href="/docs">{t("docs")} <span aria-hidden="true">→</span></Link>\n', "Nav.tsx"],
    ['<a :href="post.url">{{ post.title }} &rarr;</a>\n', "Posts.vue"],
    ['<a routerLink="/docs">{{ "READ_MORE" | translate }} →</a>\n', "nav.component.html"],
    ['<a href="/docs">{$t("readMore")} »</a>\n', "Nav.svelte"],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [1], src);
  }

  for(const [src, file] of [
    ['<Link to={next.fields.slug} rel="next">{next.frontmatter.title} →</Link>\n', "Post.tsx"],
    ['<a rel="next" href="/posts/2">Building a compiler →</a>\n', "post.html"],
    ['<a class="next" href="{{ .RelPermalink }}">{{ .Title }} →</a>\n', "single.html"],
    ['<button>{t("pagination.older")} →</button>\n', "Pager.tsx"],
    ['<button>{t("pagination.next")} <span aria-hidden="true">→</span></button>\n', "Pager.tsx"],
    ["<td>{from} → {to}</td>\n", "Routes.tsx"],
    ['<a href={url} aria-label="Docs">{" "} →</a>\n', "Nav.tsx"],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [], src);
  }
});

test("template-punctuation leaves the separator of a breadcrumb and a pager with a title alone", () => {
  for(const [src, file] of [
    ['<button v-for="(crumb, i) in breadcrumb" :key="i" @click="goTo(i)">\n  {{ crumb.title }}\n  <span class="faint">&rsaquo;</span>\n</button>\n', "Path.vue"],
    ['<nav aria-label="Breadcrumb"><a href="/">Home ›</a> <a href="/docs">Docs ›</a> Install</nav>\n', "Path.tsx"],
    ['<ol class="breadcrumb"><li><a href="/docs">Docs <span>»</span></a></li></ol>\n', "path.html"],
    ['<a class="next" href="/b"><span>Next:</span> <span>Building a compiler</span> <span>»</span></a>\n', "post.html"],
    ['<a href="/b">Next: Building a compiler →</a>\n', "post.html"],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [], src);
  }

  for(const [src, file] of [
    ['<a href="/docs">Docs ›</a>\n', "nav.html"],
    ['<nav aria-label="Breadcrumb"><a href="/">Home</a></nav><a href="/docs">Read the docs →</a>\n', "Docs.tsx"],
    ['<Breadcrumb items={path} /><a href="/docs">Read the docs →</a>\n', "Docs.tsx"],
    ['<a href="/components/breadcrumb">See the breadcrumb →</a>\n', "Docs.tsx"],
    ['<a href="/start">Next steps with the API →</a>\n', "Docs.tsx"],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [1], src);
  }
});

test("template-punctuation leaves an arrow or dots in a log line alone", () => {
  for(const src of [
    'console.log("Local →", url);\n',
    "console.info(`Listening on →`, url);\n",
    "logger.info(`${name} · ${size} kB · gzip`);\n",
    'throw new Error("Upload · resize · failed");\n',
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, "build.ts"), [], src);
  }

  assert.deepStrictEqual(linesFor("template-punctuation", 'console.log("ready");\nconst cta = "Read more →";\n', "Hero.tsx"), [2]);
  assert.deepStrictEqual(linesFor("template-punctuation", 'toast.success("Design · 5 min read · Mar 16");\n', "Post.tsx"), [1]);
});

test("template-punctuation reads an arrow glued with &nbsp;, &#160; or &#xa0; (issue #1153)", () => {
  const lines = (src) => linesFor("template-punctuation", src, "index.html");
  // The issue's repro: a non-breaking space written as a reference glues the arrow too.
  assert.deepStrictEqual(lines('<a href="/blog/launch">Read more&nbsp;&rarr;</a>\n'), [1]);
  assert.deepStrictEqual(lines('<a href="/docs">Read the docs&nbsp;→</a>\n'), [1]);
  assert.deepStrictEqual(lines('<button type="button">Continue&#160;&rarr;</button>\n'), [1]);
  assert.deepStrictEqual(lines('<a href="/docs">See the guide&#xa0;&rarr;</a>\n'), [1]);
  // A plain space and the arrow-in-a-span form still report.
  assert.deepStrictEqual(lines('<a href="/blog/launch">Read more &rarr;</a>\n'), [1]);
  assert.deepStrictEqual(lines('<a href="/docs">Read the docs&nbsp;<span aria-hidden="true">→</span></a>\n'), [1]);
  // No label: the letters of nbsp or rarr are not a label.
  assert.deepStrictEqual(lines('<a href="/next" aria-label="Next page">&nbsp;&rarr;</a>\n'), []);
  assert.deepStrictEqual(lines('<a href="/next" aria-label="Next page">&#160;&rarr;</a>\n'), []);
  assert.deepStrictEqual(lines('<a href="/next" aria-label="Next page">&nbsp;&nbsp;&rarr;</a>\n'), []);
  // A label written as character references still reports.
  assert.deepStrictEqual(lines('<a href="/">&#x4E2D;&#x6587; &rarr;</a>\n'), [1]);
  assert.deepStrictEqual(lines('<a href="/">&Eacute;tudes&nbsp;&rarr;</a>\n'), [1]);
  // A long run of letters is scanned in linear time.
  const start = Date.now();
  lines(`<p data-hash="${"a".repeat(200000)}">x</p>\n`);
  assert.ok(Date.now() - start < 2000);
  // An arrow in the middle of a sentence is not at the end of the label.
  assert.deepStrictEqual(lines("<p>Lisbon&nbsp;→ Porto in three hours</p>\n"), []);
});

test("template-punctuation reads -&gt;, ›, &rsaquo; and ➜ at the end of a link label (issue #1324)", () => {
  const lines = (src) => linesFor("template-punctuation", src, "Blog.tsx", { kind: "web" });
  assert.deepStrictEqual(lines('<a href="/blog">Read more -&gt;</a>\n'), [1]);
  assert.deepStrictEqual(lines('<a href="/blog">Read more &rsaquo;</a>\n'), [1]);
  assert.deepStrictEqual(lines('<a href="/blog">Read more ›</a>\n'), [1]);
  assert.deepStrictEqual(lines('<Link href="/docs">Read the docs ➜</Link>\n'), [1]);
  assert.deepStrictEqual(lines('<a href="/blog">Read more <span aria-hidden="true">›</span></a>\n'), [1]);
  assert.deepStrictEqual(lines('<p>Home › Settings</p>\n'), []);
  assert.deepStrictEqual(lines('<p>Lisbon -&gt; Porto</p>\n'), []);
});

test("placeholder-content reads literal v0 image sources but leaves fallbacks alone (issue #1031)", () => {
  const flagged = (src) => scanSource(src, "Hero.tsx", { kind: "web" }).some((f) => f.rule === "placeholder-content");
  for (const tag of ["img", "Image", "AvatarImage"]) {
    for (const path of ["/placeholder.svg?height=400&width=600", "/placeholder.svg", "/placeholder.jpg", "/placeholder.png", "/placeholder.webp", "/placeholder-user.jpg", "/placeholder-user.png", "/placeholder-logo.svg", "/placeholder-logo.png"]) {
      assert.ok(flagged(`<${tag} src="${path}" />`));
      assert.ok(flagged(`<${tag} src={"${path}"} />`));
      assert.ok(flagged(`<${tag} src={'${path}'} />`));
    }
    for (const expr of ['post.image || "/placeholder.svg"', 'post.image ?? "/placeholder.svg"']) {
      assert.ok(!flagged(`<${tag} src={${expr}} />`));
    }
  }
  assert.ok(!flagged('<img data-src="/placeholder.svg" src="/cover.jpg" />'));
});

test("template-punctuation leaves an icon-only button with a screen reader label alone", () => {
  const rule = "template-punctuation";
  assert.deepStrictEqual(linesFor(rule, '<Button size="icon">\n  <span className="sr-only">Go to next page</span>\n  <IconChevronRight />\n</Button>\n', "Pager.tsx"), []);
  assert.deepStrictEqual(linesFor(rule, '<button><span class="visually-hidden">Go to next page</span><ChevronRight /></button>\n', "Pager.tsx"), []);
  assert.deepStrictEqual(linesFor(rule, '<Button><span className="md:sr-only">See plans</span> <ChevronRight /></Button>\n', "Pager.tsx"), [1]);
  assert.deepStrictEqual(linesFor(rule, '<Button><span className="font-medium">See plans</span> <ChevronRight /></Button>\n', "Pager.tsx"), [1]);
  assert.deepStrictEqual(linesFor(rule, '<Button><span className="sr-only md:not-sr-only">See plans</span> <ChevronRight /></Button>\n', "Pager.tsx"), [1]);
  assert.deepStrictEqual(linesFor(rule, '<Button><span title="sr-only" className="font-medium">See plans</span> <ChevronRight /></Button>\n', "Pager.tsx"), [1]);
});

test("template-punctuation reads a screen reader label with the tw- prefix", () => {
  const rule = "template-punctuation";
  assert.deepStrictEqual(linesFor(rule, '<button type="button">\n  <span class="tw-sr-only">Go to next page</span>\n  <ChevronRight />\n</button>\n', "Pager.tsx"), []);
  assert.deepStrictEqual(linesFor(rule, '<a href="/next"><span class="tw-sr-only">Next page</span><span aria-hidden="true">→</span></a>\n', "pager.component.html"), []);
  // a visible label, or one that shows again from md: up, still reports
  assert.deepStrictEqual(linesFor(rule, '<button type="button"><span class="md:tw-sr-only">See plans</span> <ChevronRight /></button>\n', "Pager.tsx"), [1]);
  assert.deepStrictEqual(linesFor(rule, '<button type="button"><span class="tw-sr-only md:tw-not-sr-only">See plans</span> <ChevronRight /></button>\n', "Pager.tsx"), [1]);
});

test("template-punctuation reads an arrow in its own span at the end of a label (issue #1027)", () => {
  const flagged = [
    ['<a href="/docs">Read the docs <span aria-hidden="true">→</span></a>\n', "a.html", 1],
    ['<a href="#" className="text-sm font-semibold">Learn more <span aria-hidden="true">&rarr;</span></a>\n', "Hero.tsx", 1],
    ['<button type="button">Continue <span aria-hidden="true">→</span></button>\n', "a.html", 1],
    ['<a href="/docs">Read the docs <span>»</span></a>\n', "a.html", 1],
    ['<a href="/docs">Open the app<span class="ml-1">↗</span></a>\n', "a.html", 1],
    ['<Link href="/pricing">See pricing <span aria-hidden="true">→</span></Link>\n', "Hero.tsx", 1],
    ['<NuxtLink to="/pricing">See pricing <span aria-hidden="true">&rarr;</span></NuxtLink>\n', "Hero.vue", 1],
    ['<RouterLink to="/pricing">See pricing <span aria-hidden="true">→</span></RouterLink>\n', "Hero.vue", 1],
    ['<Button onClick={go}>\n  Get started\n  <span aria-hidden="true">→</span>\n</Button>\n', "Hero.tsx", 2],
    // The label in its own element, or with markup inside it.
    ['<a href="/docs"><span>Read docs</span><span aria-hidden="true">→</span></a>\n', "a.html", 1],
    ['<a href="/docs">Read <strong>the docs</strong> <span aria-hidden="true">→</span></a>\n', "a.html", 1],
    // A long opening tag, and visible text next to or named like hidden text.
    [`<a href="/docs" class="${"px-4 ".repeat(100)}">Read docs <span aria-hidden="true">→</span></a>\n`, "a.html", 1],
    ['<a href="/docs"><span class="not-sr-only">Read docs</span><span aria-hidden="true">→</span></a>\n', "a.html", 1],
    ['<a href="/docs"><span data-note="sr-only">Read docs</span><span aria-hidden="true">→</span></a>\n', "a.html", 1],
    ['<a href="/docs">Docs<span class="sr-only"> for the API</span> <span aria-hidden="true">→</span></a>\n', "a.html", 1],
    // A class-like string in another attribute's value is not the element's class.
    ['<a href="/docs"><span title="Example class=\'sr-only\'">Read docs</span><span aria-hidden="true">→</span></a>\n', "a.html", 1],
    // A ">" inside the arrow span's own attributes does not end its opening tag.
    ['<a href="/docs">Read docs <span onClick={() => go()}>→</span></a>\n', "Hero.tsx", 1],
    ['<a href="/docs">Read docs <span title="a > b">→</span></a>\n', "a.html", 1],
    ['<Link href="/docs">Read docs{" "}<span aria-hidden="true">→</span></Link>\n', "Hero.tsx", 1],
    // Character references count by the character they stand for.
    ['<a href="/cafe">&Eacute;&#233; <span aria-hidden="true">→</span></a>\n', "a.html", 1],
    ['<a href="/greek">&alpha;&beta; <span aria-hidden="true">→</span></a>\n', "a.html", 1],
    ['<a href="/ru">&Pcy;&ocy; <span aria-hidden="true">→</span></a>\n', "a.html", 1],
    ['<a href="/pl">&Lstrok;&oacute;d&zdot; <span aria-hidden="true">→</span></a>\n', "a.html", 1],
    // A closing tag inside an attribute value or an expression does not close the link.
    ['<a href="/docs"><span title="</a>">Read docs</span><span aria-hidden="true">→</span></a>\n', "a.html", 1],
    ['<a href="/docs">{"</a>"}Read docs <span aria-hidden="true">→</span></a>\n', "Hero.tsx", 1],
    // Strings in an expression, a comparison before the link, and JSX in an attribute
    // expression or a child expression are read as code, not as tags.
    ['<a href="/docs">Read {"</a>" + suffix}<span aria-hidden="true">→</span></a>\n', "Hero.tsx", 1],
    ["export default function C() {\n  const small = count<limit;\n  return <a href=\"/docs\">Docs <span aria-hidden=\"true\">→</span></a>;\n}\n", "Hero.tsx", 3],
    ['<Wrapper content={<a href="/docs">Docs <span aria-hidden="true">→</span></a>} />\n', "Hero.tsx", 1],
    ["const C = () => (\n  <div>{open && <a href=\"/docs\">Don't wait <span aria-hidden=\"true\">→</span></a>}</div>\n);\n", "Hero.tsx", 2],
    ["const ids: Array<string> = [];\nconst f = <T,>(x: T) => x;\nexport const C = () => <Link href=\"/x\">See pricing <span aria-hidden=\"true\">→</span></Link>;\n", "Hero.tsx", 3],
    ['<script>if (a<b && c>d) go();</script>\n<a href="/docs">Read docs <span aria-hidden="true">→</span></a>\n', "a.html", 2],
    ['<template>\n  <a href="/docs">{{ label }} docs <span aria-hidden="true">→</span></a>\n</template>\n<script setup>\nconst ok = n<max;\n</script>\n', "Hero.vue", 2],
  ];
  for (const [src, file, line] of flagged) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), [line], src);
  }
  const quiet = [
    // An icon-only link has no label to glue the arrow to.
    '<a href="/next" aria-label="Next page"><span aria-hidden="true">→</span></a>\n',
    '<a href="/next" aria-label="Next page">\n  <span aria-hidden="true">→</span>\n</a>\n',
    // Text only a screen reader gets is not a visible label either.
    '<a href="/next"><span class="sr-only">Next page</span><span aria-hidden="true">→</span></a>\n',
    '<a href="/next"><span className="sr-only">Next <b>page</b></span><span aria-hidden="true">→</span></a>\n',
    '<a href="/next"><span class=sr-only>Next page</span><span aria-hidden="true">→</span></a>\n',
    // Label text of an earlier link on the same line belongs to that link.
    '<a href="/docs">Docs</a> <a href="/next" aria-label="Next page"><span aria-hidden="true">→</span></a>\n',
    '<p>Next <a href="/next" aria-label="Next page"><span aria-hidden="true">→</span></a></p>\n',
    // A span holding more than the arrow, or an arrow in the middle of a sentence.
    '<a href="/docs">Docs <span class="badge">New</span></a>\n',
    "<p>Lisbon <span>→</span> Porto in three hours</p>\n",
    // Only whitespace, written as a character reference, before the arrow.
    '<a href="/next">&nbsp;<span aria-hidden="true">→</span></a>\n',
    '<a href="/next">&#x20;<span aria-hidden="true">→</span></a>\n',
    '<a href="/next">&#160;<span aria-hidden="true">→</span></a>\n',
    '<a href="/next">&ensp;&thinsp;&ZeroWidthSpace;<span aria-hidden="true">→</span></a>\n',
    '<a href="/next">&raquo;&mdash;<span aria-hidden="true">→</span></a>\n',
    // A stray closing tag does not borrow the label of a link that already closed.
    '<a href="/docs">Docs</a>\n<span aria-hidden="true">→</span></a>\n',
    // Markup inside an attribute value or a string child is not the opening tag.
    '<a href="/next" title="<a>Next page"><span aria-hidden="true">→</span></a>\n',
    '<a href="/next" aria-label="Next page">{"<a>Next"}<span aria-hidden="true">→</span></a>\n',
  ];
  for (const src of quiet) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, "a.html"), [], src);
  }
  // A closing tag with no opener of its own does not borrow an earlier link's label.
  const stray = '<a href="/docs">Docs <span aria-hidden="true">→</span></a>\n<span aria-hidden="true">→</span></a>\n';
  assert.deepStrictEqual(linesFor("template-punctuation", stray, "a.html"), [1]);
  // In code, tags inside a string or a comment are not markup.
  for (const src of [
    "const html = '<a href=\"/docs\">Docs <span>→</span></a>';\n",
    "// <a href=\"/docs\">Docs <span>→</span></a>\n",
    "/* <a href=\"/docs\">Docs <span>→</span></a> */\n",
    // A generic arrow function's type parameters are not a tag.
    "const id = <T extends unknown>(x: T) => x;\nconst html = '<a href=\"/docs\">Docs <span>→</span></a>';\n",
    // A property named default before "<" is a comparison, not export default.
    "const small = obj.default<a && b>0;\nconst html = '<a href=\"/docs\">Docs <span>→</span></a>';\n",
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, "Hero.tsx"), [], src);
  }
  // A .ts file holds no JSX: a type assertion or a generic is not a tag either.
  for (const src of [
    "const id = <T>(x: T) => x;\nconst html = '<a href=\"/docs\">Docs <span>→</span></a>';\n",
    "const v = <HTMLElement>el;\nconst html = '<a href=\"/docs\">Docs <span>→</span></a>';\n",
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, "util.ts"), [], src);
  }
  // An SVG title or description names the icon; it is not shown as a label.
  assert.deepStrictEqual(linesFor("template-punctuation", '<a href="/next"><svg><title>Next</title><desc>Next page</desc></svg><span aria-hidden="true">→</span></a>\n', "a.html"), []);
  // A brace that never closes in a template does not cost the links after it.
  const unit = '<div><p>Some text {not closed</p><a href="/docs">Learn more <span aria-hidden="true">→</span></a></div>\n';
  assert.strictEqual(linesFor("template-punctuation", unit.repeat(2000), "a.html").length, 2000);
  // Template block tags such as {/if} or {{/each}} end where their brace closes.
  const S = '<span aria-hidden="true">&rarr;</span>';
  for (const [src, file, lines] of [
    [`{#if a}\n<p>x</p>\n{/if}\n<a href="/">Read more ${S}</a>\n`, "a.svelte", [4]],
    [`{#await p}\n<p>..</p>\n{:then v}\n<p>{v}</p>\n{/await}\n<a href="/">Read more ${S}</a>\n`, "a.svelte", [6]],
    [`{#if a}<b>x</b>{/if}<a href="/x">Learn more ${S}</a>\n`, "a.svelte", [1]],
    [`{{#each xs}}\n<a href="{{url}}">Read more ${S}</a>\n{{/each}}\n<a href="/">Docs ${S}</a>\n`, "a.hbs", [2, 4]],
    // An Astro expression holds markup; JSX after export default is an element; a link
    // in an attribute expression does not close the link around it.
    [`{true && <a href="/docs">Docs ${S}</a>}\n`, "Hero.astro", [1]],
    [`export default <a href="/docs">Docs ${S}</a>;\n`, "Hero.tsx", [1]],
    [`const C = () => <a href="/docs">Docs <Wrapper content={<a href="/other">Other</a>} />${S}</a>;\n`, "Hero.tsx", [1]],
  ]) {
    assert.deepStrictEqual(linesFor("template-punctuation", src, file), lines, src);
  }
});

test("template-punctuation reads an arrow span in a Lit or Angular inline template", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "template-punctuation").map((f) => f.line);
  const link = '<a href="/blog">Read more <span aria-hidden="true">&rarr;</span></a>';
  assert.deepStrictEqual(lines(`import { html } from "lit";\nexport const tpl = () => html\`\n  ${link}\n\`;\n`, "post-card.ts"), [3]);
  assert.deepStrictEqual(lines(`@Component({\n  selector: "app-post",\n  template: \`\n    ${link}\n  \`,\n})\nexport class PostComponent {}\n`, "post.component.ts"), [4]);
  // a nested template in an interpolation does not end the outer one
  assert.deepStrictEqual(lines(`export const tpl = (on) => html\`\${on ? \`on\` : \`off\`} ${link}\`;\n`, "post-card.ts"), [1]);
  assert.deepStrictEqual(lines(`export const tpl = (on) => html\`\${on ? html\`${link}\` : ""}\`;\n`, "post-card.ts"), [1]);
  assert.deepStrictEqual(lines(`@Component({\n  styles: [".card-class a { color: red; }"],\n  template: \`${link}\`,\n})\nexport class PostComponent {}\n`, "post.component.ts"), [3]);
  // a plain template string, or a template: key outside @Component, is not markup
  assert.deepStrictEqual(lines(`const sample = \`${link}\`;\nconst docs = { template: \`${link}\` };\n`, "sample.ts"), []);
});

test("template-punctuation reads a middle dot in its own span between meta pieces (issue #1195)", () => {
  const flagged = [
    '<p>Design <span aria-hidden="true">&middot;</span> 5 min read <span aria-hidden="true">&middot;</span> Mar 16</p>\n',
    '<div>{post.category}<span aria-hidden="true">·</span>{post.readTime}<span aria-hidden="true">·</span>{post.date}</div>\n',
    "<p>Design <span>&bull;</span> 5 min read <span>&bull;</span> Mar 16</p>\n",
    '<p>Design <span class="mx-1">&#183;</span> 5 min read <span class="mx-1">&#183;</span> Mar 16</p>\n',
    // More than one space after the last span, and a ">" inside the span's attribute value.
    '<p>Design <span>&middot;</span> 5 min read <span>&middot;</span>  Mar 16</p>\n',
    '<p>Design <span title="a > b">&middot;</span> 5 min read <span title="a > b">&middot;</span> Mar 16</p>\n',
    "<p>Design <span title='a > b'>&middot;</span> 5 min read <span>&middot;</span>\n  Mar 16</p>\n",
    // A dot in a span next to a dot in the text.
    '<p>Design <span aria-hidden="true">&middot;</span> 5 min read &middot; Mar 16</p>\n',
  ];
  for (const src of flagged) assert.deepStrictEqual(linesFor("template-punctuation", src, "PostMeta.tsx"), [1], src);
  const quiet = [
    // One dot between two pieces is not counted.
    '<p>Design <span aria-hidden="true">&middot;</span> 5 min read</p>\n',
    // A span with more than the dot is not a separator.
    '<p>Design <span>&middot; new</span> 5 min read <span>&middot; new</span> Mar 16</p>\n',
    // Two spans of different content, no dot.
    '<p>Design <span>by</span> 5 min read <span>on</span> Mar 16</p>\n',
  ];
  for (const src of quiet) assert.deepStrictEqual(linesFor("template-punctuation", src, "PostMeta.tsx"), [], src);
});

test("placeholder-content reads the random avatar services", () => {
  const rulesFor = (src) => scanSource(src, "Team.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<img src="https://avatar.iran.liara.run/public" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://ui-avatars.com/api/?name=A" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://api.dicebear.com/7.x/avataaars/svg" alt="" />\n'), ["placeholder-content"]);
  for(const src of [
    '<img src="https://robohash.org/jane?set=set4" alt="" />\n',
    '<img src="https://source.boringavatars.com/beam/120/jane" alt="" />\n',
    '<img src="https://api.multiavatar.com/jane.svg" alt="" />\n',
    '<AvatarImage src={`https://avatar.vercel.sh/${user.id}`} alt={user.name} />\n',
  ]) {
    assert.deepStrictEqual(rulesFor(src), ["placeholder-content"], src);
  }

  assert.deepStrictEqual(rulesFor('<img src="https://avatars.githubusercontent.com/u/1" alt="" />\n'), []);
  assert.deepStrictEqual(rulesFor('<img src="https://fakeimg.pl/600x400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://lorempixel.com/600/400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://placeimg.com/600/400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://placehold.it/600x400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://source.unsplash.com/600x400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://placecage.com/600/400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://stevensegallery.com/600/400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://lorem.space/600/400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://placebeard.it/600/400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://placebear.com/600/400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://baconmockup.com/600/400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://place.dog/600/400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://placedog.net/600/400" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://generated.photos/face/1" alt="" />\n'), ["placeholder-content"]);
  assert.deepStrictEqual(rulesFor('<img src="https://fakestoreapi.com/img/1.jpg" alt="" />\n'), ["placeholder-content"]);
  // A real photo stays quiet.
  assert.deepStrictEqual(rulesFor('<img src="/team/ada.jpg" alt="Ada" />\n'), []);
});

test("placeholder-content leaves a generated avatar behind a missing picture alone", () => {
  for(const [src, file] of [
    ["<img src={team.logo || `https://avatar.vercel.sh/${team.id}`} alt=\"\" />\n", "Team.tsx"],
    ["const url = user.image ?? `https://api.dicebear.com/9.x/initials/svg?seed=${user.name}`;\n", "avatar.ts"],
    ["const url = user.image ? user.image : 'https://ui-avatars.com/api/?name=' + user.name;\n", "avatar.js"],
    ["<img src=\"{{ $user->photo ?? 'https://ui-avatars.com/api/?name=' . urlencode($user->name) }}\" alt=\"\">\n", "team.blade.php"],
  ]) {
    assert.deepStrictEqual(linesFor("placeholder-content", src, file), [], src);
  }

  for(const src of [
    '<img src={user.image || "https://avatar.vercel.sh/jane"} alt="" />\n',
    "<img src={user.image || `https://i.pravatar.cc/150?u=${user.id}`} alt=\"\" />\n",
    "const user = { image: `https://robohash.org/${id}` };\n",
  ]) {
    assert.deepStrictEqual(linesFor("placeholder-content", src, "Team.tsx"), [1], src);
  }
});

test("placeholder-content leaves a service host in a CSP or image host allowlist alone", () => {
  const lines = (src, file = "csp.ts") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "placeholder-content").map((f) => f.line);
  assert.deepStrictEqual(lines("const csp = `\n  img-src 'self' https://eu.ui-avatars.com/api/ data:;\n`;\n"), []);
  assert.deepStrictEqual(lines('<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; img-src \'self\' https://picsum.photos">\n', "index.html"), []);
  assert.deepStrictEqual(lines('module.exports = { images: { remotePatterns: [{ protocol: "https", hostname: "picsum.photos" }] } };\n', "next.config.js"), []);
  assert.deepStrictEqual(lines('module.exports = { images: { domains: ["i.pravatar.cc", "example.com"] } };\n', "next.config.js"), []);
  assert.deepStrictEqual(lines('module.exports = {\n  images: {\n    domains: [\n      "picsum.photos",\n    ],\n  },\n};\n', "next.config.js"), []);
  // the image itself, or one after a CSP on the same line, still reports
  assert.deepStrictEqual(lines('const avatar = "https://i.pravatar.cc/150?img=3";\n'), [1]);
  assert.deepStrictEqual(lines('const image = { $hostname: "https://picsum.photos/200" };\n'), [1]);
  assert.deepStrictEqual(lines('const page = `img-src x; <img src="https://picsum.photos/200" alt="">`;\n'), [1]);
  assert.deepStrictEqual(lines('<meta http-equiv="Content-Security-Policy" content="img-src https:"><img src="https://picsum.photos/200" alt="">\n', "index.html"), [1]);
  assert.deepStrictEqual(lines('const site = { domains: [{ avatar: "https://picsum.photos/200" }] };\n'), [1]);
});

test("placeholder-content reads Tailwind UI's sample logos (issue #1191)", () => {
  const rulesFor = (src) => scanSource(src, "LogoCloud.tsx", { kind: "web" }).filter((f) => f.rule === "placeholder-content").map((f) => f.line);
  const logos = [
    '<img src="https://tailwindui.com/img/logos/158x48/transistor-logo-gray-900.svg" alt="Transistor" />',
    '<img src="https://tailwindcss.com/plus-assets/img/logos/158x48/reform-logo-gray-900.svg" alt="Reform" />',
    '<img src="https://tailwindui.com/plus/img/logos/mark.svg?color=indigo&shade=600" alt="Your Company" />',
    '<img src="https://tailwindui.com/plus-assets/img/logos/48x48/tuple.svg" alt="Tuple" />',
    "",
  ].join("\n");
  assert.deepStrictEqual(rulesFor(logos), [1, 2, 3, 4]);
  // A local copy could be a real customer, and other Tailwind pages are not sample logos.
  assert.deepStrictEqual(rulesFor('<img src="/logos/transistor.svg" alt="Transistor" />\n'), []);
  assert.deepStrictEqual(rulesFor('<a href="https://tailwindcss.com/docs/installation">Docs</a>\n'), []);
  // Any folder name before img/logos/, and the host in any case.
  assert.deepStrictEqual(rulesFor('<img src="https://tailwindui.com/assets%20v2/img/logos/mark.svg" alt="" />\n'), [1]);
  assert.deepStrictEqual(rulesFor('<img src="https://TailwindUI.com/img/logos/mark.svg" alt="" />\n'), [1]);
  assert.deepStrictEqual(rulesFor('<img src="//www.tailwindui.com/img/logos/mark.svg" alt="" />\n'), [1]);
  // A look-alike host is not Tailwind's.
  assert.deepStrictEqual(rulesFor('<img src="https://my-tailwindui.com/img/logos/acme.svg" alt="" />\n'), []);
  assert.deepStrictEqual(rulesFor('<img src="https://cdn.example.com/tailwindui.com/img/logos/acme.svg" alt="" />\n'), []);
  assert.deepStrictEqual(rulesFor('<img src="https://cdn.example.com//tailwindui.com/img/logos/acme.svg" alt="" />\n'), []);
  // A port after the host and an empty path segment still read as Tailwind's.
  assert.deepStrictEqual(rulesFor('<img src="https://tailwindui.com:443/img/logos/mark.svg" alt="" />\n'), [1]);
  assert.deepStrictEqual(rulesFor('<img src="https://tailwindui.com/plus//img/logos/mark.svg" alt="" />\n'), [1]);
  assert.deepStrictEqual(rulesFor("const logo = url('//tailwindui.com/img/logos/mark.svg');\n"), [1]);
});

test("placeholder-content flags stock faces, placeholder images and placeholder names, not input placeholders", () => {
  assert.deepStrictEqual(linesFor("placeholder-content", '<img src="https://i.pravatar.cc/150?img=12" alt="Sarah">\n', "a.html"), [1]);
  assert.deepStrictEqual(linesFor("placeholder-content", 'const avatar = "https://randomuser.me/api/portraits/men/32.jpg";\n', "a.ts"), [1]);
  assert.deepStrictEqual(linesFor("placeholder-content", "<p>Lorem ipsum dolor sit amet.</p>\n", "a.html"), [1]);
  assert.deepStrictEqual(linesFor("placeholder-content", 'Text("Signed in as John Doe")\n', "a.swift"), [1]);
  assert.deepStrictEqual(linesFor("placeholder-content", "<p>Sarah Chen, CTO at Acme Inc.</p>\n", "a.html"), [1]);
  assert.deepStrictEqual(linesFor("placeholder-content", "<p>Revenue $123,456</p>\n", "a.html"), [1]);
  assert.deepStrictEqual(linesFor("placeholder-content", '<Avatar.Image src="/placeholder.png" />\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("placeholder-content", '<NuxtImg src="/placeholder-user.png" />\n', "a.vue"), [1]);
  assert.deepStrictEqual(linesFor("placeholder-content", '<input placeholder="John Doe">\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("placeholder-content", '<TextField placeholder={"Jane Doe"} />\n', "a.tsx"), []);
  assert.deepStrictEqual(linesFor("placeholder-content", '<p data-name="Acme">Acme</p>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("placeholder-content", "<p>Revenue $123,4567</p>\n", "a.html"), []);
});

test("placeholder-content leaves Vue and Angular bound input placeholders alone (issue #1030)", () => {
  const rule = "placeholder-content";
  const vue = "SignupForm.vue";
  const angular = "signup.component.html";
  for (const attr of [":placeholder", "v-bind:placeholder"]) {
    assert.deepStrictEqual(linesFor(rule, `<template>\n  <input ${attr}="'John Doe'" aria-label="Name" />\n</template>\n`, vue), []);
    assert.deepStrictEqual(linesFor(rule, `<input ${attr}='"Jane Doe"' aria-label="Name" />\n`, vue), []);
  }
  for (const attr of ["[placeholder]", "[attr.placeholder]"]) {
    assert.deepStrictEqual(linesFor(rule, `<input ${attr}="'Jane Doe'" aria-label="Name" />\n`, angular), []);
    assert.deepStrictEqual(linesFor(rule, `<input ${attr}='"John Doe"' aria-label="Name" />\n`, angular), []);
  }
  assert.deepStrictEqual(linesFor(rule, "<template>\n  <p>Signed in as John Doe</p>\n</template>\n", vue), [2]);
  assert.deepStrictEqual(linesFor(rule, "<p>Signed in as Jane Doe</p>\n", angular), [1]);
  // A hint and visible content on the same line must be treated separately.
  assert.deepStrictEqual(linesFor(rule, `<input :placeholder="'John Doe'" aria-label="Name" /><p>John Doe</p>\n`, vue), [1]);
  assert.deepStrictEqual(linesFor(rule, `<input [placeholder]="'Jane Doe'" aria-label="Name" /><p>Jane Doe</p>\n`, angular), [1]);
});

test("placeholder-content leaves API documentation examples alone", () => {
  const rule = "placeholder-content";
  assert.deepStrictEqual(linesFor(rule, '@ApiProperty({ type: String, example: "John Doe" })\nname!: string;\n', "booking.output.ts"), []);
  assert.deepStrictEqual(linesFor(rule, '@ApiProperty({\n  description: "The attendee name",\n  example: "Jane Doe",\n})\n', "get-bookings.input.ts"), []);
  assert.deepStrictEqual(linesFor(rule, '@ApiProperty({ example: [{ id: 1, name: "John Doe", email: "john@example.com" }] })\n', "users.output.ts"), []);
  assert.deepStrictEqual(linesFor(rule, 'const examples = ["Acme Inc", "Globex"];\n', "docs.ts"), []);
  // shown text next to it is still read, and a key that only ends in example is not one
  assert.deepStrictEqual(linesFor(rule, '@ApiProperty({ example: "x", description: "Owned by John Doe" })\n', "a.ts"), [1]);
  assert.deepStrictEqual(linesFor(rule, '<p>Signed in as John Doe</p>\n', "page.html"), [1]);
  assert.deepStrictEqual(linesFor(rule, 'const counterexample = "John Doe";\n', "a.ts"), [1]);
  assert.deepStrictEqual(linesFor(rule, 'const opts = { example: ["a"], label: "John Doe" };\n', "a.ts"), [1]);
  assert.deepStrictEqual(linesFor(rule, '@ApiProperty({ example: "It\'s John Doe" })\n', "a.ts"), []);
  assert.deepStrictEqual(linesFor(rule, 'const spec = { "example": "Jane Doe" };\n', "spec.ts"), []);
  assert.deepStrictEqual(linesFor(rule, '<p>For example: "John Doe" signed up today.</p>\n', "page.html"), [1]);
});

test("placeholder-content leaves an API example spread over lines alone", () => {
  const rule = "placeholder-content";
  const guests = '@ApiProperty({\n  type: [Guest],\n  example: [\n    {\n      email: "john.doe@example.com",\n      name: "John Doe",\n    },\n  ],\n})\nguests!: Guest[];\n';
  assert.deepStrictEqual(linesFor(rule, guests, "add-guests.input.ts"), []);
  assert.deepStrictEqual(linesFor(rule, 'const spec = {\n  examples: {\n    owner: "Acme Inc",\n  },\n};\n', "spec.ts"), []);
  // once the example closes, what follows is read again
  assert.deepStrictEqual(linesFor(rule, 'const opts = {\n  example: [\n    "a",\n  ],\n  label: "John Doe",\n};\n', "a.ts"), [5]);
  assert.deepStrictEqual(linesFor(rule, 'const opts = {\n  example: ["a]"],\n  label: "John Doe",\n};\n', "a.ts"), [3]);
  assert.deepStrictEqual(linesFor(rule, 'const counterexample = [\n  "John Doe",\n];\n', "a.ts"), [2]);
  // a brace in a regex literal does not keep the example open
  assert.deepStrictEqual(linesFor(rule, 'const spec = {\n  example: { pattern: /\\{/ },\n  label: "John Doe",\n};\n', "a.ts"), [3]);
  // an example key in a string or in JSX text opens nothing
  assert.deepStrictEqual(linesFor(rule, 'const labels = [\n  "Options, example: [",\n  "John Doe",\n];\n', "a.ts"), [3]);
  assert.deepStrictEqual(linesFor(rule, 'const items = [\n  <li>\n    example: [\n  </li>,\n  <li>John Doe</li>,\n];\n', "a.tsx"), [5]);
  // examples nested in examples, and many of them, are read once
  assert.deepStrictEqual(linesFor(rule, 'const spec = {\n  examples: {\n    one: { example: ["a"] },\n    two: "Jane Doe",\n  },\n};\nconst owner = "Jane Doe";\n', "a.ts"), [7]);
});

test("placeholder-content leaves Flutter, SwiftUI and Compose input hints alone (issue #1151)", () => {
  const rule = "placeholder-content";
  assert.deepStrictEqual(linesFor(rule, "TextField(\n  decoration: InputDecoration(hintText: 'John Doe'),\n)\n", "signup_form.dart"), []);
  assert.deepStrictEqual(linesFor(rule, 'TextField("John Doe", text: $name)\n', "SignupView.swift"), []);
  assert.deepStrictEqual(linesFor(rule, 'SecureField("Jane Doe", text: $password)\n', "SignupView.swift"), []);
  assert.deepStrictEqual(linesFor(rule, 'TextField("Name", text: $name, prompt: Text("Jane Doe"))\n', "SignupView.swift"), []);
  assert.deepStrictEqual(linesFor(rule, 'OutlinedTextField(value = name, onValueChange = { name = it }, placeholder = { Text("John Doe") })\n', "SignupScreen.kt"), []);
  assert.deepStrictEqual(linesFor(rule, 'TextField(value = name, onValueChange = { name = it }, placeholder = { Text(text = "Jane Doe") })\n', "SignupScreen.kt"), []);
  assert.deepStrictEqual(linesFor(rule, "Text('Signed in as John Doe')\n", "profile_card.dart"), [1]);
  assert.deepStrictEqual(linesFor(rule, 'Text("Signed in as John Doe")\n', "ProfileView.swift"), [1]);
  assert.deepStrictEqual(linesFor(rule, 'Text("Signed in as Jane Doe")\n', "ProfileScreen.kt"), [1]);
});

test("placeholder-content leaves a translated, conditional or stored input hint alone", () => {
  const rule = "placeholder-content";
  for(const [src, file] of [
    ['<Input placeholder={t("name.hint", "John Doe")} />\n', "Form.tsx"],
    ['<Input\n  placeholder={\n    company ? "Acme Inc" : "John Doe"\n  }\n/>\n', "Form.tsx"],
    ['<Input placeholder={intl.formatMessage({ id: "name", defaultMessage: "John Doe" })} />\n', "Form.tsx"],
    ['const fields = [{ "placeholder": "John Doe" }, { placeholder: t("Jane Doe") }];\n', "fields.ts"],
    ['const NAME_PLACEHOLDER = "John Doe";\ninput.setAttribute("placeholder", "John Doe");\n', "form.js"],
    [`<input :placeholder="$t('John Doe')">\n<input :placeholder="company ? 'Acme Inc' : 'John Doe'">\n`, "Form.vue"],
    [`<input placeholder="{{ __('John Doe') }}">\n`, "form.blade.php"],
    [`<input placeholder="{{ 'John Doe'|trans }}">\n`, "form.twig"],
    ['<%= f.text_field :name, "placeholder" => "John Doe" %>\n', "form.html.erb"],
    ['field.attributedPlaceholder = NSAttributedString(string: "John Doe")\nfield.placeholder = NSLocalizedString("Jane Doe", comment: "")\n', "Form.swift"],
    ['TextField(\n  "John Doe",\n  text: $name\n)\nTextField(String(localized: "Jane Doe"), text: $name)\n', "Form.swift"],
    ['OutlinedTextField(\n  value = name,\n  placeholder = {\n    Text("John Doe")\n  },\n)\nfield.hint = "Jane Doe"\n', "Form.kt"],
    ["DropdownButton(hint: const Text('John Doe'))\n", "form.dart"],
    ['"899.placeholderString" = "John Doe";\n"name.hint" = "Jane Doe";\n', "Main.strings"],
    ['{\n  "namePlaceholder": "John Doe",\n  "nameHint": "Jane Doe"\n}\n', "app_en.arb"],
    ['<resources>\n  <string name="name_placeholder">John Doe</string>\n  <string name="hint_name">Jane Doe</string>\n</resources>\n', "strings.xml"],
  ]) {
    assert.deepStrictEqual(linesFor(rule, src, file), [], src);
  }

  for(const [src, file, want] of [
    ['<Input placeholder="Name" value="John Doe" />\n', "Form.tsx", [1]],
    ['<Input placeholder={t("name")} />\n<p>John Doe</p>\n', "Form.tsx", [2]],
    ['<Input className="placeholder:text-sm" /><p>John Doe</p>\n', "Form.tsx", [1]],
    ['const field = { placeholder: name, label: "John Doe" };\n', "fields.ts", [1]],
    [`<input placeholder="Name" :value="'John Doe'">\n`, "Form.vue", [1]],
    ['field.placeholder = "Name"\nlabel.text = "John Doe"\n', "Form.swift", [2]],
    ['TextField(value = "John Doe", placeholder = { Text("Name") })\n', "Form.kt", [1]],
    ['"name.placeholder" = "Name";\n"owner" = "John Doe";\n', "Main.strings", [2]],
    ['{\n  "placeholderText": "Lorem ipsum dolor sit amet"\n}\n', "app_en.arb", [2]],
    ['<resources>\n  <string name="hint_name">Name</string>\n  <string name="owner">John Doe</string>\n</resources>\n', "strings.xml", [3]],
  ]) {
    assert.deepStrictEqual(linesFor(rule, src, file), want, src);
  }
});

test("placeholder-content leaves the sample of a number format alone", () => {
  for(const [src, file] of [
    ['const formats = [\n  { id: "comma", label: "1,234,567.89" },\n  { id: "dot", label: "1.234.567,89" },\n];\n', "formats.ts"],
    ["<option>1 234 567,89</option>\n<option>1,234,567.89</option>\n", "settings.html"],
    ['<Select label="Number format" value="1,234,567.89" />\n', "Settings.tsx"],
    ['<string-array name="separators">\n  <item>123,456</item>\n  <item>123.456</item>\n</string-array>\n', "arrays.xml"],
  ]) {
    assert.deepStrictEqual(linesFor("placeholder-content", file.endsWith(".xml") ? `<resources>${src}</resources>` : src, file), [], src);
  }

  assert.deepStrictEqual(linesFor("placeholder-content", '<p>$1,234,567</p>\n<p>123,456 orders</p>\n', "Stats.tsx"), [1, 2]);
  assert.deepStrictEqual(linesFor("placeholder-content", '<Select label="Number format" />\n' + "<p>x</p>\n".repeat(50) + "<p>$1,234,567</p>\n", "Stats.tsx"), [52]);
});

test("placeholder-content leaves sample data in SwiftUI and Compose previews alone", () => {
  const rule = "placeholder-content";
  const swiftPreview = '#Preview {\n  ProfileView(name: "Jane Doe")\n}\n';
  assert.deepStrictEqual(linesFor(rule, swiftPreview, "ProfileView.swift"), []);
  assert.deepStrictEqual(linesFor(rule, 'struct ProfileView_Previews: PreviewProvider {\n  static var previews: some View {\n    ProfileView(name: "Jane Doe")\n  }\n}\n', "ProfileView.swift"), []);
  assert.deepStrictEqual(linesFor(rule, '@Preview(showBackground = true)\n@Composable\nprivate fun ProfilePreview() {\n  Profile(name = "John Doe")\n}\n', "Profile.kt"), []);
  assert.deepStrictEqual(linesFor(rule, '@PreviewLightDark\n@Composable\nfun ProfilePreview() {\n  Profile(name = "John Doe")\n}\n', "Profile.kt"), []);
  assert.deepStrictEqual(linesFor(rule, '@DevicePreviews\n@Composable\nfun ProfilePreview() {\n  Profile(name = "John Doe")\n}\n', "Profile.kt"), []);
  assert.deepStrictEqual(linesFor(rule, '@androidx.compose.ui.tooling.preview.Preview\n@Composable\nfun ProfilePreview() {\n  Profile(name = "John Doe")\n}\n', "Profile.kt"), []);
  assert.deepStrictEqual(linesFor(rule, '@Preview\n@Composable\nfun ProfilePreview(@PreviewParameter(NameProvider::class) name: String) {\n  Profile(name = "John Doe")\n}\n', "Profile.kt"), []);
  assert.deepStrictEqual(linesFor(rule, '#Preview(\n  "Dark"\n) {\n  ProfileView(name: "Jane Doe")\n}\n', "ProfileView.swift"), []);

  // the screen itself still reports, before and after a preview
  assert.deepStrictEqual(linesFor(rule, `Text("Signed in as Jane Doe")\n${swiftPreview}Text("John Doe")\n`, "ProfileView.swift"), [1, 5]);
  assert.deepStrictEqual(linesFor(rule, '@Composable\nfun Profile() {\n  Text("John Doe")\n}\n@Preview\n@Composable\nfun ProfilePreview() {\n  Profile()\n}\n', "Profile.kt"), [3]);
  assert.deepStrictEqual(linesFor(rule, 'fun showPreview() {\n  Text("John Doe")\n}\n', "Profile.kt"), [2]);
  assert.deepStrictEqual(linesFor(rule, '@RequiresPreviewOptIn\n@Composable\nfun Profile() {\n  Text("John Doe")\n}\n', "Profile.kt"), [4]);
  assert.deepStrictEqual(linesFor(rule, '@Preview\n@Composable\nfun ProfilePreview() {\n  Profile()\n}\n@Composable\nfun Profile() {\n  Text("John Doe")\n}\n', "Profile.kt"), [8]);
  assert.deepStrictEqual(linesFor(rule, '@PreviewParameter\nval name = "John Doe"\n', "Profile.kt"), [2]);
});

test("placeholder-content stays fast on a long line with many placeholder names (issue #1418)", () => {
  const src = "export const A = () => <ul>" + "<li>John Doe</li>".repeat(20000) + "</ul>;\n";
  const started = Date.now();
  const lines = linesFor("placeholder-content", src, "One.tsx");
  const took = Date.now() - started;

  assert.deepStrictEqual(lines, [1]);
  assert.ok(took < 3000, `took ${took} ms`);
});

test("hidden-at-rest reads AOS's two-class pair", () => {
  const rulesFor = (src) => scanSource(src, "a.css", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor(".aos-init { opacity: 0; }\n.aos-animate { opacity: 1; }\n"), ["hidden-at-rest"]);
  // The hide class alone, with nothing that reveals it, stays quiet.
  assert.deepStrictEqual(rulesFor(".aos-init { opacity: 0; }\n"), []);
  // GSAP's data attribute and class spellings are the same pair.
  assert.deepStrictEqual(rulesFor("[data-gsap] { opacity: 0; }\n[data-gsap].gsap-in { opacity: 1; }\n"), ["hidden-at-rest"]);
  assert.deepStrictEqual(rulesFor(".gsap-fade { opacity: 0; }\n.gsap-fade.is-in { opacity: 1; }\n"), ["hidden-at-rest"]);
});

test("hidden-at-rest reads a BEM modifier and a reveal class written first (#1209)", () => {
  const check = (css) => linesFor("hidden-at-rest", css, "a.css");
  // A BEM modifier of the hidden class (.reveal--visible) is the same reveal.
  assert.deepStrictEqual(check(".reveal { opacity: 0; }\n.reveal--visible { opacity: 1; }\n"), [1]);
  assert.deepStrictEqual(check(".reveal { opacity: 0; }\n.reveal__shown { opacity: 1; }\n"), [1]);
  // So is the reveal class written last (.is-visible.reveal), which the control below covers the
  // other way round.
  assert.deepStrictEqual(check(".reveal { opacity: 0; }\n.is-visible.reveal { opacity: 1; }\n"), [1]);
  assert.deepStrictEqual(check(".reveal { opacity: 0; }\n.reveal.is-visible { opacity: 1; }\n"), [1]);
  // An unrelated class, and a modifier with no reveal, stay quiet.
  assert.deepStrictEqual(check(".reveal { opacity: 0; }\n.other { opacity: 1; }\n"), []);
  assert.deepStrictEqual(check(".card { opacity: 0; }\n.card--visible { opacity: 1; }\n"), []);
  // Repeated BEM suffixes must not backtrack: this one used to take seconds (#1209 review).
  const started = Date.now();
  assert.deepStrictEqual(check(`.reveal { opacity: 0; }\n.reveal${"--a".repeat(16)}#x { opacity: 1; }\n`), []);
  assert.ok(Date.now() - started < 1000, "hostile BEM suffix should not stall the scan");
  // CSS custom properties named for animation-timeline do not exempt the stylesheet.
  assert.deepStrictEqual(check(":root { --my-animation-timeline: view(); }\n.reveal { opacity: 0; }\n.reveal.is-visible { opacity: 1; }\n"), [2]);
  assert.deepStrictEqual(check(".reveal { opacity: 0; animation-timeline: view(); }\n.reveal.is-visible { opacity: 1; }\n"), []);
});

test("hidden-at-rest respects scripting media guards (issue #1032)", () => {
  for (const [hide, show] of [["opacity: 0", "opacity: 1"], ["visibility: hidden", "visibility: visible"]]) {
    const reveal = `.reveal { ${hide} }\n.reveal.is-visible { ${show} }\n`;
    const check = (css) => linesFor("hidden-at-rest", css, "a.css");
    assert.deepStrictEqual(check(`@media (scripting: enabled) {\n${reveal}}`), []);
    assert.deepStrictEqual(check(`@media (scripting: enabled) and (min-width: 600px) {\n${reveal}}`), []);
    assert.deepStrictEqual(check(`@media (scripting: enabled), (min-width: 600px) {\n${reveal}}`), [2]);
    assert.deepStrictEqual(check(`@media not (scripting: enabled) {\n${reveal}}`), [2]);
    assert.deepStrictEqual(check(`${reveal}@media (scripting: none) { .reveal { ${show} } }`), []);
    assert.deepStrictEqual(check(`${reveal}@media (scripting: none) { .other { ${show} } }`), [1]);
    assert.deepStrictEqual(check(`@media (prefers-reduced-motion: no-preference) {\n${reveal}}`), [2]);
    assert.deepStrictEqual(check(reveal), [1]);
  }
  const both = ".reveal { opacity: 0; visibility: hidden; }\n.reveal.is-visible { opacity: 1; visibility: visible; }\n";
  assert.deepStrictEqual(linesFor("hidden-at-rest", `${both}@media (scripting: none) { .reveal { opacity: 1; } }`, "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hidden-at-rest", `${both}@media (scripting: none) { .reveal { opacity: 1; visibility: visible; } }`, "a.css"), []);
  const imp = ".reveal { opacity: 0 !important; }\n.reveal.is-visible { opacity: 1 !important; }\n";
  assert.deepStrictEqual(linesFor("hidden-at-rest", `${imp}@media (scripting: none) { .reveal { opacity: 1; } }`, "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hidden-at-rest", `${imp}@media (scripting: none) { .reveal { opacity: 1 !important; } }`, "a.css"), []);
  assert.deepStrictEqual(linesFor("hidden-at-rest", ".reveal { OPACITY: 0; }\n.reveal.is-visible { OPACITY: 1; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hidden-at-rest", ".reveal { opacity: 0; }\n.reveal.is-visible { opacity: 1; }\n@MEDIA (SCRIPTING: NONE) { .reveal { OPACITY: 1; } }", "a.css"), []);
});

test("hidden-at-rest reads a noscript style and a no-js class as the fallback without JavaScript", () => {
  const reveal = ".reveal { opacity: 0; }\n.reveal.is-visible { opacity: 1; }\n";
  const page = (fallback) => linesFor("hidden-at-rest", `<style>\n${reveal}</style>\n${fallback}\n`, "a.html");
  assert.deepStrictEqual(page("<noscript><style>.reveal { opacity: 1; }</style></noscript>"), []);
  assert.deepStrictEqual(page('<noscript>\n  <link rel="stylesheet" href="plain.css">\n  <style>.card, .reveal { opacity: 1 !important; }</style>\n</noscript>'), []);
  assert.deepStrictEqual(linesFor("hidden-at-rest", `<noscript><style>.reveal { opacity: 1 !important; }</style></noscript>\n<style>\n${reveal}</style>\n`, "a.html"), []);
  assert.deepStrictEqual(linesFor("hidden-at-rest", `${reveal}.no-js .reveal { opacity: 1; }\n`, "a.css"), []);
  assert.deepStrictEqual(linesFor("hidden-at-rest", `html.no-js .reveal { opacity: 1; }\n${reveal}`, "a.css"), []);

  assert.deepStrictEqual(page("<noscript>Turn on JavaScript to see the prices.</noscript>"), [2]);
  assert.deepStrictEqual(page("<noscript><style>.card { opacity: 1; }</style></noscript>"), [2]);
  assert.deepStrictEqual(page("<noscript></noscript>\n<style>.reveal.is-late { opacity: 1; }</style>"), [2]);
  assert.deepStrictEqual(linesFor("hidden-at-rest", `<noscript><style>.reveal { opacity: 1; }</style></noscript>\n<style>\n${reveal}</style>\n`, "a.html"), [3]);
  assert.deepStrictEqual(linesFor("hidden-at-rest", `${reveal}.no-js .card { opacity: 1; }\n`, "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hidden-at-rest", `${reveal}.no-js-hint .reveal { opacity: 1; }\n`, "a.css"), [1]);
});

test("hidden-at-rest flags a reveal class that only a script makes visible", () => {
  const shown = ".reveal { opacity: 0; transform: translateY(16px); }\n.reveal.is-visible { opacity: 1; transform: none; }\n";
  assert.deepStrictEqual(linesFor("hidden-at-rest", shown, "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hidden-at-rest", ".fade-up { opacity: 0 }\n.in-view .fade-up { opacity: 1 }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("hidden-at-rest", `<style>\n${shown}</style>\n`, "a.html"), [2]);
  assert.deepStrictEqual(linesFor("hidden-at-rest", ".js .reveal { opacity: 0 }\n.js .reveal.is-visible { opacity: 1 }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hidden-at-rest", `${shown}@starting-style { .reveal { opacity: 0 } }\n`, "a.css"), []);
  assert.deepStrictEqual(linesFor("hidden-at-rest", ".reveal { opacity: 0 }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hidden-at-rest", ".reveal { opacity: 0; animation: in 1s forwards }\n.reveal.is-visible { opacity: 1 }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hidden-at-rest", ".fade-enter-from { opacity: 0 }\n.fade-enter-from.x { opacity: 1 }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hidden-at-rest", ".icon { visibility: hidden }\n[aria-selected='true'] .icon { visibility: visible }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("hidden-at-rest", ".menu-panel { opacity: 0 }\n.menu-panel.open { opacity: 1 }\n", "a.css"), []);
});

test("hidden-at-rest leaves a hide under a class that a script puts on the page alone", () => {
  const check = (scope) => linesFor("hidden-at-rest", `${scope} .reveal { opacity: 0; }\n${scope} .reveal.is-visible { opacity: 1; }\n`, "a.css");
  for(const scope of ["html.sr", "html.reveal-on", 'html[data-motion="on"]', "body.js-ready", ".js-loaded", ".js-on", ".motion-ready", ".is-hydrated"]) {
    assert.deepStrictEqual(check(scope), [], scope);
  }

  for(const scope of ["html", "html.dark", "html.theme-night", 'html[data-theme="dark"]', "body.home", ".js-section", ".already", ".section"]) {
    assert.deepStrictEqual(check(scope), [1], scope);
  }
});

test("hidden-at-rest reads nested rules with their parents", () => {
  const check = (css) => linesFor("hidden-at-rest", css, "a.scss");
  assert.deepStrictEqual(check(".reveal {\n  opacity: 0;\n  &.is-visible { opacity: 1; }\n}\n"), [2]);
  assert.deepStrictEqual(check(".reveal {\n  color: red;\n  span { color: blue; }\n  opacity: 0;\n  &--visible { opacity: 1; }\n}\n"), [4]);
  assert.deepStrictEqual(check(".fade-up {\n  .in-view & { opacity: 1; }\n  opacity: 0;\n}\n"), [3]);
  assert.deepStrictEqual(check(".reveal {\n  @media (min-width: 40rem) { opacity: 0; }\n  &.is-visible { opacity: 1; }\n}\n"), [2]);

  assert.deepStrictEqual(check(".js {\n  .reveal { opacity: 0; }\n  .reveal.is-visible { opacity: 1; }\n}\n"), []);
  assert.deepStrictEqual(check(".modal {\n  .fade-in { opacity: 0; }\n  &.open .fade-in { opacity: 1; }\n}\n"), []);
  assert.deepStrictEqual(check(".reveal {\n  opacity: 0;\n  &:hover { opacity: 1; }\n  .card:focus-within & { opacity: 1; }\n}\n"), []);
  assert.deepStrictEqual(check(".reveal {\n  @media (scripting: enabled) { opacity: 0; }\n  &.is-visible { opacity: 1; }\n}\n"), []);
  assert.deepStrictEqual(check(".reveal {\n  opacity: 0;\n  .icon.is-visible { opacity: 1; }\n}\n"), []);
});

test("hidden-at-rest reads a reveal written with :not(), an animation, a class on the parent or :global()", () => {
  const check = (css, file = "a.css") => linesFor("hidden-at-rest", css, file);
  assert.deepStrictEqual(check(".reveal:not(.is-visible) { opacity: 0; }\n"), [1]);
  assert.deepStrictEqual(check(".fade-up {\n  &:not(.in-view) { opacity: 0; }\n}\n", "a.scss"), [2]);
  assert.deepStrictEqual(check(".fade-in { opacity: 0; }\n.fade-in.visible { animation: rise 0.6s ease forwards; }\n"), [1]);
  assert.deepStrictEqual(check(".fade-in { opacity: 0; }\n.in-view .fade-in { animation-name: rise; animation-fill-mode: both; }\n"), [1]);
  assert.deepStrictEqual(check(".section .fade-up { opacity: 0; }\n.section.in-view .fade-up { opacity: 1; }\n"), [1]);
  assert.deepStrictEqual(check("<style>\n.reveal { opacity: 0; }\n.reveal:global(.is-visible) { opacity: 1; }\n</style>\n", "A.svelte"), [2]);
  assert.deepStrictEqual(check("<style>\n:global(.reveal) { opacity: 0; }\n:global(.reveal.is-visible) { opacity: 1; }\n</style>\n", "A.svelte"), [2]);
  assert.deepStrictEqual(check("<style>\n:global {\n  .reveal { opacity: 0; }\n  .reveal.is-visible { opacity: 1; }\n}\n</style>\n", "A.svelte"), [3]);

  assert.deepStrictEqual(check(".fade:not(.show) { opacity: 0; }\n"), []);
  assert.deepStrictEqual(check(".fade-slide:not(.active) { opacity: 0; }\n"), []);
  assert.deepStrictEqual(check(".reveal:not(:hover) { opacity: 0; }\n"), []);
  assert.deepStrictEqual(check(".js .reveal:not(.is-visible) { opacity: 0; }\n"), []);
  assert.deepStrictEqual(check(".modal.fade-in:not(.is-visible) { opacity: 0; }\n"), []);
  assert.deepStrictEqual(check(".fade-in { opacity: 0; }\n.fade-in.delay-1 { animation: rise 0.6s 0.1s forwards; }\n"), []);
  assert.deepStrictEqual(check(".fade-in { opacity: 0; }\n.fade-in.visible { animation: rise 0.6s; }\n"), []);
  assert.deepStrictEqual(check(".menu .fade-in { opacity: 0; }\n.menu.open .fade-in { opacity: 1; }\n"), []);
  assert.deepStrictEqual(check("<style>\n:global(.js) .reveal { opacity: 0; }\n:global(.js) .reveal.is-visible { opacity: 1; }\n</style>\n", "A.svelte"), []);
});

test("hidden-at-rest skips an overlay that fades in when it opens (issue #1099)", () => {
  const check = (css) => linesFor("hidden-at-rest", css, "a.css");
  // A modal, toast or dropdown is meant to be hidden until it opens.
  assert.deepStrictEqual(check(".modal.fade { opacity: 0; }\n.modal.fade.show { opacity: 1; }\n"), []);
  assert.deepStrictEqual(check(".toast.fade { opacity: 0; }\n.toast.fade.show { opacity: 1; }\n"), []);
  assert.deepStrictEqual(check(".dropdown-animate { opacity: 0; visibility: hidden; }\n.dropdown-animate.open { opacity: 1; visibility: visible; }\n"), []);
  assert.deepStrictEqual(check(".tooltip.fade { opacity: 0 }\n.tooltip.fade.show { opacity: 1 }\n"), []);
  assert.deepStrictEqual(check(".popover-fade { opacity: 0 }\n.popover-fade.open { opacity: 1 }\n"), []);
  assert.deepStrictEqual(check(".offcanvas.slide-in { visibility: hidden }\n.offcanvas.slide-in.show { visibility: visible }\n"), []);
  assert.deepStrictEqual(check(".drawer .fade-in { opacity: 0 }\n.drawer.open .fade-in { opacity: 1 }\n"), []);
  assert.deepStrictEqual(check("dialog.fade { opacity: 0 }\ndialog.fade.show { opacity: 1 }\n"), []);
  // Page sections still report.
  assert.deepStrictEqual(check(".reveal { opacity: 0; }\n.reveal.is-visible { opacity: 1; }\n"), [1]);
  assert.deepStrictEqual(check(".fade-up { opacity: 0 }\n.in-view .fade-up { opacity: 1 }\n"), [1]);
  assert.deepStrictEqual(check(".section.fade { opacity: 0; }\n.section.fade.show { opacity: 1; }\n"), [1]);
});

test("hidden-at-rest leaves Bootstrap's own .fade class alone", () => {
  const check = (css) => linesFor("hidden-at-rest", css, "a.scss");
  assert.deepStrictEqual(check(".fade { opacity: 0; transition: opacity 0.15s linear; }\n.fade.in { opacity: 1; }\n"), []);
  assert.deepStrictEqual(check(".fade {\n  opacity: 0;\n  &.show { opacity: 1; }\n}\n"), []);

  assert.deepStrictEqual(check(".fade { opacity: 0; }\n.fade.is-visible { opacity: 1; }\n"), [1]);
  assert.deepStrictEqual(check(".in-view .fade { opacity: 1; }\n.fade { opacity: 0; }\n.fade.in { opacity: 1; }\n"), [2]);
  assert.deepStrictEqual(check(".card.fade { opacity: 0; }\n.card.fade.in { opacity: 1; }\n"), [1]);
  assert.deepStrictEqual(check(".fade-in { opacity: 0; }\n.fade-in.show { opacity: 1; }\n"), [1]);
});

test("animate-layout reads the tw- class prefix", () => {
  const lines = (src) => scanSource(src, "vault-items.component.html", { kind: "web" }).filter((f) => f.rule === "animate-layout").map((f) => f.line);
  assert.deepStrictEqual(lines('<div class="tw-transition-[padding-bottom] tw-duration-300"></div>\n'), [1]);
  // motion-safe: keeps its exemption, and a paint-only property stays quiet
  assert.deepStrictEqual(lines('<div class="tw-transition-[grid-template-rows,border-color]"></div>\n'), [1]);
  assert.deepStrictEqual(lines('<div class="motion-safe:tw-transition-[grid-template-rows,border-color]"></div>\n'), []);
  assert.deepStrictEqual(lines('<div class="tw-transition-[opacity]"></div>\n'), []);
  // the prefixed 0fr to 1fr accordion keeps its exemption
  assert.deepStrictEqual(lines('<div class="tw-grid tw-transition-[grid-template-rows]"></div>\n'), [1]);
  assert.deepStrictEqual(lines('<div class="tw-grid tw-grid-rows-[0fr] tw-transition-[grid-template-rows] data-open:tw-grid-rows-[1fr]"></div>\n'), []);
});

test("animate-layout reads a transition-[...] class behind a variant and an arbitrary transition", () => {
  const lines = (className) => linesFor("animate-layout", `<aside className="${className}" />\n`, "Sidebar.tsx");
  assert.deepStrictEqual(lines("md:transition-[width] duration-200"), [1]);
  assert.deepStrictEqual(lines("w-16 hover:w-64 lg:hover:transition-[width]"), [1]);
  assert.deepStrictEqual(lines("data-[state=open]:transition-[height]"), [1]);
  assert.deepStrictEqual(lines("group-data-[collapsible=icon]/sidebar:transition-[margin,opacity]"), [1]);
  assert.deepStrictEqual(lines("[transition:width_.3s_ease]"), [1]);
  assert.deepStrictEqual(lines("md:[transition-property:height]"), [1]);

  assert.deepStrictEqual(lines("motion-safe:transition-[width]"), []);
  assert.deepStrictEqual(lines("md:motion-safe:transition-[width]"), []);
  assert.deepStrictEqual(lines("motion-safe:md:transition-[width]"), []);
  assert.deepStrictEqual(lines("motion-reduce:transition-[width]"), []);
  assert.deepStrictEqual(lines("md:transition-[opacity,transform]"), []);
  assert.deepStrictEqual(lines("[transition:opacity_.3s]"), []);
  assert.deepStrictEqual(lines("my-transition-[width]"), []);
});

test("animate-layout reads inset, gap and grid-template transitions", () => {
  const rulesFor = (src) => scanSource(src, "Panel.tsx", { kind: "web" }).map((f) => f.rule);
  assert.deepStrictEqual(rulesFor('<div className="transition-[inset]" />\n'), ["animate-layout"]);
  assert.deepStrictEqual(rulesFor('<div className="transition-[gap]" />\n'), ["animate-layout"]);
  assert.deepStrictEqual(rulesFor('<div className="transition-[grid-template-rows]" />\n'), ["animate-layout"]);
  // Colour and transform are the fix, not the tell.
  assert.deepStrictEqual(rulesFor('<div className="transition-[color]" />\n'), []);
  assert.deepStrictEqual(rulesFor('<div className="transition-transform" />\n'), []);
});

test("animate-layout reads CSS transition property names in any case", () => {
  const rulesFor = (src) => scanSource(src, "a.css", { kind: "web" }).filter((f) => f.rule === "animate-layout").map((f) => f.line);
  assert.deepStrictEqual(rulesFor(".a { Transition: width 200ms; }\n"), [1]);
  assert.deepStrictEqual(rulesFor(".a { TRANSITION-PROPERTY: height; }\n"), [1]);
  assert.deepStrictEqual(rulesFor(".a { Transition: opacity 200ms; }\n"), []);
});

test("animate-layout reads a transition list Prettier puts on several lines", () => {
  const lines = (src, file = "panel.css") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "animate-layout").map((f) => f.line);
  assert.deepStrictEqual(lines(".panel {\n  transition:\n    opacity 0.2s ease,\n    height 0.3s ease;\n}\n"), [2]);
  // a Windows checkout ends each line with \r\n
  assert.deepStrictEqual(lines(".panel {\r\n  transition:\r\n    opacity 0.2s ease,\r\n    height 0.3s ease;\r\n}\r\n"), [2]);
  // a wrapped CRLF list that never reaches a semicolon is given up on without backtracking over every line
  assert.deepStrictEqual(lines(".panel {\r\n  transition:\r\n    opacity 0.2s,\r\n" + "    transform 0.3s,\r\n".repeat(40) + "    height 0.3s\r\n}\r\n"), []);
  assert.deepStrictEqual(lines(".panel {\n  transition-property:\n    opacity,\n    width;\n  transition-duration: 0.3s;\n}\n"), [2]);
  // the value ends at its semicolon, so a later rule's height is not read
  assert.deepStrictEqual(lines(".panel {\n  transition:\n    opacity 0.2s,\n    transform 0.2s;\n}\n.bar { height: 4px; }\n"), []);
  assert.deepStrictEqual(lines("const style = {\n  transition: fast,\n  height: 40,\n};\n", "panel.ts"), []);
  assert.deepStrictEqual(lines("const style = {\n  transition: fast,\n  height,\n};\n", "panel.ts"), []);
});

test("animate-layout reads a transition kept in a variable, passed to a mixin or built by MUI", () => {
  const lines = (src, file = "a.scss") => linesFor("animate-layout", src, file);
  assert.deepStrictEqual(lines("$bar: width .6s ease !default;\n.bar { @include transition($bar); }\n.meter { @include transition($bar); }\n"), [1]);
  assert.deepStrictEqual(lines(":root { --bar: width .6s ease; }\n.bar { transition: var(--bar); }\n", "a.css"), [1]);
  assert.deepStrictEqual(lines("@bar: width .6s ease;\n.bar { transition: @bar; }\n", "a.less"), [1]);
  assert.deepStrictEqual(lines(".panel {\n  @include transition(height .35s ease);\n}\n"), [2]);
  assert.deepStrictEqual(lines(".panel { .transition(opacity .2s, height .35s); }\n", "a.less"), [1]);
  assert.deepStrictEqual(lines("const drawer = (theme) => ({\n  transition: theme.transitions.create('width', { duration: 200 }),\n});\n", "Drawer.tsx"), [2]);
  assert.deepStrictEqual(lines("const main = ({ transitions }) => ({ transition: transitions.create(['margin', 'opacity']) });\n", "Drawer.tsx"), [1]);

  assert.deepStrictEqual(lines("$bar: width .6s ease;\n"), []);
  assert.deepStrictEqual(lines("$bar: width 0s;\n.bar { @include transition($bar); }\n"), []);
  assert.deepStrictEqual(lines(":root { --fade: opacity .2s; }\n.a { transition: var(--fade); }\n", "a.css"), []);
  assert.deepStrictEqual(lines(".panel { @include transition(opacity .35s ease, max-height .2s); }\n"), []);
  assert.deepStrictEqual(lines("rect { @include transition(height .3s); }\n"), []);
  assert.deepStrictEqual(lines("const fab = (theme) => ({ transition: theme.transitions.create('opacity', { duration: 200 }), width: 40 });\n", "Fab.tsx"), []);
  assert.deepStrictEqual(lines("const card = (theme) => theme.transitions.create(['box-shadow', 'max-width']);\n", "Card.tsx"), []);
});

test("animate-layout reads a layout property in Motion's animation props", () => {
  const moves = (src) => scanSource(src, "Panel.tsx", { kind: "web" }).filter((f) => f.rule === "animate-layout").length;
  for(const src of [
    '<motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }}>x</motion.div>\n',
    "<motion.div animate={{ width: open ? 240 : 64 }}>x</motion.div>\n",
    "<motion.div whileHover={{ marginTop: -4 }}>x</motion.div>\n",
    '<motion.div animate={{ blockSize: "auto" }}>x</motion.div>\n',
    "<motion.div animate={{ insetInlineStart: 16 }}>x</motion.div>\n",
    '<motion.div animate={{ "height": "auto" }}>x</motion.div>\n',
    '<motion.ul variants={{ open: { height: "auto" }, closed: { height: 0 } }}>x</motion.ul>\n',
  ]) {
    assert.strictEqual(moves(src), 1, src);
  }

  // Transform and opacity are the fix, and a style prop is not animated
  for(const src of [
    "<motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>x</motion.div>\n",
    '<motion.div animate={{ scaleX: progress }} style={{ width: "100%" }}>x</motion.div>\n',
    "<motion.div whileHover={{ scale: 1.05 }} transition={{ duration: 0.2 }}>x</motion.div>\n",
  ]) {
    assert.strictEqual(moves(src), 0, src);
  }
});

test("animate-layout reads a layout property that GSAP, jQuery or the Web Animations API moves", () => {
  const lines = (src, file = "panel.ts") => linesFor("animate-layout", src, file);
  assert.deepStrictEqual(lines('gsap.to(".panel", { height: "auto", duration: 0.4 });\n'), [1]);
  assert.deepStrictEqual(lines("gsap.fromTo(panel.current, { opacity: 0 }, { opacity: 1, marginTop: 24 });\n"), [1]);
  assert.deepStrictEqual(lines('const tl = gsap.timeline();\ntl.to(".bar", { width: "100%" }).from(".note", { left: -40 });\n'), [2]);
  assert.deepStrictEqual(lines('$(".panel").animate({ height: "toggle" }, 300);\n', "panel.js"), [1]);
  assert.deepStrictEqual(lines('$(".panel").stop().animate({\n  opacity: 1,\n  "margin-left": "20px",\n});\n', "panel.js"), [1]);
  assert.deepStrictEqual(lines('panel.animate([{ height: "0px" }, { height: "200px" }], { duration: 200 });\n'), [1]);
  assert.deepStrictEqual(lines('panel.animate({ width: ["0%", "100%"] }, 200);\n'), [1]);

  assert.deepStrictEqual(lines('gsap.to(".panel", { y: 20, opacity: 1, scrollTrigger: { start: "top center" } });\n'), []);
  assert.deepStrictEqual(lines('gsap.to("rect", { attr: { height: 40 } });\n'), []);
  assert.deepStrictEqual(lines('gsap.to(".card", { x: 10, onUpdate: () => resize({ width: 40 }) });\n'), []);
  assert.deepStrictEqual(lines('gsap.set(".panel", { height: 0 });\n'), []);
  assert.deepStrictEqual(lines('$("html, body").animate({ scrollTop: 0 }, 300);\n', "panel.js"), []);
  assert.deepStrictEqual(lines('panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });\n'), []);
  assert.deepStrictEqual(lines('const box = Object.assign({}, { width: 40 });\nconst items = Array.from(list, { height: 4 });\n'), []);
  assert.deepStrictEqual(lines('router.to("/plan", { width: 40 });\n'), []);
});

test("animate-layout reads a Motion prop given as a condition, a constant or bound in Vue", () => {
  const moves = (src, file = "Panel.tsx") => linesFor("animate-layout", src, file);
  assert.deepStrictEqual(moves('<motion.div animate={open ? { height: "auto" } : { height: 0 }}>x</motion.div>\n'), [1]);
  assert.deepStrictEqual(moves("<motion.div animate={open && { width: 240 }}>x</motion.div>\n"), [1]);
  assert.deepStrictEqual(moves('const panel = { open: { height: "auto" }, closed: { height: 0 } };\n<motion.div variants={panel} animate="open">x</motion.div>\n'), [2]);
  assert.deepStrictEqual(moves("const closed = { height: 0 };\n<MotionBox exit={closed}>x</MotionBox>\n"), [2]);
  assert.deepStrictEqual(moves("<template>\n  <motion.div :animate=\"{ height: open ? 'auto' : 0 }\">x</motion.div>\n</template>\n", "Panel.vue"), [2]);
  assert.deepStrictEqual(moves("<template>\n  <motion.div :animate=\"open ? { height: 'auto' } : { height: 0 }\">x</motion.div>\n</template>\n", "Panel.vue"), [2]);
  assert.deepStrictEqual(moves('<template>\n  <motion.a :while-hover="{ marginTop: -4 }">x</motion.a>\n</template>\n', "Panel.vue"), [2]);

  assert.deepStrictEqual(moves("<motion.div animate={open ? { opacity: 1 } : { opacity: 0 }}>x</motion.div>\n"), []);
  assert.deepStrictEqual(moves('const panel = { open: { opacity: 1 }, closed: { opacity: 0 } };\n<motion.div variants={panel} animate="open">x</motion.div>\n'), []);
  assert.deepStrictEqual(moves('import { panel } from "./motion";\n<motion.div variants={panel} animate="open">x</motion.div>\n'), []);
  assert.deepStrictEqual(moves('const bar = { height: 40 };\n<motion.div animate="open" style={bar}>x</motion.div>\n'), []);
  assert.deepStrictEqual(moves("const size = { width: 400 };\n<Chart initial={size} />\n"), []);
  assert.deepStrictEqual(moves("<motion.rect animate={tall ? { height: 40 } : { height: 8 }} />\n"), []);
  assert.deepStrictEqual(moves('<template>\n  <Lottie :animate="{ height: 40 }" />\n</template>\n', "Player.vue"), []);
  assert.deepStrictEqual(moves('<template>\n  <motion.div initial="{ height: 0 }" :animate="{ opacity: 1 }">x</motion.div>\n</template>\n', "Panel.vue"), []);
});

test("animate-layout lets a 0fr to 1fr grid accordion through, as its fix suggests (issue #1098)", () => {
  const { rules } = require("../skills/unslop-anything/scripts/detect.js");
  assert.match(rules.find((r) => r.id === "animate-layout").fix, /grid-template-rows from 0fr to 1fr for an accordion/);
  const css = ".accordion { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.3s ease; }\n.accordion.open { grid-template-rows: 1fr; }\n";
  assert.deepStrictEqual(linesFor("animate-layout", css, "a.css"), []);
  assert.deepStrictEqual(linesFor("animate-layout", `<style>\n${css}</style>\n`, "a.html"), []);
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes open {\n  from { grid-template-rows: 0fr }\n  to { grid-template-rows: 1fr }\n}\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("animate-layout", '<div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 data-[state=open]:grid-rows-[1fr]" />\n', "a.tsx"), []);
  assert.deepStrictEqual(linesFor("animate-layout", 'const style = { display: "grid", gridTemplateRows: open ? "1fr" : "0fr", transition: "grid-template-rows .3s" };\n', "a.tsx"), []);
  assert.deepStrictEqual(linesFor("animate-layout", ".accordion { grid-template-rows: 0fr; transition: grid-template-rows .3s, height .3s; }\n.accordion.open { grid-template-rows: 1fr; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", ".list { grid-template-rows: 0fr; transition: grid-template-columns .3s; }\n.list.open { grid-template-rows: 1fr; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", ".panel { grid-template-rows: 0px; transition: grid-template-rows .3s; }\n.panel.open { grid-template-rows: 200px; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", ".panel { grid-template-rows: 2rem 0fr; transition: grid-template-rows .3s; }\n.panel.open { grid-template-rows: 2rem 1fr; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", ".a { grid-template-rows: 0fr; transition: grid-template-rows .3s; }\n.a.open { grid-template-rows: 1fr; }\n.page { grid-template-rows: auto 1fr auto; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes open {\n  from { grid-template-rows: 0fr }\n  to { grid-template-rows: 100px }\n}\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", '<div className="grid grid-rows-[0fr] transition-[grid-template-rows] data-[state=open]:grid-rows-[12rem]" />\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", '<div className="grid grid-rows-2 transition-[grid-template-rows]" />\n', "a.tsx"), [1]);
});

test("animate-layout flags transitions and keyframes on width, height, position and spacing", () => {
  assert.deepStrictEqual(linesFor("animate-layout", ".panel { transition: width 300ms ease; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", ".drawer { transition-property: left; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", ".a { transition: opacity .2s, margin-top .2s; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", '<div className="transition-[height] duration-200" />\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", 'const style = { transition: "height .2s ease" };\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", 'const style = { "transition": "height .2s ease" };\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", '<div :style="{ transition: \'width .2s ease\' }" />\n', "a.vue"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", '<script>const s = { transitionProperty: "height" };</script>\n', "a.svelte"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", '<Box transition="height .2s ease" />\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", '<Box transitionProperty={"width"} />\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", '<Box transition="opacity .2s ease" />\n', "a.tsx"), []);
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes grow {\n  from { width: 0 }\n  to { width: 100% }\n}\n", "a.css"), [1]);
  // The keyframe branch reads the same layout properties as the transition branch (#1109).
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes slide {\n  from { inset: 0 }\n  to { inset: 100% }\n}\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes grow2 {\n  from { gap: 0 }\n  to { gap: 1rem }\n}\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes list {\n  from { grid-template-rows: 0px }\n  to { grid-template-rows: 200px }\n}\n", "a.css"), [1]);
  // Opacity and transform are the fix, not the tell.
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes fade {\n  from { opacity: 0 }\n  to { opacity: 1 }\n}\n", "a.css"), []);
  // CSS property names are case-insensitive.
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes slide2 {\n  from { INSET: 0 }\n  to { INSET: 100% }\n}\n", "a.css"), [1]);
  // A quoted value that looks like a declaration is not one.
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes fade2 {\n  to { --label: \"gap: 1rem\"; opacity: 1 }\n}\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("animate-layout", ".a { transition: opacity .2s, transform .2s; }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("animate-layout", ".a { transition: max-height .3s, line-height .2s; }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("animate-layout", 'const style = { transition: "opacity .2s", width: 100 };\n', "a.tsx"), []);
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes loading-bar { to { width: 100% } }\n@keyframes rise { to { transform: none } }\n", "a.css"), []);
});

test("animate-layout leaves an SVG shape that changes its own size alone", () => {
  const lines = (src, file = "Chart.tsx") => linesFor("animate-layout", src, file);
  assert.deepStrictEqual(lines("<motion.rect initial={{ height: 0 }} animate={{ height: 40 }} />\n"), []);
  assert.deepStrictEqual(lines("<m.rect\n  x={x}\n  animate={{ height: bar, y: 200 - bar }}\n/>\n"), []);
  assert.deepStrictEqual(lines('<rect className="transition-[height] duration-300" />\n'), []);
  assert.deepStrictEqual(lines('<rect style={{ transition: "width .3s" }} />\n'), []);
  assert.deepStrictEqual(lines('<svg><rect style="transition: height .3s"></rect></svg>\n', "a.html"), []);
  assert.deepStrictEqual(lines("<style>\nrect.bar { transition: height .3s; }\n</style>\n", "a.html"), []);
  assert.deepStrictEqual(lines(".chart rect, .plot > image:hover { transition: height .3s, y .3s; }\n", "a.css"), []);
  assert.deepStrictEqual(lines(".chart {\n  color: red;\n  rect { fill: blue; transition: height .3s; }\n}\n", "a.scss"), []);
  assert.deepStrictEqual(lines('const Chart = styled("svg")({ "& rect": { transition: "height .3s" } });\n'), []);

  assert.deepStrictEqual(lines("<motion.svg animate={{ height: 40 }} />\n"), [1]);
  assert.deepStrictEqual(lines('const styles = { image: { transition: "width .3s" } };\n'), [1]);
  assert.deepStrictEqual(lines("<motion.foreignObject animate={{ height: 40 }} />\n"), [1]);
  assert.deepStrictEqual(lines("<motion.div animate={{ height: 40 }}><rect /></motion.div>\n"), [1]);
  assert.deepStrictEqual(lines('<div className="transition-[height]"><rect /></div>\n'), [1]);
  assert.deepStrictEqual(lines(".rect { transition: height .3s; }\n", "a.css"), [1]);
  assert.deepStrictEqual(lines(".chart rect, .legend { transition: height .3s; }\n", "a.css"), [1]);
  assert.deepStrictEqual(lines("rect + .label { transition: height .3s; }\n", "a.css"), [1]);
  assert.deepStrictEqual(lines(".chart {\n  rect { fill: blue; }\n  transition: height .3s;\n}\n", "a.scss"), [3]);
});

test("animate-layout leaves a layout property that switches in 0s alone", () => {
  assert.deepStrictEqual(linesFor("animate-layout", ".panel { transition: opacity .3s ease, height 0s linear .3s; }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("animate-layout", ".panel { transition: top 0ms 200ms, transform 200ms; }\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("animate-layout", 'const style = { transition: "opacity 0.2s, width 0s 0.2s" };\n', "a.tsx"), []);

  assert.deepStrictEqual(linesFor("animate-layout", ".panel { transition: opacity 0s, height .3s; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", ".panel { transition: height .3s 0s; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", ".panel { transition: height 0.05s, width 0s; }\n", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", ".panel { transition: height cubic-bezier(0, 0, .2, 1) .2s; }\n", "a.css"), [1]);
});

test("animate-layout reads the logical sizes block-size and inline-size (issue #1197)", () => {
  assert.deepStrictEqual(linesFor("animate-layout", ".panel { transition: block-size 0.3s ease; }\n", "panel.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", ".sidebar { transition: inline-size 0.2s; }\n", "panel.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", ".sidebar { transition-property: inline-size; }\n", "panel.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes open { from { block-size: 0 } to { block-size: 20rem } }\n", "panel.css"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", '<div className="transition-[block-size] duration-200" />\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("animate-layout", 'const style = { transition: "inline-size .2s ease" };\n', "a.tsx"), [1]);
  // The min- and max- forms stay quiet, like max-height.
  assert.deepStrictEqual(linesFor("animate-layout", ".panel { transition: max-block-size 0.3s; }\n", "panel.css"), []);
  assert.deepStrictEqual(linesFor("animate-layout", ".panel { transition: min-inline-size 0.3s; }\n", "panel.css"), []);
  assert.deepStrictEqual(linesFor("animate-layout", 'const style = { transition: "max-block-size .2s" };\n', "a.tsx"), []);
  assert.deepStrictEqual(linesFor("animate-layout", "@keyframes open2 { from { max-block-size: 0 } to { max-block-size: 20rem } }\n", "panel.css"), []);
});

test("rtl-physical flags bare border-l, border-r and one-sided rounded corners (issue #1100)", () => {
  const rtl = (cls) => scanSource(`<html dir="rtl"><aside className="${cls}">x</aside></html>\n`, "Side.tsx", { kind: "web" })
    .filter((f) => f.rule === "rtl-physical").length;
  for (const cls of ["border-l", "border-r", "rounded-l", "rounded-r", "rounded-tl", "rounded-tr", "rounded-bl", "rounded-br",
    "md:border-l", "hover:rounded-tr", "w-64 border-l border-gray-200"]) {
    assert.strictEqual(rtl(cls), 1, cls);
  }
  for (const cls of ["border-red-500", "border-lime-500", "rounded-lg", "md:rounded-lg", "border-s", "rounded-e", "rounded-ss", "border", "rounded"]) {
    assert.strictEqual(rtl(cls), 0, cls);
  }
});

test("rtl-physical reads the classes inside a cn() call (issue #1434)", () => {
  const lines = (src) => linesFor("rtl-physical", src, "a.tsx");
  // The call stands between the brace and the class string, and either argument may hold it.
  assert.deepStrictEqual(lines('export const A = () => <div dir="rtl">\n<div className={cn("ml-4 text-left", active && "font-bold")}>x</div>\n</div>;\n'), [2]);
  assert.deepStrictEqual(lines('export const A = () => <div dir="rtl">\n<div className={cn("flex", active && "ml-4")}>x</div>\n</div>;\n'), [2]);
  assert.deepStrictEqual(lines('export const A = () => <div dir="rtl">\n<div className={clsx("pr-2")}>x</div>\n</div>;\n'), [2]);
  // Vue :class and v-bind:class (#1654).
  assert.deepStrictEqual(linesFor("rtl-physical", '<template>\n  <div dir="rtl" :class="[\'ml-4\', size]">x</div>\n</template>\n', "Array.vue"), [2]);
  assert.deepStrictEqual(linesFor("rtl-physical", '<template>\n  <div dir="rtl" :class="{ \'ml-4\': open }">x</div>\n</template>\n', "Object.vue"), [2]);
  assert.deepStrictEqual(linesFor("rtl-physical", '<template>\n  <div dir="rtl" v-bind:class="open ? \'ml-64\' : \'ml-0\'">x</div>\n</template>\n', "Ternary.vue"), [2]);
  assert.deepStrictEqual(linesFor("rtl-physical", '<template>\n  <div dir="rtl" :class="[\'ms-4\', \'pe-2\', { \'text-start\': ok }]">x</div>\n</template>\n', "Logical.vue"), []);
  // Svelte class: and Angular [class.] directives.
  assert.deepStrictEqual(linesFor("rtl-physical", '<main dir="rtl" class:ml-64={open}>x</main>\n', "Nav.svelte"), [1]);
  assert.deepStrictEqual(linesFor("rtl-physical", '<main dir="rtl" [class.ml-64]="open">x</main>\n', "nav.component.html"), [1]);
  assert.deepStrictEqual(linesFor("rtl-physical", '<main dir="rtl" class:ms-64={open} [class.text-start]="ok">x</main>\n', "Nav.svelte"), []);
  assert.deepStrictEqual(lines('export const A = ({ open }) => <div dir="rtl">\n<div className={open ? "ml-64" : "ml-0"}>x</div>\n</div>;\n'), [2]);
  assert.deepStrictEqual(lines('export const A = ({ open }) => <div dir="rtl">\n<div className={`flex ${open ? "ml-64" : "ml-0"}`}>x</div>\n</div>;\n'), [2]);
  assert.deepStrictEqual(lines('export const A = () => <div dir="rtl" data-class="ml-4" my-className={cn("ml-4")}>x</div>;\n'), []);
  // Logical classes inside the same call or ternary stay quiet.
  assert.deepStrictEqual(lines('export const A = () => <div dir="rtl">\n<div className={cn("ms-4 text-start")}>x</div>\n</div>;\n'), []);
  assert.deepStrictEqual(lines('export const A = ({ open }) => <div dir="rtl">\n<div className={open ? "ms-64" : "ms-0"}>x</div>\n</div>;\n'), []);
  assert.deepStrictEqual(lines('export const A = () => <div dir="rtl" data-style={{ marginLeft: 16 }}>x</div>;\n'), []);
});

test("rtl-physical flags left and right sides on a right-to-left screen", () => {
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl">\n<div class="ml-4 p-2">x</div>\n', "a.html"), [2]);
  assert.deepStrictEqual(linesFor("rtl-physical", '<p className="text-left">مرحبا بكم</p>\n', "a.tsx"), [1]);
  // The physical offsets are the same tell (issue reported from 3.5.0).
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl">\n<div class="left-0 right-0">x</div>\n', "a.html"), [2]);
  // A responsive or state variant does not make the physical side right to left (issue #1034).
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl">\n<div class="md:ml-4 lg:text-left hover:border-l-4">x</div>\n', "a.html"), [2]);
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl">\n<div class="inset-0 p-4 text-center">x</div>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl">\n<div class="inset-0">x</div>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl">\n<div class="-left-0">x</div>\n', "a.html"), [2]);
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl"><style>\n.card { margin-left: 8px }\n</style>\n', "a.html"), [2]);
  assert.deepStrictEqual(linesFor("rtl-physical", "<style>\n.t { letter-spacing: .1em }\n</style>\n<p class=\"t\">مرحبا</p>\n", "a.html"), [2]);
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl">\n<div class="ml-4 rtl:mr-4 rtl:ml-0">x</div>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="ltr">\n<div class="ml-4">x</div>\n', "a.html"), []);
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl">\n<div class="ms-4 pe-2 text-start">x</div>\n', "a.html"), []);
});

test("rtl-physical reads left and right in a React inline style (issue #1198)", () => {
  const rules = (s) => scanSource(s, "Card.tsx", { kind: "web" }).filter((f) => f.rule === "rtl-physical").map((f) => f.rule + ":" + f.line);
  assert.deepStrictEqual(rules('<html dir="rtl"><div style={{ marginLeft: 16 }}>مرحبا</div></html>\n'), ["rtl-physical:1"]);
  assert.deepStrictEqual(rules('<html dir="rtl"><div style={{ paddingRight: 8, textAlign: "left" }}>مرحبا</div></html>\n'), ["rtl-physical:1"]);
  assert.deepStrictEqual(rules('<html dir="rtl"><div style={{ position: "absolute", left: 0 }}>مرحبا</div></html>\n'), ["rtl-physical:1"]);
  assert.deepStrictEqual(rules('<html dir="rtl"><div style={{ borderLeftWidth: 2 }}>مرحبا</div></html>\n'), ["rtl-physical:1"]);
  assert.deepStrictEqual(rules('<html dir="rtl"><div style={{ float: "right" }}>مرحبا</div></html>\n'), ["rtl-physical:1"]);
  // Once per file.
  assert.deepStrictEqual(rules('<html dir="rtl"><div style={{ marginLeft: 16 }}>a</div>\n<div style={{ paddingRight: 8 }}>مرحبا</div></html>\n'), ["rtl-physical:1"]);
  // The logical keys, a start or center alignment, and a page that is not right to left stay quiet.
  assert.deepStrictEqual(rules('<html dir="rtl"><div style={{ marginInlineStart: 16, paddingInlineEnd: 8, insetInlineStart: 0 }}>مرحبا</div></html>\n'), []);
  assert.deepStrictEqual(rules('<html dir="rtl"><div style={{ textAlign: "start" }}>مرحبا</div></html>\n'), []);
  assert.deepStrictEqual(rules("<div style={{ marginLeft: 16 }}>Hello</div>\n"), []);
  assert.deepStrictEqual(rules('<div style={{ letterSpacing: "0.05em" }}>مرحبا</div>\n'), ["rtl-physical:1"]);
  assert.deepStrictEqual(rules('<div style={{ letterSpacing: 2 }}>مرحبا</div>\n'), ["rtl-physical:1"]);
  assert.deepStrictEqual(rules('<Text letterSpacing="wide">مرحبا</Text>\n'), ["rtl-physical:1"]);
  assert.deepStrictEqual(rules('<Text letterSpacing={1.5}>مرحبا</Text>\n'), ["rtl-physical:1"]);
  assert.deepStrictEqual(rules('<div style={{ letterSpacing: 0 }}>مرحبا</div>\n'), []);
  assert.deepStrictEqual(rules('<div style={{ letterSpacing: "normal" }}>مرحبا</div>\n'), []);
});

test("rtl-physical reads an inline style attribute and Vue's bound :style", () => {
  const physical = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "rtl-physical").length;
  for(const [src, file] of [
    ['<html dir="rtl"><div style="margin-left: 16px">x</div></html>\n', "index.html"],
    ['<template><div dir="rtl"><p style="text-align: left">x</p></div></template>\n', "Card.vue"],
    [`<template><div dir="rtl"><p :style="{ marginLeft: '16px' }">x</p></div></template>\n`, "Card.vue"],
    [`<template><div dir="rtl"><p :style='{ marginLeft: "16px" }'>x</p></div></template>\n`, "Card.vue"],
    [`<template><div dir="rtl"><p v-bind:style="{ textAlign: 'right' }">x</p></div></template>\n`, "Card.vue"],
    [`<template><div dir="rtl"><p v-bind:style='{ textAlign: "right" }'>x</p></div></template>\n`, "Card.vue"],
    ['<div dir="rtl"><p style="padding-right: 8px">x</p></div>\n', "Card.svelte"],
  ]) {
    assert.strictEqual(physical(src, file), 1, src);
  }

  // Logical sides, a left-to-right page and another attribute stay quiet
  for(const [src, file] of [
    ['<div dir="rtl"><p style="margin-inline-start: 16px; text-align: start">x</p></div>\n', "index.html"],
    [`<div dir="rtl"><p :style="{ marginInlineStart: '16px' }">x</p></div>\n`, "Card.vue"],
    ['<div><p style="margin-left: 16px">x</p></div>\n', "index.html"],
    ['<div dir="rtl"><p style="color: red" title="left: 0">x</p></div>\n', "index.html"],
  ]) {
    assert.strictEqual(physical(src, file), 0, src);
  }
});

test("rtl-physical leaves a box centered with left: 50% and a translate back alone", () => {
  const count = (src, file = "Card.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "rtl-physical").length;
  for(const [src, file] of [
    ['<html dir="rtl"><div class="absolute left-1/2 -translate-x-1/2">مرحبا</div></html>\n', "index.html"],
    ['<html dir="rtl"><div className="absolute top-2 md:left-[50%] md:-translate-x-[50%]">مرحبا</div></html>\n', "Card.tsx"],
    ['<html dir="rtl"><div class="absolute right-1/2 translate-x-1/2">مرحبا</div></html>\n', "index.html"],
    ["<html dir=\"rtl\"><div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }}>مرحبا</div></html>\n", "Card.tsx"],
    ['<html dir="rtl"><div style="position: absolute; left: 50%; transform: translateX(-50%)">مرحبا</div></html>\n', "index.html"],
    ['<html dir="rtl">\n<style>\n.tip { position: absolute; left: 50%; translate: -50% 0; }\n</style>\n', "index.html"],
    ['<html dir="rtl">\n<style>\n.tip { left: 50%; transform: translateX(-50%); translate: none; }\n</style>\n', "index.html"],
    ["<html dir=\"rtl\"><div style={{ position: 'absolute', left: '50%', transform: null, translate: '-50% 0' }}>مرحبا</div></html>\n", "Card.tsx"],
    ["const Tip = styled.div`\n  position: absolute;\n  left: 50%;\n  transform: translateX(-50%);\n`;\nconst dir = isArabic ? 'rtl' : 'ltr';\n", "Tip.tsx"],
  ]) {
    assert.strictEqual(count(src, file), 0, src);
  }

  // without the translate back, or with one that pushes the wrong way, it is still a side
  for(const [src, file] of [
    ['<html dir="rtl"><div class="absolute left-1/2">مرحبا</div></html>\n', "index.html"],
    ['<html dir="rtl"><div class="absolute left-1/2 translate-x-1/2">مرحبا</div></html>\n', "index.html"],
    ['<html dir="rtl"><div class="absolute left-1/2"></div><div class="-translate-x-1/2">مرحبا</div></html>\n', "index.html"],
    ["<html dir=\"rtl\"><div style={{ position: 'absolute', left: '50%' }} /><div style={{ transform: 'translateX(-50%)' }}>مرحبا</div></html>\n", "Card.tsx"],
    ['<html dir="rtl">\n<style>\n.tip { left: 50%; }\n.other { transform: translateX(-50%); }\n</style>\n', "index.html"],
    // the translate only applies on hover or from md up
    ['<html dir="rtl"><div class="absolute left-1/2 hover:-translate-x-1/2">مرحبا</div></html>\n', "index.html"],
    ['<html dir="rtl"><div class="absolute left-1/2 md:-translate-x-1/2">مرحبا</div></html>\n', "index.html"],
    // text that only looks like a translate: a string, a custom property, another attribute
    ['<html dir="rtl">\n<style>\n.tip { left: 50%; content: "translateX(-50%)"; }\n</style>\n', "index.html"],
    ['<html dir="rtl">\n<style>\n.tip { left: 50%; --shift: translateX(-50%); }\n</style>\n', "index.html"],
    ['<html dir="rtl"><div style="position: absolute; left: 50%" title="transform: translateX(-50%)">مرحبا</div></html>\n', "index.html"],
    ["<html dir=\"rtl\"><div style={{ position: 'absolute', left: '50%', title: 'transform: translateX(-50%)' }}>مرحبا</div></html>\n", "Card.tsx"],
    // two translations add up
    ['<html dir="rtl">\n<style>\n.tip { left: 50%; transform: translateX(-50%); translate: 50% 0; }\n</style>\n', "index.html"],
    // a later transform wins
    ['<html dir="rtl">\n<style>\n.tip { left: 50%; transform: translateX(-50%); transform: none; }\n</style>\n', "index.html"],
  ]) {
    assert.strictEqual(count(src, file), 1, src);
  }

  // a centered box does not hide another side further down, and lines stay where they were
  const mixed = '<html dir="rtl">\n<div style={{ position: "absolute", left:\n"50%", transform: "translateX(-50%)" }} />\n<div className="ml-4">مرحبا</div>\n</html>\n';
  assert.deepStrictEqual(linesFor("rtl-physical", mixed, "Card.tsx"), [4]);
});

test("rtl-physical reads the important marker on a centered box", () => {
  const count = (cls) => scanSource(`<html dir="rtl"><div class="${cls}">مرحبا</div></html>\n`, "index.html").filter((f) => f.rule === "rtl-physical").length;
  for(const cls of [
    "absolute !left-1/2 -translate-x-1/2",
    "absolute left-1/2 !-translate-x-1/2",
    "absolute left-1/2! -translate-x-1/2!",
    "absolute md:!left-1/2 md:!-translate-x-1/2",
  ]) {
    assert.strictEqual(count(cls), 0, cls);
  }

  // a left-1/2 with no translate back is still a side
  assert.strictEqual(count("absolute !left-1/2"), 1);
  assert.strictEqual(count("absolute !left-1/2 !translate-x-1/2"), 1);
  // one marker per class, not one on each end
  assert.strictEqual(count("absolute left-1/2 !-translate-x-1/2!"), 1);
});

test("rtl-physical flags left, right and the corner radii in CSS on a right-to-left screen (issue #1033)", () => {
  const rtl = (css) => linesFor("rtl-physical", `<html dir="rtl">\n<style>\n${css}\n</style>\n`, "index.html");
  assert.deepStrictEqual(rtl(".close { position: absolute; left: 0; }"), [3]);
  assert.deepStrictEqual(rtl(".badge { position: absolute; right: 8px; }"), [3]);
  assert.deepStrictEqual(rtl(".card { border-top-left-radius: 8px; }"), [3]);
  assert.deepStrictEqual(rtl(".card { border-top-right-radius: 8px; }"), [3]);
  assert.deepStrictEqual(rtl(".card { border-bottom-left-radius: 8px; }"), [3]);
  assert.deepStrictEqual(rtl(".card { border-bottom-right-radius: 8px; }"), [3]);
  assert.deepStrictEqual(rtl(".card { scroll-margin-left: 16px; }"), [3]);
  assert.deepStrictEqual(rtl(".card { scroll-padding-right: 16px; }"), [3]);
  assert.deepStrictEqual(linesFor("rtl-physical", '<div dir="rtl" style={{ scrollMarginLeft: 16 }} />\n', "Card.tsx"), [1]);
  // The logical forms are what the guide asks for.
  assert.deepStrictEqual(rtl(".close { inset-inline-start: 0; inset-inline-end: 0; }"), []);
  assert.deepStrictEqual(rtl(".overlay { inset: 0; }"), []);
  assert.deepStrictEqual(rtl(".card { border-start-start-radius: 8px; }"), []);
  // A value of left is not a side being set.
  assert.deepStrictEqual(rtl(".drawer { transition-property: left; }"), []);
  // Only right-to-left pages, and not ones that already carry rtl overrides.
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="ltr">\n<style>\n.close { left: 0; }\n</style>\n', "index.html"), []);
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl">\n<style>\n.close { left: 0; }\n[dir="rtl"] .close { left: auto; right: 0; }\n</style>\n', "index.html"), []);
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl">\n<style>\n.close { left: 0; }\n.close:dir(rtl) { right: 0; }\n</style>\n', "index.html"), []);
  // An rtl class on the root is the same override: html.rtl { direction: rtl; .avatar { float: right; } }
  assert.deepStrictEqual(linesFor("rtl-physical", "html.rtl {\n  direction: rtl;\n\n  .avatar {\n    float: right;\n  }\n}\n", "rtl.scss"), []);
  assert.deepStrictEqual(linesFor("rtl-physical", '<html dir="rtl">\n<style>\nbody.rtl .close { right: 0; }\n</style>\n', "index.html"), []);
  assert.deepStrictEqual(linesFor("rtl-physical", ".page {\n  direction: rtl;\n}\n\n.avatar {\n  float: right;\n}\n", "page.scss"), [6]);
  assert.deepStrictEqual(linesFor("rtl-physical", ".page {\n  direction: rtl;\n}\n\n.rtl-list {\n  float: right;\n}\n", "page.scss"), [6]);
  assert.deepStrictEqual(linesFor("rtl-physical", '<div dir="rtl" className="rtl ml-4">x</div>\n', "Card.tsx"), [1]);
  // .rtl in a value or an import is not a selector
  assert.deepStrictEqual(linesFor("rtl-physical", 'body {\n  direction: rtl;\n  margin-left: 8px;\n  background: url("layout.rtl.png");\n}\n', "page.css"), [3]);
  assert.deepStrictEqual(linesFor("rtl-physical", '@import "theme.rtl.css";\nbody {\n  direction: rtl;\n  float: right;\n}\n', "page.css"), [4]);
});
