"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");
const { scanSource, blankComments } = require("../skills/unslop-anything/scripts/detect.js");

const detectPath = path.join(__dirname, "..", "skills", "unslop-anything", "scripts", "detect.js");
const EXPORT_HELPERS =
  "\nmodule.exports.__h = { blankComments, stringLiterals, isRegexStart, skipRegex, tagEnd, walkTag, containsNestedTag, containingTagName, closeOf, callEnd, bindingRegion, gradientScope, insideLogCall, flutterColors, cssFunctionColors };\n";

function withHelperCopy(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-"));
  try {
    const copy = path.join(dir, "detect.js");
    fs.writeFileSync(copy, fs.readFileSync(detectPath, "utf8") + EXPORT_HELPERS);
    return fn(copy);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const h = withHelperCopy((copy) => require(copy).__h);

const rulesAt = (text, file, rule) => scanSource(text, file).filter((f) => f.rule === rule).map((f) => f.line);

function runLimited(body, n, limitMs) {
  return withHelperCopy((copy) => {
    const script = `const h = require(${JSON.stringify(copy)}).__h; const n = ${n}; const t = Date.now(); ${body}; console.log("done " + (Date.now() - t));`;
    const r = spawnSync(process.execPath, ["-e", script], { timeout: limitMs, encoding: "utf8" });
    return { timedOut: Boolean(r.error), status: r.status, stdout: r.stdout, stderr: r.stderr };
  });
}

test("an apostrophe in JSX text does not flip quote parity for the rest of the file", () => {
  const possessive = "export const A = () => (\n  <p>Users' data</p>\n);\nconst icon = 'sparkles';\n";
  assert.deepStrictEqual(rulesAt(possessive, "a.jsx", "sparkle-icon"), [4]);
  const feet = "<p>5' tall</p>\nconst b = \"sparkles\";\n";
  assert.deepStrictEqual(rulesAt(feet, "a.jsx", "sparkle-icon"), [2]);
  const dq = "<p>5\" tall</p>\nconst b = 'sparkles';\n";
  assert.deepStrictEqual(rulesAt(dq, "a.jsx", "sparkle-icon"), [2]);
});

test("stringLiterals ends ' and \" at a newline but keeps templates and multi-line strings open", () => {
  assert.deepStrictEqual(h.stringLiterals("a 'x\nb = 'y'", "js").map((l) => l.contents), ["x", "y"]);
  assert.deepStrictEqual(h.stringLiterals("a = `x\ny`", "js").map((l) => l.contents), ["x\ny"]);
  assert.deepStrictEqual(h.stringLiterals('let s = """\nsay "hi"\n"""', "kotlin").map((l) => l.contents), ['\nsay "hi"\n']);
  assert.deepStrictEqual(h.stringLiterals('let s = """\nsay "hi" \\(x)\n"""', "swift").map((l) => l.contents), ['\nsay "hi" \\(x)\n']);
  assert.deepStrictEqual(h.stringLiterals('let s = #"""\nsay "hi"\n"""#', "swift").map((l) => l.contents), ['\nsay "hi"\n']);
  assert.deepStrictEqual(h.stringLiterals('let s = #"a\nb"#', "swift").map((l) => l.contents), ["a\nb"]);
  assert.deepStrictEqual(h.stringLiterals("var s = '''\nit's\n''';", "dart").map((l) => l.contents), ["\nit's\n"]);
  assert.deepStrictEqual(h.stringLiterals('Text("a\\(b("c"))d")', "swift").map((l) => l.contents), ["c", "a\\(b(\"c\"))d"]);
});

test("\"\\( is a Swift interpolation only in Swift", () => {
  assert.deepStrictEqual(rulesAt("const a = \"\\(\";\nconst icon = 'sparkles';\n", "a.js", "sparkle-icon"), [2]);
  assert.deepStrictEqual(rulesAt("final a = r\"^\\(.*\";\nfinal icon = 'sparkles';\n", "a.dart", "sparkle-icon"), [2]);
  assert.deepStrictEqual(rulesAt('Text("a \\(name) b")\nImage(systemName: "sparkles")\n', "a.swift", "sparkle-icon"), [2]);
});

test("deeply nested interpolation does not overflow the stack", () => {
  const deep = '"\\('.repeat(30000);
  assert.doesNotThrow(() => h.stringLiterals(deep, "swift"));
  assert.doesNotThrow(() => h.stringLiterals(deep, "js"));
  const swift = "let x = " + deep + "\nlet y = \"sparkles\"\n";
  assert.doesNotThrow(() => scanSource(swift, "deep.swift"));
  const balanced = '"\\('.repeat(5) + "x" + ')"'.repeat(5);
  assert.strictEqual(h.stringLiterals(balanced, "swift").length, 5);
});

test("an apostrophe in JSX text inside an attribute expression does not open a quote", () => {
  const ok = 'export const A = ({ ok }) => (\n  <img src="a.png" title={ok ? <b>Don\'t</b> : null} alt="logo" />\n);\n';
  assert.deepStrictEqual(rulesAt(ok, "a.jsx", "img-no-alt"), []);
  const text = '<img src="a.png" title={ok ? <b>Don\'t</b> : null} alt="logo" />';
  assert.strictEqual(h.tagEnd(text, 4), text.length - 1);
  assert.strictEqual(h.containingTagName(text, text.indexOf("alt=")), "img");
  const missing = 'export const A = ({ ok }) => (\n  <img src="a.png" title={ok ? <b>Don\'t</b> : null} />\n);\n';
  assert.deepStrictEqual(rulesAt(missing, "a.jsx", "img-no-alt"), [2]);
});

test("a parenthesis inside a string does not end a bracket early", () => {
  assert.strictEqual(h.closeOf('f(":)", "x")', 1), 'f(":)", "x")'.length);
  assert.strictEqual(h.closeOf("f('(', 1) + 2", 1), "f('(', 1)".length);
  assert.strictEqual(h.closeOf("{ a: `}` }", 0), "{ a: `}` }".length);
  assert.strictEqual(h.closeOf("f(it's, 1)", 1), "f(it's, 1)".length);
  assert.strictEqual(h.callEnd('f(":)", "x")', 1), 'f(":)", "x")'.length);
  const emoticon = 'import \'package:flutter/material.dart\';\nWidget a() => Card(child: Column(children: [Text(":)"), Text(":)"), Card(child: Text("x"))]));\n';
  assert.deepStrictEqual(rulesAt(emoticon, "a.dart", "nested-cards"), [2]);
});

test("a parameter or inner declaration named like the gradient does not end or join its region", () => {
  const canvas = (middle) => `const g = ctx.createLinearGradient(0, 0, 0, 100);\n${middle}g.addColorStop(0, "#7c3aed");\ng.addColorStop(1, "#ec4899");\n`;
  assert.deepStrictEqual(rulesAt(canvas("const names = list.map(g => g.name);\n"), "a.js", "slop-gradient"), [1]);
  assert.deepStrictEqual(rulesAt(canvas("const names = list.map((g) => g.name);\n"), "a.js", "slop-gradient"), [1]);
  assert.deepStrictEqual(rulesAt(canvas("function h(g) { return g.name; }\n"), "a.js", "slop-gradient"), [1]);
  assert.deepStrictEqual(rulesAt(canvas("function helper() { const g = 1; g = 2; }\n"), "a.js", "slop-gradient"), [1]);
  assert.deepStrictEqual(rulesAt(canvas("const p = x => x == g;\n"), "a.js", "slop-gradient"), [1]);
  const neutral = (inner) => `const g = ctx.createLinearGradient(0, 0, 0, 100);\n${inner}g.addColorStop(0, "#ffffff");\n`;
  assert.deepStrictEqual(rulesAt(neutral('function helper() { const g = other(); g.addColorStop(0, "#7c3aed"); }\n'), "a.js", "slop-gradient"), []);
  assert.deepStrictEqual(rulesAt(neutral('function h(g) { g.addColorStop(0, "#7c3aed"); }\n'), "a.js", "slop-gradient"), []);
  assert.deepStrictEqual(rulesAt(neutral('list.forEach(g => g.addColorStop(0, "#7c3aed"));\n'), "a.js", "slop-gradient"), []);
  assert.deepStrictEqual(rulesAt(neutral('list.forEach((a, g) => { g.addColorStop(0, "#7c3aed"); });\n'), "a.js", "slop-gradient"), []);
  assert.deepStrictEqual(rulesAt('let g = ctx.createLinearGradient(0, 0, 0, 100);\ng = other;\ng.addColorStop(0, "#7c3aed");\n', "a.js", "slop-gradient"), []);
  assert.deepStrictEqual(rulesAt('const g = ctx.createLinearGradient(0, 0, 0, 100);\nif (x) { g = other; }\ng.addColorStop(0, "#7c3aed");\n', "a.js", "slop-gradient"), []);
  assert.deepStrictEqual(rulesAt('function a() { const g = ctx.createLinearGradient(0, 0, 0, 100);\n g.addColorStop(0, "#ffffff"); }\nfunction b(g) { g.addColorStop(0, "#7c3aed"); }\n', "a.js", "slop-gradient"), []);
});

test("bindingRegion returns the same text for ordinary code", () => {
  assert.strictEqual(h.bindingRegion(";\ng.addColorStop(0, 1);\n}\nmore", "g"), ";\ng.addColorStop(0, 1);\n");
  assert.strictEqual(h.bindingRegion(";\ng.a(1);\ng = x;\ng.b(2);", "g"), ";\ng.a(1);\n");
  assert.strictEqual(h.bindingRegion(";\ng.a(1);\nif (c) { const g = 1; }\ng.b(2);", "g").includes("g.b(2)"), true);
});

test("a slash after ++ or -- is a division and a leading /> is not a regex", () => {
  assert.deepStrictEqual(rulesAt('let n = i++ / 2; // <img src="x.png" />\n', "a.js", "img-no-alt"), []);
  assert.deepStrictEqual(rulesAt('let n = i-- / 2; // <img src="x.png" />\n', "a.js", "img-no-alt"), []);
  assert.deepStrictEqual(rulesAt('export const A = () => (\n  <Foo\n    a="1"\n  />  // <img src="x.png" />\n);\n', "a.jsx", "img-no-alt"), []);
  assert.strictEqual(h.isRegexStart("i++ / 2", 4), false);
  assert.strictEqual(h.isRegexStart("a = +/x/.test(s)", 5), true);
  assert.strictEqual(h.isRegexStart("x = a +\n/>", 8), false);
  assert.strictEqual(h.isRegexStart("x = /re/", 4), true);
  assert.strictEqual(h.isRegexStart("(i + 1) / 2", 8), false);
});

test("triple-quoted strings are text until their closer", () => {
  const kotlin = 'package demo\n\nval glob = """\nsrc/*\n"""\n\n@Composable\nfun Screen() {\n    Button(onClick = {}) { Text("Submit") }\n}\n/* end */\n';
  assert.deepStrictEqual(rulesAt(kotlin, "a.kt", "vague-button"), [9]);
  const swift = 'let glob = """\nsrc/*\n"""\nlet a = Text("x") // gone\n/* end */\n';
  assert.strictEqual(blankComments(swift, "swift"), 'let glob = """\nsrc/*\n"""\nlet a = Text("x")        \n         \n');
  const rawSwift = 'let glob = #"""\nsrc/* "quoted" """\n"""#\nlet a = 1 // gone\n/* end */\n';
  assert.strictEqual(blankComments(rawSwift, "swift"), 'let glob = #"""\nsrc/* "quoted" """\n"""#\nlet a = 1        \n         \n');
  const dart = "var s = '''\nsrc/* it's\n''';\nvar a = 1; // gone\n/* end */\n";
  assert.strictEqual(blankComments(dart, "dart"), "var s = '''\nsrc/* it's\n''';\nvar a = 1;        \n         \n");
  const kotlinTwo = 'val a = """x"""\nval b = "y" // gone\n';
  assert.strictEqual(blankComments(kotlinTwo, "kotlin"), 'val a = """x"""\nval b = "y"        \n');
  assert.strictEqual(blankComments('val a = ""\nval b = 1 // gone\n', "kotlin"), 'val a = ""\nval b = 1        \n');
});

test("web comments are blanked in one pass and strings keep their content", () => {
  const stray = "<!-- don`t -->\n<script>\n// hidden `x`\n</script>\n<p>a</p>\n<script>\n// hidden2\n</script>\n`";
  const once = blankComments(stray, "web");
  assert.ok(!once.includes("hidden"));
  assert.strictEqual(blankComments(once, "web"), once);
  assert.strictEqual(blankComments('a = "<!-- x -->"', "web"), 'a = "<!-- x -->"');
  assert.strictEqual(blankComments("<p>a</p> <!-- x --> <p>b</p>", "web"), `<p>a</p>${" ".repeat(12)}<p>b</p>`);
  assert.strictEqual(blankComments("<!-- a\n b -->x", "web"), "      \n      x");
  assert.strictEqual(blankComments("<!-- never closed\n<p>b</p>", "web"), "<!-- never closed\n<p>b</p>");
  assert.strictEqual(blankComments("<!-- a -->\n<!-- b -->", "xml"), "          \n          ");
  const url = '<a href=http://*.example.com>x</a>\n<img src="a.png">\n';
  assert.deepStrictEqual(rulesAt(url, "a.html", "img-no-alt"), [2]);
  const twice = blankComments("a://* c */\nb", "js");
  assert.strictEqual(blankComments(twice, "js"), twice);
  // Issue #1561: // inside a tag is an unquoted attribute value, not a comment.
  assert.strictEqual(blankComments("<link href=//cdn.example.com/a.ico><p>b</p>", "web"), "<link href=//cdn.example.com/a.ico><p>b</p>");
  // Quiet cases: comments in script/style blocks and {...} expressions still blank.
  assert.ok(!blankComments("<script>// gone\n/* gone */</script><style>/* gone */</style>", "web").includes("gone"));
  assert.ok(!blankComments("<p>{x // gone\n}</p><div title={x /* gone */}></div>", "web").includes("gone"));
});

test("a log call that opened on an earlier line still hides its message", () => {
  assert.deepStrictEqual(rulesAt("logger.error(\n  'Oops'\n);\n", "a.ts", "oops-error"), []);
  assert.deepStrictEqual(rulesAt("console.error(\n  'Something went wrong',\n  err,\n);\n", "a.ts", "oops-error"), []);
  assert.deepStrictEqual(rulesAt('Log.e("TAG",\n  "Oops")\n', "a.kt", "oops-error"), []);
  assert.deepStrictEqual(rulesAt('throw new Error(\n  `Oops: ${x}`\n);\n', "a.ts", "oops-error"), []);
  assert.deepStrictEqual(rulesAt("print(\n  foo(1),\n  \"Oops\"\n)\n", "a.swift", "oops-error"), []);
  assert.deepStrictEqual(rulesAt("console.error(err);\nconst a = 'Oops';\n", "a.ts", "oops-error"), [2]);
  assert.deepStrictEqual(rulesAt("console.error('a)b');\nconst a = 'Oops';\n", "a.ts", "oops-error"), [2]);
  assert.deepStrictEqual(rulesAt("console.error(\n  err\n);\nconst a = 'Oops';\n", "a.ts", "oops-error"), [4]);
  assert.deepStrictEqual(rulesAt("foo(\n  'Oops'\n);\n", "a.ts", "oops-error"), [2]);
  assert.deepStrictEqual(rulesAt("console.error(err); return <p>Oops!</p>;\n", "a.tsx", "oops-error"), [1]);
});

test("a log call is still read when the lines before it end a multi-line template literal", () => {
  // 20 lines back lands inside the template, so its closing backtick looks like an opening one
  const template = "const message = `Move ${a(\n" + "  b\n".repeat(19) + ")}. Continue?`;\n";
  assert.deepStrictEqual(rulesAt(template + 'throw new Error("Something went wrong fetching the colors.");\n', "a.ts", "oops-error"), []);
  assert.deepStrictEqual(rulesAt(template + "console.log('\u{1F680} Starting...');\n", "a.ts", "emoji-icon"), []);
  assert.deepStrictEqual(rulesAt(template + 'toast.error("Something went wrong");\n', "a.ts", "oops-error"), [22]);
  assert.deepStrictEqual(rulesAt(template + "const label = '\u{1F680} Launch';\n", "a.ts", "emoji-icon"), [22]);
  // a log call written inside a template is text, not a call
  assert.deepStrictEqual(rulesAt('const label = `\n  print("\u{1F680} Launch")\n`;\n', "a.ts", "emoji-icon"), [2]);
});

test("a log call is still read when 20 lines back lands inside a template's ${...}", () => {
  // the window then reads the nested templates' backticks the wrong way round
  const template = "console.info(\n  `${\n" + "    v +\n".repeat(22) + "    (ok ? `mean ${a} ms` : `ready`)\n  }`,\n);\n";
  assert.deepStrictEqual(rulesAt(template + "console.warn(`\u23F1\uFE0F ${label} failed: ${message}`);\n", "perf.mjs", "emoji-icon"), []);
  assert.deepStrictEqual(rulesAt(template + "throw new Error(`Something went wrong in ${label}`);\n", "perf.mjs", "oops-error"), []);
  assert.deepStrictEqual(rulesAt(template + "const label = `\u23F1\uFE0F ${name} failed`;\n", "perf.mjs", "emoji-icon"), [28]);
  assert.deepStrictEqual(rulesAt(template + "toast.error(`Something went wrong in ${label}`);\n", "perf.mjs", "oops-error"), [28]);
  // a template earlier on the line does not send a correct short window to a longer one that
  // starts inside another template and reads its text as a call
  const sample = "const example = `\n" + "\n".repeat(210) + "console.log(\n`;\n" + "\n".repeat(21);
  assert.deepStrictEqual(rulesAt(sample + 'const marker = `ready`; const label = "\u{1F680} Launch";\n', "a.ts", "emoji-icon"), [235]);
});

test("blankComments keeps spaced URL arguments but blanks comments after other names (issue #1665)", () => {
  for (const gap of ["  ", "\t\n", " ".repeat(5000)]) {
    const css = "a{background:URL(" + gap + "//cdn.example/a.png)}";
    assert.strictEqual(h.blankComments(css, "css"), css);
    assert.strictEqual(h.blankComments("<style>" + css + "</style>", "web"), "<style>" + css + "</style>");
  }
  assert.strictEqual(h.blankComments("myurl(  // x\n)", "css"), "myurl(      \n)");
});

test("hostile input stays fast", () => {
  const limit = 4000;
  const cases = {
    "blankComments web unclosed <!--": ['h.blankComments("<!--".repeat(n), "web")', 80000],
    "blankComments xml unclosed <!--": ['h.blankComments("<!--".repeat(n), "xml")', 80000],
    "blankComments CSS line comments": ['h.blankComments("a // c\\n".repeat(n), "css")', 200000],
    "blankComments style line comments": ['h.blankComments("<style>" + "a // c\\n".repeat(n) + "</style>", "web")', 200000],
    "containsNestedTag unclosed <a": ['h.containsNestedTag("<a ".repeat(n), 0, "x", ["y"])', 40000],
    "containsNestedTag comparisons": ['h.containsNestedTag("a < b && ".repeat(n), 0, "x", ["y"])', 20000],
    "containsNestedTag nested expressions": ['h.containsNestedTag("{<a b={".repeat(n) + "}>".repeat(n), 0, "x", ["y"], undefined, undefined, true)', 20000],
    "containingTagName unclosed <a": ['h.containingTagName("<a ".repeat(n), n * 3)', 40000],
    "flutterColors unclosed": ['h.flutterColors("Color.fromARGB(".repeat(n))', 20000],
    "bindingRegion nested declarations": ['h.bindingRegion("{ const g = 2; ".repeat(n), "g")', 20000],
    "cssFunctionColors whitespace run": ['h.cssFunctionColors("rgb(1" + " ".repeat(n) + "x")', 80000],
    "cssFunctionColors oklch whitespace run": ['h.cssFunctionColors("oklch(1" + " ".repeat(n) + "x")', 80000],
  };
  for (const [name, [body, n]] of Object.entries(cases)) {
    const r = runLimited(body, n, limit);
    assert.ok(!r.timedOut && r.status === 0, `${name}: ${r.timedOut ? "timed out" : r.stderr}`);
  }
});

test("bounded look-aheads give the same answers on ordinary input", () => {
  assert.deepStrictEqual(h.flutterColors("Color.fromARGB(255, 124, 58, 237) Color.fromRGBO(1, 2, 3, 0.5)"), ["7C3AED", "010203"]);
  assert.deepStrictEqual(h.flutterColors("Color.fromRGBO(1, 2, 3, math.max(0.1, f(2)))"), ["010203"]);
  assert.deepStrictEqual(h.cssFunctionColors("rgb(124, 58, 237) rgb(124 58 237 / 50%) rgb(124_58_237) hsl(262 83% 58%) rgba(1,2,3,.5)"), ["7C3AED", "7C3AED", "7C3AED", "7C3BED", "010203"]);
  assert.strictEqual(h.containsNestedTag('<View><Text a="1">x</Text></View>', 6, "View", ["Text"]), true);
  assert.strictEqual(h.containingTagName('<img src="a" alt="b" />', 12), "img");
  assert.strictEqual(h.blankComments("<!-- a --><p>b</p><!-- c -->", "web"), `${" ".repeat(10)}<p>b</p>${" ".repeat(10)}`);
});

test("a Flutter color call cut off by the look-ahead window is not read as complete", () => {
  const head = "Color.fromARGB(255, 124, 58,";
  const cut = head + " ".repeat(14 + 498 - head.length) + "237)";
  assert.strictEqual(cut.indexOf("237"), 14 + 498);
  assert.deepStrictEqual(h.flutterColors(cut), []);
  assert.deepStrictEqual(h.flutterColors(head + " ".repeat(200) + "237)"), ["7C3AED"]);
});

test("a parameter shadows its name across a multi-line arrow expression", () => {
  const rest = ';\nrows.forEach(g => ready\n  ? g.addColorStop(0, "#7c3aed")\n  : null);\ng.addColorStop(1, "#1f2937");\n';
  const region = h.bindingRegion(rest, "g");
  assert.ok(!region.includes("#7c3aed"));
  assert.ok(region.includes("#1f2937"));
  assert.strictEqual(region.length, rest.length);
  const chained = ';\nrows.forEach(g => items\n  .filter(Boolean)\n  .map(() => g.addColorStop(0, "#7c3aed")));\ng.addColorStop(1, "#1f2937");\n';
  assert.ok(!h.bindingRegion(chained, "g").includes("#7c3aed"));
  const trailing = ';\nrows.forEach(g => ready &&\n  g.addColorStop(0, "#7c3aed"));\ng.addColorStop(1, "#1f2937");\n';
  assert.ok(!h.bindingRegion(trailing, "g").includes("#7c3aed"));
  const statement = ';\nrows.forEach(g => use(g));\ng.addColorStop(1, "#1f2937");\n';
  assert.ok(h.bindingRegion(statement, "g").includes("#1f2937"));
});

test("a backtick in page text is not a template literal, so the next HTML comment is still blanked", () => {
  const image = '<img src="a.png">';
  const page = (text) => `${text}\n<!-- ${image} -->\n<img src="b.png">\n`;
  const imgLines = (html, file = "a.html") => rulesAt(html, file, "img-no-alt");
  assert.deepStrictEqual(imgLines(page("<p>Press the ` key</p>")), [3]);
  assert.deepStrictEqual(imgLines(page("<p>Press the ` key</p>"), "a.vue"), [3]);
  assert.deepStrictEqual(imgLines(page("<p>Press the ` key</p>"), "a.svelte"), [3]);
  const blanked = blankComments(page("<p>a ` b</p>"), "web");
  assert.ok(!blanked.includes("a.png"));
  assert.strictEqual(blankComments(blanked, "web"), blanked);
  const kept = [
    "<script>\nconst t = `\n<!-- x -->\n`;\n</script>\n",
    "<script>const t = `x`;</script>\n<!-- y -->\n<script>\nconst t = `\n<!-- x -->\n`;\n</script>\n",
    '<div title={`\n<!-- x -->\n`}></div>\n',
    "<p>{`\n<!-- x -->\n`}</p>\n",
    "---\nconst t = `\n<!-- x -->\n`;\n---\n<p>a</p>\n",
  ];
  for (const html of kept) assert.ok(blankComments(html, "web").includes("<!-- x -->"), html);
});

test("of is a regex keyword only after a binding", () => {
  assert.strictEqual(h.isRegexStart("f(of / n)", 6), false);
  assert.strictEqual(h.isRegexStart("f(a, of / n)", 9), false);
  assert.strictEqual(h.isRegexStart("x = of / n", 7), false);
  assert.strictEqual(h.isRegexStart("x.of / n", 5), false);
  assert.strictEqual(h.isRegexStart("for (const x of /a/g) {}", 15), true);
  assert.strictEqual(h.isRegexStart("for (const x of\n  /a/g) {}", 18), true);
});

test("a call boundary skips regex literals and stays on its line when unmatched", () => {
  const text = 'cn(/\\(/.test(v), "a")\nconst b = 1;';
  assert.strictEqual(h.callEnd(text, 2), text.indexOf("\n"));
  assert.strictEqual(h.callEnd('cn(a / (b), "a")\nz', 2), 'cn(a / (b), "a")'.length);
  assert.strictEqual(h.callEnd('cn("a", (v\nz', 2), 'cn("a", (v'.length);
  assert.strictEqual(h.closeOf("(/x/", 0), 4);
});

test("Dart raw strings hide their quotes from the literal and comment scanners", () => {
  const contents = (src) => h.stringLiterals(src, "dart").map((l) => l.contents);
  assert.deepStrictEqual(contents("var a = r'hello'; var b = 'x';"), ["hello", "x"]);
  assert.deepStrictEqual(contents('var a = r"hi\\"; var b = "x";'), ["hi\\", "x"]);
  assert.deepStrictEqual(contents("var a = r'''a\\'''; var b = 'x';"), ["a\\", "x"]);
  assert.strictEqual(blankComments("var a = r'hello'; // gone\n", "dart"), "var a = r'hello';        \n");
  assert.strictEqual(blankComments("var a = r'a\\'; // gone\n", "dart"), "var a = r'a\\';        \n");
});

test("Swift, Kotlin and Dart block comments nest, other stacks end at the first */", () => {
  const nested = (call) => `/* outer /* inner */ ${call} */\n`;
  assert.deepStrictEqual(rulesAt(nested('Text("Oops!")') + 'Text("Hi")\n', "a.swift", "oops-error"), []);
  assert.deepStrictEqual(rulesAt(nested('Text(text = "Oops!")') + 'Text(text = "Hi")\n', "a.kt", "oops-error"), []);
  assert.deepStrictEqual(rulesAt(nested('Text("Oops!")') + 'Text("Hi")\n', "a.dart", "oops-error"), []);
  // The code after the closing */ is live and still reports.
  assert.deepStrictEqual(rulesAt(nested('Text("Oops!")') + 'Text("Oops!")\n', "a.swift", "oops-error"), [2]);
  assert.deepStrictEqual(rulesAt('/* a */ Text("Oops!")\n', "a.swift", "oops-error"), [1]);
  // JSX does not nest: the first */ closes the comment.
  assert.deepStrictEqual(rulesAt(nested('<p>Oops!</p>') + 'const a = <p>Oops!</p>;\n', "a.tsx", "oops-error"), [1, 2]);
});
