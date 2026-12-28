"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { scanSource } = require("../skills/unslop-anything/scripts/detect.js");

const lines = (rule, code, file = "view.tsx") =>
  scanSource(code, file, { kind: "web" }).filter((hit) => hit.rule === rule).map((hit) => hit.line);

test("invented-stat asks for a source for a complete static KPI label", () => {
  const rule = "invented-stat";
  assert.deepEqual(lines(rule, "<strong>12,340 active users</strong>\n<span>99.99% uptime</span>"), [1, 2]);
  assert.deepEqual(lines(rule, "<p>\n  15,000 monthly active users\n</p>", "a.html"), [2]);
  for (const markup of [
    "<p>{stats.users} active users</p>", "<p>99.9% uptime target</p>", "<p>Example: 12,340 active users</p>",
    "<p>10,000+ downloads</p>", "<p>10 users per license</p>", "<p hidden>99.9% uptime</p>", "<p>Save 20% today</p>", "<p>3 of 4</p>",
    "<p>12,340 active users {suffix}</p>", "<code>12,340 active users</code>",
    '<span data-source="log">99.9% uptime</span>', '<script>const html = "<p>12K downloads</p>"</script>',
    "<!-- <p>99.9% uptime</p> -->",
  ]) assert.deepEqual(lines(rule, markup, "a.html"), [], markup);
});

test("status-dot reviews a literal dot and live claim together", () => {
  const rule = "status-dot";
  assert.deepEqual(lines(rule, "<span>● Live</span>\n<b>&#9679; ONLINE</b>\n<p>🟢 Connected</p>"), [1, 2, 3]);
  for (const markup of [
    "<span>● First step</span>", "<span>Live music</span>", "<span>● {status}</span>",
    "{connected && <span>● Live</span>}", '<section v-if="online"><span>● Online</span></section>',
    '<span v-if="connected">● Online</span>', '<span role="status">● Online</span>',
    '<span aria-live="polite">● Connected</span>', "<span>● Live since 2022</span>", "<button>● Live</button>",
  ]) assert.deepEqual(lines(rule, markup), [], markup);
});

test("clickable-div includes landmarks without flagging native controls", () => {
  for (const tag of ["aside", "main", "nav", "address"]) {
    const check = (attrs) => lines("clickable-div", "<" + tag + " " + attrs + ">Details</" + tag + ">");
    assert.deepEqual(check("onClick={open}"), [1], tag);
    assert.deepEqual(check('role="button" tabIndex={0} onKeyDown={key} onClick={open}'), [], tag);
    assert.deepEqual(check('title="onClick=example"'), [], tag);
  }
  assert.deepEqual(lines("clickable-div", '<nav><a href="/orders">Orders</a></nav>'), []);
  assert.deepEqual(lines("clickable-div", '<ASIDE ONCLICK="openCart()">Cart</ASIDE>', "a.html"), [1]);
});

test("zoom-disabled reads only static page root touch utilities", () => {
  const rule = "zoom-disabled";
  assert.deepEqual(lines(rule, '<body class="touch-none">', "a.html"), [1]);
  assert.deepEqual(lines(rule, '<html lang="en"\n className={"theme tw-touch-pan-y!"}>'), [2]);
  for (const markup of [
    '<div class="touch-none">', '<body class="touch-pan-x touch-pinch-zoom">', '<body class="touch-manipulation">',
    '<body class="touch-auto">', '<body class="md:touch-none">', '<body class="my-touch-none">',
    '<body className={locked ? "touch-none" : "touch-auto"}>', '<body title=\'class="touch-none"\'>',
    '<body data-class="touch-none">', '<body class="touch-none touch-auto">', '<Body className="touch-none">',
  ]) assert.deepEqual(lines(rule, markup), [], markup);
});

test("quoted markup examples are not live controls or claims", () => {
  const fixture = `const snippet = '<body class="touch-none"><span>● Live</span><strong>12,340 active users</strong></body>';`;
  for (const id of ["status-dot", "invented-stat", "zoom-disabled"]) {
    assert.deepEqual(lines(id, fixture), [], id);
    assert.deepEqual(lines(id, "<script>" + fixture + "</script>", "a.html"), [], id);
  }
});

test("review labels ignore code examples and literal JSX status roles", () => {
  assert.deepEqual(lines("invented-stat", "<pre><code><span>99.99% uptime</span></code></pre>", "a.html"), []);
  assert.deepEqual(lines("status-dot", "<pre><span>● Online</span></pre>", "a.html"), []);
  assert.deepEqual(lines("status-dot", '<span role={ "status" }>● Online</span>'), []);
  assert.deepEqual(lines("status-dot", '<span role={"status" + suffix}>● Online</span>'), [1]);
});

test("a quoted pre tag does not hide later JSX labels", () => {
  const view = 'const example = "<pre>";\nconst view = <><span>● Online</span><span>99.99% uptime</span></>';
  assert.deepEqual(lines("status-dot", view), [2]);
  assert.deepEqual(lines("invented-stat", view), [2]);
  assert.deepEqual(lines("status-dot", "const sample = <pre><span>● Online</span></pre>"), []);
});

test("quotes in JSX text leave subsequent code samples intact", () => {
  const view = 'const view = <><p>"</p><pre title="example"><span>● Online</span><span>99.99% uptime</span></pre><span>● Online</span></>';
  assert.deepEqual(lines("status-dot", view), [1]);
  assert.deepEqual(lines("invented-stat", view), []);
});
