"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");
const { scanSource } = require("../skills/unslop-anything/scripts/detect.js");

const detectPath = path.join(__dirname, "..", "skills", "unslop-anything", "scripts", "detect.js");
const linesFor = (rule, src, file) => scanSource(src, file).filter((f) => f.rule === rule).map((f) => f.line);

test("slop-gradient skips brand asset files, not files whose name merely contains icon, logo or brand", () => {
  const src = 'const a = <LinearGradient colors={["#7c3aed", "#ec4899"]} />;\n';
  for (const file of ["LogoutScreen.tsx", "IconButton.tsx", "BrandedHero.tsx", "src/LoginScreen.tsx", "src/Iconography.tsx", "src/IconSet.tsx", "src/icon-picker/Hero.tsx", "src/brand/Hero.tsx", "src/iconsets/Hero.tsx", "src/icon/Hero.tsx", "src/logo/Hero.tsx"]) {
    assert.deepStrictEqual(linesFor("slop-gradient", src, file), [1], file);
  }
  for (const file of ["AppIcon.tsx", "src/BrandLogo.tsx", "Logo.tsx", "icon.tsx", "src/brand.js", "app-icon.js", "brand_logo.jsx", "ios/Icons.tsx", "Logos.tsx", "src/icons/Zitadel/components/Color.tsx", "assets/logos/Acme.tsx", "src/Icons/Github.tsx"]) {
    assert.deepStrictEqual(linesFor("slop-gradient", src, file), [], file);
  }
});

test("slop-gradient requires a direction after bg-gradient- (boundary)", () => {
  const lines = (src) => linesFor("slop-gradient", src, "A.tsx");
  // bg-gradient-x is not a gradient utility; bg-gradient-to-r is.
  assert.deepStrictEqual(lines('<div className="bg-gradient-x from-violet-500 to-indigo-500">a</div>\n'), []);
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-violet-500 to-indigo-500">a</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div className="bg-linear-to-r from-violet-500 to-indigo-500">a</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div className="bg-radial from-violet-500">a</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div className="bg-conic from-violet-500">a</div>\n'), [1]);
  // The direction must be one of the eight: bg-gradient-to-r% and bg-gradient-to-r_ are not.
  // bg-linear- keeps its v4 forms: an angle and a /color-space are valid (review).
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r% from-violet-500 to-indigo-500">a</div>\n'), []);
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r_ from-violet-500 to-indigo-500">a</div>\n'), []);
  assert.deepStrictEqual(lines('<div className="bg-linear-45 from-violet-500 to-indigo-500">a</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div className="bg-linear-to-r/oklch from-violet-500 to-indigo-500">a</div>\n'), [1]);
});

test("token boundaries for hover-scale, slop-gradient, glow-shadow and tracked-caps", () => {
  // One regression test per rule: the suffixed class is not the utility, the plain one still is.
  const lines = (rule, src) => linesFor(rule, src, "A.tsx");
  assert.deepStrictEqual(lines("hover-scale", '<div className="hover:scale-105-x">a</div>\n'), []);
  assert.deepStrictEqual(lines("hover-scale", '<div className="hover:scale-105">a</div>\n'), [1]);
  assert.deepStrictEqual(lines("hover-scale", '<div className="hover:-translate-y-1-x">a</div>\n'), []);
  assert.deepStrictEqual(lines("hover-scale", '<div className="hover:-translate-y-1">a</div>\n'), [1]);
  assert.deepStrictEqual(lines("slop-gradient", '<div className="bg-gradient-to-r from-violet-500-x to-indigo-500-x">a</div>\n'), []);
  assert.deepStrictEqual(lines("slop-gradient", '<div className="bg-gradient-to-r from-violet-500 to-indigo-500">a</div>\n'), [1]);
  assert.deepStrictEqual(lines("glow-shadow", '<div className="shadow-[0_0_40px_-8px_rgba(139,92,246,0.8)]x">a</div>\n'), []);
  assert.deepStrictEqual(lines("glow-shadow", '<div className="shadow-[0_0_40px_-8px_rgba(139,92,246,0.8)]">a</div>\n'), [1]);
  assert.deepStrictEqual(lines("tracked-caps-label", '<span className="uppercase-x tracking-widest">New</span>\n'), []);
  assert.deepStrictEqual(lines("tracked-caps-label", '<span className="uppercase tracking-widest">New</span>\n'), [1]);
});

test("slop-gradient does not read a percent sign after a named stop", () => {
  const lines = (src) => linesFor("slop-gradient", src, "A.tsx");
  // from-violet-500% is not the named stop; the class ends after the number.
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-violet-500% to-indigo-500%">a</div>\n'), []);
  assert.deepStrictEqual(lines('<div className="bg-gradient-to-r from-violet-500 to-indigo-500">a</div>\n'), [1]);
});

test("slop-gradient ignores a custom property named for a background (issue #1889)", () => {
  // A custom property whose name ends in background is not a declaration.
  assert.deepStrictEqual(linesFor("slop-gradient", ":root { --hero-background-image: linear-gradient(90deg,#8b5cf6,#6366f1); }", "a.css"), []);
  assert.deepStrictEqual(linesFor("slop-gradient", ":root { --hero-background: linear-gradient(90deg,#8b5cf6,#6366f1); }", "a.css"), []);
  // A long value or comment between the name and the gradient does not hide the property (review).
  assert.deepStrictEqual(linesFor("slop-gradient", ":root { --hero-background-image: " + " ".repeat(300) + "linear-gradient(90deg,#8b5cf6,#6366f1); }", "a.css"), []);
  // A real declaration and a template string still report.
  assert.deepStrictEqual(linesFor("slop-gradient", ".hero { background-image: linear-gradient(90deg,#8b5cf6,#6366f1); }", "a.css"), [1]);
  assert.deepStrictEqual(linesFor("slop-gradient", 'const g = "linear-gradient(90deg,#8b5cf6,#6366f1)";', "a.tsx"), [1]);
});

test("slop-gradient follows a custom property to the gradient or the stop it holds", () => {
  const lines = (src, file = "a.css") => linesFor("slop-gradient", src, file);
  const root = ":root { --primary: 262 83% 58%; --accent: #ec4899; --gradient-primary: linear-gradient(135deg, hsl(var(--primary)), var(--accent)); }\n";
  assert.deepStrictEqual(lines(root + ".btn { background: var(--gradient-primary); }\n"), [2]);
  assert.deepStrictEqual(lines(root + ".hero {\n  background-image: var(--gradient-primary), url(noise.png);\n}\n"), [3]);
  assert.deepStrictEqual(lines(root + ".hero { background: linear-gradient(90deg, hsl(var(--primary)), white); }\n"), [2]);
  assert.deepStrictEqual(lines("<style>\n:root { --hero: linear-gradient(90deg, #8b5cf6, #ec4899); }\n</style>\n<div style=\"background: var(--hero)\"></div>\n", "a.html"), [4]);
  assert.deepStrictEqual(lines(":root { --brand-fade: var(--hero); --hero: linear-gradient(90deg, #8b5cf6, #ec4899); }\n.a { border-image: var(--brand-fade) 1; }\n"), [2]);
  assert.deepStrictEqual(lines(root), []);
  assert.deepStrictEqual(lines(":root { --primary: 215 85% 45%; --gradient-primary: linear-gradient(135deg, hsl(var(--primary)), #0ea5e9); }\n.btn { background: var(--gradient-primary); }\n"), []);
  assert.deepStrictEqual(lines(":root { --primary: #7c3aed; }\n.btn { background: var(--primary); }\n"), []);
  assert.deepStrictEqual(lines(root + ".btn { background: var(--gradient-hero); color: var(--gradient-primary); }\n"), []);
});

test("status-dot in CSS reports the width line and honours an ignore comment", () => {
  const css = ".dot {\n  color: red;\n  width: 8px;\n  height: 8px;\n  border-radius: 50%;\n}\n";
  assert.deepStrictEqual(linesFor("status-dot", css, "a.css"), [3]);
  const scanned = scanSource(css, "a.css").find((f) => f.rule === "status-dot");
  assert.strictEqual(scanned.snippet, "width: 8px;");
  const ignored = ".dot {\n  color: red;\n  /* unslop-anything-ignore status-dot */\n  width: 8px;\n  height: 8px;\n  border-radius: 50%;\n}\n";
  assert.deepStrictEqual(linesFor("status-dot", ignored, "a.css"), []);
  assert.deepStrictEqual(linesFor("status-dot", ".a { top: 0 }\n.d {\n  width: 8px; height: 8px; border-radius: 50%;\n}\n", "a.css"), [3]);
  assert.deepStrictEqual(linesFor("status-dot", '<i style="color: red;\n width: 8px; height: 8px; border-radius: 50%"></i>', "a.html"), [2]);
  assert.deepStrictEqual(linesFor("status-dot", ".dot {\n  width: 8px;\n  aspect-ratio: 1;\n  border-radius: 50%;\n}\n", "a.css"), [2]);
  assert.deepStrictEqual(linesFor("status-dot", ".dot {\n  width: 8px;\n  aspect-ratio: 1 / 1;\n  border-radius: 50%;\n}\n", "a.css"), [2]);
  assert.deepStrictEqual(linesFor("status-dot", ".pill {\n  width: 8px;\n  aspect-ratio: 2 / 1;\n  border-radius: 50%;\n}\n", "a.css"), []);
  assert.deepStrictEqual(linesFor("status-dot", ".dot {\n  inline-size: 8px;\n  block-size: 8px;\n  border-radius: 50%;\n}\n", "a.css"), [2]);
  assert.deepStrictEqual(linesFor("status-dot", ".dot {\n  inline-size: 8px;\n  aspect-ratio: 1;\n  border-radius: 50%;\n}\n", "a.css"), [2]);
});

test("status-dot keeps widths in their own CSS block or inline style", () => {
  const html = [
    "<style>.line { width: 8px; height: 2px; border-radius: 50% }",
    ".dot { width: 4px; width: 8px; height: 8px; border-radius: 50% }</style>",
    '<i style="width: 8px; height: 2px; border-radius: 50%"></i>',
    '<i style="width: 4px; width: 8px; height: 8px; border-radius: 50%"></i>',
  ].join("\n");
  assert.deepStrictEqual(linesFor("status-dot", html, "a.html"), [2, 4]);
});

test("welcome-back sees interpolated names in Swift, Kotlin, Dart and Android strings", () => {
  const cases = [
    ['Text("Welcome back, \\(user.name)")', "a.swift"],
    ['Text("Welcome back, \\(user.name ?? "friend")!")', "a.swift"],
    ['Text("Welcome back, $name")', "a.kt"],
    ['Text("Welcome back, ${user.name}")', "a.kt"],
    ["Text('Welcome back, $name')", "a.dart"],
    ["Text('Welcome back, ${user.name}!')", "a.dart"],
    ['<resources><string name="a">Welcome back, %1$s</string></resources>', "strings.xml"],
    ['<resources><string name="a">Welcome back, %s!</string></resources>', "strings.xml"],
    ["<h1>Welcome back, {{ name }}</h1>", "a.vue"],
  ];
  for (const [src, file] of cases) assert.deepStrictEqual(linesFor("welcome-back", src, file), [1], src);
  const prose = [
    ['Text("Welcome back to the team page")', "a.swift"],
    ['Text("Welcome back, \\(user.name) to the team")', "a.swift"],
    ['Text("Welcome back, $name to the team")', "a.kt"],
    ['<resources><string name="a">Welcome back, %1$s to the team</string></resources>', "strings.xml"],
  ];
  for (const [src, file] of prose) assert.deepStrictEqual(linesFor("welcome-back", src, file), [], src);
});

test("unvirtualized-list matches nested ScrollViews by depth and skips nested horizontal ones", () => {
  const rule = (src) => linesFor("unvirtualized-list", src, "a.tsx");
  assert.deepStrictEqual(rule("<ScrollView>\n<ScrollView horizontal>{chips.map(c => <Chip/>)}</ScrollView>\n<Text>hi</Text>\n</ScrollView>"), []);
  assert.deepStrictEqual(rule("<ScrollView>\n<ScrollView horizontal><Chip/></ScrollView>\n{items.map(c => <Row/>)}\n</ScrollView>"), [1]);
  assert.deepStrictEqual(rule("<ScrollView>\n<ScrollView horizontal={true}>{a.map(c => <Chip/>)}</ScrollView>\n{b.map(c => <Row/>)}\n</ScrollView>"), [1]);
  assert.deepStrictEqual(rule("<ScrollView>\n<ScrollView horizontal><View><ScrollView>{a.map(c => <Chip/>)}</ScrollView></View></ScrollView>\n</ScrollView>"), [2]);
  assert.deepStrictEqual(rule("<ScrollView>\n<ScrollView horizontal />\n{items.map(c => <Row/>)}\n</ScrollView>"), [1]);
  assert.deepStrictEqual(rule("<ScrollView>\n<Animated.ScrollView horizontal>{a.map(c => <Chip/>)}</Animated.ScrollView>\n</ScrollView>"), []);
  assert.deepStrictEqual(rule("<ScrollView>{items.map(i => <Row/>)}</ScrollView>"), [1]);
  assert.deepStrictEqual(rule("<ScrollView horizontal>{items.map(i => <Row/>)}</ScrollView>"), []);
  assert.deepStrictEqual(rule("<ScrollView horizontal={false}>{items.map(i => <Row/>)}</ScrollView>"), [1]);
  assert.deepStrictEqual(rule("<ScrollView>{items.map(i => <Row/>)}"), []);
  assert.deepStrictEqual(rule("<ScrollView><ScrollView>{a.map(c => <Row/>)}</ScrollView></ScrollView>"), [1]);
});

test("glass-everywhere reads the tw- class prefix", () => {
  const lines = (src) => scanSource(src, "panels.component.html", { kind: "web" }).filter((f) => f.rule === "glass-everywhere").map((f) => f.line);
  const three = (cls) => [1, 2, 3].map((n) => `<div class="${cls}">${n}</div>`).join("\n") + "\n";
  assert.deepStrictEqual(lines(three("tw-backdrop-blur-xl tw-bg-white/10")), [1]);
  // backdrop-blur-none removes the blur, prefixed or not
  assert.deepStrictEqual(lines(three("tw-backdrop-blur-none")), []);
  assert.deepStrictEqual(lines(three("x-tw-backdrop-blur-xl")), []);
});

test("glass-everywhere counts a prefixed and standard pair once inside an inline style and ignores support queries", () => {
  const rule = (src, file = "a.tsx") => linesFor("glass-everywhere", src, file);
  const pair = '<div style="-webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px)"></div>\n';
  assert.deepStrictEqual(rule(pair.repeat(3), "a.html"), [1]);
  assert.deepStrictEqual(rule(pair.repeat(2), "a.html"), []);
  assert.deepStrictEqual(rule('<header className="sticky backdrop-blur supports-[backdrop-filter]:bg-background/60"/>\n<div className="backdrop-blur-sm"/>'), []);
  assert.deepStrictEqual(rule('<header className="sticky backdrop-blur supports-[backdrop-filter]:bg-background/60"/>\n<div className="backdrop-blur-sm"/>\n<div className="backdrop-blur-md"/>'), [1]);
  assert.deepStrictEqual(rule('<div className="backdrop-blur-sm"/>\n<div className="backdrop-blur-md"/>\n<div className="backdrop-blur-0"/>'), []);
  const css = ".a { background: white }\n@supports (backdrop-filter: blur(1px)) {\n.a { backdrop-filter: blur(8px) }\n}\n.b { backdrop-filter: blur(8px) }\n";
  assert.deepStrictEqual(rule(css, "a.css"), []);
  assert.deepStrictEqual(rule(css + ".c { backdrop-filter: blur(8px) }\n", "a.css"), [3]);
  const rules = "a{-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}b{backdrop-filter:blur(4px)}c{backdrop-filter:blur(4px)}";
  assert.deepStrictEqual(rule(rules, "a.css"), [1]);
});

test("glow-shadow reads the tw- class prefix", () => {
  const lines = (src) => scanSource(src, "card.component.html", { kind: "web" }).filter((f) => f.rule === "glow-shadow").map((f) => f.line);
  assert.deepStrictEqual(lines('<div class="tw-shadow-lg tw-shadow-purple-500/50"></div>\n'), [1]);
  assert.deepStrictEqual(lines('<div class="tw-shadow-[0_0_20px_#8b5cf6]"></div>\n'), [1]);
  assert.deepStrictEqual(lines('<div class="tw-shadow-gray-500/50"></div>\n'), []);
  assert.deepStrictEqual(lines('<div class="x-tw-shadow-purple-500"></div>\n'), []);
});

test("glow-shadow does not read a percent sign after an arbitrary shadow", () => {
  const lines = (src) => linesFor("glow-shadow", src, "A.tsx");
  // shadow-[…]% is not the arbitrary shadow; the value ends at the bracket.
  assert.deepStrictEqual(lines('<div className="shadow-[0_0_40px_-8px_rgba(139,92,246,0.8)]%">a</div>\n'), []);
  assert.deepStrictEqual(lines('<div className="shadow-[0_0_40px_-8px_rgba(139,92,246,0.8)]">a</div>\n'), [1]);
});

test("glow-shadow reads every layer and every color notation", () => {
  const rule = (src, file) => linesFor("glow-shadow", src, file);
  assert.deepStrictEqual(rule(".a {\n  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1),\n    0 0 20px rgba(124, 58, 237, 0.4);\n}", "a.css"), [2]);
  assert.deepStrictEqual(rule(".a {\n  box-shadow:\n    0 1px 2px #000,\n    0 0 20px #7c3aed;\n}", "a.css"), [2]);
  assert.deepStrictEqual(rule(".a {\n  box-shadow: 0 1px 2px #000,\n    0 2px 4px #111;\n}", "a.css"), []);
  assert.deepStrictEqual(rule(".a{box-shadow:0 0 20px hsl(262 83% 58%)}", "a.css"), [1]);
  assert.deepStrictEqual(rule(".a{box-shadow:0 0 20px hsl(262, 83%, 58%)}", "a.css"), [1]);
  assert.deepStrictEqual(rule(".a{box-shadow:0 0 20px hsla(262, 83%, 58%, .4)}", "a.css"), [1]);
  assert.deepStrictEqual(rule(".a{box-shadow:0 0 20px oklch(0.6 0.25 300)}", "a.css"), [1]);
  assert.deepStrictEqual(rule(".a{box-shadow:0 0 20px rgb(50% 0% 100%)}", "a.css"), [1]);
  assert.deepStrictEqual(rule(".a{box-shadow:0 0 20px rgb(50% 50% 50%)}", "a.css"), []);
  assert.deepStrictEqual(rule(".a{box-shadow:0 0 20px hsl(0 0% 50%)}", "a.css"), []);
  assert.deepStrictEqual(rule(".a{box-shadow:0 0 20px oklch(0.6 0.01 300)}", "a.css"), []);
  assert.deepStrictEqual(rule("view.layer.shadowColor = UIColor.systemPurple.cgColor", "a.swift"), [1]);
  assert.deepStrictEqual(rule("view.layer.shadowColor = UIColor.systemBlue.cgColor", "a.swift"), [1]);
  assert.deepStrictEqual(rule("view.layer.shadowColor = UIColor.systemGray.cgColor", "a.swift"), []);
  assert.deepStrictEqual(rule("Text(\"a\").shadow(color: Color(red: 0.5, green: 0.2, blue: 0.9), radius: 8)", "a.swift"), [1]);
  assert.deepStrictEqual(rule("Text(\"a\").shadow(color: Color(red: 0.1, green: 0.1, blue: 0.1), radius: 8)", "a.swift"), []);
  assert.deepStrictEqual(rule("layer.shadowColor = UIColor(red: 0.5, green: 0.2, blue: 0.9, alpha: 1).cgColor", "a.swift"), [1]);
  assert.deepStrictEqual(rule("Text(\"a\").shadow(color: .black.opacity(0.2), radius: 20)", "a.swift"), []);
  assert.deepStrictEqual(rule("const s = { shadowColor: 'rgba(124, 58, 237, 0.4)', shadowRadius: 20 };", "a.tsx"), [1]);
  assert.deepStrictEqual(rule("BoxShadow(color: Color.fromRGBO(124, 58, 237, 1), blurRadius: 20)", "a.dart"), [1]);
});

test("keyboard-cover classifies app/ by the project, not by the working directory", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-rules-"));
  try {
    const project = path.join(root, "app", "proj");
    fs.mkdirSync(path.join(project, "src"), { recursive: true });
    fs.writeFileSync(path.join(project, "package.json"), JSON.stringify({ dependencies: { "react-native": "*" } }));
    const input = 'import { TextInput } from "react-native";\nexport const Field = () => <TextInput placeholder="Email" />;\n';
    fs.writeFileSync(path.join(project, "src", "Field.tsx"), input);
    fs.mkdirSync(path.join(project, "app"), { recursive: true });
    fs.writeFileSync(path.join(project, "app", "login.tsx"), input);
    const run = (cwd, target) => {
      const r = spawnSync(process.execPath, [detectPath, "--json", "--platform", "mobile", target], { cwd, encoding: "utf8" });
      return JSON.parse(r.stdout).findings.filter((f) => f.rule === "keyboard-cover").map((f) => f.file.split(path.sep).join("/")).sort();
    };
    assert.deepStrictEqual(run(project, "src"), []);
    assert.deepStrictEqual(run(path.join(root, "app"), "proj/src"), []);
    assert.deepStrictEqual(run(root, "app/proj/src"), []);
    assert.deepStrictEqual(run(project, "app"), ["app/login.tsx"]);
    assert.deepStrictEqual(run(path.join(root, "app"), "proj/app"), ["proj/app/login.tsx"]);
    assert.deepStrictEqual(run(root, "app/proj/app"), ["app/proj/app/login.tsx"]);
    assert.deepStrictEqual(linesFor("keyboard-cover", input, "src/Field.tsx"), []);
    assert.deepStrictEqual(linesFor("keyboard-cover", input, "app/login.tsx"), [2]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

const runRule = (ruleId, stack, source, ms, file = "a.x") => {
  const script = [
    `const D = require(${JSON.stringify(detectPath)});`,
    `const rule = D.rules.find((r) => r.id === ${JSON.stringify(ruleId)});`,
    `const text = require("fs").readFileSync(process.argv[1], "utf8");`,
    `const code = D.blankComments(text, ${JSON.stringify(stack)});`,
    `process.stdout.write(String(rule.find({ code, stack: ${JSON.stringify(stack)}, file: ${JSON.stringify(file)} }).length));`,
  ].join("\n");
  // Large synchronous stdin writes can stall before the rule runs on macOS.
  // Keep the same input and process deadline, with no pipe to drain.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-rule-"));
  try {
    const input = path.join(dir, "source.txt");
    fs.writeFileSync(input, source);
    return spawnSync(process.execPath, ["-e", script, input], { timeout: ms, encoding: "utf8", maxBuffer: 1 << 26 });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
const repeat = (s, chars) => s.repeat(Math.ceil(chars / s.length));
const hostile = [
  ["rtl-physical", "js", repeat("style={{ ", 300000)],
  ["rtl-physical", "js", repeat("style={{ a: { ", 300000)],
  ["hover-scale", "css", repeat("&:hover { transform: translate(", 16000)],
  ["hover-scale", "css", repeat(":hover { a:b; ", 200000)],
  ["clickable-div", "js", repeat("<a ", 60000)],
  ["clickable-div", "js", repeat('<div aria-hidden onClick={x}>', 300000)],
  ["clickable-div", "js", "<div aria-hidden" + repeat(" ", 300000) + "onClick={x} />"],
  ["img-no-alt", "js", repeat('<img src="a" ', 150000)],
  ["sparkle-icon", "js", repeat('<ion-icon name="sparkles" ', 30000)],
  ["back-gesture", "js", repeat("<IonNav swipeGesture={false} ", 300000)],
  ["back-gesture", "web", repeat('<ion-nav swipe-gesture="false"></ion-nav> ', 300000)],
  ["back-gesture", "kotlin", repeat("override fun onKeyDown(", 900000)],
  ["back-gesture", "kotlin", repeat("override fun onKeyDown()", 900000)],
  ["back-gesture", "kotlin", repeat("override fun onKeyDown(): Boolean {", 900000)],
  ["back-gesture", "kotlin", repeat("override fun onKeyDown(): Boolean = ", 900000)],
  ["safe-area-off", "swift", repeat(".ignoresSafeArea()", 100000)],
  ["glass-everywhere", "swift", repeat('"a"', 600000) + repeat("Material.thin ", 140000)],
  ["reduced-motion", "js", repeat("'a\\", 150000)],
  ["decorative-pulse", "css", repeat("@apply ", 300000), "app.css"],
  ["decorative-pulse", "css", ".badge { animation: rise 1s; ".repeat(5000) + "}".repeat(5000), "app.scss"],
  ["reduced-motion", "css", repeat("@apply ", 300000), "app.css"],
  ["focus-removed", "css", repeat("@apply ", 300000), "app.css"],
  ["heavy-weight", "css", repeat("@apply ", 300000), "app.css"],
  ["reduced-motion", "js", repeat("cn(\n", 200000) + '"animate-bounce"'],
  ["reduced-motion", "js", "cn(" + repeat('"animate-bounce", ', 900000) + '"motion-reduce:animate-none")'],
  ["reduced-motion", "js", repeat('cn("motion-safe:animate-bounce");\n', 3400000)],
  ["reduced-motion", "web", repeat("<a ", 300000), "a.svelte"],
  ["reduced-motion", "web", repeat('<a "', 300000), "a.svelte"],
  ["reduced-motion", "web", repeat("<a transition:flyx>", 300000), "a.svelte"],
  ["transition-all", "css", repeat("transition: ", 400000)],
  ["default-lucide", "js", repeat("<svg ", 100000)],
  ["default-lucide", "js", repeat('<svg "', 200000)],
  ["default-lucide", "js", repeat('<path d="M0 0" />\n', 2000000)],
  ["status-dot", "css", "a {" + repeat("width: 8px; ", 300000) + "}"],
  ["status-dot", "css", repeat("a { width: 8px; ", 300000)],
  ["status-dot", "dart", repeat("Container(BoxShape.circle ", 300000)],
  ["status-dot", "dart", repeat("A(", 200000) + repeat("BoxShape.circle ", 300000)],
  ["vague-button", "swift", repeat("Button(", 200000)],
  ["vague-button", "js", repeat("<button>Submit</button>", 200000)],
  ["vague-button", "js", repeat("<a>Learn more</a>", 400000)],
  ["vague-button", "js", repeat("<Pressable><Text>Submit</Text>", 200000)],
  ["vague-button", "js", repeat("<button ", 300000) + ">Submit<"],
  ["vague-button", "js", "<a>" + repeat("<span>Learn more</span>", 300000) + "</a>"],
  ["vague-button", "js", "<a>" + repeat('<span class="x">More</span>', 300000) + "</a>"],
  ["vague-button", "js", "<a>" + repeat("<i>More</i>", 300000)],
  ["unvirtualized-list", "js", repeat("<ScrollView>", 300000)],
  ["unvirtualized-list", "js", repeat("<ScrollView ", 200000)],
  ["unvirtualized-list", "js", repeat("<ScrollView><ScrollView horizontal>", 200000)],
  ["unvirtualized-list", "dart", repeat("ListView(", 200000)],
  ["glow-shadow", "dart", repeat("Shadow(", 200000)],
  ["glow-shadow", "dart", repeat("BoxShadow(blurRadius: 1, ", 200000)],
  ["unvirtualized-list", "swift", repeat("ScrollView { VStack {", 200000)],
  ["unvirtualized-list", "swift", "ScrollView { VStack { " + repeat("LazyVStack(", 2000000) + "ForEach(items) { Row($0) } }"],
  ["unvirtualized-list", "swift", repeat("ScrollView ", 400000)],
  ["unvirtualized-list", "kotlin", repeat("Column(Modifier.verticalScroll(s)) {", 200000)],
  ["placeholder-label", "js", repeat("<input placeholder=", 200000)],
  ["nested-cards", "js", repeat("<Card ", 200000)],
  ["nested-cards", "js", repeat("<div className=\"absolute z-10 rounded-md border shadow-sm\">", 300000)],
  ["nested-cards", "kotlin", repeat("Card {", 200000)],
  ["nested-cards", "swift", repeat("GroupBox(", 20000)],
  ["nested-cards", "swift", repeat("GroupBox { GroupBox {} }\n", 25000)],
  ["slop-gradient", "js", repeat("linear-gradient(", 200000)],
  ["slop-gradient", "js", repeat('cn("bg-gradient-to-r") ', 300000)],
  ["slop-gradient", "js", repeat('cn(cn("bg-gradient-to-r from-[#7c3aed]") ', 300000)],
  ["drawer-nav", "kotlin", repeat("Scaffold(", 200000)],
  ["tracked-caps-label", "js", repeat('<thead><TableCell className="uppercase tracking-wide">a</TableCell>', 900000)],
  ["focus-removed", "css", repeat(".a:focus{outline:none}", 900000)],
  ["focus-removed", "js", repeat('cn("outline-none") ', 300000)],
  ["focus-removed", "js", repeat('cn(cn("outline-none") ', 300000)],
  ["focus-removed", "js", "<div " + repeat(' a="outline-none"', 300000) + ">"],
  ["focus-removed", "js", "<div " + repeat(' a="outline-none"', 300000)],
  ["fixed-text-size", "xml", repeat('<item name="android:textSize" a="b"\n', 900000)],
  ["tracked-caps-label", "js", repeat('<Typography variant="overline" ', 300000)],
  ["tracked-caps-label", "js", repeat('<Typography variant="overline" ', 300000) + ">"],
  ["vague-button", "js", "<button " + repeat('title="Submit" ', 300000) + ">x</button>"],
  ["vague-button", "js", repeat('<button title="Submit" ', 300000)],
  ["tracked-caps-label", "xml", repeat("<style>", 300000)],
  ["tracked-caps-label", "xml", repeat("<style ", 300000)],
  ["tracked-caps-label", "xml", "<style>" + repeat("<item ", 300000) + "</style>"],
  ["tracked-caps-label", "xml", repeat("<style>", 300000) + "</style>"],
  ["welcome-back", "js", repeat("hi ${", 200000)],
  ["welcome-back", "js", repeat("welcome, ${", 200000)],
  ["entrance-everywhere", "js", repeat("<a v-motion ", 200000)],
  ["entrance-everywhere", "js", repeat("<a v-motion-slide-top ", 200000)],
  ["entrance-everywhere", "js", repeat("<a v-motion :initial=x ", 200000)],
  ["entrance-everywhere", "js", repeat("<a data-aos=fade-up ", 400000)],
  ["entrance-everywhere", "js", repeat('<a data-aos="fade-up" ', 400000)],
  ["entrance-everywhere", "js", "<a x={ /" + repeat(" data-aos=fade-up", 400000)],
  ["entrance-everywhere", "js", "<motion.div title='" + repeat(' :initial="x"', 500000) + "'>"],
  ["entrance-everywhere", "js", repeat("animate-in ", 300000)],
  ["entrance-everywhere", "js", repeat("animate-in\n", 300000)],
  ["entrance-everywhere", "js", '"' + repeat("animate-in ", 300000) + '"'],
  ["entrance-everywhere", "js", repeat("<motion.div ", 300000)],
  ["entrance-everywhere", "js", repeat("<motion.div a={", 300000) + ">"],
  ["entrance-everywhere", "js", repeat("<AnimatePresence ", 300000)],
  ["entrance-everywhere", "js", repeat("<AnimatePresence a={", 200000) + ">"],
  ["reduced-motion", "css", repeat("a ", 300000)],
  ["decorative-blob", "css", repeat("a ", 300000)],
  ["decorative-pulse", "css", repeat("a ", 100000)],
  ["hidden-at-rest", "css", ".reveal { opacity: 0; ".repeat(5000) + "}".repeat(5000), "app.scss"],
  ["decorative-pulse", "js", repeat("{loading && <b \"animate-pulse\" ", 300000)],
  ["decorative-pulse", "web", repeat("<b v-if=\"loading\" \"animate-pulse\" ", 300000), "a.vue"],
  ["decorative-pulse", "js", repeat("<A fallback={<b \"animate-pulse\" ", 300000)],
  ["placeholder-label", "web", repeat("<mat-form-field>", 200000)],
  ["placeholder-label", "js", repeat("<FormItem>", 200000)],
  ["fixed-text-size", "swift", repeat(".dynamicTypeSize((", 200000)],
  ["fixed-text-size", "swift", repeat("#Preview {", 200000)],
  ["fixed-text-size", "dart", repeat(".clamp(", 200000)],
  ["hover-scale", "css", repeat(":hover, a", 200000)],
  ["hover-scale", "css", repeat(":hover:a", 200000)],
  ["hover-scale", "css", repeat(":hover:not(a", 200000)],
  ["default-font", "js", repeat("fontFamily: {", 200000)],
  ["default-font", "js", "fontFamily: {" + repeat("{}", 100000) + "}"],
  ["gradient-text", "kotlin", repeat("TextStyle(brush = g) ", 200000)],
  ["gradient-text", "kotlin", repeat("val g = Brush.linearGradient(", 200000) + repeat("TextStyle(brush = g) ", 100000)],
  ["gradient-text", "kotlin", repeat("val g = Brush.linearGradient() TextStyle(brush = g) ", 200000)],
  ["gradient-text", "kotlin", repeat("brush=Brush.aGradient ", 400000)],
  ["gradient-text", "kotlin", repeat("(brush=Brush.aGradient", 400000)],
  ["gradient-text", "swift", repeat("LinearGradient(", 200000)],
  ["gradient-text", "swift", repeat("LinearGradient().mask(", 400000)],
  ["gradient-text", "swift", repeat(".foregroundStyle(a.b ", 200000)],
  ["gradient-text", "swift", ".foregroundStyle(" + repeat("(a.b) ", 200000)],
  ["gradient-text", "kotlin", repeat("a. ", 200000)],
  ["gradient-text", "kotlin", repeat("a .\n ", 200000)],
  ["unverified-claim", "js", repeat("★★★★★ ", 300000)],
  ["unverified-claim", "js", '"' + repeat("★★★★★ ", 300000)],
  ["unverified-claim", "js", repeat('"★★★★★" ', 300000)],
  ["unverified-claim", "js", repeat('<a title="★★★★★ ', 300000)],
  ["unverified-claim", "js", repeat("<button onClick={() => setRating(1)}>★★★★★ ", 300000)],
  ["unverified-claim", "js", '<div data-x="' + repeat("a", 300000) + '">' + repeat("★★★★★ ", 300000)],
  ["unverified-claim", "js", repeat("<div>★★★★★ ", 600000)],
  ["unverified-claim", "js", repeat("<div></x>★★★★★ ", 600000)],
  ["unverified-claim", "js", repeat('"★★★★★".slice(0 ', 600000)],
  ["unverified-claim", "js", repeat('S="★★★★★";S.slice(0,', 1000000)],
  ["unverified-claim", "js", " ." + repeat("1", 300000)],
  ["unverified-claim", "js", "up to 0." + repeat("1", 300000)],
  ["status-dot", "js", '"' + repeat("badge-xs ", 72000)],
  ["status-dot", "js", '<span className="' + repeat("badge-xs ", 288000) + '"></span>'],
  ["status-dot", "js", repeat('"badge-xs badge-success" ', 200000)],
  ["static-badge", "js", "<" + repeat("Chip.", 300000)],
  ["static-badge", "js", "<Chip" + repeat(" a", 300000)],
  ["emoji-icon", "js", repeat("aa <span> ", 300000) + "\u26a1</span>"],
  ["emoji-icon", "js", "<span" + repeat(" a", 300000)],
  ["staccato-slogan", "js", "<h1>Plan." + repeat("<b>  ", 300000) + "<div>Track.</div></h1>"],
  ["staccato-slogan", "js", repeat("<h1>Plan.<b>  <b> ", 300000)],
  ["staccato-slogan", "js", "<h1>" + repeat("PLAN. ", 300000) + "</h1>"],
  ["staccato-slogan", "js", repeat("<h1>PLAN.<b>  <b> ", 300000)],
  ["count-up", "js", repeat("useCountUp(", 300000)],
  ["count-up", "js", repeat("new CountUp(", 300000)],
  ["count-up", "js", repeat("setCount(Math.floor(a*b));setTimeout(/1000/1000/1000", 300000)],
  ["off-grid-spacing", "js", repeat(" mt-[13.", 300000)],
  ["off-grid-spacing", "js", " md:mt-[" + repeat("9", 900000) + "." + repeat("9", 900000) + "p"],
  ["glow-shadow", "js", repeat('shadow-primar shadow-destructiv ', 300000)],
  ["glow-shadow", "css", ":root{--a: " + repeat("0 0 1px #111, ", 100000) + "}" + repeat(".a{box-shadow:" + repeat("var(--a) ", 1300) + "}", 300000)],
  ["img-no-alt", "js", repeat('<CldImageX <LazyLoadImag ', 300000)],
  ["placeholder-content", "js", repeat("robohash.or avatar.vercel.s boringavatars.co ", 300000)],
  ["em-dash", "js", repeat('>{{ "a \u2014', 300000)],
  ["reassurance-note", "js", '<p>{"' + repeat("a\\", 300000)],
  ["count-up", "js", repeat("gsap.from(el, { textContent: ", 300000)],
  ["count-up", "js", repeat("anime({ innerHTML: [", 300000)],
  ["placeholder-label", "js", '<InputBase placeholder="Search" inputProps={{ ' + repeat("'aria-label'   ", 300000) + "}} />"],
  ["placeholder-label", "js", repeat('<TextField placeholder="Email" ', 300000)],
  ["placeholder-label", "web", repeat('<v-text-field placeholder="Email">', 300000)],
  ["staccato-slogan", "xml", repeat('<TextView android:text="Plan. Track. Ship." />', 100000)],
  ["em-dash", "xml", repeat('android:text="', 300000)],
  ["decorative-numbering", "web", repeat('<div v-for="f in features"><span>{{ String(i + 1).padStart(2, "0") }}</span>', 200000)],
  ["accent-word", "js", repeat('<Typography variant="h1">', 300000)],
  ["accent-word", "js", repeat("<Typography ", 300000)],
  ["accent-word", "js", repeat("<h1 ", 300000)],
  ["em-dash", "kotlin", 'Text("' + repeat("a \\u2014", 300000) + '")'],
  ["static-badge", "js", repeat("> Most" + " ".repeat(20), 300000)],
  ["static-badge", "js", repeat('<Chip label="Most  ', 300000)],
  ["narrated-ui", "js", "<p>" + repeat("select a b c d e from the ", 300000)],
  ["narrated-ui", "js", "<p>pick" + repeat(" ", 300000) + "a from the list"],
  ["narrated-ui", "js", "<p>" + repeat("choose from the card ", 300000)],
  ["count-up", "js", repeat("<count-to ", 300000)],
  ["count-up", "js", repeat('<CountTo :start-val="', 300000)],
  ["count-up", "js", '<count-to :startVal="' + repeat(" ", 300000)],
  ["edge-stripe", "js", '"' + repeat("card border-start border-4 border-primary ", 300000)],
  ["edge-stripe", "js", '"' + repeat("border-l-4 ", 300000)],
  ["edge-stripe", "js", '"' + repeat("border-l-[", 300000) + '"'],
  ["edge-stripe", "js", repeat('"border-start border-4 border-primary card" ', 100000)],
  ["edge-stripe", "js", repeat('<Box borderLeft="4px solid" ', 300000)],
  ["edge-stripe", "js", "<Box " + repeat('borderLeft="4px solid" borderColor="purple.500" ', 100000)],
  ["breadcrumbs-in-app", "web", repeat("<q-breadcrumbs-", 300000)],
  ["breadcrumbs-in-app", "js", repeat("const QBreadcrumbs = <ElBreadcrumbs ", 300000)],
  ["heavy-weight", "js", repeat("styled.h1`font-weight:  9", 300000)],
  ["heavy-weight", "css", "h1 { font: " + repeat("italic ", 300000)],
  ["heavy-weight", "web", repeat("<h1 style=\"font: normal 900", 300000)],
  ["rtl-physical", "web", '<html dir="rtl">' + repeat('style="', 300000)],
  ["rtl-physical", "web", '<html dir="rtl">' + repeat(':style="{ marginInlineStart: 1, ', 300000)],
  ["buzzword-copy", "js", "<p>" + repeat("next-generation of next-gen  ", 300000)],
  ["oops-error", "js", "<p>" + repeat("что-то пошло не er is iets misgegaa coś poszło nie ", 300000)],
  ["zoom-disabled", "js", repeat("document.documentElement.addEventListener(", 300000)],
  ["welcome-back", "js", repeat("<h1>Nice to see you again, Good to see you, ", 300000)],
  ["narrated-ui", "js", "<p>" + repeat("enter a b c d type in the field ", 300000)],
  ["narrated-ui", "js", "<p>enter" + repeat(" ", 300000) + "your email below"],
  ["entrance-everywhere", "web", repeat("{#if a}<a in:fly ", 300000)],
  ["entrance-everywhere", "web", repeat("in:flyin:slide{/if}", 300000)],
  ["unverified-claim", "js", "<p>" + repeat("4.9/5 a b c d ", 300000)],
  ["unverified-claim", "js", "<p>4.9/5" + repeat(" ", 300000) + "reviews"],
  ["static-badge", "js", repeat('<Badge>{"New" ', 300000)],
  ["static-badge", "js", '<Badge>{"' + repeat(' ', 300000)],
  ["img-no-alt", "js", repeat('from "expo-imag <Image source={x} ', 150000)],
  ["template-punctuation", "web", repeat("a →</v-btn </el-butto ", 300000)],
  ["template-punctuation", "js", "<ArrowRight /><a>Go" + " ".repeat(300000)],
  ["off-grid-spacing", "js", "mt-[" + "9".repeat(300000)],
  ["off-grid-spacing", "js", repeat("mt-[0.9 p-[.5r ", 300000)],
  ["drawer-nav", "js", repeat("import { HiMenu } fro ", 300000)],
  ["placeholder-label", "js", repeat("import { TextInput ", 300000)],
  ["placeholder-label", "js", repeat("import { TextInput } from \"@mantine/cor <TextInput placeholder=\"a\" ", 100000)],
  ["animate-layout", "js", repeat("animate={{ ", 300000)],
  ["animate-layout", "css", `transition: width ${repeat("1", 300000)};`],
  ["animate-layout", "js", repeat("<motion.div initial={{ opacity: 0 }} variants={{ a: { y: 1 } }}>", 300000)],
  ["icon-tile", "js", repeat("<ThemeIcon ", 300000)],
  ["icon-tile", "js", repeat("<ThemeIcon size={ ", 300000)],
  ["default-font", "js", "{ " + repeat("provider: \"google\" ", 300000)],
  ["default-font", "js", repeat("googleFonts: { families: { ", 300000)],
  ["decorative-pulse", "js", repeat("<motion.div ", 300000)],
  ["decorative-pulse", "js", repeat("<motion.div animate={{ scale: [", 300000)],
  ["icon-tile", "swift", repeat("ZStack {", 300000)],
  ["icon-tile", "swift", "ZStack { Image(systemName: \"a\") " + "(".repeat(300000) + " }"],
  ["em-dash", "swift", repeat("Section(\"a\") NavigationLink(", 300000)],
  ["accent-word", "js", repeat("<Title order={2}><Text span c=\"blue\">a", 300000)],
  ["buzzword-copy", "swift", repeat("setTitle(\"\\\\", 300000)],
  ["reassurance-note", "js", "<p>" + repeat("we will never share your ", 300000)],
  ["sparkle-icon", "js", repeat("lucide-wand-", 300000)],
  ["default-lucide", "js", repeat("<svg class=\"lucide lucide-zap\" ", 300000)],
  ["slop-gradient", "js", repeat("<Box bgGradient=\"to-r\" gradientFrom=\"purple.5", 300000)],
  ["narrated-ui", "js", "<p>" + repeat("click the menu on the ", 300000)],
  ["decorative-numbering", "js", repeat(">(0", 300000)],
  ["gradient-text", "js", repeat("<Title variant=\"gradient\" ", 300000)],
  ["breadcrumbs-in-app", "web", repeat("<nz-breadcrumb-", 300000)],
  ["count-up", "js", repeat("<CountUp startVal={", 300000)],
  ["status-dot", "js", repeat("<el-badge is-dot <n-badge dot=\"tru ", 300000)],
  ["emoji-icon", "js", repeat("icon={", 300000)],
  ["heavy-weight", "js", repeat("fontWeight: 95", 300000)],
  ["hover-scale", "js", repeat("hover:scale-[1", 300000)],
  ["hover-scale", "js", repeat('<motion.div whileHover="a" variants={', 300000)],
  ["hover-scale", "js", repeat('"&:hover": { scale: 1, ', 300000)],
  ["fixed-text-size", "js", repeat("text-size-adjust: ", 300000)],
  ["fixed-text-size", "js", repeat('{ color: "red", fontSize: "12px" },\n', 1500000)],
  ["vague-button", "js", repeat(">{\"Submit", 300000)],
  ["decorative-blob", "js", repeat("blur-[1.", 300000)],
  ["focus-removed", "js", repeat("outline=\"", 300000)],
  ["rtl-physical", "web", "<html dir=\"rtl\">" + repeat("className={cn(", 300000)],
  ["hover-only", "js", repeat("className={", 300000)],
  ["hover-only", "js", repeat("<div className={cn(\"opacity-0\" ? ", 300000)],
  ["entrance-everywhere", "js", "import { Fade } from \"react-awesome-reveal\"\n" + repeat("<Fade ", 300000)],
  ["entrance-everywhere", "js", repeat("import { ", 300000)],
  ["zoom-disabled", "web", repeat("<meta name=\"viewport\" content=\"maximum-scale=0.", 300000)],
  ["zoom-disabled", "js", repeat("maximumScale: \"0.", 300000)],
  ["reduced-motion", "web", repeat("animation-name: \"", 300000), "a.css"],
  ["img-no-alt", "web", repeat("<img :alt=\" ", 300000), "a.vue"],
  ["img-no-alt", "js", repeat('<img src="a.png" />\n', 300000)],
  ["rtl-physical", "web", "<html dir=\"rtl\">" + repeat(":style='{ a: 1 ", 300000), "a.vue"],
  ["transition-all", "js", "transition=" + " ".repeat(150000) + "{" + " ".repeat(150000)],
  ["transition-all", "css", repeat("transition: all 0s; ", 300000)],
  ["transition-all", "css", repeat("transition: all 0s ", 300000)],
  ["transition-all", "css", repeat("transition: 0s; ", 300000)],
  ["transition-all", "css", repeat("transition: 0s, ", 300000)],
  ["transition-all", "css", repeat("@include transition(", 300000)],
  ["transition-all", "css", `${repeat("transition: all 0s; ", 300000)}transition-duration: 0s;`],
  ["static-badge", "js", repeat("<Badge value=\"New ", 300000)],
  ["focus-removed", "js", "\"" + repeat("focus-visible:outline-x ", 300000)],
  ["hover-no-focus", "web", repeat("button:hover { stroke: red } ", 300000), "a.css"],
  ["placeholder-label", "js", "<input placeholder=\"a\" />" + repeat("<FormLabel>", 300000)],
  ["glass-everywhere", "js", repeat("backdrop-blur-0 ", 300000)],
  ["narrated-ui", "js", "<p>" + repeat("this modal ", 300000)],
  ["heavy-weight", "web", repeat("@apply font-[9", 300000), "a.css"],
  ["animate-layout", "js", "transition=" + " ".repeat(150000) + "{" + " ".repeat(150000)],
  ["animate-layout", "js", repeat("transition-[", 300000)],
  ["slop-gradient", "js", repeat("<Box bgGradient={\"to-r\" ", 300000)],
  ["placeholder-content", "js", repeat("<img src=\"/placeholder.webp?a\" >", 300000)],
  ["unverified-claim", "js", "<p>" + repeat("5/5 ", 300000)],
  ["vague-button", "js", "label=" + " ".repeat(150000) + "{" + " ".repeat(150000)],
  ["default-accent", "css", repeat("--primary: #4f46e5 ", 300000)],
  ["default-accent", "css", ":root { --a: var(--b); --b: var(--a) var(--a) var(--a); }\n" + repeat(".btn{background:var(--a)} ", 300000)],
  ["default-accent", "js", repeat("<button \"bg-indigo-600 ", 300000)],
  ["default-accent", "js", repeat("primary: \"#4f46e", 300000)],
  ["default-accent", "web", repeat("<input class=\"bg-indigo-600\" ", 300000)],
  ["default-accent", "web", repeat("<meta name=\"theme-color\" content=\"#4f46e", 300000)],
  ["token-sprawl", "css", repeat("border-radius: 1px ", 300000)],
  ["token-sprawl", "css", repeat("@font-face { font-weight: 1; ", 300000)],
  ["icon-tile", "css", repeat(".feature-icon,", 300000) + "{width:40px;height:40px;border-radius:8px;display:flex;align-items:center;background:var(--a)}"],
  ["icon-tile", "css", repeat("a", 300000) + " i{}" + repeat(" b", 300000) + "{}"],
  ["icon-tile", "css", repeat(".ic{background:rgba(1,", 300000)],
  ["decorative-blob", "css", repeat(".a::before{position:absolute;border-radius:50%;filter:blur(60px)} ", 300000)],
  ["decorative-blob", "css", repeat(".a,", 300000) + "{position:absolute;border-radius:50%;filter:blur(60px)}"],
  ["edge-stripe", "css", ".a{border-radius:8px}" + repeat(".a:first-child", 300000) + "x::before{position:absolute;left:0;top:0;bottom:0;width:4px;background:#f00}"],
  ["edge-stripe", "css", repeat(".a::before{position:absolute;left:0;top:0;bottom:0;width:4px} ", 300000)],
  ["template-theme", "js", "src=" + " ".repeat(150000) + "{" + " ".repeat(150000)],
  ["decorative-blob", "js", repeat("<div className=\"absolute rounded-full blur-3xl bg-[oklch(", 300000)],
  ["default-lucide", "js", repeat("<svg onClick={() => a} className={\"lucide lucide-zap", 300000)],
  ["default-lucide", "js", repeat("import { ", 300000)],
  ["default-font", "js", repeat("import { ", 300000)],
  ["sparkle-icon", "js", repeat("import { ", 300000)],
  ["welcome-back", "js", repeat("\"Bentornato, \" + ", 300000)],
  ["token-sprawl", "css", repeat("a { font-weight: 750 ! ", 300000)],
  ["unverified-claim", "js", "<p>" + repeat("1.1 times ", 300000)],
  ["accent-word", "js", repeat("<span className={`font-semibold ${", 300000)],
  ["tracked-caps-label", "css", "@apply " + repeat("tracking-wide ", 300000), "app.css"],
  ["tracked-caps-label", "css", repeat("@apply ", 300000), "app.css"],
  ["icon-tile", "css", repeat("@apply ", 300000), "app.css"],
  ["icon-tile", "web", "<style>" + repeat(".a { @apply rounded-lg ", 300000), "a.vue"],
  ["edge-stripe", "css", repeat(".a { @apply ", 300000), "app.css"],
  ["edge-stripe", "css", repeat(".a { @apply border-l-4 x; ", 300000), "app.css"],
  ["decorative-blob", "css", repeat("@apply ", 300000), "app.css"],
  ["decorative-blob", "css", repeat('"a" @apply x; ', 300000), "app.css"],
  ["token-sprawl", "css", "@apply " + repeat("rounded-[", 300000)],
  ["default-accent", "css", ".btn { @apply bg-[#111] " + repeat("bg-[rgb(", 300000) + "; }", "app.css"],
];
for (const [ruleId, stack, source, file] of hostile) {
  test(`${ruleId} (${stack}) stays fast on hostile input of ${source.length} characters`, () => {
    const r = runRule(ruleId, stack, source, 4000, file);
    assert.ifError(r.error);
    assert.strictEqual(r.status, 0);
  });
}

test("vague-button still finds the enclosing button or link with many labels in one file (#614)", () => {
  const src = [
    "<h1>Submit</h1>",
    "<button>Submit</button>",
    "<div><button>Save</button>Submit</div>",
    "<Pressable><Pressable><Text>Cancel</Text></Pressable><Text>Submit</Text></Pressable>",
    "<Pressable><Text>Done</Text></Pressable><Text>Tap here</Text>",
    '<head><link rel="stylesheet" href="a.css"></head><p>Click here</p>',
    "<button/><span>Submit</span>",
    "<MyButton onPress={() => go(n > 0)}><Text>Submit</Text></MyButton>",
    '<a href="/a">Learn more</a>',
    '<a href="/b" aria-label="About b">Learn more</a>',
    "<a href=\"/c\">x</a><p>Read more</p>",
    '<a href="/d"><span>Details</span></a>',
    '<a href="/e">More<span className="sr-only"> about e</span></a>',
  ].join("\n") + "\n";
  assert.deepStrictEqual(linesFor("vague-button", src, "a.tsx"), [2, 4, 8, 9, 12]);
  // Many labels in one link share its hidden text, as on main; a label after the link does not.
  const many = '<a href="/x">\n<span>More</span>\n<span>More<span class="sr-only"> about x</span></span>\n</a>\n<a href="/y">More</a>\n<a href="/z">More</a>\n';
  assert.deepStrictEqual(linesFor("vague-button", many, "a.tsx"), [5, 6]);
  // Unclosed button tags later in the file do not hide an earlier submit input.
  const input = '<input type="submit" value="Submit">\n<h1>Submit</h1>\n' + "<button ".repeat(40000);
  assert.deepStrictEqual(linesFor("vague-button", input, "a.tsx"), [1]);
});

test("hover-scale, transition-all and the fixed rules still answer the same on normal input", () => {
  const rule = (id, src, file) => linesFor(id, src, file);
  assert.deepStrictEqual(rule("hover-scale", ".card:hover {\n  box-shadow: none;\n  transform: scale(1.05);\n}", "a.css"), [1]);
  assert.deepStrictEqual(rule("hover-scale", ".card:hover { transform: translateY(-4px) }", "a.css"), [1]);
  assert.deepStrictEqual(rule("hover-scale", ".card:hover { transform: translate(0, -4px) }", "a.css"), [1]);
  assert.deepStrictEqual(rule("hover-scale", ".card:hover { transform: translate( calc(1px + 2px) , -4px) }", "a.css"), [1]);
  assert.deepStrictEqual(rule("hover-scale", ".card:hover { transform: rotate(3deg) scale(1.1) }", "a.css"), [1]);
  assert.deepStrictEqual(rule("hover-scale", ".card:hover { transform: scale(1) }", "a.css"), []);
  assert.deepStrictEqual(rule("hover-scale", ".card:hover { color: red }\n.b { transform: scale(1.2) }", "a.css"), []);
  assert.deepStrictEqual(rule("hover-scale", ".card:hover { scale: 1.05 }", "a.css"), [1]);
  assert.deepStrictEqual(rule("hover-scale", ".card:hover { --card-transform: scale(1.05); }", "a.css"), []);
  assert.deepStrictEqual(rule("hover-scale", '<div className="my-hover:scale-105" />', "a.tsx"), []);
  assert.deepStrictEqual(rule("hover-scale", '<div className="md:hover:scale-105" />', "a.tsx"), [1]);
  assert.deepStrictEqual(rule("hover-scale", ".card:hover { translate: 0 -4px }", "a.css"), [1]);
  assert.deepStrictEqual(rule("hover-scale", "<motion.div whileHover={{ scale: 1.05 }} />", "a.tsx"), [1]);
  assert.deepStrictEqual(rule("hover-scale", "const s = { '&:hover': { transform: 'translateY(-2px)' } };", "a.tsx"), [1]);
  assert.deepStrictEqual(rule("transition-all", ".a { transition: all .3s }", "a.css"), [1]);
  assert.deepStrictEqual(rule("transition-all", ".a { transition: color .2s, all .3s }", "a.css"), [1]);
  assert.deepStrictEqual(rule("transition-all", ".a { transition: opacity .2s }", "a.css"), []);
  assert.deepStrictEqual(rule("transition-all", ".a { transition-property: all }", "a.css"), [1]);
  assert.deepStrictEqual(rule("transition-all", ".a { transition: .3s ease }", "a.css"), [1]);
  assert.deepStrictEqual(rule("transition-all", '<Box transitionProperty={"all"} />', "a.tsx"), [1]);
  assert.deepStrictEqual(rule("transition-all", '<Box transition={"all 0.2s"} />', "a.tsx"), [1]);
  assert.deepStrictEqual(rule("transition-all", '<Box transitionProperty={"opacity"} />', "a.tsx"), []);
  assert.deepStrictEqual(rule("reduced-motion", ".a { animation: spin 1s linear infinite }", "a.css"), [1]);
  assert.deepStrictEqual(rule("reduced-motion", ".a { animation-name: none; }", "a.css"), []);
  assert.deepStrictEqual(rule("reduced-motion", "const a = 'x'; const m = useReducedMotion(); .a { animation: spin 1s }", "a.tsx"), []);
});

test("drawer-nav ignores form fields and slots named menu", () => {
  const rule = (src, file = "a.html") => linesFor("drawer-nav", src, file);
  assert.deepStrictEqual(rule('<select name="menu"><option>a</option></select>'), []);
  assert.deepStrictEqual(rule('<input name="menu" type="text">'), []);
  assert.deepStrictEqual(rule('<form name="menu"></form>'), []);
  assert.deepStrictEqual(rule('<textarea name="menu"></textarea>'), []);
  assert.deepStrictEqual(rule('<slot name="menu"></slot>'), []);
  assert.deepStrictEqual(rule('<ion-icon name="menu"></ion-icon>'), [1]);
  assert.deepStrictEqual(rule('<Ionicons name="menu" size={24} />', "a.tsx"), [1]);
  assert.deepStrictEqual(rule('<Feather name="menu" size={24} />', "a.tsx"), [1]);
  assert.deepStrictEqual(rule('<select name="menu"></select>\n<ion-icon name="menu"></ion-icon>'), [2]);
  assert.deepStrictEqual(rule('<button icon="menu"></button>'), []);
});

test("transition-all reads a timing-only shorthand marked !important", () => {
  const lines = (src) => scanSource(src, "overrides.css", { kind: "web" }).filter((f) => f.rule === "transition-all").map((f) => f.line);
  assert.deepStrictEqual(lines(".a { transition: .3s ease !important; }\n"), [1]);
  assert.deepStrictEqual(lines(".a { transition: 300ms ease-in-out!important; }\n"), [1]);
  assert.deepStrictEqual(lines(".a {\n  transition: .3s ease !\n    important;\n}\n"), [2]);
  // a named property still keeps it quiet
  assert.deepStrictEqual(lines(".a { transition: opacity .3s !important; }\n"), []);
  assert.deepStrictEqual(lines(".a { transition: .2s opacity !important; }\n"), []);
  // a zero duration switches transitions off
  assert.deepStrictEqual(lines(".a { transition: 0s !important; }\n.b { transition: 0s; }\n.c { transition: 0ms ease; }\n"), []);
});

test("transition-all does not read a Svelte transition directive as transition: all", () => {
  const rule = (src) => linesFor("transition-all", src, "a.svelte");
  assert.deepStrictEqual(rule("<div transition:fade>\n  <p>Show all items</p>\n</div>"), []);
  assert.deepStrictEqual(rule("<div transition:fade={{ duration: 200 }}>\n  <p>Show all items</p>\n</div>"), []);
  assert.deepStrictEqual(rule("<div transition:slide>\n  <p>Clear all filters</p>\n</div>"), []);
  assert.deepStrictEqual(rule("<style>\n.a { transition: all .3s }\n</style>"), [2]);
  assert.deepStrictEqual(rule("<style>\n.a { transition: color .3s,\n    all .3s }\n</style>"), [2]);
});

test("nested-cards reads the tw- class prefix", () => {
  const lines = (src) => scanSource(src, "settings.component.html", { kind: "web" }).filter((f) => f.rule === "nested-cards").map((f) => f.line);
  assert.deepStrictEqual(lines('<div class="tw-rounded-xl tw-border tw-p-6 tw-shadow">\n  <div class="tw-rounded-xl tw-border tw-p-6 tw-shadow">x</div>\n</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div class="tw-rounded-xl tw-border tw-p-6 tw-shadow-none">\n  <div class="tw-rounded-xl tw-border tw-shadow-none">x</div>\n</div>\n'), []);
});

test("nested-cards reads the important modifier", () => {
  const lines = (src) => scanSource(src, "Settings.tsx").filter((f) => f.rule === "nested-cards").map((f) => f.line);
  assert.deepStrictEqual(lines('<div className="!rounded-xl border p-6 shadow">\n  <div className="rounded-xl !border p-6 !shadow">x</div>\n</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div className="rounded-xl! border! p-6 shadow">\n  <div className="rounded-xl border p-6 shadow!">x</div>\n</div>\n'), [1]);
  // a marker doesn't turn shadow-none into a shadow
  assert.deepStrictEqual(lines('<div className="!rounded-xl border p-6 !shadow-none">\n  <div className="!rounded-xl border !shadow-none">x</div>\n</div>\n'), []);
});

test("nested-cards does not read card names inside strings as cards", () => {
  const rule = (src, file) => linesFor("nested-cards", src, file);
  assert.deepStrictEqual(rule("<Card>{'<Card>'}</Card>", "a.tsx"), []);
  assert.deepStrictEqual(rule('<Card>{"<Card>"}</Card>', "a.tsx"), []);
  assert.deepStrictEqual(rule("<Card><Card>x</Card></Card>", "a.tsx"), [1]);
  assert.deepStrictEqual(rule("<Card>\n  {'<Card>'}\n  <View><Card>x</Card></View>\n</Card>", "a.tsx"), [1]);
  assert.deepStrictEqual(rule('Card {\n  Text("Card (1)")\n}', "a.kt"), []);
  assert.deepStrictEqual(rule('Card {\n  Text("Card {1}")\n}', "a.kt"), []);
  assert.deepStrictEqual(rule("Card {\n  Card { Text(\"x\") }\n}", "a.kt"), [1]);
  assert.deepStrictEqual(rule("Card(child: Text('Card(1)'))", "a.dart"), []);
  assert.deepStrictEqual(rule("Card(child: Card(child: Text('x')))", "a.dart"), [1]);
});

test("unvirtualized-list in Dart leaves horizontal scrollers and handler loops alone", () => {
  const rule = (src) => linesFor("unvirtualized-list", src, "a.dart");
  assert.deepStrictEqual(rule("SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: chips.map((i) => Chip()).toList()))"), []);
  assert.deepStrictEqual(rule("ListView(scrollDirection: Axis.horizontal, children: chips.map((i) => Chip()).toList())"), []);
  assert.deepStrictEqual(rule("SingleChildScrollView(child: Column(children: [ElevatedButton(onPressed: () { for (var i = 0; i < 3; i++) {} }, child: Text('x'))]))"), []);
  assert.deepStrictEqual(rule("SingleChildScrollView(child: Column(children: [for (var i in items) Row()]))"), [1]);
  assert.deepStrictEqual(rule("ListView(children: [Header(), for (var i in items) Row(i)])"), [1]);
  assert.deepStrictEqual(rule("SingleChildScrollView(child: Column(children: items.map((i) => Row()).toList()))"), [1]);
  assert.deepStrictEqual(rule("ListView(children: items.map((i) => Row()).toList())"), [1]);
  assert.deepStrictEqual(rule("SingleChildScrollView(child: Column(children: [SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: chips.map((c) => Chip()).toList())), Text('x')]))"), []);
  assert.deepStrictEqual(rule("SingleChildScrollView(child: Column(children: [SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [Chip()])), ...items.map((i) => Row())]))"), [1]);
});

test("a ScrollView tag inside a string is not a nested container", () => {
  const rows = (open) => `export function A({ items }) {\n  return (\n    <ScrollView>\n      {${open}}\n      {items.map(renderRow)}\n    </ScrollView>\n  );\n}\n`;
  for (const literal of ['"<ScrollView>"', "'<ScrollView>'", '`<ScrollView>`', 'cond && "<ScrollView>"']) {
    const found = scanSource(rows(literal), "a.tsx").filter((f) => f.rule === "unvirtualized-list");
    assert.deepStrictEqual(found.map((f) => f.line), [3], literal);
  }
  assert.deepStrictEqual(scanSource(rows("cond && '<ScrollView horizontal>'"), "a.tsx").filter((f) => f.rule === "unvirtualized-list").map((f) => f.line), [3]);
});

test("a long string that mentions useReducedMotion is not a fallback", () => {
  const long = `${"x".repeat(2500)} useReducedMotion()`;
  const src = `const note = "${long}";\nconst el = <div className="animate-bounce" />;\n`;
  assert.deepStrictEqual(linesFor("reduced-motion", src, "a.tsx"), [2]);
  assert.deepStrictEqual(linesFor("reduced-motion", src.replace(/"/g, "'"), "a.tsx"), [2]);
  assert.deepStrictEqual(linesFor("reduced-motion", `const note = \`${long}\`;\nconst el = <div className="animate-bounce" />;\n`, "a.tsx"), [2]);
  assert.deepStrictEqual(linesFor("reduced-motion", `const reduce = useReducedMotion();\nconst el = <div className="animate-bounce" />;\n`, "a.tsx"), []);
  assert.deepStrictEqual(linesFor("reduced-motion", `<p>don't</p>\nconst reduce = useReducedMotion();\nconst el = <div className="animate-bounce" />;\n`, "a.tsx"), []);
});

test("a parenthesis inside a regex literal does not keep a log call open", () => {
  assert.deepStrictEqual(linesFor("oops-error", 'logger.error(/\\(/);\nconst copy = "Oops";\n', "a.ts"), [2]);
  assert.deepStrictEqual(linesFor("oops-error", 'logger.error(/\\(/); const copy = "Oops";\n', "a.ts"), [1]);
  assert.deepStrictEqual(linesFor("oops-error", 'logger.error(/[(]/g);\nconst copy = "Oops";\n', "a.ts"), [2]);
  assert.deepStrictEqual(linesFor("oops-error", 'logger.error(\n  /\\(/,\n  "Oops",\n);\n', "a.ts"), []);
  assert.deepStrictEqual(linesFor("oops-error", 'logger.error(a / (b + c),\n  "Oops");\n', "a.ts"), []);
});

test("an identifier named of is a division operand, not a keyword before a regex", () => {
  assert.deepStrictEqual(linesFor("oops-error", 'logger.error(of / n); const copy = "Oops";\n', "a.ts"), [1]);
  assert.deepStrictEqual(linesFor("oops-error", 'logger.error(of / n);\nconst copy = "Oops";\n', "a.ts"), [2]);
  assert.deepStrictEqual(linesFor("oops-error", 'logger.error(a, of / n);\nconst copy = "Oops";\n', "a.ts"), [2]);
  assert.deepStrictEqual(linesFor("oops-error", 'logger.error(x.of / n);\nconst copy = "Oops";\n', "a.ts"), [2]);
  assert.deepStrictEqual(linesFor("oops-error", 'logger.error(/[(]/g);\nconst copy = "Oops";\n', "a.ts"), [2]);
});

test("a regex literal in a class-name call does not widen the gradient scope to the rest of the file", () => {
  const green = 'const a = cn(/\\(/.test(value), "bg-gradient-to-r", "from-green-600");\nconst b = "from-purple-600";\n';
  assert.deepStrictEqual(linesFor("slop-gradient", green, "a.tsx"), []);
  assert.deepStrictEqual(linesFor("slop-gradient", green.replace("green", "violet"), "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("slop-gradient", 'const a = cn(/\\(/.test(value), "bg-gradient-to-r",\n  "from-violet-600");\n', "a.tsx"), [1]);
  assert.deepStrictEqual(linesFor("slop-gradient", 'const a = cn("bg-gradient-to-r", "from-green-600", (v;\nconst b = "from-purple-600";\n', "a.tsx"), []);
});

test("nested cards after a Dart raw string are still found", () => {
  const src = "final label = r'hello'; return Card(child: Card(child: Text(label)));\n";
  assert.deepStrictEqual(linesFor("nested-cards", src, "a.dart"), [1]);
  assert.deepStrictEqual(linesFor("nested-cards", src.replace(/'/g, '"'), "a.dart"), [1]);
  assert.deepStrictEqual(linesFor("nested-cards", "final label = r'''hello''';\nreturn Card(child: Card(child: Text(label)));\n", "a.dart"), [2]);
  assert.deepStrictEqual(linesFor("nested-cards", "final label = r'a\\'; return Card(child: Card(child: Text(label)));\n", "a.dart"), [1]);
});

test("nested cards after a triple-quoted string with quotes and braces inside are still found", () => {
  const kotlin = 'Card { Text("""say "a"}"""); Card {} }\n';
  assert.deepStrictEqual(linesFor("nested-cards", kotlin, "A.kt"), [1]);
  assert.deepStrictEqual(linesFor("nested-cards", 'Card { Text("""x"""); Card {} }\n', "A.kt"), [1]);
  assert.deepStrictEqual(linesFor("nested-cards", "var s = '''say '}';''';\nCard(child: Card(child: Text(s)));\n", "a.dart"), [2]);
});

test("nested-cards reads a GroupBox inside a GroupBox in SwiftUI (#1159)", () => {
  const rule = (src) => linesFor("nested-cards", src, "Plan.swift");
  assert.deepStrictEqual(rule('GroupBox("Plan") {\n  GroupBox("Usage") {\n    Text("12 of 20 seats")\n  }\n}\n'), [1]);
  assert.deepStrictEqual(rule('GroupBox {\n  GroupBox {\n    Text("x")\n  }\n}\n'), [1]);
  assert.deepStrictEqual(rule('GroupBox("Plan") {\n  Text("12 of 20 seats")\n}\n'), []);
  assert.deepStrictEqual(rule('VStack {\n  Text("12 of 20 seats")\n}\n.padding()\n.background(.background, in: RoundedRectangle(cornerRadius: 16))\n'), []);
  // A content: argument nests like a trailing closure.
  assert.deepStrictEqual(rule('GroupBox(content: { GroupBox { Text("x") } })\n'), [1]);
  // Three nested GroupBoxes are one card, reported once.
  assert.deepStrictEqual(rule('GroupBox {\n  GroupBox {\n    GroupBox {\n      Text("x")\n    }\n  }\n}\n'), [1]);
  // A single GroupBox with a content: argument is still one container.
  assert.deepStrictEqual(rule('GroupBox(content: { Text("x") })\n'), []);
});

test("entrance-everywhere reads the tw- class prefix", () => {
  const lines = (src) => scanSource(src, "landing.component.html", { kind: "web" }).filter((f) => f.rule === "entrance-everywhere").map((f) => f.line);
  const four = (cls) => [1, 2, 3, 4].map((n) => `<section class="${cls}">${n}</section>`).join("\n") + "\n";
  assert.deepStrictEqual(lines(four("tw-animate-in tw-fade-in tw-slide-in-from-bottom-4")).length > 0, true);
  // a variant still keeps dialog and menu parts quiet
  assert.deepStrictEqual(lines(four("data-[state=open]:tw-animate-in tw-fade-in tw-slide-in-from-bottom-4")), []);
});

test("entrance-everywhere reads Moti's from and translateY (#1160)", () => {
  const three = (t) => [1, 2, 3].map((n) => t.replace("N", n)).join("\n") + "\n";
  const rule = (src) => linesFor("entrance-everywhere", src, "HomeScreen.tsx");
  assert.deepStrictEqual(rule(three("<MotiView from={{ opacity: 0, translateY: 24 }} animate={{ opacity: 1, translateY: 0 }}>N</MotiView>")), [1]);
  // No animate target, or an already-visible start, is not an entrance.
  assert.deepStrictEqual(rule(three("<MotiView from={{ opacity: 0, translateY: 24 }}>N</MotiView>")), []);
  assert.deepStrictEqual(rule(three("<MotiView from={{ opacity: 1 }} animate={{ opacity: 1 }}>N</MotiView>")), []);
  // animate has to belong to the Moti tag itself, not to a child or a quoted value.
  assert.deepStrictEqual(rule(three('<MotiView from={{ opacity: 0, translateY: 24 }}><Child animate={{ x: 1 }}>N</Child></MotiView>')), []);
  assert.deepStrictEqual(rule(three('<MotiView from={{ opacity: 0, translateY: 24 }} title="animate={{ x: 1 }}">N</MotiView>')), []);
  assert.deepStrictEqual(rule(three("<MotiView animate={{ opacity: 1 }}>N</MotiView>")), []);
  // Markup written inside a string literal is not a component.
  assert.deepStrictEqual(rule(three("const a = '<MotiView from={{ opacity: 0, translateY: 24 }} animate={{ opacity: 1 }}>x</MotiView>';")), []);
  // translateX counts the same way in a Motion initial.
  assert.deepStrictEqual(
    linesFor("entrance-everywhere", three('<motion.section initial={{ opacity: 0, translateX: -24 }} whileInView={{ opacity: 1, translateX: 0 }}>N</motion.section>'), "Landing.tsx"),
    [1],
  );
});

test("unverified-claim reads an apostrophe written as an HTML entity", () => {
  const lines = (src) => scanSource(src, "hero.tsx", { kind: "web" }).filter((f) => f.rule === "unverified-claim").map((f) => f.line);
  assert.deepStrictEqual(lines("export const Hero = () => <p>Trusted by the world&apos;s best teams</p>;\n"), [1]);
  assert.deepStrictEqual(lines("export const Hero = () => <p>Trusted by the world&#39;s leading companies</p>;\n"), [1]);
  assert.deepStrictEqual(lines("export const Hero = () => <p>Trusted by the world&amp;s best teams</p>;\n"), []);
  // entity names are case-sensitive
  assert.deepStrictEqual(lines("export const Hero = () => <p>Trusted by the world&aPoS;s best teams</p>;\n"), []);
});

test("unverified-claim reads a claim that wraps onto the next line", () => {
  const lines = (src) => scanSource(src, "hero.tsx", { kind: "web" }).filter((f) => f.rule === "unverified-claim").map((f) => f.line);
  // Prettier breaks long JSX text at any space
  assert.deepStrictEqual(lines("<p>\n  Our platform is trusted by over\n  10,000 teams around the world\n</p>\n"), [2]);
  assert.deepStrictEqual(lines("<p>\n  Loved by more\n  than 500 developers\n</p>\n"), [2]);
  assert.deepStrictEqual(lines("<p>\n  Join thousands of\n  happy customers today\n</p>\n"), [2]);
  assert.deepStrictEqual(lines("<p>\n  Rated 4.9 out of\n  5 by our users\n</p>\n"), [2]);
  // text in two elements is not one phrase
  assert.deepStrictEqual(lines("<p>Trusted by</p>\n<p>10,000 teams</p>\n"), []);
});

test("unverified-claim reads each of many star runs in one file the same as on its own (#617)", () => {
  const src = [
    "<button onClick={() => setRating(5)}><span>★★★★★</span></button>",
    "<p>★★★★★</p>",
    "const STARS = \"★★★★★\";",
    "<p>{STARS.slice(0, rating)}</p>",
    "<p>{\"★★★★★\".slice(0, rating)}</p>",
    "const FIXED = \"★★★★★\";",
    "<p>{FIXED.slice(0, 3)}</p>",
    "<a title=\"★★★★★\">★★★★★</a>",
    "<div aria-label=\"Rate this\"><b>★★★★★</b></div>",
    "<p>'★★★★★ ★★★★★'</p>",
  ].join("\n") + "\n";
  assert.deepStrictEqual(linesFor("unverified-claim", src, "a.tsx"), [2, 6, 8, 10]);
});

test("unverified-claim still finds later claims once the star template budget is spent (#617)", () => {
  let src = "";
  for (let i = 0; i < 1500; i++) src += `const S${i} = "★★★★★";\n`;
  src += "x".repeat(20000) + "\n<p>10x faster</p>\n";
  assert.ok(linesFor("unverified-claim", src, "a.tsx").includes(1502));
});

test("unverified-claim keeps a directly sliced star literal quiet once the budget is spent (#617)", () => {
  let src = "";
  for (let i = 0; i < 1500; i++) src += `const S${i} = "★★★★★";\n`;
  src += "x".repeat(20000) + "\n<p>{\"★★★★★\".slice(0, rating)}</p>\n<p>{\"★★★★★\".slice(0, 3)}</p>\n";
  const lines = linesFor("unverified-claim", src, "a.tsx");
  assert.ok(!lines.includes(1502));
  assert.ok(lines.includes(1503));
});

test("unverified-claim reads deeply nested elements around star runs the same (#617)", () => {
  const deep = "<div>".repeat(3000);
  assert.deepStrictEqual(linesFor("unverified-claim", `${deep}\n<p>★★★★★</p>\n<p>★★★★★</p>\n`, "a.tsx"), [2, 3]);
  const input = `<section aria-label="Rate this">${deep}\n<p>★★★★★</p>\n</section>\n<p>★★★★★</p>\n`;
  assert.deepStrictEqual(linesFor("unverified-claim", input, "a.tsx"), [4]);
});

// linesFor runs without a project kind; these rules apply to every platform anyway.
const flags = (rule, src, file) => linesFor(rule, src, file).length > 0;

test("edge-stripe reads the tw- class prefix", () => {
  const lines = (src) => scanSource(src, "plan-card.component.html", { kind: "web" }).filter((f) => f.rule === "edge-stripe").map((f) => f.line);
  assert.deepStrictEqual(lines('<div class="tw-rounded-lg tw-border-l-4 tw-border-blue-500 tw-bg-blue-50 tw-p-4">Note</div>\n'), [1]);
  // a hairline side border is not a stripe
  assert.deepStrictEqual(lines('<div class="tw-rounded-lg tw-border-l tw-p-4">Note</div>\n'), []);
  const sheet = scanSource(".plan-card { @apply tw-rounded-xl tw-border-l-4 tw-border-violet-500; }\n", "plan.css", { kind: "web" }).filter((f) => f.rule === "edge-stripe");
  assert.strictEqual(sheet.length, 1);
});

test("edge-stripe reads the important modifier", () => {
  const lines = (src) => scanSource(src, "Card.tsx").filter((f) => f.rule === "edge-stripe").map((f) => f.line);
  assert.deepStrictEqual(lines('<div className="rounded-lg !border-l-4 border-blue-500 bg-white px-4 py-3">Note</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div className="rounded-lg! border-l-4! border-blue-500! bg-white px-4 py-3">Note</div>\n'), [1]);
  assert.deepStrictEqual(lines('<div className="md:!tw-border-l-4 tw-border-blue-500 tw-rounded-lg">Note</div>\n'), [1]);
  // an important override of the width on the same side is still one stripe
  assert.deepStrictEqual(lines('<div className="rounded-lg border-l-4 !border-l-8 border-blue-500 px-4 py-3">Note</div>\n'), [1]);
  // in a stylesheet the finding lands on the width class as written
  const sheet = scanSource(".note {\n@apply rounded-lg border-blue-500\nmd:!border-l-4;\n}\n", "note.css", { kind: "web" }).filter((f) => f.rule === "edge-stripe");
  assert.deepStrictEqual(sheet.map((f) => f.line), [3]);
  // !rounded before && is a condition, not a class
  assert.deepStrictEqual(lines('<div className={cn("border-l-4 border-blue-500 pl-1", !rounded && "mt-2")}>Note</div>\n'), []);
  // a hairline stays quiet with the marker too
  assert.deepStrictEqual(lines('<div className="rounded-lg !border-l border-blue-500 px-4 py-3">Note</div>\n'), []);
});

test("edge-stripe flags a thick colored border on one side of a rounded or filled box", () => {
  const yes = [
    ['<div className="rounded-xl border border-l-4 border-l-violet-500 p-4">Tip</div>', "Tip.tsx"],
    ['<div className="border-l-4 border-yellow-400 bg-yellow-50 p-4"><p>Heads up</p></div>', "Card.tsx"],
    ['<div className={cn("rounded-lg p-4", "border-l-4 border-l-emerald-500", className)} />', "Card.tsx"],
    ['<div class="rounded-lg border-t-4 border-indigo-500 bg-white p-6 shadow"></div>', "card.html"],
    ['<div className="rounded-md border-s-[3px] border-s-[#0ea5e9] p-3">x</div>', "Card.tsx"],
    ['<div style="border-left: 4px solid #6366f1; border-radius: 8px; padding: 16px">x</div>', "card.html"],
    ['<div style={{ borderLeft: "4px solid #10b981", borderRadius: 12, padding: 16 }}>x</div>', "Card.tsx"],
    ['<div style={{ "borderLeft": "4px solid #10b981", "borderRadius": 12, "padding": 16 }}>x</div>', "Card.tsx"],
    ['const s = StyleSheet.create({ card: { "borderLeftWidth": 4, "borderLeftColor": "#6366f1", "borderRadius": 12, "padding": 16 } });', "Card.tsx"],
    ['const s = StyleSheet.create({ card: { borderLeftWidth: 4, borderLeftColor: "#6366f1", borderRadius: 12, padding: 16 } });', "Card.tsx"],
    [".card {\n  padding: 16px;\n  border-radius: 8px;\n  border-left: 4px solid #6366f1;\n}\n", "card.css"],
    [".card { padding: 1rem; background: #fff; border-left-width: 0.25rem; border-left-color: var(--accent); }\n", "card.css"],
    ['<style>.note { border-radius: 6px; border-inline-start: 5px solid tomato; }</style>', "Card.vue"],
    // Bootstrap 5 (issue #1364)
    ['<div class="card border-start border-4 border-primary rounded p-3">Fast sync</div>', "feature.html"],
    ['<div class="card border-start border-primary border-5 shadow-sm">Revenue</div>', "stat.html"],
    ['<div className="border-end border-3 border-success-subtle bg-light p-3">x</div>', "Card.tsx"],
    // Chakra UI style props (issue #1413)
    ['<Box borderLeft="4px solid" borderColor="purple.500" borderRadius="lg" p={6} bg="white">x</Box>', "Card.tsx"],
    ['<Flex borderStart="4px solid #7c3aed" borderRadius="md">x</Flex>', "Card.tsx"],
    ['<Stack borderLeftWidth="3px" borderLeftColor="teal.400" p={4}>x</Stack>', "Card.tsx"],
    ['<Card borderLeftWidth={4} borderColor="blue.500" borderRadius="xl">x</Card>', "Card.tsx"],
    ["<Box\n  borderLeft='5px solid'\n  borderLeftColor='#10b981'\n  padding={4}\n>x</Box>", "Card.tsx"],
    // Tailwind classes in a stylesheet's @apply (issue #1568)
    [".feature-card {\n  @apply rounded-xl border-l-4 border-violet-500 bg-white p-6 shadow-sm;\n}\n", "app.css"],
    [".panel { @apply border-t-4 border-indigo-500 bg-white p-6; }\n", "app.css"],
    // The card's own @apply still counts when the rule nests another rule.
    [".card { @apply rounded-xl border-l-4 border-violet-500; &:hover { color: red; } }\n", "app.css"],
    [".card { padding: 16px; border-radius: 8px; border-left: 4px solid #6366f1; &:hover { color: red; } }\n", "card.css"],
    [".feature-card {\n  border-left: 4px solid var(--color-indigo-500);\n  border-radius: 12px;\n  padding: 1.5rem;\n}\n", "app.css"],
    [".feature-card {\n  border-left: 4px solid theme(colors.indigo.500);\n  border-radius: 12px;\n  padding: 1.5rem;\n}\n", "legacy.css"],
    [".feature-card {\n  border-left: 4px solid theme('colors.emerald.500');\n  border-radius: 12px;\n  padding: 1.5rem;\n}\n", "legacy.css"],
  ];
  for (const [src, file] of yes) assert.ok(flags("edge-stripe", src, file), src);
  assert.deepStrictEqual(linesFor("edge-stripe", ".feature-card {\n  @apply rounded-xl border-l-4 border-violet-500 bg-white p-6 shadow-sm;\n}\n", "app.css"), [2]);
  assert.deepStrictEqual(linesFor("edge-stripe", ".card {\n  @apply rounded-xl border-l-4 border-violet-500;\n  &:hover { color: red; }\n}\n", "app.css"), [2]);
  assert.deepStrictEqual(linesFor("edge-stripe", ".card {\n  padding: 16px;\n  border-radius: 8px;\n  border-left: 4px solid #6366f1;\n}\n", "card.css"), [4]);
  const chakra = 'import { Box, Text } from "@chakra-ui/react";\nexport const Card = () => (\n  <Box borderLeft="4px solid" borderColor="purple.500" borderRadius="lg" p={6} bg="white">\n    <Text>Ship faster</Text>\n  </Box>\n);\nexport const Plain = () => (\n  <div style={{ borderLeft: "4px solid #7c3aed", borderRadius: 12, padding: 24, background: "white" }}>\n    Ship faster\n  </div>\n);\n';
  assert.deepStrictEqual(linesFor("edge-stripe", chakra, "Card.tsx"), [3, 8]);
});

test("edge-stripe reads a stripe in a js file's style block and styled template (issue #621)", () => {
  // The same rule in a .css file reports; a <style> block and a styled-components template did not.
  assert.ok(flags("edge-stripe", '<style>.a { border-left: 4px solid #8b5cf6; border-radius: 8px; }</style>', "A.tsx"));
  assert.ok(flags("edge-stripe", "const A = styled.div`.a { border-left: 4px solid #8b5cf6; border-radius: 8px; }`;", "A.tsx"));
  assert.ok(flags("edge-stripe", "const A = styled.div`border-left: 4px solid #6366f1; border-radius: 12px; padding: 1.5rem;`;", "A.tsx"));
  assert.ok(!flags("edge-stripe", "const A = styled.div`border-left: 4px solid #888; border-radius: 12px; padding: 1.5rem;`;", "A.tsx"));
  assert.ok(!flags("edge-stripe", "const A = styled.div`border-left: 4px solid #6366f1; padding: 1.5rem;`;", "A.tsx"));
  assert.ok(!flags("edge-stripe", 'const docs = "styled.div`border-left: 4px solid #6366f1; border-radius: 8px;`";', "A.tsx"));
  assert.ok(!flags("edge-stripe", 'const docs = "line 1 \\\n  styled.div`border-left: 4px solid #6366f1; border-radius: 8px;`";', "A.tsx"));
  assert.ok(flags("edge-stripe", `const A = styled.div${" ".repeat(300)}\`border-left: 4px solid #6366f1; border-radius: 12px;\`;`, "A.tsx"));
  assert.ok(!flags("edge-stripe", "const Quote = styled.blockquote`border-left: 4px solid #6366f1; border-radius: 8px;`;", "A.tsx"));
  // A neutral color stays quiet in both, and the css file still reports.
  assert.ok(!flags("edge-stripe", "const A = styled.div`.a { border-left: 4px solid #888; border-radius: 8px; }`;", "A.tsx"));
  assert.ok(flags("edge-stripe", ".a { border-left: 4px solid #8b5cf6; border-radius: 8px; }", "a.css"));
});

test("edge-stripe stays quiet on quotes, cells, focus and active states, rails, alerts and hairlines", () => {
  const no = [
    ['<blockquote className="rounded border-l-4 border-indigo-500 bg-indigo-50 pl-4">Quote</blockquote>', "Post.tsx"],
    ['<td className="border-l-4 border-red-500 bg-red-50 px-3">x</td>', "Table.tsx"],
    ['<div className="rounded-lg p-4 focus:border-l-4 focus:border-blue-500">x</div>', "Card.tsx"],
    ['<div className="rounded-lg p-4 focus-visible:border-l-4 focus-visible:border-l-blue-500">x</div>', "Card.tsx"],
    ['<a className={isActive ? "border-l-4 border-blue-500 bg-blue-50 px-3" : "px-3"}>x</a>', "Sidebar.tsx"],
    ['<div className={cn("rounded px-3 py-2", isActive && "border-l-4 border-blue-500")}>x</div>', "Sidebar.tsx"],
    ['<a href="/inbox" className="rounded border-l-4 border-blue-500 bg-blue-50 px-3 py-2">Inbox</a>', "Sidebar.tsx"],
    ['<div aria-current="page" className="rounded border-l-4 border-blue-500 bg-blue-50 px-3">Inbox</div>', "Sidebar.tsx"],
    ['<ol className="relative border-l-4 border-blue-200 pl-6 ml-3">x</ol>', "History.tsx"],
    ['<div className="border-l-4 border-sky-500 pl-6 ml-3">x</div>', "History.tsx"],
    ['<div className="rounded-lg border-l border-blue-500 p-4">x</div>', "Card.tsx"],
    ['<div className="rounded-lg border-l-2 border-blue-500 p-4">x</div>', "Card.tsx"],
    ['<div className="rounded-lg border-l-4 border-gray-300 p-4">x</div>', "Card.tsx"],
    ['<div className="rounded-lg border-l-4 border-l-zinc-200 p-4">x</div>', "Card.tsx"],
    ['<div role="alert" className="rounded border-l-4 border-red-500 bg-red-50 p-4">x</div>', "Form.tsx"],
    ['<div className="rounded border-l-4 border-red-500 bg-red-50 p-4">x</div>', "Alert.tsx"],
    ['<Callout className="rounded border-l-4 border-blue-500 p-4">x</Callout>', "Docs.tsx"],
    ['<div role="note" className="rounded border-l-4 border-amber-500 bg-amber-50 p-4">Heads up</div>\n', "Settings.tsx"],
    ['<div className="rounded border-l-4 border-amber-500 bg-amber-50 p-4">Heads up</div>\n', "Notice.tsx"],
    [".notice {\n  padding: 12px;\n  background: #fffbeb;\n  border-left: 4px solid #f59e0b;\n}\n", "app.css"],
    ["blockquote {\n  padding: 16px;\n  border-radius: 4px;\n  border-left: 4px solid #6366f1;\n}\n", "post.css"],
    [".nav-item.active {\n  padding: 8px; background: #eef;\n  border-left: 4px solid #6366f1;\n}\n", "nav.css"],
    [".card {\n  padding: 16px; border-radius: 8px;\n  border-left: 1px solid #6366f1;\n}\n", "card.css"],
    [".card {\n  padding: 16px; border-radius: 8px;\n  border-left: 4px solid #e5e7eb;\n}\n", "card.css"],
    [".rail { border-left: 4px solid #6366f1; margin-left: 12px; }\n", "card.css"],
    [".card { padding: 16px; border-radius: 8px; border: 4px solid #6366f1; }\n", "card.css"],
    [".card { padding: 16px; border-radius: 8px; border-left: 4px solid var(--color-gray-300); }\n", "app.css"],
    [".card { padding: 16px; border-radius: 8px; border-left: 4px solid var(--color-slate-200); }\n", "app.css"],
    [".card { padding: 16px; border-radius: 8px; border-left: 4px solid var(--color-zinc-400); }\n", "app.css"],
    [".card { padding: 16px; border-radius: 8px; border-left: 4px solid var(--color-neutral-300); }\n", "app.css"],
    [".card { padding: 16px; border-radius: 8px; border-left: 4px solid var(--color-stone-300); }\n", "app.css"],
    [".card { padding: 16px; border-radius: 8px; border-left: 4px solid var(--color-black); }\n", "app.css"],
    [".card { padding: 16px; border-radius: 8px; border-left: 4px solid var(--color-white); }\n", "app.css"],
    // Bootstrap 5 (issue #1364)
    ['<div class="card border-start border-primary rounded p-3">Fast sync</div>', "feature.html"],
    ['<div class="card border-start border-2 border-primary rounded p-3">x</div>', "feature.html"],
    ['<div class="card border border-4 border-primary rounded p-3">x</div>', "feature.html"],
    ['<div class="card border-start border-4 border-secondary rounded p-3">x</div>', "feature.html"],
    ['<div class="alert border-start border-4 border-warning rounded p-3" role="alert">Payment failed</div>', "page.html"],
    ['<div class="alert alert-info border-start border-4 border-info rounded p-3">x</div>', "page.html"],
    ['<div class="border-start border-4 border-danger rounded p-3" role="alert">Payment failed</div>', "page.html"],
    // Chakra UI style props (issue #1413)
    ['<Box borderLeft="1px solid" borderColor="purple.500" borderRadius="lg" p={6}>x</Box>', "Card.tsx"],
    ['<Box borderWidth="4px" borderColor="purple.500" borderRadius="lg" p={6}>x</Box>', "Card.tsx"],
    ['<Box borderLeft="4px solid" borderColor="gray.200" borderRadius="lg" p={6}>x</Box>', "Card.tsx"],
    ['<Flex borderStart="4px solid" borderColor="blackAlpha.300" borderRadius="md">x</Flex>', "Card.tsx"],
    ['<Box borderLeft="4px solid" borderColor="purple.500" ml={3}>x</Box>', "Card.tsx"],
    ['<Box borderLeft="4px solid" borderColor="blue.500" pl={6} ml={3}>x</Box>', "History.tsx"],
    ['<Box borderLeftWidth="4px" borderLeftColor="teal.400" borderRadius="lg" p={4} role="alert">x</Box>', "Card.tsx"],
    // Tailwind classes in a stylesheet's @apply (issue #1568)
    [".alert {\n  @apply rounded-xl border-l-4 border-violet-500 bg-white p-6 shadow-sm;\n}\n", "app.css"],
    [".callout { @apply rounded-xl border-l-4 border-violet-500 bg-white p-6; }\n", "app.css"],
    ["blockquote { @apply rounded-xl border-l-4 border-violet-500 bg-white p-6; }\n", "app.css"],
    [".rail { @apply border-l-4 border-violet-500; }\n", "app.css"],
    [".card { @apply rounded-xl border-l-4 border-gray-300 bg-white p-6; }\n", "app.css"],
    // Quoted @apply text is a sample, not classes the rule applies.
    ['.sample::before { content: "@apply rounded-xl border-l-4 border-violet-500 "; }\n', "app.css"],
  ];
  for (const [src, file] of no) assert.ok(!flags("edge-stripe", src, file), src);
});

test("edge-stripe leaves a loading spinner alone", () => {
  for(const [src, file] of [
    [".loader {\n  border: 16px solid #f3f3f3;\n  border-top: 16px solid #3498db;\n  border-radius: 50%;\n  width: 120px;\n  height: 120px;\n  animation: spin 2s linear infinite;\n}\n", "loader.css"],
    ["const Loader = styled.div`\n  border: 4px solid #eee;\n  border-top: 4px solid #6366f1;\n  border-radius: 100%;\n  animation: ${spin} 1s linear infinite;\n`;\n", "Loader.tsx"],
    ['<div style="border: 4px solid #eee; border-top: 4px solid #3498db; border-radius: 50%; width: 32px; height: 32px"></div>', "index.html"],
    ['<div style={{ border: "4px solid #eee", borderTop: "4px solid #3498db", borderRadius: "50%", width: 32, height: 32 }} />', "Loader.tsx"],
    ['<div className="h-12 w-12 animate-spin rounded-full border-t-4 border-blue-500" />', "Loader.tsx"],
    [".loader { @apply h-8 w-8 animate-spin rounded-full border-b-4 border-indigo-600; }\n", "app.css"],
    ['<Box borderTop="4px solid" borderColor="blue.500" borderRadius="full" boxSize="40px" animation="spin 1s linear infinite" />', "Loader.tsx"],
  ]) {
    assert.ok(!flags("edge-stripe", src, file), src);
  }

  for(const [src, file] of [
    [".plan { border-top: 4px solid #3498db; border-radius: 50px; }\n", "plan.css"],
    [".plan { border-left: 4px solid #3498db; border-radius: 999px; padding: 8px 16px; background: #fff; }\n", "plan.css"],
    ['<div className="rounded-2xl border-t-4 border-blue-500">Pro</div>', "Plan.tsx"],
    ['<div className="rounded-full border-l-4 border-blue-500 bg-blue-50 px-4">Pro</div>', "Plan.tsx"],
  ]) {
    assert.ok(flags("edge-stripe", src, file), src);
  }
});

test("edge-stripe leaves a raised button and an underlined field in a stylesheet alone, as in markup", () => {
  const raised = "border-radius: 8px; border-bottom: 4px solid #1d4ed8;";
  for(const [src, file] of [
    [`.btn { padding: 12px 24px; background: #3b82f6; ${raised} }\n`, "app.css"],
    [`button { ${raised} }\n`, "app.css"],
    [`.hero .cta-button.large { ${raised} }\n`, "app.css"],
    [`.primaryBtn, .btn-ghost { ${raised} }\n`, "Button.module.css"],
    [`.btn {\n  color: #fff;\n  &-primary { ${raised} }\n}\n`, "app.scss"],
    [`input[type="email"], form textarea, .field select { padding: 12px; background: #eee; border-bottom: 3px solid #1d4ed8; }\n`, "app.css"],
    [".btn { @apply rounded-lg border-b-4 border-blue-700 px-4; }\n", "app.css"],
    [`const Go = styled.button\`${raised}\`;\n`, "Go.tsx"],
    ['const s = StyleSheet.create({ button: { borderBottomWidth: 4, borderBottomColor: "#1d4ed8", borderRadius: 12 } });\n', "Go.tsx"],
    [`.button { border-radius: 8px; position: relative; }\n.button::after { position: absolute; left: 0; right: 0; bottom: 0; height: 4px; background: #1d4ed8; }\n`, "app.css"],
  ]) {
    assert.ok(!flags("edge-stripe", src, file), src);
  }

  for(const src of [
    `.btn-row .plan { ${raised} }\n`,
    `.btn, .plan { ${raised} }\n`,
    `.buttonless { ${raised} }\n`,
    `button.open + .panel { ${raised} }\n`,
    `.plan:not(.btn) { ${raised} }\n`,
    `.grid a { ${raised} }\n`,
  ]) {
    assert.ok(flags("edge-stripe", src, "app.css"), src);
  }
});

test("edge-stripe leaves the brand bar of a page header, a footer or the body alone", () => {
  const bar = "border-top: 6px solid #0b6; padding: 24px; background: #111;";
  for(const [src, file] of [
    ['<footer className="border-t-4 border-indigo-600 bg-gray-900 px-4 py-8">Contact</footer>', "Footer.tsx"],
    ['<body class="border-t-4 border-indigo-600 bg-white p-4">', "index.html"],
    [`<header style="${bar.replace("top", "bottom")}">Docs</header>`, "index.html"],
    ['<footer style={{ borderTop: "6px solid #0b6", padding: 24, background: "#111" }}>Contact</footer>', "Footer.tsx"],
    [`footer { ${bar} }\n`, "app.css"],
    [`.site-footer, #footer { ${bar} }\n`, "app.css"],
    ["body { @apply border-t-4 border-indigo-600 bg-white p-4; }\n", "app.css"],
    [`const Footer = styled.footer\`${bar}\`;\n`, "Footer.tsx"],
  ]) {
    assert.ok(!flags("edge-stripe", src, file), src);
  }

  for(const [src, file] of [
    ['<header className="rounded-t-xl border-t-4 border-indigo-600 bg-white p-4">Pro</header>', "Plan.tsx"],
    ['<main className="border-l-4 border-indigo-600 bg-white p-4">Pro</main>', "Plan.tsx"],
    [`footer .plan { ${bar} }\n`, "app.css"],
    [`.card-header { ${bar} }\n`, "app.css"],
    [`.header { ${bar} border-radius: 12px; }\n`, "app.css"],
  ]) {
    assert.ok(flags("edge-stripe", src, file), src);
  }
});

test("narrated-ui reads an escaped apostrophe or one written as an HTML entity", () => {
  const lines = (src, file = "pricing.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "narrated-ui").map((f) => f.line);
  assert.deepStrictEqual(lines("<p>Below, you&apos;ll find our pricing.</p>\n"), [1]);
  assert.deepStrictEqual(lines("<p>Above, you&#39;ll see the options.</p>\n", "pricing.html"), [1]);
  // Android string resources and single-quoted Dart or JS strings escape the apostrophe
  assert.deepStrictEqual(lines('<resources>\n  <string name="plans_intro">Below, you\\\'ll find our plans.</string>\n</resources>\n', "res/values/strings.xml"), [2]);
  assert.deepStrictEqual(lines("Text('Below, you\\'ll find our plans.')\n", "pricing.dart"), [1]);
});

test("narrated-ui flags copy that describes the control next to it", () => {
  const yes = [
    ["<p>Click the button below to get started.</p>", "Hero.tsx"],
    ['<p className="text-sm">Use the form below to reach our team.</p>', "Contact.tsx"],
    ["<p>Fill out the form above and we will reply within a day.</p>", "contact.html"],
    ["<p>Hover over a bar to see the value</p>", "Chart.tsx"],
    ["<p>This chart shows signups per week.</p>", "Chart.tsx"],
    ['<Card description="Below you can find your recent invoices" />', "Billing.tsx"],
    ['Text("Tap the button below to continue")', "Onboarding.swift"],
    ['"cta_hint" = "Press the button below to sync.";', "Localizable.strings"],
    ["<p>Use the search bar above to find a project.</p>", "Projects.tsx"],
    ["<p>Check the box below to accept the terms.</p>", "Signup.tsx"],
    ["<p>Tap the + button below to add a task.</p>", "Tasks.tsx"],
    ["<p>Toggle the switch below to turn on alerts.</p>", "Settings.tsx"],
    // issue #1359
    ["<p>Select a plan from the dropdown below.</p>", "Plan.tsx"],
    ["<p>Pick a time from the list below.</p>", "Time.tsx"],
    ["<p>Tap the card above to see the details.</p>", "Card.tsx"],
    // issue #1424
    ["<p>Enter your email below to reset your password.</p>", "Reset.tsx"],
    ["<p>Enter your email in the field below.</p>", "Reset.tsx"],
    ["<p>Type your question in the box below.</p>", "Help.tsx"],
  ];
  for (const [src, file] of yes) assert.ok(flags("narrated-ui", src, file), src);
  const no = [
    ["<p>Couldn't load invoices. Retry or check your connection.</p>", "Billing.tsx"],
    ['console.log("Click the button below to start");', "debug.ts"],
    ["<p>Use the Export button to download a CSV.</p>", "Help.tsx"],
    ["<button>Send message</button>", "Contact.tsx"],
    ["// Click the button below to start\nconst a = 1;", "a.ts"],
    ["<code>Click the button below to start</code>", "Docs.tsx"],
    ["<p>Pick a time that suits you, from 9 to 5.</p>", "Time.tsx"],
    ["<p>Choose from three plans.</p>", "Plan.tsx"],
    ["<p>Enter a valid email</p>", "Reset.tsx"],
    ["<p>Type to search</p>", "Search.tsx"],
    ["<p>Enter your email to continue</p>", "Reset.tsx"],
  ];
  for (const [src, file] of no) assert.ok(!flags("narrated-ui", src, file), src);
});

test("narrated-ui reads a control placed on the left or right", () => {
  for(const src of [
    "<p>Use the menu on the left to navigate.</p>",
    "<p>Select an option from the menu on the left.</p>",
    "<p>Click the button on the right side to save.</p>",
    "<p>Use the tabs to the left to switch views.</p>",
  ]) {
    assert.ok(flags("narrated-ui", src, "Help.tsx"), src);
  }

  for(const src of ["<p>Use the left menu to navigate.</p>", "<p>The card on the left shows revenue.</p>", "<p>Keep left on the road.</p>"]) {
    assert.ok(!flags("narrated-ui", src, "Help.tsx"), src);
  }
});

test("reassurance-note reads an escaped apostrophe or one written as an HTML entity", () => {
  const lines = (src, file = "signup.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "reassurance-note").map((f) => f.line);
  assert.deepStrictEqual(lines('<small className="form-text text-muted">We&apos;ll never share your email with anyone else.</small>\n'), [1]);
  assert.deepStrictEqual(lines("<small>We&#39;ll never share your email with anyone else.</small>\n", "signup.html"), [1]);
  assert.deepStrictEqual(lines("<small>We&rsquo;ll never share your email with anyone else.</small>\n", "signup.html"), [1]);
  // Android string resources and single-quoted Dart or JS strings escape the apostrophe
  assert.deepStrictEqual(lines('<resources>\n  <string name="email_note">We\\\'ll never share your email with anyone else.</string>\n</resources>\n', "res/values/strings.xml"), [2]);
  assert.deepStrictEqual(lines("Text('We\\'ll never share your email with anyone else.')\n", "signup.dart"), [1]);
  assert.deepStrictEqual(lines("<small>We&APOS;ll never share your email with anyone else.</small>\n", "signup.html"), []);
});

test("reassurance-note flags a line made only of boilerplate reassurance", () => {
  assert.deepStrictEqual(linesFor("reassurance-note", '<button>Start trial</button>\n<p className="text-xs">No credit card required.</p>\n', "Hero.tsx"), [2]);
  for (const src of [
    "<p>No credit card required · Cancel anytime</p>",
    "<p className=\"text-xs\">No credit-card required</p>",
    "<p className=\"text-xs\">No signup required</p>",
    "<p className=\"text-xs\">No sign-up required.</p>",
    "<p className=\"text-xs\">No account required</p>",
    "<small>No spam, ever. Unsubscribe at any time.</small>",
    '<p className="hint">No strings attached</p>',
    // Bootstrap's email helper text
    '<small className="form-text">We\'ll never share your email with anyone else.</small>',
    "<p>We never sell your data</p>",
  ]) {
    assert.ok(flags("reassurance-note", src, "Hero.tsx"), src);
  }
  for (const src of [
    "<p>Yes. You can cancel anytime from Settings and keep access until the period ends.</p>",
    "<p>Free 14-day trial. No credit card required.</p>",
    "<p>Free 14-day trial. No signup required.</p>",
    "<h3>Can I cancel anytime?</h3>",
    'const terms = "No credit card required";',
    "<p>We'll never share your email, but we may use it to send receipts for your orders.</p>",
    "<p>Never share your password</p>",
  ]) assert.ok(!flags("reassurance-note", src, "Pricing.tsx"), src);
});

test("reassurance-note reads a non-breaking space entity between its words", () => {
  const lines = (src, file = "pricing.html") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "reassurance-note").map((f) => f.line);
  assert.deepStrictEqual(lines("<p>No credit card&nbsp;required.</p>\n"), [1]);
  assert.deepStrictEqual(lines("<p>No credit&#160;card&nbsp;required</p>\n"), [1]);
  assert.deepStrictEqual(lines("<p>Cancel&nbsp;anytime</p>\n", "pricing.tsx"), [1]);
  // the entity is not a word, but the other words still count
  assert.deepStrictEqual(lines("<p>No credit card required for the&nbsp;trial.</p>\n"), []);
});

test("reassurance-note reads a note that wraps onto the next line", () => {
  const lines = (src, file = "signup.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "reassurance-note").map((f) => f.line);
  // Prettier breaks the long helper text at a space
  assert.deepStrictEqual(lines('<small className="form-text text-muted">\n  We\'ll never share your email with\n  anyone else.\n</small>\n'), [2]);
  assert.deepStrictEqual(lines("<p>\n  No credit card\n  required.\n</p>\n"), [2]);
  assert.deepStrictEqual(lines("<p>\n  No spam, ever. Unsubscribe at\n  any time.\n</p>\n"), [2]);
  // other words on the next line still make it a sentence
  assert.deepStrictEqual(lines("<p>\n  No credit card required\n  for the first month of the trial.\n</p>\n"), []);
  // the indentation of the wrapped lines does not count toward the length
  const pad = " ".repeat(28);
  assert.deepStrictEqual(lines(`<small>\n${pad}We'll never share\n${pad}your email with\n${pad}anyone else.\n</small>\n`), [2]);
});

test("staccato-slogan flags one-word sentences in a row and leaves real sentences alone", () => {
  for (const [src, file] of [
    ["<h1>Plan. Track. Ship.</h1>", "Hero.tsx"],
    ['const hero = { title: "Fast. Private. Yours." };', "copy.ts"],
    ["<h2>\n  Write.\n  Review.\n  Publish.\n</h2>", "Hero.vue"],
    ['{ "heroTitle": "Plan. Track. Ship." }', "app_en.arb"],
    // capitals (issue #1350)
    ["<h1>PLAN. TRACK. SHIP.</h1>", "Hero.tsx"],
    ["<h1>FAST. SIMPLE. SECURE.</h1>", "Hero.tsx"],
  ]) assert.ok(flags("staccato-slogan", src, file), src);
  for (const src of ["<h1>Plan your week.</h1>", "<p>Invalid email. Try again.</p>", "<h1>Build faster. Ship smarter.</h1>", "<p>Done. Saved.</p>", "<p>Step 1. Step 2. Step 3.</p>", "<h1>FAQ. API. SDK.</h1>", "<h1>PLAN YOUR WEEK. TRACK IT.</h1>"]) {
    assert.ok(!flags("staccato-slogan", src, "Hero.tsx"), src);
  }
});

test("staccato-slogan catches a slogan split by inline tags (issue #1314)", () => {
  for (const src of [
    '<h1>Plan. Track. <span className="text-primary">Ship.</span></h1>',
    "<h1>Plan.<br />Track.<br />Ship.</h1>",
    "<h1><span>Plan.</span> <span>Track.</span> <span>Ship.</span></h1>",
    "<h1>Plan. <em>Track.</em> <strong>Ship.</strong></h1>",
  ]) {
    assert.deepStrictEqual(linesFor("staccato-slogan", src, "Hero.tsx"), [1], src);
  }
  for (const src of [
    '<h1>Build faster. <span className="text-primary">Ship smarter.</span></h1>',
    "<h1><span>Plan.</span> <span>Track.</span></h1>",
  ]) {
    assert.ok(!flags("staccato-slogan", src, "Hero.tsx"), src);
  }
});

test("staccato-slogan reads an escaped apostrophe or one written as an HTML entity", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "staccato-slogan").map((f) => f.line);
  assert.deepStrictEqual(lines("<h1>Don&apos;t. Stop. Building.</h1>\n", "Hero.tsx"), [1]);
  assert.deepStrictEqual(lines("<h1>Don&#39;t. Stop. Shipping.</h1>\n", "index.html"), [1]);
  assert.deepStrictEqual(lines('<resources>\n  <string name="tagline">Don\\\'t. Stop. Building.</string>\n</resources>\n', "res/values/strings.xml"), [2]);
  assert.deepStrictEqual(lines("Text('Don\\'t. Stop. Building.')\n", "hero.dart"), [1]);
  // &amp; is not an apostrophe
  assert.deepStrictEqual(lines("<h1>Don&amp;t. Stop. Now.</h1>\n", "index.html"), []);
});

test("static-badge flags a New, Beta or Hot badge that renders whatever the state", () => {
  for (const [src, file] of [
    ['<a href="/changelog">Changelog <Badge>New</Badge></a>', "Nav.tsx"],
    ['<span className="rounded-full bg-emerald-100 px-2 text-xs">Beta</span>', "Nav.tsx"],
    // an arbitrary small size makes the same pill
    ['<span className="rounded-full bg-emerald-100 px-2 text-[10px]">Beta</span>', "Nav.tsx"],
    ['<span className="rounded-full bg-blue-500/15 px-1.5 py-px text-[0.625rem]">Beta</span>', "Nav.tsx"],
    ['<span class="badge">Hot</span>', "menu.html"],
    ['<v-chip size="small">NEW</v-chip>', "Nav.vue"],
    ['<Badge variant="secondary">AI</Badge>', "Nav.tsx"],
    // MUI writes the text in a prop instead of between the tags (issue #1322).
    ['<Chip label="New" />', "Nav.tsx"],
    ['<Badge badgeContent="New"><BellIcon /></Badge>', "Nav.tsx"],
    ["<Chip label={'Beta'} />", "Nav.tsx"],
    // a pricing card's "Most popular" (issue #1351)
    ['<span className="badge">Most popular</span>', "Pricing.tsx"],
    ["<Badge>Most Popular</Badge>", "Pricing.tsx"],
    ['<Chip label="Most popular" />', "Pricing.tsx"],
    // a string literal child (issue #1415)
    ['<a href="/reports">Reports <Badge>{"New"}</Badge></a>', "Nav.tsx"],
    ["<Badge>{'Beta'}</Badge>", "Nav.tsx"],
    ["<Badge>{`Hot`}</Badge>", "Nav.tsx"],
    // the badge class may sit inside a cn() call (issue #1434)
    ['<span className={cn("badge")}>New</span>', "Nav.tsx"],
    ['<span className={cn("badge", "badge-success")}>Beta</span>', "Nav.tsx"],
    ['<div className={clsx("rounded-full", "pill")}>Hot</div>', "Nav.tsx"],
    // a literal holding the other kind of quote, and a template spanning lines (review)
    ["<span className={cn(\"badge before:content-['x']\")}>New</span>", "Nav.tsx"],
    ["<span className={cn(`\n  badge\n`)}>New</span>", "Nav.tsx"],
    ['<Badge text="New" />', "Nav.tsx"],
    ['<v-badge content="Beta"><BellIcon /></v-badge>', "Nav.vue"],
    ['<el-badge value="Hot" />', "Nav.vue"],
  ]) assert.ok(flags("static-badge", src, file), src);
  for (const [src, file] of [
    ["{item.isNew && <Badge>New</Badge>}", "Nav.tsx"],
    ["{isBeta ? <Badge>Beta</Badge> : null}", "Nav.tsx"],
    ['<span v-if="feature.isNew" class="badge">New</span>', "Nav.vue"],
    ['{#if fresh}\n<span class="badge">New</span>\n{/if}', "Nav.svelte"],
    ['{% if product.new %}<span class="badge">New</span>{% endif %}', "card.liquid"],
    ["<button>New</button>", "Toolbar.tsx"],
    ['{isNew && (\n  <div className="flex">\n    <Badge>New</Badge>\n  </div>\n)}', "Nav.tsx"],
    ["<Badge>{item.badge}</Badge>", "Nav.tsx"],
    ["<Badge>{label}</Badge>", "Nav.tsx"],
    ['<Badge>{isNew && "New"}</Badge>', "Nav.tsx"],
    ['<span className="text-xs uppercase tracking-wide">New</span>', "Nav.tsx"],
    ['<span className="rounded-full px-2 text-[10px]-label">Beta</span>', "Nav.tsx"],
    ["<Badge>Paid</Badge>", "Orders.tsx"],
    // A prop that carries state is not a hard-coded badge.
    ["<Chip label={status} />", "Nav.tsx"],
    ['<Chip label="Stable" />', "Nav.tsx"],
    ["<p>Most popular questions</p>", "Faq.tsx"],
    ["{plan.featured && <Badge>Most popular</Badge>}", "Pricing.tsx"],
    ['{item.isNew && <Chip label="New" size="small" />}', "Nav.tsx"],
    ['<Chip label="Paid" size="small" />', "Nav.tsx"],
    ['<input label="New" />', "Nav.tsx"],
    ['<span className={cn("flex")}>New</span>', "Nav.tsx"],
    ['<span className={cn("badge")}>Paid</span>', "Nav.tsx"],
    ['<span className={cn("flex")} title="badge">New</span>', "Nav.tsx"],
  ]) assert.ok(!flags("static-badge", src, file), src);
});

test("static-badge knows the badge, tag and ribbon of the other component libraries", () => {
  for (const [src, file] of [
    ['<p-tag value="New" />', "nav.component.html"],
    ['<p-badge value="New" />', "nav.component.html"],
    ["<nz-tag>Beta</nz-tag>", "nav.component.html"],
    ['<nz-ribbon nzText="Popular"><nz-card /></nz-ribbon>', "plan.component.html"],
    ["<span hlmBadge>New</span>", "nav.component.html"],
    ["<span tuiBadge>New</span>", "nav.component.html"],
    ["<ElTag>New</ElTag>", "Nav.vue"],
    ['<van-tag type="primary">Hot</van-tag>', "Nav.vue"],
    ['<n-badge value="New" />', "Nav.vue"],
    ['<a-badge-ribbon text="Popular"><a-card /></a-badge-ribbon>', "Plan.vue"],
    ["<wa-badge>New</wa-badge>", "index.html"],
    ["<wa-tag>Beta</wa-tag>", "index.html"],
    ["<cds-tag>Beta</cds-tag>", "index.html"],
    ["<flux:badge>New</flux:badge>", "nav.blade.php"],
    ['<Badge.Ribbon text="Most popular"><Card /></Badge.Ribbon>', "Plan.tsx"],
    ["<Tag.Root><Tag.Label>New</Tag.Label></Tag.Root>", "Nav.tsx"],
  ]) assert.ok(flags("static-badge", src, file), src);

  for (const [src, file] of [
    ['<p-tag [value]="status" />', "order.component.html"],
    ['<p-tag value="Paid" severity="success" />', "order.component.html"],
    ['<p-tag *ngIf="feature.isNew" value="New" />', "nav.component.html"],
    ['<Badge.Ribbon text={plan.label}><Card /></Badge.Ribbon>', "Plan.tsx"],
    ["<MetaTag>New</MetaTag>", "Head.tsx"],
    ['<md-filter-chip label="New"></md-filter-chip>', "filters.html"],
  ]) assert.ok(!flags("static-badge", src, file), src);
});

test("static-badge leaves a chip alone that people tap, such as a filter or a topic link", () => {
  for (const [src, file] of [
    ['<Chip label="New" onClick={() => setFilter("new")} />', "Filters.tsx"],
    ['<Chip selected={sort === "popular"} onPress={() => setSort("popular")}>Popular</Chip>', "Filters.tsx"],
    ['<Chip.Group>\n  <Chip value="new">New</Chip>\n  <Chip value="popular">Popular</Chip>\n</Chip.Group>', "Filters.tsx"],
    ['<v-chip @click="sort = \'popular\'">Popular</v-chip>', "Filters.vue"],
    ['<v-chip-group v-model="sort">\n  <v-chip value="new">New</v-chip>\n</v-chip-group>', "Filters.vue"],
    ['<ion-chip (click)="filter(\'popular\')">Popular</ion-chip>', "filters.component.html"],
    ['<Tag href="/topics/ai">AI</Tag>', "Post.tsx"],
    ['<Tag closable onClose={clear}>Beta</Tag>', "Filters.tsx"],
  ]) assert.ok(!flags("static-badge", src, file), src);

  for (const [src, file] of [
    ['<Chip color="primary" size="small">Popular</Chip>', "Plan.tsx"],
    ['<Badge href="/changelog">New</Badge>', "Nav.tsx"],
    ['<v-badge value="New"><BellIcon /></v-badge>', "Nav.vue"],
  ]) assert.ok(flags("static-badge", src, file), src);
});

test("static-badge leaves a badge alone that an if, a switch case or a <Show> turns off", () => {
  for (const [src, file] of [
    ['function StatusBadge({ status }) {\n  switch(status) {\n    case "new":\n      return <Badge>New</Badge>;\n    default:\n      return <Badge>Paid</Badge>;\n  }\n}\n', "StatusBadge.tsx"],
    ['function StatusBadge({ status }) {\n  if (status === "new") return <Badge>New</Badge>;\n  return <Badge>Paid</Badge>;\n}\n', "StatusBadge.tsx"],
    ['function StatusBadge({ order }) {\n  if (isFresh(order.date)) {\n    return (\n      <Badge>New</Badge>\n    );\n  }\n\n  return null;\n}\n', "StatusBadge.tsx"],
    ["function NewBadge({ product }) {\n  if (!product.isNew) {\n    return null;\n  }\n\n  return <Badge>New</Badge>;\n}\n", "NewBadge.tsx"],
    ["let badge = null;\nif (plan.popular) {\n  badge = <Chip label=\"Popular\" />;\n}\n", "Plan.tsx"],
    ["if (item.isNew) badges.push(<Badge key=\"new\">New</Badge>);\n", "badges.tsx"],
    ["<Show when={count() > 0}>\n  <Badge>New</Badge>\n</Show>\n", "Inbox.tsx"],
    ['@switch (order.status) {\n  @case ("new") {\n    <span class="badge">New</span>\n  }\n}\n', "order.component.html"],
    ['<div [ngSwitch]="status">\n  <span class="badge" *ngSwitchCase="\'new\'">New</span>\n</div>\n', "order.component.html"],
  ]) assert.ok(!flags("static-badge", src, file), src);

  for (const [src, line] of [
    ["function Nav() {\n  return <Badge>New</Badge>;\n}\n", 2],
    ["function Orders({ order }) {\n  if (!order) {\n    return null;\n  }\n\n  return (\n    <div>\n      <h3>Orders</h3>\n      <Badge>New</Badge>\n    </div>\n  );\n}\n", 9],
    ["function Nav() {\n  const open = () => {\n    if (ready) show();\n  };\n\n  return <Badge onHover={open}>New</Badge>;\n}\n", 6],
    ["<Show when={ready()}>\n  <p>Ready</p>\n</Show>\n<Badge>New</Badge>\n", 4],
  ]) assert.deepStrictEqual(linesFor("static-badge", src, "Nav.tsx"), [line], src);
});

test("decorative-numbering flags 01 and 02 labels on feature cards, not real steps", () => {
  assert.deepStrictEqual(linesFor("decorative-numbering", '<div><span className="font-mono">01</span><h3>Fast</h3></div>\n<div><span className="font-mono">02.</span><h3>Private</h3></div>\n', "Features.tsx"), [1, 2]);
  // a single slash or parentheses around the number, /01 and (01)
  assert.deepStrictEqual(linesFor("decorative-numbering", "<div><span>/01</span><h3>Fast</h3></div>\n<div><span>/02</span><h3>Private</h3></div>\n", "Features.tsx"), [1, 2]);
  assert.deepStrictEqual(linesFor("decorative-numbering", "<div><span>(01)</span><h3>Fast</h3></div>\n<div><span>(02)</span><h3>Private</h3></div>\n", "Features.tsx"), [1, 2]);
  assert.deepStrictEqual(linesFor("decorative-numbering", "<div><span>/01</span><h3>Install</h3></div>\n<div><span>/02</span><h3>Run</h3></div>\n", "HowItWorks.tsx"), []);
  assert.ok(flags("decorative-numbering", 'features.map((f, i) => <div><span>{String(i + 1).padStart(2, "0")}</span><h3>{f.name}</h3></div>)', "Features.tsx"));
  assert.ok(flags("decorative-numbering", "perks.map((p, i) => <div><em>{`0${i + 1}`}</em><h4>{p.title}</h4></div>)", "Perks.tsx"));
  assert.ok(flags("decorative-numbering", "features.map((f, i) => <div><span>0{i + 1}</span><h3>{f.name}</h3></div>)", "Features.tsx"));
  assert.ok(flags("decorative-numbering", 'features.map((f, i) => <div><span>{`${i + 1}`.padStart(2, "0")}</span><h3>{f.name}</h3></div>)', "Features.tsx"));
  // issue #1353: template loops in Vue, Svelte and Angular
  assert.ok(flags("decorative-numbering", '<template>\n  <div v-for="(f, i) in features" :key="f.title">\n    <span>{{ String(i + 1).padStart(2, "0") }}</span>\n    <h3>{{ f.title }}</h3>\n  </div>\n</template>\n', "Features.vue"));
  assert.ok(flags("decorative-numbering", '{#each features as f, i}\n  <div>\n    <span>{String(i + 1).padStart(2, "0")}</span>\n    <h3>{f.title}</h3>\n  </div>\n{/each}\n', "Features.svelte"));
  assert.ok(flags("decorative-numbering", '<div *ngFor="let f of features; let i = index">\n  <span>{{ (i + 1).toString().padStart(2, "0") }}</span>\n  <h3>{{ f.title }}</h3>\n</div>\n', "features.component.html"));
  for (const [src, file] of [
    ['<template>\n  <div v-for="(s, i) in steps" :key="s.title">\n    <span>{{ String(i + 1).padStart(2, "0") }}</span>\n    <h3>{{ s.title }}</h3>\n  </div>\n</template>\n', "Features.vue"],
    ['{#each lessons as l, i}\n  <div>\n    <span>{String(i + 1).padStart(2, "0")}</span>\n    <h3>{l.title}</h3>\n  </div>\n{/each}\n', "Features.svelte"],
    ['<div *ngFor="let c of chapters; let i = index">\n  <span>{{ (i + 1).toString().padStart(2, "0") }}</span>\n  <h3>{{ c.title }}</h3>\n</div>\n', "features.component.html"],
    ['steps.map((s, i) => <div><span>{String(i + 1).padStart(2, "0")}</span><h3>{s.title}</h3></div>)', "Features.tsx"],
    ["steps.map((s, i) => <div><span>0{i + 1}</span><h3>{s.title}</h3></div>)", "Features.tsx"],
    ["<h2>How it works</h2><div><span>01</span><h3>Install</h3></div><div><span>02</span><h3>Run</h3></div>", "Landing.tsx"],
    ["<div><span>01</span><h3>Install</h3></div><div><span>02</span><h3>Run</h3></div>", "HowItWorks.tsx"],
    ["<div><span>01</span><h3>Fast</h3></div>", "Features.tsx"],
    ["<ol><li>01</li><li>02</li></ol>", "List.tsx"],
    ["<select><option>01</option><option>02</option></select>", "Expiry.tsx"],
    ["<p>01</p><p>02</p>", "Grid.tsx"],
  ]) assert.ok(!flags("decorative-numbering", src, file), src);
});

test("decorative-numbering reads an Angular @for loop, a Blade @foreach and 0{{ i + 1 }}", () => {
  const card = (number) => `  <span>${number}</span>\n  <h3>{{ item.title }}</h3>\n`;
  for(const [src, file] of [
    [`@for (item of features; track item.id; let i = $index) {\n${card("0{{ i + 1 }}")}}\n`, "features.component.html"],
    [`@for (item of features; track item.id) {\n${card("0{{ $index + 1 }}")}}\n`, "features.component.html"],
    [`@for (item of features(); track item.id) {\n${card("{{ ($index + 1).toString().padStart(2, '0') }}")}}\n`, "features.component.html"],
    [`@for (item of features; track $index) {\n${card("{{ $index + 1 | number: '2.0-0' }}")}}\n`, "features.component.html"],
    [`<div v-for="(item, i) in features">\n${card("0{{ i + 1 }}")}</div>\n`, "Features.vue"],
    [`@foreach ($features as $item)\n${card("0{{ $loop->iteration }}")}@endforeach\n`, "features.blade.php"],
    [`@foreach ($page->features as $i => $item)\n${card("{{ str_pad($i + 1, 2, '0', STR_PAD_LEFT) }}")}@endforeach\n`, "features.blade.php"],
  ]) {
    assert.deepStrictEqual(linesFor("decorative-numbering", src, file), [2], src);
  }

  for(const [src, file] of [
    [`@for (step of steps; track step.id) {\n${card("0{{ $index + 1 }}")}}\n`, "setup.component.html"],
    [`@for (item of tracks; track item.id) {\n${card("0{{ $index + 1 }}")}}\n`, "album.component.html"],
    [`@for (item of features; track item.id) {\n${card("{{ $index + 1 | number }}")}}\n`, "features.component.html"],
    [`@foreach ($chapters as $item)\n${card("0{{ $loop->iteration }}")}@endforeach\n`, "book.blade.php"],
  ]) {
    assert.deepStrictEqual(linesFor("decorative-numbering", src, file), [], src);
  }
});

test("decorative-numbering reads 01 and 02 kept in the data and shown above a title", () => {
  const data = (name, key, [a, b] = ["01", "02"]) => `const ${name} = [\n  { ${key}: "${a}", title: "Fast builds" },\n  { ${key}: "${b}", title: "Small bundles" },\n];\n`;
  for(const [src, file] of [
    [`${data("features", "number")}export const Features = () => features.map((feature) => (\n  <div key={feature.title}>\n    <span>{feature.number}</span>\n    <h3>{feature.title}</h3>\n  </div>\n));\n`, "Features.tsx"],
    [`${data("services", "num")}export const Services = () => services.map(({ num, title }) => (\n  <div key={title}>\n    <p className="font-mono">{num}</p>\n    <h3>{title}</h3>\n  </div>\n));\n`, "Services.tsx"],
    [`${data("values", "index")}</script>\n<template>\n  <div v-for="value in values"><span>{{ value.index }}</span><h3>{{ value.title }}</h3></div>\n</template>\n`, "Values.vue"],
  ]) {
    assert.deepStrictEqual(linesFor("decorative-numbering", src, file), [7], src);
  }

  const list = (name) => `${name}.map((item) => (\n  <div key={item.title}>\n    <span>{item.number}</span>\n    <h3>{item.title}</h3>\n  </div>\n));\n`;
  for(const src of [
    data("phases", "number") + list("phases"),
    data("months", "number") + list("months"),
    data("players", "number", ["07", "09"]) + list("players"),
    data("features", "id") + list("features"),
    `const orders = [{ number: "A-17", title: "Lamp" }];\n${list("orders")}`,
  ]) {
    assert.deepStrictEqual(linesFor("decorative-numbering", src, "List.tsx"), [], src);
  }
});

test("decorative-numbering leaves a list in a real order alone, such as tracks, days or bookingSteps", () => {
  const list = (name) => `export const List = () => ${name}.map((item, i) => (\n  <div key={item.id}>\n    <span>{String(i + 1).padStart(2, "0")}</span>\n    <h3>{item.title}</h3>\n  </div>\n));\n`;
  for(const name of ["album.tracks", "songs", "playlist", "queue", "days", "trip.weeks", "standings", "exercises", "bookingSteps"]) {
    assert.deepStrictEqual(linesFor("decorative-numbering", list(name), "List.tsx"), [], name);
  }

  assert.deepStrictEqual(linesFor("decorative-numbering", '<div v-for="(track, i) in album.tracks">\n  <span>{{ String(i + 1).padStart(2, "0") }}</span>\n  <h3>{{ track.title }}</h3>\n</div>\n', "Album.vue"), []);

  for(const name of ["features", "services", "trackers", "holidays"]) {
    assert.deepStrictEqual(linesFor("decorative-numbering", list(name), "List.tsx"), [3], name);
  }
});

test("the copy rules read a form field's helperText, labelText and errorText", () => {
  for (const [rule, src, file] of [
    ["reassurance-note", "InputDecoration(labelText: 'Email', helperText: \"We'll never share your email.\")", "signup_page.dart"],
    ["narrated-ui", "InputDecoration(errorText: 'Use the button below to try again')", "signup_page.dart"],
    ["staccato-slogan", "InputDecoration(labelText: 'Plan. Track. Ship.')", "plan_page.dart"],
    ["reassurance-note", 'const field = { name: "email", helperText: "No spam, ever." };', "fields.ts"],
  ]) {
    assert.ok(flags(rule, src, file), src);
  }

  for (const [rule, src] of [
    ["reassurance-note", "InputDecoration(helperText: l10n.emailHelper)"],
    ["reassurance-note", "const styles = { helperTextColor: 'No spam, ever.' };"],
  ]) {
    assert.ok(!flags(rule, src, "signup_page.dart"), src);
  }
});

test("android:text in a layout reaches the copy rules (issue #1352)", () => {
  const layout = [
    '<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"',
    '    xmlns:tools="http://schemas.android.com/tools"',
    '    android:orientation="vertical">',
    '    <TextView android:text="Plan. Track. Ship." />',
    '    <TextView android:text="Sync your notes &#8212; even offline" />',
    '    <TextView android:text="No credit card required" />',
    '    <TextView android:text="Tap the button below to start" />',
    '    <TextView android:text="Oops! Something went wrong" />',
    '    <TextView android:text="@string/tagline" tools:text="Plan. Track. Ship." />',
    '    <TextView android:text="@{vm.tagline}" />',
    "</LinearLayout>",
    "",
  ].join("\n");
  const found = scanSource(layout, "res/layout/activity_signup.xml").map((f) => `${f.rule}:${f.line}`).sort();
  assert.deepStrictEqual(found, ["em-dash:5", "narrated-ui:7", "oops-error:8", "reassurance-note:6", "staccato-slogan:4"]);
  const strings = '<resources>\n    <string name="tagline">Plan. Track. Ship.</string>\n</resources>\n';
  assert.deepStrictEqual(linesFor("staccato-slogan", strings, "res/values/strings.xml"), [2]);
  // UIKit's setTitle and Android's setText hand the string to the screen too (issue #1416)
  const uikit = 'titleLabel.text = "Plan. Track. Ship."\nbutton.setTitle("Plan. Track. Ship.", for: .normal)\nbutton.setTitle(nil, for: .normal)\n';
  assert.deepStrictEqual(linesFor("staccato-slogan", uikit, "PlanViewController.swift"), [1, 2]);
  const views = 'binding.title.text = "No credit card required"\nbinding.upgrade.setText("No credit card required")\nbinding.a.setText(R.string.title)\nbinding.b.setText(name)\n';
  assert.deepStrictEqual(linesFor("reassurance-note", views, "PlanActivity.kt"), [1, 2]);
});

test("the copy rules read Android toast and snackbar messages", () => {
  const src = [
    'Toast.makeText(requireContext(), "No credit card required", Toast.LENGTH_SHORT).show()',
    'Snackbar.make(binding.root, "Plan. Track. Ship.", Snackbar.LENGTH_LONG).show()',
    'scope.launch { snackbarHostState.showSnackbar("Saved \u2014 you can close this screen") }',
    'Toast.makeText(context, "Tap the button below to retry", Toast.LENGTH_LONG).show()',
    'Toast.makeText(this@MainActivity, R.string.saved, Toast.LENGTH_SHORT).show()',
    'Toast.makeText(ContextThemeWrapper(requireContext(), R.style.AppTheme), "Cancel anytime", Toast.LENGTH_SHORT).show()',
    'Snackbar.make(view, message, Snackbar.LENGTH_SHORT).show()',
    'Snackbar.make(',
    '    findViewWithTag("No spam, ever."),',
    '    "No spam, ever.",',
    '    Snackbar.LENGTH_SHORT,',
    ').show()',
    'scope.launch { snackbarHostState.showSnackbar(getString(R.string.saved)) }',
    "",
  ].join("\n");
  const found = scanSource(src, "PlanActivity.kt").map((f) => `${f.rule}:${f.line}`).sort();
  assert.deepStrictEqual(found, ["em-dash:3", "narrated-ui:4", "reassurance-note:1", "reassurance-note:10", "reassurance-note:6", "staccato-slogan:2"]);
});

test("the copy rules read a string literal written as a child", () => {
  for (const [rule, src, file] of [
    ["reassurance-note", '<p>{"No credit card required"}</p>', "Pricing.tsx"],
    ["narrated-ui", '<p>{"Tap the button below to start"}</p>', "Signup.tsx"],
    ["em-dash", '<p>{"Sync your notes \u2014 even offline"}</p>', "Hero.tsx"],
    ["staccato-slogan", "<h1>{`Plan. Track. Ship.`}</h1>", "Hero.tsx"],
    ["em-dash", '<p>{"Sync your notes \\u2014 even offline"}</p>', "Hero.tsx"],
    ["reassurance-note", '<p>{{ "No credit card required" }}</p>', "Pricing.vue"],
    ["reassurance-note", "<p>{{ 'Cancel anytime' }}</p>", "pricing.component.html"],
    ["reassurance-note", '<p>{"No credit card required"}</p>', "Pricing.svelte"],
    // SwiftUI controls take their title as the first string (issue #1428)
    ["staccato-slogan", 'Section("Plan. Track. Ship.") {\n  Text("Hi")\n}', "SettingsView.swift"],
    ["reassurance-note", 'Toggle("No spam, ever", isOn: $newsletter)', "SettingsView.swift"],
    ["narrated-ui", 'NavigationLink("Tap the link below to see plans", destination: PlansView())', "SettingsView.swift"],
    ["narrated-ui", '<p>This view shows your recent activity.</p>', "Activity.tsx"],
    ["narrated-ui", '<p>This modal lets you edit your profile.</p>', "ProfileModal.tsx"],
    ["reassurance-note", 'Link("Cancel anytime", destination: billingURL)', "SettingsView.swift"],
    ["em-dash", 'Menu("Sync your notes \u2014 even offline") {}', "NotesView.swift"],
    ["em-dash", 'Picker("Sync your notes \u2014 even offline", selection: $mode) {}', "NotesView.swift"],
  ]) {
    assert.ok(flags(rule, src, file), src);
  }

  for (const [rule, src] of [
    ["em-dash", '<code>{"a \u2014 b"}</code>'],
    ["em-dash", "<p>{`Hi ${name} \u2014 welcome`}</p>"],
    ["reassurance-note", '<p>{cond ? "No credit card required" : plan.note}</p>'],
  ]) {
    assert.ok(!flags(rule, src, "Hero.tsx"), src);
  }
  // no string title, so nothing to read (issue #1428)
  for (const [rule, src] of [
    ["em-dash", "Link(destination: url) { Label(title, systemImage: icon) }"],
    ["em-dash", "Toggle(isOn: $on) { Text(headline) }"],
  ]) {
    assert.ok(!flags(rule, src, "Hero.swift"), src);
  }
});

test("the copy rules read toast and dialog messages", () => {
  for (const [rule, src, file] of [
    ["em-dash", 'toast.success("Saved \u2014 you can close this tab");', "Settings.tsx"],
    ["reassurance-note", 'toast("No credit card required");', "Pricing.tsx"],
    ["staccato-slogan", 'this.$toast.info("Plan. Track. Ship.");', "Hero.vue"],
    ["narrated-ui", 'message.warning("Fill in the form below to continue");', "Signup.tsx"],
    ["em-dash", 'Alert.alert("Saved", "Your notes are synced \u2014 even offline");', "Notes.tsx"],
    ["reassurance-note", 'window.alert("Cancel anytime");', "Billing.js"],
    ["em-dash", '.alert("Sync failed \u2014 try again", isPresented: $failed) {}', "NotesView.swift"],
    ["reassurance-note", '.confirmationDialog("Cancel anytime", isPresented: $show) {}', "BillingView.swift"],
    ["narrated-ui", 'Alert.alert(title, "Tap the button below to retry");', "Notes.tsx"],
    ["reassurance-note", 'Alert.alert(t("billing.title"), "No credit card required");', "Billing.tsx"],
    ["reassurance-note", 'Alert.alert(isError ? "Error" : "Done", "No credit card required");', "Billing.tsx"],
    ["reassurance-note", 'Alert.alert(getTitle(user()), "No credit card required");', "Billing.tsx"],
    ["em-dash", "toast(`Use \\${name} here \u2014 then retry`);", "Notes.tsx"],
    ["em-dash", 'toast.success("Use ${name} here \u2014 then retry");', "Notes.tsx"],
  ]) {
    assert.ok(flags(rule, src, file), src);
  }

  for (const [rule, src] of [
    ["em-dash", "toast.success(`Saved ${count} notes \u2014 nice`);"],
    ["em-dash", "toast.error(t(\"saved\"));"],
    ["reassurance-note", "Alert.alert(title, message);"],
    ["reassurance-note", 'showAlert("No credit card required");'],
    ["reassurance-note", 'toast("No credit card required".replace("No", "Some"));'],
    ["em-dash", 'toast(status === "Saved \u2014 done" ? "Saved" : "Failed");'],
  ]) {
    assert.ok(!flags(rule, src, "Notes.tsx"), src);
  }
});

test("heavy-weight reads a 900 weight in a styled-components, emotion or styled-jsx template", () => {
  for(const src of [
    "const Title = styled.h1`\n  font-size: 48px;\n  font-weight: 900;\n`;\n",
    "const title = css`font-weight: 900;`;\n",
    "<style jsx>{`h1 { font-weight: 900; }`}</style>\n",
  ]) {
    assert.ok(flags("heavy-weight", src, "Hero.tsx"), src);
  }

  assert.ok(!flags("heavy-weight", "const Title = styled.h1`font-weight: 700;`;\n", "Hero.tsx"));
  assert.ok(!flags("heavy-weight", "const Mark = styled.h1`font-weight: 900;`;\n", "Logo.tsx"));
});

test("the copy rules read a string set as textContent or innerText", () => {
  for (const [rule, src, file] of [
    ["em-dash", 'status.textContent = "Saved \u2014 you can close this tab";', "settings.js"],
    ["reassurance-note", "note.innerText = 'No credit card required';", "pricing.ts"],
    ["staccato-slogan", "hero.textContent = `Plan. Track. Ship.`;", "hero.js"],
    ["narrated-ui", '<script>\n  hint.textContent = "Tap the button below to retry";\n</script>', "index.html"],
    ["reassurance-note", 'note.innerText = "No credit card required"\n// plans load later\nloadPlans()', "pricing.js"],
    ["reassurance-note", '<script>note.innerText = "No credit card required"</script>', "index.html"],
    ["reassurance-note", 'note.innerText = "No credit card required" // under the price', "pricing.js"],
  ]) {
    assert.ok(flags(rule, src, file), src);
  }

  for (const [rule, src] of [
    ["em-dash", 'if (status.textContent === "Saved \u2014 you can close this tab") done();'],
    ["em-dash", "status.textContent = `${saved} \u2014 ${total}`;"],
    ["reassurance-note", "note.innerText = copy.noCard;"],
    ["reassurance-note", 'const innerText = "No credit card required";'],
    ["reassurance-note", 'note.innerText = "No credit card required".replace(/.+/, "");'],
    ["reassurance-note", 'note.innerText = "No credit card required"\n  + suffix;'],
    ["reassurance-note", 'note.innerText = "No credit card required"\n[0]'],
  ]) {
    assert.ok(!flags(rule, src, "settings.js"), src);
  }
});

test("heavy-weight flags the first black weight in a file, on every stack", () => {
  assert.deepStrictEqual(linesFor("heavy-weight", '<h1 className="font-black">A</h1>\n<h2 className="font-black">B</h2>\n', "Orders.tsx"), [1]);
  for (const [src, file] of [
    ['Text("Orders").fontWeight(.black)', "Orders.swift"],
    ['Text("Orders").font(.system(size: 32, weight: .black))', "Orders.swift"],
    ['Text("Orders", fontWeight = FontWeight.Black)', "Orders.kt"],
    ["Text('Orders', style: TextStyle(fontWeight: FontWeight.w900))", "orders.dart"],
    ["h1 { font-weight: 900; }", "app.css"],
    ["h1 { font-weight: var(--font-weight-black); }", "app.css"],
    ["h1 { font-weight: theme(fontWeight.black); }", "legacy.css"],
    ["h1 { font-weight: theme('fontWeight.black'); }", "legacy.css"],
    ["<style>h1 { font-weight: var(--font-weight-black); }</style>", "Hero.vue"],
    ["const Title = styled.h1`font-weight: theme(fontWeight.black);`;", "Hero.tsx"],
    ['const s = StyleSheet.create({ title: { fontWeight: "900" } });', "Orders.tsx"],
    ['<TextView android:textFontWeight="900" />', "title.xml"],
    // a text appearance sets the weight as a style item (issue #1629)
    ['<resources>\n  <style name="TextAppearance.App.Headline">\n    <item name="android:textFontWeight">900</item>\n  </style>\n</resources>', "styles.xml"],
    ['<resources>\n  <style name="Title"><item name = "android:textFontWeight" >\n    900\n  </item></style>\n</resources>', "styles.xml"],
  ]) assert.ok(flags("heavy-weight", src, file), src);
  for (const [src, file] of [
    ['<h1 className="font-semibold">Orders</h1>', "Orders.tsx"],
    ['<span className="font-black">Acme</span>', "Logo.tsx"],
    ['Text("x").foregroundColor(.black)', "Orders.swift"],
    ["h1 { font-weight: 700; }", "app.css"],
    ["h1 { font-weight: var(--font-weight-extrabold); }", "app.css"],
    ["h1 { font-weight: var(--font-weight-bold); }", "app.css"],
    ["h1 { font-weight: var(--my-weight); }", "app.css"],
    ["Text('x', style: TextStyle(fontWeight: FontWeight.w700))", "orders.dart"],
    ['<TextView android:textFontWeight="700" />', "title.xml"],
    ['<resources>\n  <style name="Title"><item name="android:textFontWeight">700</item></style>\n</resources>', "styles.xml"],
    ['<resources>\n  <style name="Title"><item name="android:textStyle">bold</item><item name="fontWeight">900</item></style>\n</resources>', "styles.xml"],
  ]) assert.ok(!flags("heavy-weight", src, file), src);
});

test("a JSX {\" \"} space before a wrapped child does not end the label", () => {
  for (const [rule, src] of [
    ["vague-button", '<Button>\n  Submit{" "}\n  <ArrowRight />\n</Button>'],
    ["vague-button", '<Button>\n  <SendIcon />{" "}\n  Submit\n</Button>'],
    ["staccato-slogan", '<h1>\n  Plan. Track.{" "}\n  <span className="text-primary">Ship.</span>\n</h1>'],
    ["staccato-slogan", "<h1>\n  Plan. Track.{' '}\n  <em>Ship.</em>\n</h1>"],
    ["template-punctuation", '<Link href="/docs">\n  Read the docs{" "}\n  <ArrowRight className="ml-2 h-4 w-4" />\n</Link>'],
    ["template-punctuation", '<a href="/docs">\n  Read the docs{" "}&rarr;\n</a>'],
    ["template-punctuation", '<p>\n  {author}{" "}·{" "}{readTime}{" "}·{" "}{date}\n</p>'],
  ]) {
    assert.ok(flags(rule, src, "Hero.tsx"), src);
  }

  for (const [rule, src] of [
    ["vague-button", '<Button>\n  Submit order{" "}\n  <ArrowRight />\n</Button>'],
    ["staccato-slogan", '<p>\n  Ready? Set.{" "}\n  <b>Go.</b>\n</p>'],
    ["template-punctuation", '<Link href="/docs">\n  Next{" "}\n  <ArrowRight className="ml-2 h-4 w-4" />\n</Link>'],
    ["template-punctuation", '<p>\n  {count}{" "}\n  <span>items</span>\n</p>'],
  ]) {
    assert.ok(!flags(rule, src, "Hero.tsx"), src);
  }
});

test("heavy-weight reads a 900 weight in the font shorthand", () => {
  for(const [src, file] of [
    ["h1 { font: 900 48px/1.1 system-ui; }\n", "hero.css"],
    ["h1 { font: italic 900 48px Inter; }\n", "hero.css"],
    ['<h1 style="font: 900 48px Inter">A</h1>\n', "index.html"],
    ["<style>h1 { font: 900 3rem Inter }</style>\n", "Hero.vue"],
    ['<h1 style={{ font: "900 48px Inter" }}>A</h1>\n', "Hero.tsx"],
  ]) {
    assert.ok(flags("heavy-weight", src, file), src);
  }

  for(const [src, file] of [
    ["h1 { font: 700 48px/1.1 system-ui; }\n", "hero.css"],
    ["h1 { font-size: 900px; }\n", "hero.css"],
    ["h1 { font: 900 48px Inter; }\n", "Logo.css"],
  ]) {
    assert.ok(!flags("heavy-weight", src, file), src);
  }
});

test("heavy-weight flags SwiftUI .weight(.black), UIKit UIFont.Weight.black, and Compose FontWeight.W900 (issue #1312)", () => {
  for (const [src, file] of [
    ['Text("Orders").font(.largeTitle.weight(.black))', "Orders.swift"],
    ["label.font = .systemFont(ofSize: 34, weight: UIFont.Weight.black)", "Orders.swift"],
    ['Text("Orders", fontWeight = FontWeight.W900)', "Orders.kt"],
    // Issue #1627: Compose also builds a weight from a number.
    ['Text("Orders", fontWeight = FontWeight(900))', "Orders.kt"],
    ['Text("Orders", fontWeight = FontWeight(weight = 900))', "Orders.kt"],
  ]) assert.ok(flags("heavy-weight", src, file), src);
  for (const [src, file] of [
    ['Text("Orders").font(.title.weight(.bold))', "Orders.swift"],
    ['Text("Orders").font(.title.weight(.heavy))', "Orders.swift"],
    ['Text("Orders", fontWeight = FontWeight.W800)', "Orders.kt"],
    ['Text("Orders", fontWeight = FontWeight(700))', "Orders.kt"],
    ['Text("Orders", fontWeight = FontWeight(800))', "Orders.kt"],
    ['Text("Orders", fontWeight = FontWeight(weight = 800))', "Orders.kt"],
  ]) assert.ok(!flags("heavy-weight", src, file), src);
});

test("heavy-weight reads a black weight that the font name carries", () => {
  for(const [src, file] of [
    ['<Text style={{ fontFamily: "Inter_900Black", fontSize: 40 }}>Orders</Text>', "Orders.tsx"],
    ["const s = StyleSheet.create({ title: { fontFamily: 'Poppins-Black' } });", "Orders.tsx"],
    ['const s = StyleSheet.create({ title: { fontFamily: "Inter_900Black_Italic" } });', "Orders.tsx"],
    ['Text("Orders").font(.custom("Inter-Black", size: 40))', "Orders.swift"],
    ['label.font = UIFont(name: "Avenir-BlackOblique", size: 34)', "Orders.swift"],
    ['<TextView android:fontFamily="sans-serif-black" />', "title.xml"],
    ['<TextView android:fontFamily="@font/inter_black" />', "title.xml"],
  ]) {
    assert.ok(flags("heavy-weight", src, file), src);
  }

  for(const [src, file] of [
    ['<Text style={{ fontFamily: "Inter_800ExtraBold" }}>Orders</Text>', "Orders.tsx"],
    ['const [loaded] = useFonts({ Inter_900Black, "Inter-Black": require("./assets/Inter-Black.otf") });', "App.tsx"],
    ['<Text style={{ fontFamily: "Blackletter" }}>Orders</Text>', "Orders.tsx"],
    ['<Text style={{ fontFamily: "Inter_900Black" }}>Acme</Text>', "Logo.tsx"],
    ['Text("Orders").font(.custom("Inter-Bold", size: 40))', "Orders.swift"],
    ['enum InterFont: String { case black = "Inter-Black" }', "Fonts.swift"],
    ['<TextView android:fontFamily="sans-serif-medium" />', "title.xml"],
  ]) {
    assert.ok(!flags("heavy-weight", src, file), src);
  }
});

test("heavy-weight flags a 900 weight passed as a component prop or arbitrary class (issue #1311)", () => {
  for (const [src, file] of [
    ['<Heading fontWeight="black">Orders</Heading>', "Orders.tsx"],
    ['<Text fontWeight="900">Orders</Text>', "Orders.tsx"],
    ['<Typography variant="h4" fontWeight={900}>Orders</Typography>', "Orders.tsx"],
    ["<Title order={2} fw={900}>Orders</Title>", "Orders.tsx"],
    ['<h1 className="font-[900]">Orders</h1>', "Orders.tsx"],
    ['<h1 className="font-[950]">Orders</h1>', "Orders.tsx"],
    ["<Typography fontWeight={950}>Orders</Typography>", "Orders.tsx"],
    ["<Title fw={950}>Orders</Title>", "Orders.tsx"],
    ["const style = { fontWeight: 950 };", "Orders.tsx"],
    ['const style = { "fontWeight": 900 };', "Orders.tsx"],
    ['<Title fw="black">Orders</Title>', "Orders.tsx"],
    [".title { @apply font-[900]; }", "Orders.css"],
    [".title { @apply font-[950]; }", "Orders.css"],
  ]) assert.ok(flags("heavy-weight", src, file), src);
  for (const [src, file] of [
    ['<Heading fontWeight="bold">Orders</Heading>', "Orders.tsx"],
    ["<Typography fontWeight={700}>Orders</Typography>", "Orders.tsx"],
    ["<Title fw={700}>Orders</Title>", "Orders.tsx"],
    ['<h1 className="font-[700]">Orders</h1>', "Orders.tsx"],
    ['<Heading fontWeight="black">Acme</Heading>', "Logo.tsx"],
  ]) assert.ok(!flags("heavy-weight", src, file), src);
});

test("off-grid-spacing reads the tw- class prefix", () => {
  const lines = (src) => scanSource(src, "bulk-actions-bar.component.html", { kind: "web" }).filter((f) => f.rule === "off-grid-spacing").map((f) => f.line);
  assert.deepStrictEqual(lines('<div class="tw-flex tw-gap-[17px] tw-p-2"></div>\n'), [1]);
  // Tailwind puts the minus before the prefix
  assert.deepStrictEqual(lines('<div class="-tw-mt-[13px]"></div>\n'), [1]);
  assert.deepStrictEqual(lines('<div class="tw-p-[16px]"></div>\n'), []);
  assert.deepStrictEqual(lines('<div class="x-tw-p-[13px]"></div>\n'), []);
});

test("off-grid-spacing flags odd arbitrary pixel spacing once per file", () => {
  assert.deepStrictEqual(linesFor("off-grid-spacing", '<div className="mt-[13px]">a</div>\n<div className="gap-[7px]">b</div>\n', "Card.tsx"), [1]);
  assert.ok(flags("off-grid-spacing", '<div class="md:px-[15px]">a</div>', "card.html"));
  assert.ok(flags("off-grid-spacing", ".card { @apply -mt-[9px]; }", "card.css"));
  // the minus inside the brackets is the same negative margin (issue #1321)
  assert.deepStrictEqual(linesFor("off-grid-spacing", '<div className="mt-[-13px]">x</div>\n', "Card.tsx"), [1]);
  assert.deepStrictEqual(linesFor("off-grid-spacing", '<div className="md:ml-[-7px]">x</div>\n', "Card.tsx"), [1]);
  // a fractional pixel value of 5 or more is off the grid too (issue #1360)
  assert.deepStrictEqual(linesFor("off-grid-spacing", '<div className="mt-[13.5px]">a</div>\n<div className="gap-[6.5px]">b</div>\n', "Card.tsx"), [1]);
  assert.deepStrictEqual(linesFor("off-grid-spacing", '<div className="gap-[6.5px]">x</div>\n', "Card.tsx"), [1]);
  assert.deepStrictEqual(linesFor("off-grid-spacing", '<div className="-mt-[7.5px]">x</div>\n', "Card.tsx"), [1]);
  assert.deepStrictEqual(linesFor("off-grid-spacing", '<div className="mt-[-13.5px]">x</div>\n', "Card.tsx"), [1]);
  // a rem value is read at 16px per rem (issue #1431)
  assert.deepStrictEqual(linesFor("off-grid-spacing", '<div className="mt-[0.8125rem]">x</div>\n', "Card.tsx"), [1]);
  assert.deepStrictEqual(linesFor("off-grid-spacing", '<div className="gap-[0.4375rem]">x</div>\n', "Card.tsx"), [1]);
  assert.deepStrictEqual(linesFor("off-grid-spacing", '<div className="mt-[0.75rem] p-[1.5rem]">x</div>\n', "Card.tsx"), []);
  for (const src of [
    '<div className="mt-[14px] p-[0.5px] mt-[2.5px] gap-[4.5px]">x</div>',
    '<div className="top-[13.5px] w-[6.5px]">x</div>',
  ]) assert.ok(!flags("off-grid-spacing", src, "Card.tsx"), src);
  for (const src of [
    '<div className="mt-[12px] gap-[2px] -mt-[1px] p-[3px]">x</div>',
    '<div className="top-[13px] left-[7px] w-[13px] max-w-[13px] translate-y-[1px]">x</div>',
    '<div className="mt-3 gap-2">x</div>',
    '<div className="mt-[-12px] mt-[-1px] top-[-13px]">x</div>',
  ]) assert.ok(!flags("off-grid-spacing", src, "Card.tsx"), src);
});

test("count-up flags numbers that tick up from zero on load, not live changes", () => {
  for (const src of [
    '<CountUp end={10000} suffix="+" />',
    "<NumberTicker value={2500} />",
    "const { countUp } = useCountUp({ ref: counterRef, end: 1234 });",
    'new CountUp("users", 5000).start();',
    "const rounded = useTransform(count, Math.round);",
    "const display = useTransform(count, (v) => Math.round(v));",
    "useEffect(() => { animate(0, total, { duration: 2, onUpdate: (v) => setShown(v) }); }, []);",
    "<CountTo startVal={0} endVal={total} />",
  ]) assert.ok(flags("count-up", src, "Stats.tsx"), src);
  for (const src of [
    "<CountUp start={prev} end={total} />",
    "<CountTo startVal={prev} endVal={total} />",
    "<CountTo startVal={50} endVal={100} />",
    '<CountUp start="10" end={100} />',
    '<count-up :start="previous" :end="current" />',
    "<CountUp end={total} preserveValue />",
    'import CountUp from "react-countup";',
    "<Counter value={cart.length} />",
    "const x = useTransform(scrollY, [0, 100], [1, 0]);",
  ]) assert.ok(!flags("count-up", src, "Stats.tsx"), src);
  // vue-count-to (issue #1361)
  const vue = (tag) => `<template>\n  ${tag}\n</template>\n`;
  for (const tag of [
    '<count-to :startVal="0" :endVal="12000" :duration="2000" />',
    '<CountTo :start-val="0" :end-val="12000" />',
    '<count-to :endVal="500" />',
  ]) {
    assert.ok(flags("count-up", vue(tag), "Stats.vue"), tag);
  }

  for (const tag of [
    '<count-to :startVal="previous" :endVal="current" />',
    '<CountTo :start-val="last" :end-val="total" />',
  ]) {
    assert.ok(!flags("count-up", vue(tag), "Stats.vue"), tag);
  }
});

test("count-up leaves a number that moves from its last value alone", () => {
  const shown = "const shown = useTransform(spring, (v) => Math.round(v).toLocaleString());\n";
  for(const src of [
    "<NumberTicker value={total} startValue={previous} />",
    'import { AnimatedCounter } from "react-animated-counter";\n<AnimatedCounter value={balance} />;',
    `const spring = useSpring(value, { damping: 15 });\n${shown}useEffect(() => { spring.set(value); }, [value]);`,
    `const raw = useMotionValue<number>(props.total);\nconst spring = useSpring(raw);\n${shown}useEffect(() => raw.set(props.total));`,
    `const spring = useMotionValue(value);\n${shown}useEffect(() => { animate(spring, value, { duration: 1 }); }, [value]);`,
  ]) {
    assert.ok(!flags("count-up", src, "Stats.tsx"), src);
  }

  for(const src of [
    "<NumberTicker value={total} startValue={0} />",
    'import { AnimatedCounter } from "./animated-counter";\n<AnimatedCounter value={balance} />;',
    `const spring = useSpring(0);\n${shown}useEffect(() => { spring.set(value); }, [value]);`,
    `const raw = useMotionValue(0);\nconst spring = useSpring(raw);\n${shown}useEffect(() => raw.set(value));`,
    `const spring = useMotionValue(from);\n${shown}useEffect(() => { animate(spring, to, { duration: 1 }); }, []);`,
  ]) {
    assert.ok(flags("count-up", src, "Stats.tsx"), src);
  }
});

test("count-up leaves a Motion tween that drives a progress, a style or the scroll position alone", () => {
  for(const src of [
    "animate(0, 1, { duration: 0.6, onUpdate: (t) => setPath(mix(t)) });",
    "animate(0, -width, { onUpdate: (v) => setOffset(v) });",
    "animate(0, 100, { onUpdate: (v) => { bar.style.width = `${v}%`; } });",
    "animate(0, offset, { onUpdate: (v) => window.scrollTo(0, v) });",
  ]) {
    assert.ok(!flags("count-up", src, "Stats.tsx"), src);
  }

  for(const src of [
    "animate(0, 100, { onUpdate: (v) => setPercent(Math.round(v)) });",
    "animate(0, 1200, { onUpdate(v) { node.textContent = v.toFixed(0); node.style.opacity = 1; } });",
    "animate(0, 10, { onUpdate: (v) => setShown(v) });\nbar.style.width = 0;",
  ]) {
    assert.ok(flags("count-up", src, "Stats.tsx"), src);
  }
});

test("count-up flags a GSAP or anime.js tween of the text up from zero", () => {
  for (const src of [
    'gsap.from(".stat", { textContent: 0, duration: 2, snap: { textContent: 1 }, stagger: 0.2 });',
    "gsap.fromTo(el, { innerText: 0 }, { innerText: 1200, duration: 2, snap: { innerText: 1 } });",
    'anime({ targets: el, innerHTML: [0, 1200], round: 1, easing: "linear" });',
    "animate(el, { innerHTML: [0, 1200], modifier: utils.round(0) });",
  ]) {
    assert.ok(flags("count-up", src, "Stats.tsx"), src);
  }

  for (const src of [
    "gsap.to(el, { innerText: 1200, duration: 2, snap: { innerText: 1 } });",
    "gsap.from(el, { innerText: prev, snap: { innerText: 1 } });",
    "gsap.fromTo(el, { innerText: 40 }, { innerText: 80, snap: { innerText: 1 } });",
    "gsap.from(card, { opacity: 0, y: 20 });",
    "anime({ targets: el, translateX: [0, 250] });",
    "const t = { textContent: [0, 1] };",
  ]) {
    assert.ok(!flags("count-up", src, "Stats.tsx"), src);
  }
});

test("count-up reads a counter written by hand with requestAnimationFrame, setInterval or setTimeout", () => {
  const frame = (write) => `const tick = (now) => {\n  const progress = Math.min((now - began) / 2000, 1);\n  ${write}\n  if (progress < 1) requestAnimationFrame(tick);\n};\nrequestAnimationFrame(tick);\n`;
  for(const write of [
    "setCount(Math.floor(progress * end));",
    "setDisplayValue(Math.round(easeOut(progress) * target));",
    "setCount(Math.floor(5000 * (1 - Math.pow(1 - progress, 3))));",
    "el.textContent = Math.floor(progress * target).toLocaleString();",
    "el.innerText = `${Math.ceil(progress * target)}+`;",
  ]) {
    assert.deepStrictEqual(linesFor("count-up", frame(write), "Stats.tsx"), [3], write);
  }

  assert.deepStrictEqual(linesFor("count-up", "let shown = 0;\nconst step = end / 60;\nconst timer = setInterval(() => {\n  shown += step;\n  setCount(Math.floor(shown));\n  if (shown >= end) clearInterval(timer);\n}, 16);\n", "Stats.tsx"), [5]);
  assert.deepStrictEqual(linesFor("count-up", '<b class="stat" data-goal="900">0</b>\n<script>\nconst grow = () => {\n  const shown = +stat.innerText;\n  const step = stat.dataset.goal / 100;\n  stat.innerText = Math.ceil(shown + step);\n  setTimeout(grow, 10);\n};\n</script>\n', "a.html"), [6]);

  for(const write of [
    "setCount(Math.round(from + (to - from) * progress));",
    "setValue(Math.round(progress * 100));",
    "setShown(Math.floor(progress * text.length));",
    "setAngle(Math.round(progress * turn));",
    "el.textContent = Math.round(bytes / 1024);",
  ]) {
    assert.deepStrictEqual(linesFor("count-up", frame(write), "Stats.tsx"), [], write);
  }

  for(const src of [
    "setCount(Math.round(price * amount));",
    "setInterval(() => setCount(Math.floor((Date.now() - began) / 1000)), 1000);",
    "let left = 60;\nsetInterval(() => {\n  left -= 1 / 60;\n  el.textContent = Math.ceil(left);\n}, 16);",
    "let shown = previous;\nconst step = (next - previous) / 60;\nsetInterval(() => {\n  shown += step;\n  setCount(Math.floor(shown));\n}, 16);",
    "let seconds = 0;\nsetInterval(() => {\n  seconds += 1;\n  el.textContent = Math.floor(seconds);\n}, 1000);",
  ]) {
    assert.deepStrictEqual(linesFor("count-up", src, "Stats.tsx"), [], src);
  }
});

test("count-up skips useCountUp with preserveValue or non-zero start and new CountUp with non-zero startVal (issue #1313)", () => {
  for (const src of [
    "useCountUp({ ref, end: 1234 });",
    "useCountUp({ ref, start: 0, end: 1234 });",
    'new CountUp("users", 5000).start();',
    "new CountUp(el, total, { startVal: 0 }).start();",
  ]) assert.ok(flags("count-up", src, "Stats.tsx"), src);
  for (const src of [
    "useCountUp({ ref, start: previous, end: total });",
    "useCountUp({ ref, end: total, preserveValue: true });",
    "const counter = new CountUp(el, total, { startVal: previous });",
  ]) assert.ok(!flags("count-up", src, "Stats.tsx"), src);
});

test("template-punctuation reads an arrow icon component after a link or button label", () => {
  for (const src of [
    '<a href="/docs">Read the docs <ArrowRight className="ml-2 h-4 w-4" /></a>',
    '<Button>Get started<ArrowRightIcon className="size-4" /></Button>',
    '<Link href="/pricing"><span>See pricing</span> <HiOutlineArrowNarrowRight /></Link>',
    '<button>Book a demo <Icons.ArrowRight /></button>',
    '<a href="/docs">Read the docs <ArrowRight onClick={() => track()} /></a>',
    '<Button>See plans <ChevronRight data-active={count > 0} /></Button>',
  ]) assert.deepStrictEqual(linesFor("template-punctuation", src, "Hero.tsx"), [1], src);
  for (const src of [
    '<button aria-label="Next slide"><ArrowRight /></button>',
    "<Button>Next <ChevronRight /></Button>",
    '<a href="https://github.com/x">GitHub <ArrowUpRight /></a>',
    '<a href="/docs"><ArrowRight /> Read the docs</a>',
    "<p>Read the docs <ArrowRight /></p>",
  ]) assert.deepStrictEqual(linesFor("template-punctuation", src, "Hero.tsx"), [], src);
});

test("em-dash reads a non-breaking space entity next to the dash", () => {
  const lines = (src) => scanSource(src, "tagline.html", { kind: "web" }).filter((f) => f.rule === "em-dash").map((f) => f.line);
  assert.deepStrictEqual(lines("<p>Your week —&nbsp;sorted</p>\n"), [1]);
  assert.deepStrictEqual(lines("<p>Your week&#160;&mdash;&#160;sorted</p>\n"), [1]);
  assert.deepStrictEqual(lines("<p>Your week&#xA0;—&#xa0;sorted</p>\n"), [1]);
  // the word after the dash in its own element
  assert.deepStrictEqual(lines("<p>Ship faster —&nbsp;<strong>no config</strong></p>\n"), [1]);
  // an en dash range stays quiet
  assert.deepStrictEqual(lines("<p>Pages 10&nbsp;–&nbsp;20</p>\n"), []);
});

test("em-dash flags an em dash between words in short interface copy", () => {
  for (const [src, file] of [
    ["<p>Fast deploys — no config.</p>", "Hero.tsx"],
    ["<p>Fast deploys &mdash; no config.</p>", "index.html"],
    ['<Card description="Ship faster — without the chaos" />', "Hero.tsx"],
    ['"hero_title" = "Your week — sorted";', "Localizable.strings"],
    ['<string name="tagline">Your week — sorted</string>', "strings.xml"],
  ]) assert.ok(flags("em-dash", `${file === "strings.xml" ? '<resources xmlns:android="http://schemas.android.com/apk/res/android">' : ""}${src}${file === "strings.xml" ? "</resources>" : ""}`, file), src);
  for (const [src, file] of [
    ['<td>{value ?? "—"}</td>', "Table.tsx"],
    ["<td>—</td>", "Table.tsx"],
    ["<p>Open 9–5</p>", "Hours.tsx"],
    ["<title>About — Acme</title>", "about.html"],
    ["<p>— Jane, CEO</p>", "Quote.tsx"],
    ["// Fast — simple\nconst a = 1;", "a.ts"],
    ["const description = 'Build apps — fast';", "page.ts"],
    ["export default { description: 'Weekly digest — traffic and feedback' };", "prompt.ts"],
    ["<blockquote>Good tools stay out of the way — mostly.</blockquote>", "Post.tsx"],
    [`<p>${"Long article prose that runs on and on, ".repeat(5)}and then — at last — it ends.</p>`, "Post.tsx"],
  ]) assert.ok(!flags("em-dash", src, file), src);

  // an escaped dash in a string literal (issue #1349)
  const esc = "\\u" + "2014";
  for (const [src, file] of [
    ['Text("Sync your notes \\u{2014} even offline")', "Sync.swift"],
    [`Text("Sync your notes ${esc} even offline")`, "Sync.kt"],
    [`Text('Sync your notes ${esc} even offline')`, "sync.dart"],
    [`<Button title={"Sync your notes ${esc} even offline"} onPress={sync} />`, "Sync.tsx"],
  ]) {
    assert.ok(flags("em-dash", src, file), src);
  }

  for (const [src, file] of [
    [`Text("${esc}")`, "Lone.kt"],
    [`<p>Sync ${esc} offline</p>`, "Sync.tsx"],
    [`<Button title="Sync ${esc} offline" />`, "Sync.tsx"],
  ]) {
    assert.ok(!flags("em-dash", src, file), src);
  }
});

test("em-dash leaves the dash Cyrillic grammar needs alone", () => {
  for (const [src, file] of [
    ['"subheading" = "Вікіпедія — це спільний проєкт";', "uk.lproj/Localizable.strings"],
    ['"proverb" = "Время — деньги";', "ru.lproj/Localizable.strings"],
    ["<p>Москва — столица России</p>", "About.tsx"],
    ['"sale" = "Скидка 50% — только сегодня";', "ru.lproj/Localizable.strings"],
    [`<p>Скидка${" ".repeat(41)}50% — только сегодня</p>`, "Sale.tsx"],
    ["<p>Скидка&nbsp;50% — только сегодня</p>", "sale.html"],
    ['"about" = "Acme Notes — это заметки для всей команды";', "ru.lproj/Localizable.strings"],
    ['<resources><string name="language">%1$s — язык вашего телефона</string></resources>', "res/values-ru/strings.xml"],
    ["<p>Перенос из Chrome&nbsp;— в один клик</p>", "import.html"],
    ['{"about": "Acme \\u2014 \\u044d\\u0442\\u043e сервис"}', "lib/l10n/app_ru.arb"],
  ]) assert.ok(!flags("em-dash", src, file), src);
  for (const [src, file] of [
    ['"hero" = "Your week — sorted";', "en.lproj/Localizable.strings"],
    ["<p>Fast deploys — no config.</p>", "Hero.tsx"],
    ["<p>Ship fast — Быстро</p>", "Hero.tsx"],
    ['"status" = "%1$@ failed — still showing %2$@";', "ru.lproj/Localizable.strings"],
  ]) assert.ok(flags("em-dash", src, file), src);
  // a Cyrillic dash first does not hide a later English one in the same text
  assert.deepStrictEqual(scanSource("<p>\n  Время — деньги,\n  fast deploys — no config\n</p>\n", "Hero.tsx").filter((f) => f.rule === "em-dash").map((f) => f.line), [3]);
});

test("em-dash reads the \\u2014 escape in Android string resources", () => {
  const lines = (src, file = "res/values/strings.xml") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "em-dash").map((f) => f.line);
  assert.deepStrictEqual(lines('<resources>\n  <string name="tagline">Fast \\u2014 and free</string>\n</resources>\n'), [2]);
  assert.deepStrictEqual(lines('<resources>\n  <string-array name="steps">\n    <item>Sync \\u2014 then share</item>\n  </string-array>\n</resources>\n'), [3]);
  assert.deepStrictEqual(lines('<TextView xmlns:android="http://schemas.android.com/apk/res/android" android:text="Fast \\u2014 and free" />\n', "res/layout/main.xml"), [1]);
  // Cyrillic grammar and other XML files stay quiet
  assert.deepStrictEqual(lines('<resources>\n  <string name="sale">Скидка 50% \\u2014 только</string>\n</resources>\n'), []);
  assert.deepStrictEqual(lines("<config><note>Fast \\u2014 and free</note></config>\n", "res/xml/config.xml"), []);
});

test("em-dash leaves the dash Chinese and Japanese punctuation uses alone", () => {
  for (const [src, file] of [
    ['"report-subject" = "問題報告 — 捐款提醒";', "zh-hant.lproj/Localizable.strings"],
    ['"subtitle" = "ウィキペディアは人間による構築を継続します—世界中のボランティアが参加します";', "ja.lproj/Localizable.strings"],
    ["<p>カタログ — 新着</p>", "About.tsx"],
    ['<resources>\n  <string name="title">设置 — 通知</string>\n</resources>\n', "res/values-zh/strings.xml"],
    ["<p>スーパー — 新着</p>", "About.tsx"],
    ["<p>人々 — 世界</p>", "About.tsx"],
    ["<p>𠮷 — 世界</p>", "About.tsx"],
  ]) assert.ok(!flags("em-dash", src, file), src);
  for (const [src, file] of [
    ['<resources>\n  <string name="title">Settings — notifications</string>\n</resources>\n', "res/values/strings.xml"],
    ["<p>Ship fast — 快速</p>", "Hero.tsx"],
    ['"hero" = "Your week — sorted";', "en.lproj/Localizable.strings"],
  ]) assert.ok(flags("em-dash", src, file), src);
});

test("em-dash reads the \\u2014 escape in Flutter, Xcode and iOS string resources", () => {
  const lines = (src, file) => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "em-dash").map((f) => f.line);
  assert.deepStrictEqual(lines('{\n  "tagline": "Fast \\u2014 and free"\n}\n', "lib/l10n/app_en.arb"), [2]);
  assert.deepStrictEqual(lines('"tagline" = "Fast \\u2014 and free";\n', "en.lproj/Localizable.strings"), [1]);
  assert.deepStrictEqual(lines('{\n  "strings": {\n    "tagline": { "localizations": { "en": { "stringUnit": { "value": "Fast \\u2014 and free" } } } }\n  }\n}\n', "Localizable.xcstrings"), [3]);
  // Cyrillic grammar and an en dash range stay quiet
  assert.deepStrictEqual(lines('{\n  "sale": "\\u0421\\u043a\\u0438\\u0434\\u043a\\u0430 50% \\u2014 \\u0442\\u043e\\u043b\\u044c\\u043a\\u043e"\n}\n', "lib/l10n/app_ru.arb"), []);
  assert.deepStrictEqual(lines('{\n  "sale": "Скидка 50% \\u2014 только",\n  "pages": "Pages 1\\u20132"\n}\n', "lib/l10n/app_ru.arb"), []);
});

test("em-dash flags a dash right before an inline tag or expression (issue #1315)", () => {
  for (const [src, file] of [
    ['<p>Ship faster &mdash; <span className="text-primary">without the chaos</span></p>', "Hero.tsx"],
    ["<p>Ship faster — <strong>no config</strong></p>", "Hero.tsx"],
    ["<p>Ship faster &mdash; {tagline}</p>", "Hero.tsx"],
  ]) assert.ok(flags("em-dash", src, file), src);
  for (const [src, file] of [
    ["<td>&mdash;</td>", "Table.tsx"],
    ["<p>Ship faster &mdash;</p>", "Hero.tsx"],
  ]) assert.ok(!flags("em-dash", src, file), src);
});

test("default-accent reads the tw- class prefix", () => {
  const lines = (src) => scanSource(src, "button.component.html", { kind: "web" }).filter((f) => f.rule === "default-accent").map((f) => f.line);
  assert.deepStrictEqual(lines('<button class="tw-bg-indigo-600 tw-text-white">Save</button>\n'), [1]);
  assert.deepStrictEqual(lines('<button class="hover:tw-bg-indigo-600">Save</button>\n'), [1]);
  // a prefixed gradient keeps its exemption, and another hue stays quiet
  assert.deepStrictEqual(lines('<button class="tw-bg-indigo-600 tw-bg-gradient-to-r tw-from-indigo-500">Save</button>\n'), []);
  assert.deepStrictEqual(lines('<button class="tw-bg-blue-600">Save</button>\n'), []);
});

test("default-accent flags Tailwind's indigo or violet as the accent, once per file", () => {
  const yes = [
    [":root {\n  --primary: #4f46e5;\n}\n", "theme.css", 2],
    [":root { --accent: #4b3ff0; }\n", "theme.css"],
    [":root { --color-primary: #7c3aed; }\n", "app.css"],
    [":root { --primary: 243 75% 59%; }\n", "globals.css"],
    ["@theme { --color-brand: oklch(0.511 0.262 276.966); }\n", "app.css"],
    [":root { --primary-600: #6d28d9; }\n", "tokens.scss"],
    [".btn-primary { background: #7c3aed; color: #fff; }\n", "site.css"],
    [".btn-primary {\n  @apply rounded-md bg-indigo-600 px-4 py-2 text-white;\n}\n", "app.css", 2],
    [".cta {\n  @apply bg-violet-500 text-white;\n}\n", "app.css", 2],
    ["button {\n  @apply bg-[#4f46e5] text-white;\n}\n", "app.css", 2],
    ["<template><button>Go</button></template>\n<style>\n.btn-primary {\n  @apply bg-indigo-600;\n}\n</style>\n", "Btn.vue", 4],
    ["<button>Go</button>\n<style>\n.btn {\n  @apply bg-violet-600;\n}\n</style>\n", "Btn.svelte", 4],
    [":root { --x: #6366f1; }\n.cta { background-color: var(--x); }\n", "site.css", 2],
    [".btn-primary { background-color: var(--color-indigo-600); }\n", "app.css"],
    [":root { --primary: var(--color-violet-600); }\n", "theme.css"],
    [":root { --accent: var(--color-purple-700); }\n", "theme.css"],
    [":root { --brand: var(--color-indigo-500); }\n", "theme.css"],
    [".btn-primary { background-color: theme(colors.indigo.600); }\n", "legacy.css"],
    [".btn-primary { background-color: theme('colors.violet.500'); }\n", "legacy.css"],
    [".btn-primary { background-color: theme(--color-indigo-600); }\n", "v4.css"],
    ['<html><head><meta name="theme-color" content="#4f46e5"></head></html>\n', "index.html"],
    ['<meta content="#9333ea" name="theme-color" />\n', "index.html"],
    ['<meta name="theme-color" content="#4f46e5" />\n', "_document.tsx"],
    ['<meta name={"theme-color"} content={"#9333ea"} />\n', "root.tsx"],
    ['<button className="rounded-md bg-indigo-600 px-4 py-2 text-white">Save</button>\n', "Form.tsx"],
    ['<button onClick={() => save()} className="rounded-md bg-indigo-600 px-4 py-2 text-white">Save</button>\n', "Form.tsx"],
    ['<a href="/signup" class="rounded-lg bg-violet-600 px-5 py-3 text-white">Start</a>\n', "index.html"],
    ['<span className="btn bg-[#4f46e5] text-white">Go</span>\n', "Hero.tsx"],
    ['<template><button :class="[\'bg-indigo-600\', size]">Save</button></template>\n', "Btn.vue"],
    ['<button [ngClass]="{ \'bg-violet-600\': primary }">Save</button>\n', "btn.component.html"],
    ['<button class:bg-indigo-600={primary}>Save</button>\n', "Btn.svelte"],
    ['<a [class.bg-violet-600]="primary" href="/go">Go</a>\n', "btn.component.html"],
    ['<button style={{ backgroundColor: "#4f46e5" }}>Save</button>\n', "Btn.tsx"],
    ['<button style="background-color: #4f46e5">Save</button>\n', "btn.html"],
    ['<button className="bg-[rgb(79,70,229)] text-white">Save</button>\n', "Rgb.tsx"],
    ['<button className="bg-[hsl(243,75%,59%)] text-white">Save</button>\n', "Hsl.tsx"],
    ['<button className="bg-[oklch(51.1%_0.262_276.966)] text-white">Save</button>\n', "Oklch.tsx"],
    ['export const viewport = { themeColor: "#4f46e5" };\n', "layout.tsx"],
    ['module.exports = { theme: { extend: { colors: { primary: "#6366f1" } } } };\n', "tailwind.config.js"],
    ["const GlobalStyle = createGlobalStyle`:root { --brand: #8b5cf6; }`;\n", "GlobalStyle.ts"],
    ['export const buttonVariants = cva("inline-flex", {\n  variants: {\n    variant: {\n      default: "bg-indigo-600 text-white",\n    },\n  },\n});\n', "button.tsx", 4],
    ['const btn = tv({ base: "bg-violet-600 text-white" });\n', "button.ts"],
  ];
  for (const [src, file, line = 1] of yes) assert.deepStrictEqual(linesFor("default-accent", src, file), [line], src);
  const page = '<meta name="theme-color" content="#4b3ff0">\n<style>\n:root { --primary: #4b3ff0; }\n.btn { background: var(--primary); }\n</style>\n<button class="btn bg-indigo-600">Go</button>\n';
  assert.deepStrictEqual(linesFor("default-accent", page, "index.html"), [1]);
});

test("default-accent reads an accent token written as RGB channels", () => {
  assert.deepStrictEqual(linesFor("default-accent", ":root {\n  --color-primary: 99 102 241;\n}\n", "app.css"), [2]);
  assert.deepStrictEqual(linesFor("default-accent", ":root { --primary-rgb: 99, 102, 241; }\n", "theme.css"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", ":root { --brand: 79 70 229; }\n.btn { background: rgb(var(--brand) / 0.9); }\n", "theme.css"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", ":root { --color-primary: 37 99 235; --accent-rgb: 15, 118, 110; }\n", "app.css"), []);
  assert.deepStrictEqual(linesFor("default-accent", ":root { --accent: 99 102; --primary: 99 102 241 12; --main: 990 102 241; }\n", "app.css"), []);
});

test("default-accent reads the accent setting of a component library", () => {
  for(const name of ["bs-primary", "el-color-primary", "ion-color-primary", "ifm-color-primary", "sl-color-accent", "vp-c-brand-1", "md-sys-color-primary", "mat-sys-primary", "p-primary-color", "pico-primary", "ui-primary"]) {
    assert.deepStrictEqual(linesFor("default-accent", `:root {\n  --${name}: #4f46e5;\n}\n`, "theme.css"), [2], name);
  }
  assert.deepStrictEqual(linesFor("default-accent", ":root { --bs-primary-rgb: 99, 102, 241; }\n", "theme.css"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", '<ConfigProvider theme={{ token: { colorPrimary: "#6366f1" } }}>\n', "App.tsx"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", 'const themeOverrides = { common: { primaryColor: "#6366f1" } };\n', "theme.ts"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", "export default defineAppConfig({\n  ui: { colors: { primary: 'indigo', neutral: 'slate' } },\n})\n", "app.config.ts"), [2]);
  assert.deepStrictEqual(linesFor("default-accent", "const preset = definePreset(Aura, {\n  semantic: {\n    primary: { 50: '{indigo.50}', 500: '{indigo.500}', 950: '{indigo.950}' },\n  },\n});\n", "theme.ts"), [3]);
  assert.deepStrictEqual(linesFor("default-accent", ":root { --bs-secondary: #4f46e5; --text-primary: #4f46e5; --el-color-primary-light-9: #4f46e5; --bs-primary: #0d6efd; }\n", "theme.css"), []);
  assert.deepStrictEqual(linesFor("default-accent", "export default defineAppConfig({ ui: { colors: { primary: 'blue', info: 'indigo' } } })\n", "app.config.ts"), []);
  assert.deepStrictEqual(linesFor("default-accent", "const outfit = { primary: 'violet', trim: 'gold' };\n", "outfit.ts"), []);
  assert.deepStrictEqual(linesFor("default-accent", "const preset = definePreset(Aura, { semantic: { primary: { 50: '{blue.50}', 500: '{blue.500}' }, info: { 500: '{indigo.500}' } } });\n", "theme.ts"), []);
});

test("default-accent reads the accent a Tailwind config names", () => {
  const config = (colors) => `module.exports = {\n  theme: { extend: { colors: {\n    ${colors}\n  } } },\n};\n`;
  const lines = (colors) => linesFor("default-accent", config(colors), "tailwind.config.js");
  assert.deepStrictEqual(lines('primary: { DEFAULT: "#6366f1", dark: "#4f46e5" },'), [3]);
  assert.deepStrictEqual(lines("brand: {\n      50: '#eef2ff',\n      500: '#6366f1',\n      900: '#312e81',\n    },"), [3]);
  assert.deepStrictEqual(lines("primary: colors.indigo,"), [3]);
  assert.deepStrictEqual(lines("accent: colors.violet[600],"), [3]);
  assert.deepStrictEqual(lines("primary: { DEFAULT: colors.indigo[500], foreground: colors.white },"), [3]);
  assert.deepStrictEqual(lines('brand: {\n      primary: "#6366f1",\n      secondary: "#a855f7",\n    },'), [4]);
  for(const colors of [
    "primary: colors.blue,", "secondary: colors.indigo,", "accent: colors.indigo[100],",
    'primary: { DEFAULT: "#0f766e", hover: "#4f46e5" },',
    'primary: { 50: "#eff6ff", 500: "#3b82f6" }, chart: { 500: "#6366f1" },',
    'primary: { DEFAULT: "hsl(var(--primary))" },',
  ]) {
    assert.deepStrictEqual(lines(colors), [], colors);
  }
  assert.deepStrictEqual(linesFor("default-accent", "const colors = { purple: \"#4a044e\" };\nexport const theme = { primary: colors.purple };\n", "theme.ts"), []);
});

test("default-accent reads a button class list longer than 300 characters", () => {
  const classes = "cursor-pointer text-white disabled:opacity-80 disabled:cursor-not-allowed h-[52px] px-[20px] items-center justify-center bg-[#612BD3] flex rounded-[10px] mobile:h-[44px] mobile:rounded-[8px] mobile:font-[600] mobile:disabled:opacity-100 mobile:disabled:bg-btnSimple mobile:disabled:text-textItemBlur";
  const src = (list) => `<button\n  onClick={addMedia}\n  className="${list}"\n>\n  Add\n</button>\n`;
  assert.deepStrictEqual(linesFor("default-accent", src(classes), "Media.tsx"), [3]);
  // one more class takes it past 300 characters, with the color moved to the end
  const longer = (color) => `${classes.replace(" bg-[#612BD3]", "")} mobile:w-full ${color}`;
  assert.ok(longer("bg-[#612BD3]").indexOf("bg-[#612BD3]") > 300);
  assert.deepStrictEqual(linesFor("default-accent", src(longer("bg-[#612BD3]")), "Media.tsx"), [3]);
  assert.deepStrictEqual(linesFor("default-accent", src(longer("bg-[#111827]")), "Media.tsx"), []);
  // only a class attribute may be that long
  const words = "word ".repeat(84);
  assert.deepStrictEqual(linesFor("default-accent", `<p>A 5" screen ${words}<button class="bg-indigo-600 text-white">Buy</button></p>\n`, "index.html"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", `<button title="${words}bg-indigo-600">Buy</button>\n`, "index.html"), []);
});

test("default-accent reads a button whose long onClick handler comes before its class", () => {
  const handler = "onClick={() => {\n" + "  const value = parseInt(customValue, 10);\n  if (value > 0) {\n    handleSelectDelay(value);\n    setCustomValue('');\n    setOpen(false);\n    track('delay_custom', { value });\n  }\n".split("\n").map((l) => " ".repeat(18) + l).join("\n") + "}}";
  const src = `<button\n  ${handler}\n  className="h-8 rounded bg-[#612BD3] text-white"\n>\n  Set\n</button>\n`;
  assert.deepStrictEqual(linesFor("default-accent", src, "Delay.tsx"), [src.split("\n").findIndex((l) => l.includes("className")) + 1]);
  // the class of a tag after a closed button is not the button's
  assert.deepStrictEqual(linesFor("default-accent", `<button\n  ${handler}\n>\n  Set\n</button>\n<div className="h-8 bg-[#612BD3]" />\n`, "Delay.tsx"), []);
});

test("default-accent knows motion buttons, named button components, and submit inputs as buttons", () => {
  const accent = "rounded-md bg-indigo-600 px-4 text-white";
  for(const tag of ["motion.button", "motion.a", "Menu.Button", "MenuButton", "SubmitButton", "NavLink", "AlertDialogAction", "UButton", "v-btn", "el-button"]) {
    assert.deepStrictEqual(linesFor("default-accent", `<${tag} className="${accent}">Save</${tag}>\n`, "Form.tsx"), [1], tag);
  }
  assert.deepStrictEqual(linesFor("default-accent", `<form>\n  <input type="submit" value="Save" class="${accent}">\n</form>\n`, "edit.html"), [2]);
  assert.deepStrictEqual(linesFor("default-accent", `<input class="${accent}" type="button" value="Save">\n`, "edit.html"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", 'input[type="submit"] { background: #4f46e5; }\n', "forms.css"), [1]);
  for(const tag of ["motion.div", "ButtonGroup", "button-group", "LinkPreview", "Permalink", "section"]) {
    assert.deepStrictEqual(linesFor("default-accent", `<${tag} className="${accent}">Save</${tag}>\n`, "Form.tsx"), [], tag);
  }
  assert.deepStrictEqual(linesFor("default-accent", `<input type="range" class="${accent}">\n<input type="checkbox" class="${accent}">\n`, "edit.html"), []);
  assert.deepStrictEqual(linesFor("default-accent", 'input[type="checkbox"]:checked { background: #4f46e5; }\n', "forms.css"), []);
});

test("default-accent reads an accent after a neutral arbitrary color in the same class string", () => {
  assert.deepStrictEqual(linesFor("default-accent", '<button className="h-9 rounded hover:bg-[#5520CB] bg-[#612BD3] text-white">Set</button>\n', "Delay.tsx"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", '<button className="h-9 rounded bg-[#111827] dark:bg-[#4f46e5] text-white">Set</button>\n', "Delay.tsx"), [1]);
  // two neutral colors stay quiet
  assert.deepStrictEqual(linesFor("default-accent", '<button className="h-9 rounded bg-[#111827] hover:bg-[#1f2937] text-white">Set</button>\n', "Delay.tsx"), []);
});

test("default-accent reads a button in a js file's style block (issue #621)", () => {
  // The same rule in a .css file reports; a <style> block in a .tsx file did not.
  assert.ok(flags("default-accent", "<style>.btn { background: #6366f1; }</style>", "A.tsx"));
  // A neutral color, a non-button selector and the jsx class form keep their behaviour.
  assert.ok(!flags("default-accent", "<style>.btn { background: #888; }</style>", "A.tsx"));
  assert.ok(!flags("default-accent", "<style>.box { background: #6366f1; }</style>", "A.tsx"));
  assert.ok(flags("default-accent", '<button className="bg-indigo-600">x</button>', "A.tsx"));
  assert.ok(flags("default-accent", ".btn { background: #6366f1; }", "a.css"));
  // Tagged CSS templates retain selector line numbers and style their button owner (issue #1764).
  const styled = 'import styled from "styled-components";\n\n';
  assert.deepStrictEqual(linesFor("default-accent", styled + 'const Button = styled.button`\n  background: #4f46e5;\n`;', "Button.tsx"), [3]);
  assert.deepStrictEqual(linesFor("default-accent", styled + 'const Action = styled(Button)`background: #4f46e5;`;', "Action.tsx"), [3]);
  assert.deepStrictEqual(linesFor("default-accent", styled + 'const Actions = styled.div`\n  .btn-primary {\n    background: #4f46e5;\n  }\n`;', "Actions.tsx"), [4]);
  assert.deepStrictEqual(linesFor("default-accent", styled + 'const Panel = styled.div`background: #4f46e5;`;', "Panel.tsx"), []);
  assert.deepStrictEqual(linesFor("default-accent", styled + 'const Panel = styled.button`.example { background: #4f46e5; }`;', "Panel.tsx"), []);
  const emotion = 'import { css } from "@emotion/react";\nconst styles = css`\n  .btn-primary { background: #4f46e5; }\n`;';
  assert.deepStrictEqual(linesFor("default-accent", emotion, "Styles.tsx"), [3]);
});

test("default-accent accepts styled generics and attrs chains (issue #1764 review)", () => {
  assert.deepStrictEqual(linesFor("default-accent", 'const X = styled.button<Props<"a">>\x60background: #4f46e5;\x60;', "Button.tsx"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", 'const X = styled(Button).attrs<{kind: string}>(({kind}) => ({type: "button", title: ")" + kind})).attrs({tabIndex: 0})<Props>\x60background: #4f46e5;\x60;', "Action.tsx"), [1]);
});

test("default-accent ignores fake tags in JS literals (issue #1764 review)", () => {
  const fake = "const example = 'styled.button\x60background: #4f46e5;\x60';";
  assert.deepStrictEqual(linesFor("default-accent", fake, "Examples.tsx"), []);
  assert.deepStrictEqual(linesFor("default-accent", fake + "\nconst X = styled.button\x60background: #4f46e5;\x60;", "Examples.tsx"), [2]);
});

test("default-accent checks tagged CSS without comment text (issue #1764 review)", () => {
  assert.deepStrictEqual(linesFor("default-accent", "const X = styled.button\x60/* note; background: #4f46e5; */ color: red;\x60;", "Button.tsx"), []);
  assert.deepStrictEqual(linesFor("default-accent", "const X = styled.button\x60/* primary action */ background: #4f46e5;\x60;", "Button.tsx"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", "const X = css\x60/* --primary: #4f46e5; @apply bg-violet-600; */ .btn { background: red; }\x60;", "Actions.tsx"), []);
});

test("default-accent preserves button ownership through CSS conditions (issue #1764 review)", () => {
  const prefix = "const X = styled.button\x60\n";
  assert.deepStrictEqual(linesFor("default-accent", prefix + "  @media (min-width: 600px) {\n    @supports (display: grid) { background: #4f46e5; }\n  }\n\x60;", "Button.tsx"), [3]);
  assert.deepStrictEqual(linesFor("default-accent", prefix + "  & .example { background: #4f46e5; }\n  & > span { @media screen { background: #4f46e5; } }\n\x60;", "Button.tsx"), []);
  assert.deepStrictEqual(linesFor("default-accent", prefix + "  &:hover { background: #4f46e5; }\n\x60;", "Button.tsx"), [2]);
  assert.deepStrictEqual(linesFor("default-accent", prefix + "  & > .btn-confirm { background: #4f46e5; }\n\x60;", "Button.tsx"), [2]);
});

test("default-accent keeps the earliest actual declaration in styled rules (issue #1764 review)", () => {
  const prefix = "const X = styled.button\x60\n";
  const root = "  background: #4f46e5;\n";
  const hover = "  &:hover { background: #4f46e5; }\n";
  assert.deepStrictEqual(linesFor("default-accent", prefix + root + hover + "\x60;", "Button.tsx"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", prefix + hover + root + "\x60;", "Button.tsx"), [2]);
});

test("default-accent stays quiet on gradients, blobs, other blues, one-off colors, brand files and template themes", () => {
  const no = [
    [".hero { background: linear-gradient(90deg, #4f46e5, #ec4899); }\n", "site.css"],
    [":root { --primary: linear-gradient(90deg, #4f46e5, #7c3aed); }\n", "site.css"],
    [":root { --primary: #2563eb; --accent: #0f766e; }\n", "theme.css"],
    [".btn-primary { background-color: var(--color-blue-600); }\n", "app.css"],
    [".btn-primary { background-color: var(--color-indigo-100); }\n", "app.css"],
    [":root { --color-indigo-600: #6b7280; }\n.btn-primary { background-color: var(--color-indigo-600); }\n", "app.css"],
    [":root { --primary: #312e81; }\n", "theme.css"],
    [":root { --accent-soft: #6366f1; --primary-foreground: #4f46e5; --brand-pink: #7c3aed; }\n", "theme.css"],
    [".chart-series-3 { fill: #4f46e5; }\n.badge { color: #7c3aed; }\n", "charts.css"],
    [".hero-title { background: #4f46e5; }\n", "site.css"],
    [".card { @apply bg-indigo-600; }\n", "app.css"],
    [".btn-primary { @apply bg-gradient-to-r from-indigo-600 to-violet-600; }\n", "app.css"],
    [".btn-primary { @apply bg-blue-600; }\n", "app.css"],
    ['<span className="text-indigo-600 font-medium">New</span>\n', "Badge.tsx"],
    ['<div className="h-2 w-full rounded bg-indigo-600" />\n', "Progress.tsx"],
    ['<button className="bg-gradient-to-r from-indigo-600 to-violet-600 px-4">Go</button>\n', "Hero.tsx"],
    ['<button className="absolute rounded-full bg-violet-500 blur-3xl" />\n', "Hero.tsx"],
    ['<button className="rounded-md bg-indigo-900 px-4">Save</button>\n', "Form.tsx"],
    ['<button className="bg-[rgb(37,99,235)] text-white">Save</button>\n', "Blue.tsx"],
    ['<div style={{ backgroundColor: "#4f46e5" }}>Card</div>\n', "Card.tsx"],
    ['<button style={{ backgroundColor: "#2563eb" }}>Save</button>\n', "Blue.tsx"],
    ['<meta name="theme-color" content="#0f172a">\n', "index.html"],
    [":root { --brand: #4f46e5; }\n", "brand.css"],
    ['export const Logo = () => <a className="bg-indigo-600" href="/" />;\n', "Logo.tsx"],
    [":root { --primary: #646cff; }\na { color: #646cff; }\n", "style.css"],
    ['export const badgeVariants = cva("inline-flex", { variants: { variant: { default: "bg-indigo-600 text-white" } } });\n', "badge.tsx"],
    ['export const cardVariants = tv({ base: "bg-violet-600 text-white" });\n', "card.tsx"],
  ];
  for (const [src, file] of no) assert.deepStrictEqual(linesFor("default-accent", src, file), [], src);
  assert.deepStrictEqual(linesFor("template-theme", ":root { --primary: #646cff; }\na { color: #646cff; }\n", "style.css"), [1]);
});

test("token-sprawl flags many radii or weights in one stylesheet, once per file", () => {
  const radii = [4, 6, 7, 9, 10, 11, 13, 15, 18].map((r, i) => `.r${i} { border-radius: ${r}px; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", radii, "site.css"), [9]);
  const weights = [400, 500, 550, 600, 650, 700, 750].map((w, i) => `.w${i} { font-weight: ${w}; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", weights, "site.css"), [7]);
  assert.deepStrictEqual(linesFor("token-sprawl", weights.replace("750;", "750 !important;"), "site.css"), [7]);
  assert.deepStrictEqual(linesFor("token-sprawl", `<template><p /></template>\n<style>\n${radii}${weights}</style>\n`, "Page.vue"), [11]);
  const corners = ".a { border-radius: 4px 6px; }\n.b { border-radius: 7px / 9px; }\n.c { border-top-left-radius: .625rem; border-bottom-right-radius: 11px; }\n.d { border-radius: 13px 15px 18px; }\n";
  assert.deepStrictEqual(linesFor("token-sprawl", corners, "site.css"), [4]);
});

test("token-sprawl reads the arbitrary radii and weights in @apply", () => {
  // A Tailwind sheet writes the same one-off values through @apply, the way heavy-weight
  // already reads @apply font-[900].
  const radii = [4, 6, 7, 9, 10, 11, 13, 15, 18].map((r, i) => `.r${i} { @apply rounded-[${r}px]; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", radii, "site.css"), [9]);
  const weights = [400, 500, 550, 600, 650, 700, 750].map((w, i) => `.w${i} { @apply font-[${w}]; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", weights, "site.css"), [7]);
  // The counts are shared with plain declarations, since it is one stylesheet either way.
  const mixed = [4, 6, 7, 9, 10].map((r, i) => `.r${i} { border-radius: ${r}px; }`).join("\n") + "\n"
    + [11, 13, 15, 18].map((r, i) => `.s${i} { @apply rounded-t-[${r}px]; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", mixed, "site.css"), [9]);
  // Tailwind writes a space inside an arbitrary value as an underscore, so rounded-[4px_6px] is
  // border-radius: 4px 6px and both radii count (review).
  const declared = [7, 9, 10, 11, 13, 15, 18].map((r, i) => `.r${i} { border-radius: ${r}px; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", declared, "site.css"), []);
  assert.deepStrictEqual(linesFor("token-sprawl", declared + ".card { @apply rounded-[4px_6px]; }\n", "site.css"), [8]);
  assert.deepStrictEqual(linesFor("token-sprawl", declared + ".card { @apply rounded-[4px/6px]; }\n", "site.css"), [8]);
});

test("token-sprawl reads the weight in the font shorthand", () => {
  const rows = ["300 12px/1.4", "400 16px/1.5", "500 14px/1.4", "600 14px/1", "700 24px/1.2", "800 48px/1.1", "italic 650 32px/1"];
  const sheet = (list) => list.map((r, i) => `.t${i} { font: ${r} system-ui, sans-serif; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", sheet(rows), "site.css"), [7]);
  // bold counts as 700, and the shorthand shares its count with font-weight
  const mixed = sheet(["300 12px/1.4", "400 16px/1.5", "500 14px/1.4", "bold 14px/1"]) + ".a { font-weight: 600; }\n.b { font-weight: 650; }\n.c { font-weight: 800; }\n";
  assert.deepStrictEqual(linesFor("token-sprawl", mixed, "site.css"), [7]);
  assert.deepStrictEqual(linesFor("token-sprawl", sheet(rows.map((r) => "normal " + r)), "site.css"), [7]);
  // six weights, a size-only shorthand and a system font keep it under the limit
  const quiet = sheet(rows.slice(0, 6)) + ".s { font: 16px/1.5 serif; }\n.m { font: menu; }\n";
  assert.deepStrictEqual(linesFor("token-sprawl", quiet, "site.css"), []);
});

test("token-sprawl stays quiet on a real scale, pills, font files and repeats", () => {
  const scale = ["2px", "4px", "6px", "8px", "12px", "16px", "24px", "9999px", "50%", "100%", "var(--radius)", "0"].map((r, i) => `.r${i} { border-radius: ${r}; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", scale, "site.css"), []);
  const weights = ["300", "400", "500", "600", "700", "800", "bold", "normal", "bolder", "var(--w)"].map((w, i) => `.w${i} { font-weight: ${w}; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", weights, "site.css"), []);
  const faces = '@font-face { font-family: X; font-weight: 100 900; }\n@font-face { font-family: Y; font-weight: 350; }\n' + weights;
  assert.deepStrictEqual(linesFor("token-sprawl", faces, "site.css"), []);
  const same = ".a { border-radius: 8px; }\n.b { border-radius: .5rem; }\n.c { border-radius: 0.5rem; }\n".repeat(20);
  assert.deepStrictEqual(linesFor("token-sprawl", same, "site.css"), []);
  assert.deepStrictEqual(linesFor("token-sprawl", '<div className="rounded-[9px] rounded-[10px] rounded-[11px]" />\n', "Card.tsx"), []);
});

test("token-sprawl leaves the steps of a utility sheet alone, as they are the scale", () => {
  const steps = [100, 200, 300, 400, 500, 600, 700, 800, 900].map((w, i) => `.fw${i + 1} { font-weight: ${w}; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", steps, "site.css"), []);
  assert.deepStrictEqual(linesFor("token-sprawl", `@media (min-width: 30em) {\n${steps.replaceAll(" {", "-ns {")}}\n`, "site.css"), []);
  const corners = [2, 3, 4, 6, 8, 10, 12, 14, 16].map((r, i) => `.rounded-top-${i + 1} {\n  border-start-start-radius: ${r}px;\n  border-start-end-radius: ${r}px;\n}`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", corners, "site.css"), []);

  const cards = [100, 200, 300, 400, 500, 600, 700].map((w, i) => `.fw-card-${i} { color: #111; font-weight: ${w}; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", cards, "site.css"), [7]);
  const parts = [100, 200, 300, 400, 500, 600, 700].map((w, i) => `.fw${i + 1} .title { font-weight: ${w}; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", parts, "site.css"), [7]);
  const names = ["brand", "breadcrumb", "broken", "btn-rounded", "fonts", "weighted", "title"].map((name, i) => `.${name} { font-weight: ${i + 1}00; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", names, "site.css"), [7]);
  const weights = [350, 450, 550, 600, 650, 700, 750].map((w, i) => `.panel-${i} { font-weight: ${w}; }`).join("\n") + "\n";
  assert.deepStrictEqual(linesFor("token-sprawl", steps + weights, "site.css"), [16]);
});

test("icon-tile reads an arbitrary color wash with the tw- prefix", () => {
  const lines = (src) => scanSource(src, "feature.tsx", { kind: "web" }).filter((f) => f.rule === "icon-tile").map((f) => f.line);
  assert.deepStrictEqual(lines('<div className="tw-flex tw-size-10 tw-items-center tw-justify-center tw-rounded-xl tw-bg-[#6366f1]/10"><Star /></div>\n'), [1]);
  // half opacity is the color itself, not a wash
  assert.deepStrictEqual(lines('<div className="tw-flex tw-size-10 tw-items-center tw-justify-center tw-rounded-xl tw-bg-[#6366f1]/50"><Star /></div>\n'), []);
});

test("icon-tile reads a tinted rounded square written in plain CSS", () => {
  const tile = (selector, background, extra = "") => `${selector} {\n  width: 40px; height: 40px; border-radius: 10px;\n  display: flex; align-items: center; justify-content: center;\n  background: ${background};\n}\n${extra}`;
  const yes = [
    [tile(".feature-icon", "#eef2ff"), "site.css"],
    [tile(".card .ic", "var(--accent-soft)", ".card .ic svg { width: 20px; }\n").replace(".card .ic {", ":root { --accent-soft: #edecfe; }\n.card .ic {"), "site.css"],
    [tile(".tile", "rgba(99, 102, 241, .12)", ".tile svg { width: 20px; }\n"), "site.css"],
    [tile(".step-icon", "color-mix(in srgb, var(--accent) 12%, transparent)"), "site.css"],
    [tile(".hub-ic", "linear-gradient(135deg, #eef0ff, #e0e3ff)"), "site.css"],
    [tile(".badge-glyph", "#6366f11f"), "site.css"],
    [".ic { width: 40px; height: 40px; border-radius: 10px; display: grid; place-content: center; background: #eef2ff; }\n", "site.css"],
    [".ic { inline-size: 40px; block-size: 40px; border-radius: 10px; display: flex; align-items: center; justify-content: center; background: #eef2ff; }\n", "site.css"],
    [tile(".feature-icon", "var(--color-indigo-50)"), "app.css"],
    [tile(".feature-icon", "var(--color-emerald-100)"), "app.css"],
    [tile(".feature-icon", "theme(colors.indigo.50)"), "legacy.css"],
    [tile(".feature-icon", "theme('colors.sky.100')"), "legacy.css"],
    [`<style>\n${tile(".nav-icon", "#ecfdf5")}</style>\n<a href="/"><span class="nav-icon"><svg></svg></span>Home</a>\n`, "index.html"],
  ];
  for (const [src, file] of yes) assert.ok(flags("icon-tile", src, file), src);
  assert.deepStrictEqual(linesFor("icon-tile", tile(".feature-icon", "#eef2ff"), "site.css"), [1]);
  assert.deepStrictEqual(linesFor("icon-tile", `<style jsx>{\`\n${tile(".feature-icon", "#eef2ff")}\`}</style>\n`, "Feature.tsx"), [2]);
  assert.deepStrictEqual(linesFor("icon-tile", `const Features = styled.section\`\n${tile(".feature-icon", "#eef2ff")}\`;\n`, "Styled.tsx"), [2]);
  // The same tile written with @apply is read like a class string (issue #1569).
  const applied = (classes) => `.feature-icon {\n  @apply ${classes};\n}\n`;
  assert.deepStrictEqual(
    linesFor("icon-tile", applied("flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600"), "app.css"),
    [2],
  );
  for (const classes of [
    "flex h-12 w-12 items-center justify-center rounded-lg bg-white text-indigo-600",
    "flex h-12 w-12 rounded-lg bg-indigo-100 text-indigo-600",
    "flex h-20 w-20 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600",
    "flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600",
  ]) assert.deepStrictEqual(linesFor("icon-tile", applied(classes), "app.css"), [], classes);
  // A wrapped @apply declaration is read through its terminator, reported on the
  // line the @apply starts on, in a sheet and in a web file's <style> block.
  const wrapped = ".feature-icon { @apply flex h-12 w-12\n  items-center justify-center rounded-lg bg-indigo-100; }\n";
  assert.deepStrictEqual(linesFor("icon-tile", wrapped, "app.css"), [1]);
  assert.deepStrictEqual(linesFor("icon-tile", `<template><div /></template>\n<style>\n${wrapped}</style>\n`, "Hero.vue"), [3]);
  // "@apply" in script strings is not a CSS declaration: the tile classes split
  // across two strings do not combine into one, and markup text is not read.
  assert.deepStrictEqual(
    linesFor("icon-tile", 'const labels = ["@apply flex h-12 w-12", "items-center justify-center rounded-lg bg-indigo-100"];\n', "labels.tsx"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("icon-tile", "<template><p>@apply flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-100;</p></template>\n", "Hero.vue"),
    [],
  );
});

test("icon-tile in plain CSS stays quiet on circles, avatars, solid or white fills and other sizes", () => {
  const tile = (selector, background, size = "40px", radius = "10px", display = "display: flex; align-items: center; justify-content: center;") =>
    `${selector} { width: ${size}; height: ${size}; border-radius: ${radius}; ${display} background: ${background}; }\n`;
  const no = [
    tile(".feature-icon", "#eef2ff", "40px", "50%"),
    tile(".feature-icon", "#eef2ff", "40px", "20px"),
    tile(".avatar", "#eef2ff"),
    tile(".feature-icon", "#4f46e5"),
    tile(".feature-icon", "#fff"),
    tile(".feature-icon", "#f3f4f6"),
    tile(".feature-icon", "rgba(99, 102, 241, .6)"),
    tile(".feature-icon", "#eef2ff", "72px"),
    tile(".feature-icon", "#eef2ff", "20px", "6px"),
    tile(".feature-icon", "var(--color-gray-100)"),
    tile(".feature-icon", "var(--color-slate-50)"),
    tile(".feature-icon", "var(--color-white)"),
    tile(".feature-icon", "var(--color-indigo-500)"),
    tile(".feature-icon", "#eef2ff", "40px", "10px", "display: block;"),
    tile(".topic", "#eef2ff"),
    ".feature-icon { width: 40px; height: 56px; border-radius: 10px; display: flex; align-items: center; background: #eef2ff; }\n",
  ];
  for (const src of no) assert.ok(!flags("icon-tile", src, "site.css"), src);
  for (const src of [no[0], no[3], no[4]]) {
    assert.ok(!flags("icon-tile", `<style jsx>{\`${src}\`}</style>`, "Feature.tsx"), src);
  }
  // Ordinary JS strings, CSS comments, and ${...} interpolations in tagged templates stay clean.
  assert.ok(!flags("icon-tile", `const ex = 'css\`${tile(".feature-icon", "#eef2ff")}\`';\n`, "Ex.tsx"));
  assert.ok(!flags("icon-tile", `const B = css\`/* ${tile(".feature-icon", "#eef2ff")} */\`;\n`, "Ex.tsx"));
  assert.ok(flags("icon-tile", `const B = css\`\n.feature-icon { width: 40px; height: 40px; border-radius: 10px; display: flex; align-items: center; color: \${theme.color}; background: #eef2ff; }\n\`;\n`, "Ex.tsx"));
});

test("decorative-blob reads a blob shaped in one rule and colored in the next", () => {
  const shape = ".hero::before, .hero::after {\n  content: \"\"; position: absolute; border-radius: 50%; filter: blur(60px);\n}\n";
  assert.deepStrictEqual(linesFor("decorative-blob", shape + ".hero::before { background: radial-gradient(circle, #a78bfa, transparent 70%); }\n.hero::after { background: #f9a8d4; }\n", "hero.css"), [4, 5]);
  assert.deepStrictEqual(linesFor("decorative-blob", shape.replace(/::/g, ":") + ".hero::before { background: #a78bfa; }\n", "hero.css"), [4]);
  assert.deepStrictEqual(linesFor("decorative-blob", `<style>\n${shape}.hero::after { background-color: #38bdf8; }\n</style>\n`, "index.html"), [5]);
  const whole = ".blob { position: absolute; border-radius: 50%; filter: blur(60px); background: #a78bfa; }\n.blob { background: #f9a8d4; }\n";
  assert.deepStrictEqual(linesFor("decorative-blob", whole, "hero.css"), [1]);
});

test("decorative-blob keeps a split blob quiet when it is gray, small or never colored", () => {
  const shape = ".hero::before { position: absolute; border-radius: 50%; filter: blur(60px); }\n";
  for (const src of [
    shape + ".hero::before { background: #e5e7eb; }\n",
    shape + ".hero::after { background: #a78bfa; }\n",
    shape.replace("60px", "8px") + ".hero::before { background: #a78bfa; }\n",
    shape.replace("50%", "12px") + ".hero::before { background: #a78bfa; }\n",
    shape + "@media (min-width: 640px) { .hero::before { background: #a78bfa; } }\n",
    shape + ".hero::before { backdrop-filter: blur(60px); }\n",
  ]) assert.deepStrictEqual(linesFor("decorative-blob", src, "hero.css"), [], src);
});

test("edge-stripe reads a stripe drawn by a ::before or ::after bar on a card", () => {
  const bar = "content: \"\"; position: absolute; left: 0; top: 0; bottom: 0; width: 4px;";
  assert.deepStrictEqual(linesFor("edge-stripe", `.card { border-radius: 12px; padding: 20px; position: relative; }\n.card::before { ${bar} background: #6366f1; }\n`, "site.css"), [2]);
  const split = `.grid a { border: 1px solid #e5e7eb; border-radius: 12px; padding: 24px; }\n.grid a:first-child:before, .grid a:last-child:before { ${bar} }\n.grid a:first-child:before { background: linear-gradient(#4f46e5, #7c3aed); }\n.grid a:last-child:before { background: linear-gradient(#e11d48, #f97316); }\n`;
  assert.deepStrictEqual(linesFor("edge-stripe", split, "home.css"), [3, 4]);
  assert.deepStrictEqual(linesFor("edge-stripe", `.panel { background: #fff; padding: 16px; }\n.panel::after { position: absolute; top: 0; left: 0; right: 0; height: 3px; background: var(--accent); }\n`, "site.css"), [2]);
  assert.deepStrictEqual(linesFor("edge-stripe", `<style>\n.tip { border-radius: 8px; }\n.tip::before { position: absolute; inset: 0 auto 0 0; width: 5px; background: tomato; }\n</style>\n`, "Tip.vue"), [3]);
});

test("edge-stripe keeps quiet on centered bars, hairlines, gray bars, overlays, plain hosts, rails and active items", () => {
  const card = ".card { border-radius: 12px; padding: 20px; }\n";
  for (const src of [
    card + ".card::before { position: absolute; top: 0; left: 50%; width: 56px; height: 4px; background: #6366f1; }\n",
    card + ".card::before { position: absolute; left: 0; top: 0; bottom: 0; width: 2px; background: #6366f1; }\n",
    card + ".card::before { position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: #e5e7eb; }\n",
    card + ".card::before { position: absolute; inset: 0; background: rgba(99, 102, 241, .1); }\n",
    card + ".card::before { position: absolute; left: 0; top: 0; bottom: 0; width: 24px; background: #6366f1; }\n",
    ".rail { position: relative; }\n.rail::before { position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: #6366f1; }\n",
    ".timeline-item { border-radius: 8px; padding: 12px; }\n.timeline-item::before { position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: #6366f1; }\n",
    ".side a { border-radius: 8px; padding: 8px; }\n.side a.active::before { position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: #6366f1; }\n",
  ]) assert.deepStrictEqual(linesFor("edge-stripe", src, "site.css"), [], src);
});

test("status-dot only treats an Indicator label= prop as a count bubble, not aria-label", () => {
  assert.deepStrictEqual(
    linesFor("status-dot", '<Indicator size={8} aria-label="Online" />', "Status.tsx"),
    [1],
  );
  assert.deepStrictEqual(
    linesFor("status-dot", '<Indicator size={8} label="3" />', "Status.tsx"),
    [],
  );
});

test("status-dot checks vendor badge dot classes at token boundaries", () => {
  assert.deepStrictEqual(
    linesFor("status-dot", '<span className="p-badge-dot-lg" />', "Badge.tsx"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("status-dot", '<span className="no-ant-badge-status-dot" />', "Badge.tsx"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("status-dot", '<span className="p-badge-dot" />', "Badge.tsx"),
    [1],
  );
});

test("icon-tile reads only the tint a box has at rest", () => {
  const tile = (cls) => linesFor("icon-tile", `<span className="${cls}"><Icon /></span>\n`, "Row.tsx");
  assert.deepStrictEqual(tile("flex h-8 w-8 cursor-grab items-center justify-center rounded-md hover:bg-foreground/5"), []);
  assert.deepStrictEqual(tile("flex size-14 items-center justify-center rounded-full bg-primary text-light hover:bg-primary/90"), []);
  assert.deepStrictEqual(tile("flex size-10 items-center justify-center rounded-lg group-hover:bg-blue-50 focus-visible:bg-blue-50"), []);
  assert.deepStrictEqual(tile("flex size-10 items-center justify-center rounded-lg group-hover/item:bg-blue-50"), []);
  assert.deepStrictEqual(tile("flex size-10 items-center justify-center rounded-lg [&:hover]:bg-blue-50"), []);
  assert.deepStrictEqual(tile("flex size-10 items-center justify-center rounded-lg [@media(hover:hover)]:bg-blue-50"), [1]);
  assert.deepStrictEqual(tile("flex size-10 items-center justify-center rounded-lg [&:is(:hover,.selected)]:bg-blue-50"), [1]);
  assert.deepStrictEqual(tile("flex size-10 items-center justify-center rounded-lg not-hover:bg-blue-50"), [1]);
  assert.deepStrictEqual(linesFor("icon-tile", '<span className={cn("flex size-10 items-center justify-center rounded-lg bg-blue-50","hover:bg-blue-100")} />\n', "Row.tsx"), [1]);
  assert.deepStrictEqual(tile("flex size-10 items-center justify-center rounded-lg bg-blue-50 hover:bg-blue-100"), [1]);
  assert.deepStrictEqual(tile("flex size-10 items-center justify-center rounded-lg dark:bg-blue-500/10"), [1]);
});

test("icon-tile reads an arbitrary color wash with commas in it", () => {
  const lines = (src) => scanSource(src, "feature.tsx", { kind: "web" }).filter((f) => f.rule === "icon-tile").map((f) => f.line);
  assert.deepStrictEqual(lines('<div className="flex h-[48px] w-[48px] items-center justify-center rounded-full bg-[rgb(97,43,211)]/10"><Star /></div>\n'), [1]);
  assert.deepStrictEqual(lines('<div className="flex size-10 items-center justify-center rounded-xl bg-[hsl(262,83%,58%)]/10"><Star /></div>\n'), [1]);
  // a wash that only shows on hover is still not the resting tile
  assert.deepStrictEqual(lines('<div className="flex size-10 items-center justify-center rounded-xl hover:bg-[rgb(97,43,211)]/10"><Star /></div>\n'), []);
});

test("icon-tile ignores min-w/max-w/min-h/max-h utilities", () => {
  for (const cls of ["min-w-10", "max-w-10", "min-h-10", "max-h-12"]) {
    assert.deepStrictEqual(
      linesFor("icon-tile", `<div className="rounded-lg bg-blue-100 ${cls} items-center"><Star /></div>`, "Card.tsx"),
      [],
      cls,
    );
  }
  assert.deepStrictEqual(
    linesFor("icon-tile", '<div className="rounded-lg bg-blue-100 size-10 items-center"><Star /></div>', "Card.tsx"),
    [1],
  );
});

test("icon-tile leaves a box whose height and width differ alone", () => {
  const tile = (cls) => linesFor("icon-tile", `<div className="flex items-center justify-center rounded-lg bg-blue-100 ${cls}"><Star /></div>`, "Card.tsx");
  for (const cls of ["size-10", "h-10 w-10", "w-[40px] h-[40px]", "h-12", "h-10 w-[40px]", "md:h-20 h-10 w-10"]) {
    assert.deepStrictEqual(tile(cls), [1], cls);
  }

  for (const cls of ["h-9 w-36", "h-10 w-8", "h-[40px] w-[120px]", "w-12 h-[200px]"]) {
    assert.deepStrictEqual(tile(cls), [], cls);
  }
});

test("icon-tile requires rounded- to start at a class token boundary", () => {
  assert.deepStrictEqual(
    linesFor("icon-tile", '<div className="not-rounded-lg bg-blue-100 size-10 items-center"><Star /></div>', "Card.tsx"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("icon-tile", '<div className="rounded-lg bg-blue-100 size-10 items-center"><Star /></div>', "Card.tsx"),
    [1],
  );
});

test("icon-tile checks tinted bg- utilities at class token boundaries", () => {
  assert.deepStrictEqual(
    linesFor("icon-tile", '<div className="rounded-lg bg-accent-foreground size-10 items-center"><Star /></div>', "Card.tsx"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("icon-tile", '<div className="rounded-lg no-bg-blue-100 size-10 items-center"><Star /></div>', "Card.tsx"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("icon-tile", '<div className="rounded-lg bg-accent size-10 items-center"><Star /></div>', "Card.tsx"),
    [1],
  );
});

test("slop-gradient requires bg- gradient utilities to start at a token boundary and include to- in @apply", () => {
  assert.deepStrictEqual(
    linesFor("slop-gradient", '<div className="no-bg-gradient-to-r from-indigo-500 to-purple-500" />', "Hero.tsx"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("slop-gradient", ".hero { @apply bg-gradient-x from-indigo-500 to-purple-500; }\n", "app.css"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("slop-gradient", ".hero { @apply bg-gradient-to-r from-indigo-500 to-purple-500; }\n", "app.css"),
    [1],
  );
});

test("decorative-pulse checks neutral skeleton bg- classes at token boundaries", () => {
  assert.deepStrictEqual(
    linesFor("decorative-pulse", '<span className="animate-pulse bg-muted-foreground" />', "Badge.tsx"),
    [1],
  );
  assert.deepStrictEqual(
    linesFor("decorative-pulse", '<span className="animate-pulse bg-accent-foreground" />', "Badge.tsx"),
    [1],
  );
  assert.deepStrictEqual(
    linesFor("decorative-pulse", '<div className="animate-pulse bg-muted" />', "Card.tsx"),
    [],
  );
});

test("decorative-pulse leaves a class being removed or looked up alone", () => {
  const src = [
    "mark.classList.add('animate-pulse');",
    "setTimeout(() => mark.classList.remove('animate-pulse'), 1500);",
    'el.classList.remove("ring-2", "animate-ping");',
    "if (el.classList.contains('animate-bounce')) stop();",
    "$(row).removeClass('animate-pulse');",
    "document.querySelectorAll('.animate-pulse').forEach(stop);",
    "document.querySelector('[class~=\"animate-pulse\"]');",
    "el.classList.toggle('animate-pulse');",
    "",
  ].join("\n");
  assert.deepStrictEqual(linesFor("decorative-pulse", src, "highlight.ts"), [1, 8]);
});

test("accent-word reads the tw- class prefix", () => {
  const lines = (src) => scanSource(src, "hero.component.html", { kind: "web" }).filter((f) => f.rule === "accent-word").map((f) => f.line);
  assert.deepStrictEqual(lines('<h1 class="tw-text-5xl">Plan <span class="tw-text-indigo-600">less</span> today</h1>\n'), [1]);
  // a size class is not an accent
  assert.deepStrictEqual(lines('<h1 class="tw-text-5xl">Plan <span class="tw-text-xl">less</span> today</h1>\n'), []);
});

test("accent-word reads the important modifier", () => {
  const lines = (src) => scanSource(src, "Hero.tsx", { kind: "web" }).filter((f) => f.rule === "accent-word").map((f) => f.line);
  assert.deepStrictEqual(lines('<h1>Ship invoices <span className="!text-indigo-600">faster</span></h1>\n'), [1]);
  assert.deepStrictEqual(lines('<h1>Ship invoices <span className="md:!text-indigo-600">faster</span></h1>\n'), [1]);
  assert.deepStrictEqual(lines('<h1>Ship invoices <span className="!tw-text-indigo-600">faster</span></h1>\n'), [1]);
  assert.deepStrictEqual(lines('<h1>Ship invoices <span className="text-indigo-600!">faster</span></h1>\n'), [1]);
  // a size is still not an accent
  assert.deepStrictEqual(lines('<h1>Ship invoices <span className="!text-xl">faster</span></h1>\n'), []);
});

test("accent-word checks sr-only and clip/italic exemption classes at token boundaries", () => {
  assert.deepStrictEqual(
    linesFor("accent-word", '<h1>Ship <span className="not-sr-only text-indigo-600">faster</span> today</h1>', "Hero.tsx"),
    [1],
  );
  assert.deepStrictEqual(
    linesFor("accent-word", '<h1>Ship <span className="sr-only text-indigo-600">faster</span> today</h1>', "Hero.tsx"),
    [],
  );
});

test("focus-removed reads the tw- class prefix", () => {
  const lines = (src, file = "field.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "focus-removed").map((f) => f.line);
  assert.deepStrictEqual(lines('<input className="focus:tw-outline-none" />\n'), [1]);
  // a prefixed ring reset is still a removal, a prefixed ring is the replacement
  assert.deepStrictEqual(lines('<input className="focus:tw-outline-none focus:tw-ring-0" />\n'), [1]);
  assert.deepStrictEqual(lines('<input className="focus:tw-outline-none focus:tw-ring-2" />\n'), []);
  assert.deepStrictEqual(lines('<input className="btn-tw-outline-none" />\n'), []);
  assert.deepStrictEqual(lines(".btn {\n  @apply tw-rounded-md focus:tw-outline-none;\n}\n", "button.css"), [2]);
  assert.deepStrictEqual(lines(".btn:focus {\n  @apply tw-outline-none tw-ring-2;\n}\n", "button.css"), []);
});

test("focus-removed does not treat custom properties like --outline or --outline-style as restoring the outline", () => {
  assert.deepStrictEqual(
    linesFor("focus-removed", "button:focus { outline: none; --outline: 2px solid blue; }\n", "app.css"),
    [1],
  );
  assert.deepStrictEqual(
    linesFor("focus-removed", "button:focus { outline: none; --outline-style: solid; }\n", "app.css"),
    [1],
  );
  assert.deepStrictEqual(
    linesFor("focus-removed", "button:focus { outline: none; outline: 2px solid blue; }\n", "app.css"),
    [],
  );
});

test("heavy-weight does not match hyphen-prefixed props like data-fw=900", () => {
  assert.deepStrictEqual(
    linesFor("heavy-weight", '<Text data-fw="900">Title</Text>', "Card.tsx"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("heavy-weight", '<Text fw="900">Title</Text>', "Card.tsx"),
    [1],
  );
});

test("heavy-weight requires CSS font-weight black/900 to end at a token boundary", () => {
  assert.deepStrictEqual(
    linesFor("heavy-weight", "h1 { font-weight: black-custom; }\n", "app.css"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("heavy-weight", "h1 { font-weight: 900; }\n", "app.css"),
    [1],
  );
});

test("default-accent does not treat custom element selectors like button-group as button", () => {
  assert.deepStrictEqual(
    linesFor("default-accent", "button-group { background: #4f46e5; }\n", "app.css"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("default-accent", "button { background: #4f46e5; }\n", "app.css"),
    [1],
  );
});

test("default-accent reads Sass and Less accent variables", () => {
  assert.deepStrictEqual(linesFor("default-accent", "$primary: #6366f1 !default;\n@import \"bootstrap/scss/bootstrap\";\n", "custom.scss"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", "$font-size-base: 1rem;\n$brand-color: #7c3aed;\n", "_variables.scss"), [2]);
  assert.deepStrictEqual(linesFor("default-accent", "@primary: #4f46e5;\n", "theme.less"), [1]);
  assert.deepStrictEqual(linesFor("default-accent", "$brand_color: #7c3aed;\n", "_variables.scss"), [1]);
  // Bootstrap's own blue, a variable pointing elsewhere, Sass text in a js string and a custom property with a Sass flag stay quiet
  assert.deepStrictEqual(linesFor("default-accent", "$primary: #0d6efd;\n$accent: $indigo;\n", "custom.scss"), []);
  assert.deepStrictEqual(linesFor("default-accent", 'const help = "Set $primary: #4f46e5; in your theme";\n', "help.ts"), []);
  assert.deepStrictEqual(linesFor("default-accent", ":root { --primary: #4f46e5 !default; }\n", "app.css"), []);
});

test("sparkle-icon checks MDI name/icon attributes at attribute boundaries", () => {
  assert.deepStrictEqual(
    linesFor("sparkle-icon", '<Icon data-name="creation" custom-icon="creation" />', "Card.tsx"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("sparkle-icon", '<MaterialCommunityIcons name="creation" />', "Card.tsx"),
    [1],
  );
});

test("token-sprawl ignores non-decimal arbitrary font-[] values", () => {
  const neg = `
.a { @apply font-[0x10] font-[1e2] font-[0x190] font-[3e2] font-[0x258]; }
.b { @apply font-[0x2bc] font-[5e2]; }
`;
  assert.deepStrictEqual(linesFor("token-sprawl", neg, "site.css"), []);

  const pos = `
.a { @apply font-[350] font-[450] font-[550] font-[650] font-[750]; }
.b { @apply font-[850] font-[950]; }
`;
  assert.deepStrictEqual(linesFor("token-sprawl", pos, "site.css"), [3]);
});

test("sparkle-icon does not match hyphenated or namespaced <Stars-*> tags", () => {
  const neg = `
import { Stars } from "lucide-react";
export function Rating() {
  return <Stars-rating value={5} />;
}
`;
  assert.deepStrictEqual(linesFor("sparkle-icon", neg, "Rating.tsx"), [2]);

  const pos = `
import { Stars } from "lucide-react";
export function Badge() {
  return <Stars className="w-4 h-4" />;
}
`;
  assert.deepStrictEqual(linesFor("sparkle-icon", pos, "Badge.tsx"), [2, 4]);
});

test("tracked-caps-label reads an arbitrary letter-spacing with the tw- prefix", () => {
  const lines = (src) => scanSource(src, "section.tsx", { kind: "web" }).filter((f) => f.rule === "tracked-caps-label").map((f) => f.line);
  assert.deepStrictEqual(lines('<p className="tw-uppercase tw-[letter-spacing:0.2em]">Features</p>\n'), [1]);
  assert.deepStrictEqual(lines('<p className="tw-uppercase md:tw-[letter-spacing:.2em]">Features</p>\n'), [1]);
  assert.deepStrictEqual(lines('<p className="tw-uppercase">Features</p>\n'), []);
});

test("tracked-caps-label checks text-xl and text-[...px] size exemptions at token boundaries", () => {
  assert.deepStrictEqual(
    linesFor("tracked-caps-label", '<span className="tracking-widest no-text-xl">STATUS</span>', "Card.tsx"),
    [1],
  );
  assert.deepStrictEqual(
    linesFor("tracked-caps-label", '<span className="tracking-widest sub-text-[20px]">STATUS</span>', "Card.tsx"),
    [1],
  );
  assert.deepStrictEqual(
    linesFor("tracked-caps-label", '<span className="tracking-widest text-xl">STATUS</span>', "Card.tsx"),
    [],
  );
});

test("class token boundaries keep the tw- prefix, negative gradients, numbered neutrals and transient props", () => {
  assert.deepStrictEqual(linesFor("icon-tile", '<div className="tw-rounded-lg tw-bg-blue-100 tw-size-10 tw-items-center"><Star /></div>', "Card.tsx"), [1]);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<span className="tw-uppercase tw-tracking-widest">Status</span>', "Card.tsx"), [1]);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<span className="tw-tracking-widest tw-text-3xl">STATUS</span>', "Card.tsx"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", ".eyebrow { @apply tw-uppercase tw-tracking-wide; }\n", "app.css"), [1]);
  assert.deepStrictEqual(linesFor("tracked-caps-label", ".eyebrow { @apply my-uppercase tracking-wide; }\n", "app.css"), []);
  assert.deepStrictEqual(linesFor("accent-word", '<h1>Ship <span className="tw-sr-only text-indigo-600">faster</span> today</h1>', "Hero.tsx"), []);
  assert.deepStrictEqual(linesFor("slop-gradient", ".hero { @apply -bg-linear-45 from-indigo-500 to-purple-500; }\n", "app.css"), [1]);
  assert.deepStrictEqual(linesFor("slop-gradient", ".hero { @apply no-bg-gradient-to-r from-indigo-500 to-purple-500; }\n", "app.css"), []);
  assert.deepStrictEqual(linesFor("decorative-pulse", '<div className="animate-pulse dark:bg-zinc-800/50" />', "Card.tsx"), []);
  assert.deepStrictEqual(linesFor("decorative-pulse", '<div className="animate-pulse tw-bg-gray-200" />', "Card.tsx"), []);
  assert.deepStrictEqual(linesFor("heavy-weight", "<Title $fontWeight={900}>Orders</Title>", "Card.tsx"), [1]);
});

test("suffixed hover, loop and stop classes are skipped, and lifts past one digit and the tw- prefix still count", () => {
  assert.deepStrictEqual(linesFor("hover-scale", '<div className="hover:scale-[1.03]-x">a</div>', "A.tsx"), []);
  for (const cls of ["hover:scale-[1.03]", "hover:-translate-y-12", "hover:-translate-y-1.5", "hover:-translate-y-1/2", "hover:-translate-y-px"]) {
    assert.deepStrictEqual(linesFor("hover-scale", `<div className="${cls}">a</div>`, "A.tsx"), [1], cls);
  }
  assert.deepStrictEqual(linesFor("hover-scale", ".card:hover { @apply scale-105-x; }\n", "app.css"), []);
  assert.deepStrictEqual(linesFor("hover-scale", ".card:hover { @apply scale-105; }\n", "app.css"), [1]);
  assert.deepStrictEqual(linesFor("decorative-pulse", '<div className="animate-[ping_1s_infinite]-x">a</div>', "A.tsx"), []);
  assert.deepStrictEqual(linesFor("decorative-pulse", '<div className="animate-[fade_1s,bounce_1s_infinite] p-[3px]">a</div>', "A.tsx"), [1]);
  assert.deepStrictEqual(linesFor("gradient-text", '<h1 className="tw-bg-clip-text tw-text-transparent">a</h1>', "A.tsx"), [1]);
});

test("edge-stripe keeps parenthesized colors intact in JS style objects", () => {
  assert.deepStrictEqual(
    linesFor("edge-stripe", 'const style = { borderLeftWidth: 4, borderLeftColor: "rgba(0, 0, 0, 0.2)", borderRadius: 8 };', "Card.tsx"),
    [],
  );
  assert.deepStrictEqual(
    linesFor("edge-stripe", 'const style = { borderLeftWidth: 4, borderLeftColor: "rgba(99, 102, 241, 0.9)", borderRadius: 8 };', "Card.tsx"),
    [1],
  );
});

test("fixed-text-size honors @ScaledMetric in SwiftUI .system(size:)", () => {
  const scaled = `import SwiftUI
struct V: View {
  @ScaledMetric var titleSize: CGFloat = 17
  var body: some View {
    Text("Hi").font(.system(size: titleSize, weight: .semibold))
  }
}`;
  assert.deepStrictEqual(linesFor("fixed-text-size", scaled, "V.swift"), []);

  const fixed = `import SwiftUI
struct V: View {
  let titleSize: CGFloat = 17
  var body: some View {
    Text("Hi").font(.system(size: titleSize))
  }
}`;
  assert.deepStrictEqual(linesFor("fixed-text-size", fixed, "V.swift"), [5]);
});

test("fixed-text-size leaves a SwiftUI size that UIFontMetrics or a share of @ScaledMetric scales alone", () => {
  const lines = (src) => linesFor("fixed-text-size", src, "Badge.swift");
  for (const size of ["UIFontMetrics.default.scaledValue(for: 13)", "UIFontMetrics.default.scaledValue(for: CGFloat(points))", "UIFontMetrics(forTextStyle: .body).scaledValue(for: 13)"]) {
    assert.deepStrictEqual(lines(`Text(name).font(.system(size: ${size}, weight: .semibold))\n`), [], size);
  }
  assert.deepStrictEqual(lines("let scaledSize = UIFontMetrics.default.scaledValue(for: size)\nreturn content.font(.system(size: scaledSize, weight: weight))\n"), []);
  for (const size of ["iconSize * 0.6", "iconSize / 2", "min(iconSize, 40)"]) {
    assert.deepStrictEqual(lines(`@ScaledMetric private var iconSize = 24.0\nText(name).font(.system(size: ${size}))\n`), [], size);
  }
  for (const size of ["13", "side * 0.6", "min(side, 40)"]) {
    assert.deepStrictEqual(lines(`@ScaledMetric private var iconSize = 24.0\nText(name).font(.system(size: ${size}))\n`), [2], size);
  }
  assert.deepStrictEqual(lines("Text(name).font(.system(size: 13)).frame(height: UIFontMetrics.default.scaledValue(for: 20))\n"), [1]);
});

test("img-no-alt ignores role=presentation inside another attribute value", () => {
  assert.deepStrictEqual(
    linesFor("img-no-alt", '<img src="/x.png" data-note="example role=\'presentation\'" />', "App.tsx"),
    [1],
  );
  assert.deepStrictEqual(
    linesFor("img-no-alt", '<img src="/x.png" role="presentation" />', "App.tsx"),
    [],
  );
});

test("glow-shadow ignores zero-blur drop-shadow filters", () => {
  assert.deepStrictEqual(linesFor("glow-shadow", ".btn { filter: drop-shadow(0 2px 0 #6366f1); }", "app.css"), []);
  assert.deepStrictEqual(linesFor("glow-shadow", ".btn { filter: drop-shadow(0 4px 12px #6366f1); }", "app.css"), [1]);
});

test("glow-shadow reads a styled-components color interpolation as the color, not the blur", () => {
  const css = (value) => `const Icon = styled.div\`\n  filter: ${value};\n\`;\n`;
  assert.deepStrictEqual(linesFor("glow-shadow", css("drop-shadow(2px 0 ${cyan})"), "Glitch.tsx"), []);
  assert.deepStrictEqual(linesFor("glow-shadow", css("drop-shadow(0 0 12px ${cyan})"), "Glitch.tsx"), [2]);
  assert.deepStrictEqual(linesFor("glow-shadow", css("drop-shadow(0 0 ${blur}px #6366f1)"), "Glitch.tsx"), [2]);
  assert.deepStrictEqual(linesFor("glow-shadow", css('drop-shadow(0 0 ${(p) => (p.active ? "12px cyan" : "8px blue")})'), "Glitch.tsx"), [2]);
  assert.deepStrictEqual(linesFor("glow-shadow", css("${purpleGlow}").replace("filter", "box-shadow"), "Glitch.tsx"), []);
  assert.deepStrictEqual(linesFor("glow-shadow", css("drop-shadow(${theme.shadow})"), "Glitch.tsx"), []);
});
test("placeholder-label ignores type=hidden and id= buried inside another attribute", () => {
  assert.deepStrictEqual(
    linesFor("placeholder-label", '<input placeholder="Email" title="example type=\'hidden\'" />', "App.tsx"),
    [1],
  );
  assert.deepStrictEqual(
    linesFor("placeholder-label", '<label htmlFor="email">Email</label><input placeholder="Email" title="example id=\'email\'" />', "App.tsx"),
    [1],
  );
});

test("static-badge flags a badge after a closed v-if or *ngIf sibling, not inside one", () => {
  assert.deepStrictEqual(linesFor("static-badge", '<template>\n  <div v-if="loading">Loading</div>\n  <Badge>New</Badge>\n</template>', "Nav.vue"), [3]);
  assert.deepStrictEqual(linesFor("static-badge", '<div *ngIf="loading">Loading</div>\n<span class="badge">New</span>', "nav.html"), [2]);
  assert.deepStrictEqual(linesFor("static-badge", '<template>\n  <div v-if="isNew">\n    <Badge>New</Badge>\n  </div>\n</template>', "Nav.vue"), []);
});

test("hidden-at-rest ignores [aria-*] and pseudo-class prefixes before the reveal class", () => {
  assert.deepStrictEqual(linesFor("hidden-at-rest", '.reveal { opacity: 0; }\n[aria-expanded="true"].reveal { opacity: 1; }', "a.css"), []);
  assert.deepStrictEqual(linesFor("hidden-at-rest", '.reveal { opacity: 0; }\n.reveal.is-visible { opacity: 1; }', "a.css"), [1]);
});

test("back-gesture flags Dart PopScope with canPop: false and null callback", () => {
  assert.deepStrictEqual(linesFor("back-gesture", "PopScope(canPop: false, onPopInvoked: null, child: child)", "a.dart"), [1]);
  assert.deepStrictEqual(linesFor("back-gesture", "PopScope(canPop: false, onPopInvokedWithResult: null, child: child)", "a.dart"), [1]);
});

test("count-up does not read a TypeScript type argument as a tag", () => {
  const flags = (src) => scanSource(src, "stats.tsx", { kind: "web" }).filter((f) => f.rule === "count-up").length;
  assert.strictEqual(flags("const updates = new Subject<CountUpdate>();\n"), 0);
  assert.strictEqual(flags("const ref = useRef<CountUp | null>(null);\n"), 0);
  assert.strictEqual(flags("<p><CountUp end={100} /></p>\n"), 1);
  assert.strictEqual(flags("<p>$<CountUp end={100} /></p>\n"), 1);
  assert.strictEqual(flags("<p>Over<CountUp end={100} /></p>\n"), 1);
  assert.strictEqual(flags("return<CountUp end={100} />;\n"), 1);
});

test("count-up flags CountUp when preserveValue is explicitly false", () => {
  assert.deepStrictEqual(linesFor("count-up", "<CountUp end={100} preserveValue={false} />", "Stats.tsx"), [1]);
  assert.deepStrictEqual(linesFor("count-up", '<count-up :end-val="100" :preserve-value="false" />', "Stats.vue"), [1]);
  assert.deepStrictEqual(linesFor("count-up", "<CountUp end={100} preserveValue />", "Stats.tsx"), []);
});

test("reduced-motion ignores zero-duration animation shorthand", () => {
  assert.deepStrictEqual(linesFor("reduced-motion", ".hero { animation: float 0s; }", "a.css"), []);
  assert.deepStrictEqual(linesFor("reduced-motion", ".hero { animation: float 0ms linear; }", "a.css"), []);
  assert.deepStrictEqual(linesFor("reduced-motion", ".hero { animation: float 0.2s; }", "a.css"), [1]);
});

test("nested-cards reads braced className and class string literals", () => {
  const rule = (src, file = "A.tsx") => linesFor("nested-cards", src, file);
  assert.deepStrictEqual(rule('<div className={"rounded-lg border shadow p-4"}><Card /></div>'), [1]);
  assert.deepStrictEqual(rule('<Card><div className={"rounded-lg border shadow p-4"} /></Card>'), [1]);
  assert.deepStrictEqual(rule('<div class={"card"}><div class={"card"}>x</div></div>', "a.html"), [1]);
  assert.deepStrictEqual(rule('<div title={"<Card>"}><Card /></div>'), []);
});

test("nested-cards reads card classes from cn() calls and class bindings", () => {
  const lines = (src, file = "plans.tsx") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "nested-cards").map((f) => f.line);
  assert.deepStrictEqual(lines('export const A = () => (\n  <Card>\n    <div className={cn("rounded-xl border bg-card p-4 shadow-sm", active && "ring-2")}>Pro</div>\n  </Card>\n);\n'), [2]);
  assert.deepStrictEqual(lines('export const A = () => (\n  <div className={cn("rounded-xl border p-6 shadow", className)}>\n    <div className="rounded-lg border p-4 shadow-sm">x</div>\n  </div>\n);\n'), [2]);
  assert.deepStrictEqual(lines('export const A = () => (\n  <div className={`rounded-xl border p-6 shadow ${active ? "ring" : ""}`}>\n    <div className="rounded-lg border p-4 shadow-sm">x</div>\n  </div>\n);\n'), [2]);
  assert.deepStrictEqual(lines("<template>\n  <div class=\"rounded-xl border p-6 shadow\">\n    <div :class=\"['rounded-lg border p-4 shadow-sm', active && 'ring']\">x</div>\n  </div>\n</template>\n", "Plans.vue"), [2]);
  assert.deepStrictEqual(lines("<div class=\"rounded-xl border p-6 shadow\">\n  <div [ngClass]=\"'rounded-lg border p-4 shadow-sm'\">x</div>\n</div>\n", "plans.component.html"), [1]);
  assert.deepStrictEqual(lines("export const A = () => (\n  <div className={cn({ 'flex': row }, 'rounded-xl border p-6 shadow')}>\n    <div className=\"rounded-lg border p-4 shadow-sm\">x</div>\n  </div>\n);\n"), [2]);
  assert.deepStrictEqual(lines("export const A = () => (\n  <div className={`rounded-xl border\n    p-6 shadow`}>\n    <div className=\"rounded-lg border p-4 shadow-sm\">x</div>\n  </div>\n);\n"), [2]);
  // a module class, a plain flex row or classes only added in an error state are not a card
  assert.deepStrictEqual(lines('export const A = () => (\n  <div className={cn("rounded-xl border p-6 shadow")}>\n    <div className={cn("rounded-lg", open && "border", !open && "shadow")}>x</div>\n  </div>\n);\n'), []);
  assert.deepStrictEqual(lines("<template>\n  <div class=\"card\">\n    <div :class=\"mode === 'card' && 'p-4'\">x</div>\n  </div>\n</template>\n", "Plans.vue"), []);
  assert.deepStrictEqual(lines('export const A = () => (\n  <div className={cn("rounded-xl border p-6 shadow")}>\n    <div className={cn("rounded-lg", (open && "border"), (!open && "shadow"))}>x</div>\n  </div>\n);\n'), []);
  assert.deepStrictEqual(lines("<template>\n  <div class=\"card\">\n    <div :class=\"`card${'-header'}`\">x</div>\n  </div>\n</template>\n", "Plans.vue"), []);
  assert.deepStrictEqual(lines("<template>\n  <div class=\"card\">\n    <div :class=\"enabled && ['card']\">x</div>\n  </div>\n</template>\n", "Plans.vue"), []);
  assert.deepStrictEqual(lines("<template>\n  <div class=\"card\">\n    <div :class=\"enabled &amp;&amp; ['card']\">x</div>\n  </div>\n</template>\n", "Plans.vue"), []);
  // a module lookup, a computed key and a class built around a placeholder are not classes that apply
  assert.deepStrictEqual(lines('export const A = () => (\n  <div className="card">\n    <div className={styles["card"]}>x</div>\n    <div className={cn({ ["card"]: false })}>y</div>\n  </div>\n);\n'), []);
  assert.deepStrictEqual(lines("<template>\n  <div class=\"card\">\n    <div :class=\"`rounded-lg border shadow-${size}`\">x</div>\n  </div>\n</template>\n", "Plans.vue"), []);
  // an escaped quote inside the literal does not end it
  assert.deepStrictEqual(lines('export const A = () => (\n  <div className="card">\n    <div className={cn("rounded border shadow before:content-[\\"x\\"]")}>x</div>\n  </div>\n);\n'), [2]);
  assert.deepStrictEqual(lines("export const A = () => (\n  <div className={cn('relative flex rounded-sm px-2', { 'border shadow-md': hasErrors })}>\n    <div className=\"rounded-md border p-2 shadow-sm\">x</div>\n  </div>\n);\n"), []);
  assert.deepStrictEqual(lines('export const A = () => (\n  <div className={cn("rounded-xl border p-6 shadow")}>\n    <div className={styles.card}>x</div>\n    <div className={cn("flex gap-2")}>y</div>\n  </div>\n);\n'), []);
});

test("ownerTag recognizes tags starting with Angular bindings, events, directives and refs", () => {
  assert.deepStrictEqual(linesFor("vague-button", '<button [disabled]="busy" title="Submit">Save</button>', "a.html"), []);
  assert.deepStrictEqual(linesFor("vague-button", '<button (click)="save()" title="Submit">Save</button>', "a.html"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<table><thead><tr><th [class.active]="isActive" class="uppercase tracking-widest">Name</th></tr></thead></table>', "a.html"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<table><thead><tr><th *ngIf="show" class="uppercase tracking-widest">Name</th></tr></thead></table>', "a.html"), []);
  assert.deepStrictEqual(linesFor("tracked-caps-label", '<table><thead><tr><th #hdr class="uppercase tracking-widest">Name</th></tr></thead></table>', "a.html"), []);
});

test("clickable-div reads the tw- class prefix", () => {
  const lines = (src) => scanSource(src, "row.tsx", { kind: "web" }).filter((f) => f.rule === "clickable-div").map((f) => f.line);
  // a handler that only stops the event is not a click target, unless the pointer cursor says it is
  assert.deepStrictEqual(lines('<span className="tw-cursor-pointer" onClick={(e) => e.stopPropagation()}>x</span>\n'), [1]);
  assert.deepStrictEqual(lines('<span className="tw-text-sm" onClick={(e) => e.stopPropagation()}>x</span>\n'), []);
  assert.deepStrictEqual(lines('<span className="x-tw-cursor-pointer" onClick={(e) => e.stopPropagation()}>x</span>\n'), []);
});

test("clickable-div accepts Angular [tabindex] and [attr.tabindex] bindings", () => {
  const lines = (src) => linesFor("clickable-div", src, "a.html");
  assert.deepStrictEqual(lines('<div (click)="open()" role="button" [tabindex]="0">Open</div>'), []);
  assert.deepStrictEqual(lines('<div (click)="open()" role="button" [attr.tabindex]="0">Open</div>'), []);
  assert.deepStrictEqual(lines('<div (click)="open()" role="button" data-tabindex="0">Open</div>'), [1]);
});

test("rtl-physical reads the tw- class prefix", () => {
  const lines = (src, file = "page.component.html") => scanSource(src, file, { kind: "web" }).filter((f) => f.rule === "rtl-physical").map((f) => f.line);
  assert.deepStrictEqual(lines('<html dir="rtl">\n<div class="tw-ml-4 tw-p-2">x</div>\n'), [2]);
  assert.deepStrictEqual(lines('<html dir="rtl">\n<p class="tw-text-left">x</p>\n'), [2]);
  // logical classes are the fix
  assert.deepStrictEqual(lines('<html dir="rtl">\n<div class="tw-ms-4 tw-text-start">x</div>\n'), []);
  assert.deepStrictEqual(lines('<p className="tw-tracking-wide">مرحبا بكم</p>\n', "a.tsx"), [1]);
  // a prefixed half offset pulled back by its own translate is centered in either direction
  assert.deepStrictEqual(lines('<html dir="rtl">\n<div class="tw-absolute tw-left-1/2 -tw-translate-x-1/2">x</div>\n'), []);
  assert.deepStrictEqual(lines('<html dir="rtl">\n<div class="tw-absolute tw-left-1/2">x</div>\n'), [2]);
});

test("rtl-physical flags CSS border-left/right width, color and style longhands", () => {
  for (const [src, file] of [
    [".card { direction: rtl; border-left-width: 2px; }", "a.css"],
    [".card { direction: rtl; border-right-color: #ccc; }", "a.css"],
    ['<div dir="rtl" style="border-left-style: solid">x</div>', "a.html"],
  ]) assert.deepStrictEqual(linesFor("rtl-physical", src, file), [1], src);
  for (const [src, file] of [
    [".card { direction: rtl; border-inline-start-width: 2px; }", "a.css"],
    [".card { direction: rtl; --border-left-width: 2px; }", "a.css"],
  ]) assert.deepStrictEqual(linesFor("rtl-physical", src, file), [], src);
});

test("em-dash flags a multi-line dash before an inline tag and uppercase hex entity", () => {
  assert.deepStrictEqual(linesFor("em-dash", "<p>\n  Ship faster —\n  <strong>no config</strong>\n</p>", "Hero.tsx"), [2]);
  assert.deepStrictEqual(linesFor("em-dash", "<p>Ship faster &#X2014; no config</p>", "Hero.tsx"), [1]);
  assert.deepStrictEqual(linesFor("em-dash", "<p>\n  Ship faster &mdash;\n</p>", "Hero.tsx"), []);
});

test("em-dash measures wrapped copy as shown, not with its indentation", () => {
  const pad = " ".repeat(14);
  const copy = ["Groups are for organizing your team. They work best when centered", "around a function or a responsibility — Support or Engineering, for", "example."];
  assert.deepStrictEqual(linesFor("em-dash", `<Trans>\n${copy.map((l) => pad + l).join("\n")}\n</Trans>`, "GroupDialogs.tsx"), [3]);
  // long prose stays long however it wraps
  const prose = ["Long article prose that runs on and on, ".repeat(3), "Long article prose that runs on and on, ".repeat(2), "and then — at last — it ends."];
  assert.deepStrictEqual(linesFor("em-dash", `<p>\n${prose.map((l) => "  " + l).join("\n")}\n</p>`, "Post.tsx"), []);
  // literal non-breaking spaces are shown one by one, so they still count
  assert.deepStrictEqual(linesFor("em-dash", `<p>${"words\u00a0\u00a0".repeat(23)}and — then</p>`, "Post.tsx"), []);
});

test("em-dash reads a dash where the copy wraps onto the next line", () => {
  // Prettier breaks long JSX text at any space, also the one around the dash
  assert.deepStrictEqual(linesFor("em-dash", "<p>\n  Fast\n  &mdash; and free\n</p>\n", "Hero.tsx"), [3]);
  assert.deepStrictEqual(linesFor("em-dash", "<p>\n  Fast —\n  and free\n</p>\n", "Hero.tsx"), [2]);
  assert.deepStrictEqual(linesFor("em-dash", "<p>\n  Our editor is fast and private\n  &mdash; and it is free for everyone.\n</p>\n", "Hero.tsx"), [3]);
  // a dash in its own element is still not between words
  assert.deepStrictEqual(linesFor("em-dash", "<p>Fast</p>\n<p>— and free</p>\n", "Hero.tsx"), []);
});

test("long lists, class strings, comments and nested templates stay fast", () => {
  const inputs = [
    [".panel {\n  transition:\n    opacity 0.2s,\n" + " ".repeat(40000) + "\n}\n", "panel.css"],
    ['export const A = () => (\n  <div className="card">\n    <div className={cn("' + '\\"'.repeat(20000) + ')}>x</div>\n  </div>\n);\n', "plans.tsx"],
    ["const tpl = " + "html`${".repeat(3000) + "x" + "}`".repeat(3000) + ";\n", "tpl.ts"],
    ["toast(/* " + "a ".repeat(750) + "*/ message);\n", "save.ts"],
    ["toast(" + " ".repeat(40000) + "message);\n", "save.ts"],
  ];
  for (const [src, file] of inputs) {
    const from = performance.now();
    scanSource(src, file, { kind: "web" });
    const took = performance.now() - from;
    assert.ok(took < 3000, `${file}: ${Math.round(took)} ms`);
  }
});
