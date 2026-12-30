"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");
const { scan, scanSource, rules, main, blankComments, STACK_BY_EXT } = require("../skills/unslop-anything/scripts/detect.js");

const detectPath = path.join(__dirname, "..", "skills", "unslop-anything", "scripts", "detect.js");
const OOPS = 'const a = "Oops";\n';

function withTree(files, fn, { config = true } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "unslop-")));
  try {
    const all = config && !(".unslop-anything/config.json" in files) ? { ".unslop-anything/config.json": "{}", ...files } : files;
    for (const [rel, text] of Object.entries(all)) {
      const file = path.join(root, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    return fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const relTo = (root, f) => path.relative(root, path.resolve(f.file)).split(path.sep).join("/");
const scanned = (root, opts = { platform: "universal" }, targets = [root]) =>
  scan(targets, opts).findings.map((f) => relTo(root, f)).sort();

function run(args, { cwd } = {}) {
  const before = process.cwd();
  const log = console.log;
  const err = console.error;
  let out = "";
  let errors = "";
  console.log = (s) => (out += `${s}\n`);
  console.error = (s) => (errors += `${s}\n`);
  try {
    if (cwd) process.chdir(cwd);
    const code = main(args);
    return { code, out, err: errors };
  } finally {
    console.log = log;
    console.error = err;
    process.chdir(before);
  }
}

test("files named .min.js or .d.ts are not scanned", () => {
  withTree({ "a.min.js": OOPS, "b.d.ts": OOPS, "c.ts": OOPS, "d.js": OOPS }, (root) => {
    assert.deepStrictEqual(scanned(root), ["c.ts", "d.js"]);
  });
});

test("files named .min.css are not scanned in a folder but are read when named directly", () => {
  const css = ".a{transition:all .3s}\n";
  withTree({ "app.min.css": css, "APP.MIN.CSS": css, "app.css": css }, (root) => {
    assert.deepStrictEqual(scanned(root), ["app.css"]);
    assert.deepStrictEqual(scanned(root, { platform: "universal" }, [path.join(root, "app.min.css")]), ["app.min.css"]);
  });
});

test("compiled Tailwind CSS is not scanned", () => {
  const rules = (css) => scanSource(css, "globals.css").map((f) => f.rule);
  const utilities = ".backdrop-blur-lg {\n  --tw-backdrop-blur: blur(16px);\n  backdrop-filter: blur(16px);\n}\n.transition-all {\n  transition: all .3s;\n}\n";
  assert.deepStrictEqual(rules(`/*! tailwindcss v4.1.15 | MIT License | https://tailwindcss.com */\n${utilities}`), []);
  assert.deepStrictEqual(rules(`/*\n! tailwindcss v3.4.1 | MIT License | https://tailwindcss.com\n*/\n${utilities}`), []);
  // a source stylesheet that imports Tailwind or mentions it later is still read
  assert.ok(rules(`@import "tailwindcss";\n${utilities}`).length > 0);
  assert.ok(rules(`${utilities}/*! tailwindcss v4.1.15 | MIT License */\n`).length > 0);
  assert.ok(rules(`/*! tailwindcss v4 migration notes */\n${utilities}`).length > 0);
});

test("a file saved with a UTF-8 BOM is read like the same file without it", () => {
  const rules = (src, file) => scanSource(src, file, { kind: "mobile" }).map((f) => `${f.rule}:${f.line}`);
  for(const [src, file] of [
    ["import AppKit\nlabel.font = .systemFont(ofSize: 13)\n", "ProfileHeader.swift"],
    ["import { Text } from '@react-email/components';\nexport const Welcome = ({ name }) => <Text>Hi {name}!</Text>;\n", "src/templates/Welcome.tsx"],
    ["import UIKit\nlabel.font = .systemFont(ofSize: 13)\n", "ProfileHeader.swift"],
  ]) {
    assert.deepStrictEqual(rules("\uFEFF" + src, file), rules(src, file));
  }
  // and the parity is the right answer, not two empty scans
  assert.deepStrictEqual(rules("\uFEFFimport UIKit\nlabel.font = .systemFont(ofSize: 13)\n", "ProfileHeader.swift"), ["fixed-text-size:2"]);
  assert.deepStrictEqual(rules("\uFEFFimport AppKit\nlabel.font = .systemFont(ofSize: 13)\n", "ProfileHeader.swift"), []);
  const greeting = "export const Welcome = ({ name }) => <Text>Hi {name}!</Text>;\n";
  assert.ok(rules("\uFEFF" + greeting, "src/templates/Welcome.tsx").includes("welcome-back:1"));
  assert.ok(!rules("\uFEFFimport { Text } from '@react-email/components';\n" + greeting, "src/templates/Welcome.tsx").some((r) => r.startsWith("welcome-back")));
});

test("test files and test folders are skipped unless --include-tests is given", () => {
  const files = {
    "src/App.ts": OOPS,
    "src/App.test.ts": OOPS,
    "src/App.spec.tsx": OOPS,
    "__tests__/b.ts": OOPS,
    "e2e/c.ts": OOPS,
  };
  withTree(files, (root) => {
    assert.deepStrictEqual(scanned(root), ["src/App.ts"]);
    assert.deepStrictEqual(scanned(root, { platform: "universal", includeTests: true }), [
      "__tests__/b.ts", "e2e/c.ts", "src/App.spec.tsx", "src/App.test.ts", "src/App.ts",
    ]);
    const cli = JSON.parse(run([root, "--json", "--platform", "universal", "--include-tests"]).out);
    assert.strictEqual(cli.filesScanned, 5);
    assert.strictEqual(JSON.parse(run([root, "--json", "--platform", "universal"]).out).filesScanned, 1);
  });
});

test("SwiftPM Tests/ and Xcode's *Tests/ and *UITests/ folders are test folders (issue #1038)", () => {
  const view = 'import SwiftUI\n\nstruct HomeView: View {\n    var body: some View { Text("Welcome back") }\n}\n';
  const files = {
    "Sources/App/HomeView.swift": view,
    "Tests/AppTests/Fixture.swift": view,
    "MyAppTests/F.swift": view,
    "MyAppUITests/Screens/Page.swift": view,
    // A folder that merely ends in "test" in lowercase is app code.
    "Contest/C.swift": view,
  };
  withTree(files, (root) => {
    assert.deepStrictEqual(scanned(root, { platform: "mobile" }), [
      "Contest/C.swift",
      "Sources/App/HomeView.swift",
    ]);
  });
});

test("RSpec's spec/ and a specs/ folder are test folders", () => {
  const files = {
    "app/javascript/App.ts": OOPS,
    "spec/javascript/App.ts": OOPS,
    "app/javascript/helper/specs/fixtures.js": OOPS,
    // only the whole folder name counts
    "app/specsheet/Sheet.ts": OOPS,
    "app/inspect/Inspect.ts": OOPS,
  };
  withTree(files, (root) => {
    assert.deepStrictEqual(scanned(root), ["app/inspect/Inspect.ts", "app/javascript/App.ts", "app/specsheet/Sheet.ts"]);
    assert.deepStrictEqual(scanned(root, { platform: "universal", includeTests: true }), [
      "app/inspect/Inspect.ts",
      "app/javascript/App.ts",
      "app/javascript/helper/specs/fixtures.js",
      "app/specsheet/Sheet.ts",
      "spec/javascript/App.ts",
    ]);
  });
});

test("dependency, build and hidden folders are not scanned", () => {
  const skipped = [
    "node_modules", ".git", "Pods", "build", "dist", ".expo", ".dart_tool", "DerivedData", ".gradle",
    ".idea", ".vscode", "coverage", "vendor", ".next", "www", "Carthage", ".build", "generated", "__generated__",
    ".hidden",
  ];
  const files = { "keep/A.ts": OOPS };
  for (const dir of skipped) files[`${dir}/x/B.ts`] = OOPS;
  withTree(files, (root) => {
    assert.deepStrictEqual(scanned(root), ["keep/A.ts"]);
  });
});

test("a file of exactly 1,000,000 characters is scanned, one character more is not", () => {
  const pad = (n) => `${OOPS}//${"x".repeat(n - OOPS.length - 2)}`;
  withTree({ "Exact.ts": pad(1_000_000), "Over.ts": pad(1_000_001), "Small.ts": OOPS }, (root) => {
    assert.strictEqual(fs.readFileSync(path.join(root, "Exact.ts"), "utf8").length, 1_000_000);
    assert.deepStrictEqual(scanned(root), ["Exact.ts", "Small.ts"]);
  });
});

test("--ignore silences a rule, takes a comma list, and config ignoreRules add to it", () => {
  const source = 'const a = "Oops";\nconst b = <p>Welcome back</p>;\n';
  withTree({ "A.tsx": source }, (root) => {
    const rulesFor = (...extra) => JSON.parse(run([root, "--json", "--platform", "universal", ...extra]).out).findings.map((f) => f.rule).sort();
    assert.deepStrictEqual(rulesFor(), ["oops-error", "welcome-back"]);
    assert.deepStrictEqual(rulesFor("--ignore", "oops-error"), ["welcome-back"]);
    const both = run([root, "--json", "--platform", "universal", "--ignore", "oops-error,welcome-back"]);
    assert.strictEqual(both.code, 0);
    assert.deepStrictEqual(JSON.parse(both.out).findings, []);
    assert.deepStrictEqual(rulesFor("--ignore", "welcome-back", "--ignore", "oops-error"), []);
  });
  withTree({ "A.tsx": source, ".unslop-anything/config.json": JSON.stringify({ ignoreRules: ["welcome-back"] }) }, (root) => {
    const result = JSON.parse(run([root, "--json", "--platform", "universal", "--ignore", "oops-error"]).out);
    assert.strictEqual(result.filesScanned, 1);
    assert.deepStrictEqual(result.findings, []);
  });
});

test("a suppression comment can list several rules separated by commas", () => {
  const source = [
    'const a = "Oops"; // unslop-anything-ignore welcome-back, oops-error',
    'const b = "Oops"; // unslop-anything-ignore welcome-back, emoji-icon',
    "",
  ].join("\n");
  assert.deepStrictEqual(scanSource(source, "a.ts").map((f) => `${f.rule}:${f.line}`), ["oops-error:2"]);
});

test("the project kind comes from the nearest package.json above the file", () => {
  const hover = "export const A = () => <a onMouseEnter={go}>Docs</a>;\n";
  const rulesAt = (root, rel) => scan([path.join(root, rel)]).findings.map((f) => f.rule);
  withTree({ "package.json": '{"dependencies":{"react-dom":"*"}}', "src/screens/deep/A.tsx": hover }, (root) => {
    assert.deepStrictEqual(rulesAt(root, "src/screens/deep/A.tsx"), []);
  });
  withTree({ "package.json": '{"dependencies":{"react-native":"*"}}', "src/screens/deep/A.tsx": hover }, (root) => {
    assert.deepStrictEqual(rulesAt(root, "src/screens/deep/A.tsx"), ["hover-only"]);
  });
  withTree({
    "package.json": '{"dependencies":{"react-dom":"*"}}',
    "native/package.json": '{"dependencies":{"react-native":"*"}}',
    "native/A.tsx": hover,
    "tooling/package.json": '{"name":"tooling"}',
    "tooling/B.tsx": hover,
  }, (root) => {
    assert.deepStrictEqual(rulesAt(root, "native/A.tsx"), ["hover-only"]);
    assert.deepStrictEqual(rulesAt(root, "tooling/B.tsx"), []);
  });
});

test("peerDependencies count when reading the project kind", () => {
  const hover = "export const A = () => <a onMouseEnter={go}>Docs</a>;\n";
  withTree({ "package.json": '{"peerDependencies":{"react-dom":"*"}}', "A.tsx": hover }, (root) => {
    assert.deepStrictEqual(scan([root]).findings, []);
  });
  withTree({ "package.json": '{"devDependencies":{"react-dom":"*"}}', "A.tsx": hover }, (root) => {
    assert.deepStrictEqual(scan([root]).findings, []);
  });
});

test("a config in the current folder is the last fallback, after the ones above the scan target", () => {
  withTree({ "cfg/.unslop-anything/config.json": '{"ignoreRules":["oops-error"]}', "proj/A.ts": OOPS, "other/.keep.txt": "" }, (root) => {
    const proj = path.join(root, "proj");
    const result = (cwd) => {
      const before = process.cwd();
      process.chdir(cwd);
      try {
        return scan([proj], { platform: "universal" }).findings.map((f) => f.rule);
      } finally {
        process.chdir(before);
      }
    };
    assert.deepStrictEqual(result(path.join(root, "cfg")), []);
    assert.deepStrictEqual(result(path.join(root, "other")), ["oops-error"]);
  }, { config: false });
  withTree({
    "cfg/.unslop-anything/config.json": '{"ignoreRules":["oops-error"]}',
    "proj/.unslop-anything/config.json": "{}",
    "proj/A.ts": OOPS,
  }, (root) => {
    const before = process.cwd();
    process.chdir(path.join(root, "cfg"));
    try {
      assert.deepStrictEqual(scan([path.join(root, "proj")], { platform: "universal" }).findings.map((f) => f.rule), ["oops-error"]);
    } finally {
      process.chdir(before);
    }
  }, { config: false });
});

test("every target given on the command line is scanned", () => {
  withTree({ "a/A.ts": OOPS, "b/B.ts": OOPS, "c/C.ts": OOPS }, (root) => {
    assert.deepStrictEqual(scanned(root, { platform: "universal" }, [path.join(root, "a"), path.join(root, "b")]), ["a/A.ts", "b/B.ts"]);
    assert.strictEqual(JSON.parse(run([path.join(root, "c"), path.join(root, "b"), "--json", "--platform", "universal"]).out).filesScanned, 2);
  });
});

test("findings are sorted by severity, then file, then line", () => {
  const a = [
    'const x = <div className="transition-all" />;',
    "const y = 1;",
    'const a = "Oops";',
    "const z = 2;",
    'const b = "Oops";',
    "",
  ].join("\n");
  const b = ['const q = 1;', 'const c = "Oops";', ""].join("\n");
  withTree({ "B.tsx": b, "A.tsx": a }, (root) => {
    const found = scan([root], { platform: "universal" }).findings;
    assert.deepStrictEqual(found.map((f) => `${f.severity}:${relTo(root, f)}:${f.line}`), [
      "noticeable:A.tsx:3",
      "noticeable:A.tsx:5",
      "noticeable:B.tsx:2",
      "minor:A.tsx:1",
    ]);
  });
});

test("the text report lists files in order with the counts of each severity", () => {
  withTree({ "B.tsx": 'const c = "Oops";\n', "A.tsx": 'const x = <div className="transition-all" />;\nconst a = "Oops";\n' }, (root) => {
    const { code, out } = run([root, "--platform", "universal"], { cwd: root });
    assert.strictEqual(code, 2);
    const lines = out.split("\n");
    assert.strictEqual(lines[0], "3 findings in 2 of 2 files (2 noticeable, 1 minor)");
    const order = [...new Set(lines.filter((l) => /^[AB]\.tsx:\d+ /.test(l)).map((l) => l.split(":")[0]))];
    assert.deepStrictEqual(order, ["A.tsx", "B.tsx"]);
    assert.match(out, /^A\.tsx:1 +minor +transition-all +\S/m);
    assert.match(out, /Fixes: npx unslop-anything detect --list-rules/);
  });
  // every message starts in the same column, even after the longest rule id (issue #1419)
  withTree({ "Post.tsx": "<p>Jane Smith · 5 min read · March 3</p>\n<h1>Welcome back!</h1>\n" }, (root) => {
    const { out } = run([root], { cwd: root });
    const rows = out.split("\n").filter((l) => l.startsWith("Post.tsx:"));
    const starts = rows.map((l) => l.indexOf(rules.find((r) => l.includes(` ${r.id} `)).message));
    assert.strictEqual(rows.length, 2, out);
    assert.strictEqual(new Set(starts).size, 1, out);
  });
});

test("an .xml file is only read when it looks like Android", () => {
  const welcome = "<project><name>Welcome back</name><item android:textSize=\"12dp\"/></project>\n";
  withTree({ "pom.xml": welcome }, (root) => {
    assert.deepStrictEqual(scan([root], { platform: "universal" }).findings, []);
    assert.strictEqual(scan([root], { platform: "universal" }).filesScanned, 1);
  });
  withTree({ "res/layout/main.xml": '<LinearLayout><TextView android:textSize="12dp"/></LinearLayout>\n' }, (root) => {
    assert.deepStrictEqual(scan([root]).findings.map((f) => f.rule), ["fixed-text-size"]);
  });
});

test("a snippet is the trimmed line, cut at 120 characters", () => {
  const long = `  const a = "Oops"; // ${"x".repeat(300)}`;
  const [finding] = scanSource(`${long}\n`, "a.ts");
  assert.strictEqual(finding.snippet.length, 120);
  assert.strictEqual(finding.snippet, long.trim().slice(0, 120));
  assert.strictEqual(scanSource('    const a = "Oops";   \n', "a.ts")[0].snippet, 'const a = "Oops";');
});

test("--sarif carries the snippet in the region and lists unreadable files as notifications", () => {
  withTree({ "A.ts": OOPS, "B.ts": "const b = 1;\n" }, (root) => {
    const sarif = JSON.parse(run([root, "--sarif", "--platform", "universal"], { cwd: root }).out);
    const [result] = sarif.runs[0].results;
    assert.deepStrictEqual(result.locations[0].physicalLocation.region, { startLine: 1, snippet: { text: 'const a = "Oops";' } });
    assert.deepStrictEqual(sarif.runs[0].invocations, [{ executionSuccessful: true }]);

    const bad = path.join(root, "B.ts");
    const read = fs.readFileSync;
    fs.readFileSync = (f, ...rest) => {
      if (f === bad) throw Object.assign(new Error("EACCES"), { code: "EACCES" });
      return read(f, ...rest);
    };
    let outcome;
    try {
      outcome = run([root, "--sarif", "--platform", "universal"], { cwd: root });
    } finally {
      fs.readFileSync = read;
    }
    assert.strictEqual(outcome.code, 1);
    assert.match(outcome.err, /Could not read 1 file\(s\): B\.ts/);
    const [invocation] = JSON.parse(outcome.out).runs[0].invocations;
    assert.strictEqual(invocation.executionSuccessful, false);
    assert.deepStrictEqual(invocation.toolExecutionNotifications, [{
      level: "error",
      message: { text: "Could not read this file. The scan is incomplete." },
      locations: [{ physicalLocation: { artifactLocation: { uri: "B.ts" } } }],
    }]);
  });
});

test("--sarif writes to a .json or .sarif file, and says when it cannot", () => {
  withTree({ "src/A.ts": OOPS }, (root) => {
    for (const name of ["out.json", "out.sarif", "OUT.SARIF"]) {
      const file = path.join(root, name);
      const outcome = run([path.join(root, "src"), "--sarif", file, "--platform", "universal"], { cwd: root });
      assert.strictEqual(outcome.code, 2, name);
      assert.strictEqual(outcome.out, "", name);
      const log = JSON.parse(fs.readFileSync(file, "utf8"));
      assert.strictEqual(log.version, "2.1.0");
      assert.strictEqual(log.runs[0].results.length, 1);
    }
    const missing = path.join(root, "no", "such", "dir", "out.sarif");
    const failed = run([path.join(root, "src"), "--sarif", missing, "--platform", "universal"], { cwd: root });
    assert.strictEqual(failed.code, 1);
    assert.match(failed.err, /^Could not write .*out\.sarif: /);
    assert.ok(!fs.existsSync(missing));
  });
});

test("--help and -h print the usage and exit 0", () => {
  for (const flag of ["--help", "-h"]) {
    const outcome = run([flag]);
    assert.strictEqual(outcome.code, 0, flag);
    assert.match(outcome.out, /^Usage: unslop-anything detect \[paths\.\.\.\]/);
    assert.match(outcome.out, /Exit code: 0 clean, 2 findings at or above --fail-on/);
  }
});

test("--list-rules prints each rule on three lines: summary, fix, and where it applies", () => {
  const outcome = run(["--list-rules"]);
  assert.strictEqual(outcome.code, 0);
  const lines = outcome.out.trimEnd().split("\n");
  assert.strictEqual(lines.length, rules.length * 3);
  // the id column is as wide as the longest rule id (issue #1419)
  const width = Math.max(...rules.map((r) => r.id.length));
  for (const [i, r] of rules.entries()) {
    assert.strictEqual(lines[i * 3], `${r.id.padEnd(width)}  ${r.severity.padEnd(10)}  ${r.family.padEnd(15)}  ${r.message}`);
    assert.strictEqual(lines[i * 3 + 1], `${" ".repeat(width + 2)}Fix: ${r.fix}`);
    const show = (v) => (v ? v.join(", ") : "all");
    assert.strictEqual(lines[i * 3 + 2], `${" ".repeat(width + 2)}Stacks: ${show(r.stacks)} | Platforms: ${show(r.platforms)}`);
  }
});

test("the detector runs as a script and its exit code is the scan result", () => {
  withTree({ "A.ts": OOPS, "clean/B.ts": "const b = 1;\n" }, (root) => {
    const dirty = spawnSync(process.execPath, [detectPath, root, "--platform", "universal"], { encoding: "utf8" });
    assert.strictEqual(dirty.status, 2);
    const clean = spawnSync(process.execPath, [detectPath, path.join(root, "clean"), "--platform", "universal"], { encoding: "utf8" });
    assert.strictEqual(clean.status, 0);
  });
});

const GOLDEN = {
  "Breadcrumbs.tsx": ["breadcrumbs-in-app:3"],
  "Dashboard.swift": ["gradient-text:9", "fixed-text-size:13", "back-gesture:21", "drawer-nav:22", "tracked-caps-label:8", "vague-button:16", "safe-area-off:23", "safe-area-off:24", "safe-area-off:25", "unvirtualized-list:6", "slop-gradient:9", "slop-gradient:19", "status-dot:12", "glow-shadow:20", "glass-everywhere:26"],
  "HomeScreen.tsx": ["drawer-nav:4", "template-theme:13", "gradient-text:16", "fixed-text-size:25", "back-gesture:37", "buzzword-copy:11", "invented-stat:19", "invented-stat:20", "emoji-icon:25", "keyboard-cover:26", "vague-button:31", "hover-only:32", "unvirtualized-list:8", "slop-gradient:9", "nested-cards:17", "oops-error:30", "welcome-back:10", "sparkle-icon:11", "status-dot:23", "status-dot:24", "glow-shadow:32"],
  "MainScreen.kt": ["template-theme:3", "gradient-text:14", "drawer-nav:17", "back-gesture:22", "vague-button:16", "unvirtualized-list:7", "nested-cards:9", "slop-gradient:14", "status-dot:13", "glow-shadow:15"],
  "ViewController.swift": ["fixed-text-size:9", "fixed-text-size:10", "back-gesture:17"],
  "home.dart": ["template-theme:3", "back-gesture:10", "gradient-text:21", "fixed-text-size:25", "vague-button:23", "unvirtualized-list:12", "nested-cards:14", "slop-gradient:21", "glow-shadow:22", "status-dot:24"],
  "android/AndroidManifest.xml": ["back-gesture:6"],
  "android/activity_main.xml": ["fixed-text-size:11"],
  "android/strings.xml": ["emoji-icon:4"],
  "web/Blob.tsx": ["decorative-blob:3"],
  "web/Features.tsx": ["staccato-slogan:9", "heavy-weight:9", "narrated-ui:10", "template-punctuation:11", "reassurance-note:12", "static-badge:13", "edge-stripe:14", "off-grid-spacing:15", "em-dash:15", "count-up:16", "invented-stat:16", "decorative-numbering:19"],
  "web/Card.svelte": ["clickable-div:7", "img-no-alt:9", "transition-all:7"],
  "web/Hero.astro": ["clickable-div:8", "img-no-alt:10", "transition-all:8", "hover-scale:8"],
  "web/Ionic.html": ["nested-cards:17"],
  "web/Landing.tsx": ["gradient-text:13", "unverified-claim:14", "img-no-alt:15", "clickable-div:19", "focus-removed:23", "placeholder-label:23", "tracked-caps-label:12", "decorative-pulse:16", "reduced-motion:16", "transition-all:19", "hover-scale:19", "icon-tile:20", "slop-gradient:13", "status-dot:16", "entrance-everywhere:28", "default-lucide:1"],
  "web/Pricing.vue": ["clickable-div:4", "img-no-alt:7", "transition-all:4", "hover-scale:4"],
  "web/index.html": ["zoom-disabled:4"],
  "web/Story.html": ["hover-no-focus:6", "hidden-at-rest:7", "animate-layout:9", "tracked-caps-label:14", "rtl-physical:14", "accent-word:15", "template-punctuation:16", "template-punctuation:17", "placeholder-content:18", "rtl-physical:19"],
  "web/tokens.css": ["default-accent:2", "token-sprawl:14"],
  "web/styles.css": ["focus-removed:12", "gradient-text:22", "tracked-caps-label:6", "transition-all:13", "hover-scale:16", "reduced-motion:28", "slop-gradient:21", "decorative-pulse:27", "default-font:2"],
};

test("every slop fixture file is in the golden list", () => {
  const found = [];
  (function walkDir(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walkDir(full);
      else if (STACK_BY_EXT[path.extname(entry.name).toLowerCase()]) found.push(path.relative(path.join(__dirname, "fixtures", "slop"), full).split(path.sep).join("/"));
    }
  })(path.join(__dirname, "fixtures", "slop"));
  assert.deepStrictEqual(found.sort(), Object.keys(GOLDEN).sort());
});

for (const [file, expected] of Object.entries(GOLDEN)) {
  test(`slop fixture ${file} reports exactly its findings`, () => {
    const found = scan([path.join(__dirname, "fixtures", "slop", file)]).findings
      .map((f) => `${f.rule}:${f.line}`);
    assert.deepStrictEqual([...found].sort(), [...expected].sort());
  });
}

test("a // after a colon outside a string is part of a URL, not a comment", () => {
  const html = "<p>See http://x.dev, Oops, something went wrong</p>\n";
  assert.deepStrictEqual(scanSource(html, "a.tsx").map((f) => f.rule), ["oops-error"]);
  assert.deepStrictEqual(scanSource(`${html}// Oops\n`, "a.tsx").map((f) => f.line), [1]);
  assert.ok(blankComments(html, "js").includes("//x.dev"));
});

test("a block comment that never closes runs to the end of the file and the scan still ends", () => {
  const source = 'const a = "Oops";\n/* never closed\nconst b = "Oops";\n';
  const script = `
    const { scanSource, blankComments } = require(${JSON.stringify(detectPath)});
    const source = ${JSON.stringify(source)};
    const blanked = blankComments(source, "js");
    console.log(JSON.stringify({
      lines: scanSource(source, "a.ts").map((f) => f.line),
      bare: scanSource("/* never closed", "a.ts"),
      length: blanked.length,
      kept: blanked.slice(0, 17),
      tail: blanked.slice(18).replace(/[ \\n]/g, ""),
    }));
  `;
  const child = spawnSync(process.execPath, ["-e", script], { encoding: "utf8", timeout: 10_000 });
  assert.ifError(child.error);
  assert.strictEqual(child.status, 0, child.stderr);
  assert.deepStrictEqual(JSON.parse(child.stdout), {
    lines: [1],
    bare: [],
    length: source.length,
    kept: 'const a = "Oops";',
    tail: "",
  });
});

const fires = (rule, source, file) => scanSource(source, file).some((f) => f.rule === rule);
function expectRule(rule, file, yes, no) {
  for (const source of yes) assert.ok(fires(rule, source, file), `${rule} should flag: ${source}`);
  for (const source of no) assert.ok(!fires(rule, source, file), `${rule} should not flag: ${source}`);
}

test("icon-tile reads each shape, tint, size and centering form", () => {
  const base = { shape: "rounded-lg", tint: "bg-blue-50", size: "size-10", center: "items-center" };
  const tile = (o = {}) => {
    const p = { ...base, ...o };
    return `<div className="flex ${p.size} ${p.center} ${p.shape} ${p.tint}"><Icon /></div>\n`;
  };
  const shapes = ["rounded-md", "rounded-lg", "rounded-xl", "rounded-2xl", "rounded-3xl", "rounded-full"];
  const tints = ["bg-blue-50", "bg-red-100", "bg-blue-500/5", "bg-blue-500/10", "bg-violet/15", "bg-emerald-600/20", "bg-primary/10", "bg-primary/25", "bg-accent"];
  const sizes = ["size", "h", "w"].flatMap((p) => [8, 9, 10, 11, 12, 14].map((n) => `${p}-${n}`));
  const centers = ["items-center", "place-items-center", "justify-center"];
  const yes = [tile(), ...shapes.map((shape) => tile({ shape })), ...tints.map((tint) => tile({ tint })), ...sizes.map((size) => tile({ size })), ...centers.map((center) => tile({ center }))];
  const no = [
    tile({ shape: "rounded-sm" }), tile({ shape: "rounded" }), tile({ shape: "" }),
    tile({ tint: "bg-blue-500" }), tile({ tint: "bg-blue-200" }), tile({ tint: "bg-white" }), tile({ tint: "bg-blue-500/50" }), tile({ tint: "" }),
    tile({ size: "size-6" }), tile({ size: "size-16" }), tile({ size: "h-13" }), tile({ size: "" }),
    tile({ center: "items-start" }), tile({ center: "" }),
  ];
  expectRule("icon-tile", "a.tsx", yes, no);
  expectRule("icon-tile", "a.vue", [`<template>\n${tile()}</template>\n`], []);
  expectRule("icon-tile", "a.swift", [], [tile()]);
});

test("unverified-claim reads each social proof and speed claim form", () => {
  const units = ["teams", "companies", "developers", "users", "customers", "people", "businesses"];
  const yes = [];
  for (const verb of ["Trusted by", "Loved by", "Used by", "trusted by", "TRUSTED BY"]) yes.push(`<p>${verb} 10,000 teams</p>`);
  for (const unit of units) yes.push(`<p>Trusted by 500 ${unit}</p>`, `<p>Join 500 ${unit}</p>`);
  for (const unit of ["others", "creators"]) yes.push(`<p>Join 500 ${unit}</p>`);
  for (const amount of ["over 10", "more than 10", "10k", "10K", "10M", "10k+", "10+", "1,200", "2.5k"]) yes.push(`<p>Loved by ${amount} users</p>`, `<p>Join ${amount} developers</p>`);
  yes.push("<p>Trusted by 500 engineering teams</p>", "<p>Join 500 happy people</p>");
  for (const word of ["faster", "better", "more productive", "cheaper"]) yes.push(`<p>10x ${word}</p>`, `<p>3x ${word} than before</p>`);
  // a bare 4.9/5 before stars, rating or reviews (issue #1426)
  yes.push("<p>4.9/5 from 2,000+ reviews</p>", "<p>4.8/5 stars on G2</p>", "<p>4.7 / 5 average rating</p>", "<p>5/5 stars on G2</p>", "<p>4/5 average rating</p>");
  const no = [
    "<p>Trusted by teams</p>", "<p>Loved by our users</p>", "<p>Join the community</p>", "<p>Join us today</p>",
    "<p>Used by 500 lions</p>", "<p>Trusted by 500</p>", "<p>10x slower</p>", "<p>10 faster</p>", "<p>x faster</p>", "<p>Join 500 sheep</p>",
    "<td>4.9/5</td>", "<td>5/5</td>", "<p>5/5/2025 reviews</p>", "<p>{rating}/5 from {count} reviews</p>",
  ];
  expectRule("unverified-claim", "a.tsx", yes, no);
  expectRule("unverified-claim", "a.swift", ['Text("Trusted by 10,000 teams")'], ['Text("Trusted by teams")']);
  expectRule("unverified-claim", "a.html", ["<p>10x faster</p>"], []);
});

test("invented-stat reads each statistic form and key, in every stack that shows text", () => {
  const stats = ["98%", "99.9%", "1,200+", "12k", "12K", "3M", "3k+", "3M+", "+25%", "↑12%", "↓4%", "12 %", "7+"];
  const yes = [];
  for (const stat of stats) yes.push(`<span>${stat}</span>`, `<span> ${stat} </span>`, `const s = { value: "${stat}" };`, `const s = { value: '${stat}' };`);
  for (const key of ["value", "stat", "metric", "count", "total", "number", "figure"]) yes.push(`const s = { ${key}: "98%" };`);
  const no = [
    "<span>98</span>", "<span>98 users</span>", "<span>Save 98%</span>", "const s = { value: \"98\" };", "const s = { width: \"98%\" };",
    "const s = { amount: \"98%\" };", "<span>1234</span>", "<span>%</span>", "const s = { value: \"about 98%\" };",
  ];
  expectRule("invented-stat", "a.tsx", yes, no);
  expectRule("invented-stat", "a.vue", ["<template><b>98%</b></template>"], []);
  expectRule("invented-stat", "a.html", ["<b>98%</b>"], []);
  expectRule("invented-stat", "a.swift", ['Text("98%")', "Text('98%')"], ['Text("98")', 'Label("98%")']);
  expectRule("invented-stat", "a.kt", ['Text("98%")', 'Text(text = "98%")'], ['Text("98")']);
  expectRule("invented-stat", "a.dart", ['Text("98%")', "Text('1.2k+')"], ['Text("98 users")']);
  expectRule("invented-stat", "a.css", [], ["<span>98%</span>", 'Text("98%")']);
});

test("zoom-disabled reads each viewport form", () => {
  const yes = [
    '<meta name="viewport" content="width=device-width, user-scalable=no">',
    '<meta name="viewport" content="width=device-width, user-scalable=0">',
    '<meta name="viewport" content="width=device-width, user-scalable = no">',
    '<meta name="viewport" content="width=device-width, maximum-scale=1">',
    '<meta name="viewport" content="width=device-width, maximum-scale=1.0">',
    '<meta name="viewport" content="width=device-width, maximum-scale=1.00">',
    '<meta name="viewport" content="width=device-width, maximum-scale = 1">',
    "export const viewport = { userScalable: false };",
    "export const viewport = { maximumScale: 1 };",
    "export const viewport = { maximumScale: 1.0 };",
  ];
  const no = [
    '<meta name="viewport" content="width=device-width, user-scalable=yes">',
    '<meta name="viewport" content="width=device-width, user-scalable=1">',
    '<meta name="viewport" content="width=device-width, maximum-scale=5">',
    '<meta name="viewport" content="width=device-width, maximum-scale=1.5">',
    '<meta name="viewport" content="width=device-width, maximum-scale=10">',
    '<meta name="viewport" content="width=device-width, maximum-scale=1.05">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "export const viewport = { userScalable: true };",
    "export const viewport = { maximumScale: 2 };",
    "export const viewport = { maximumScale: 1.5 };",
  ];
  expectRule("zoom-disabled", "a.html", yes.slice(0, 7), no.slice(0, 7));
  expectRule("zoom-disabled", "a.tsx", yes, no);
  expectRule("zoom-disabled", "a.vue", [yes[0]], [no[0]]);
  expectRule("zoom-disabled", "a.swift", [], [yes[0]]);
});

test("decorative-pulse flags pulse and ping unless it is a loading skeleton", () => {
  const yes = [
    '<span className="animate-pulse bg-red-500" />', '<span className="animate-ping" />', '<span className="bg-gray-200 animate-ping" />',
    '<span className="animate-pulse" />', '<span className="animate-pulse bg-blue-500 rounded-full" />', '<span class="animate-pulse bg-grayish" />',
  ];
  const no = [
    ...["gray", "slate", "zinc", "neutral", "stone", "muted"].map((c) => `<div className="animate-pulse bg-${c}-200" />`),
    '<div className="animate-pulse bg-muted" />', '<div className="animate-pulse skeleton" />', '<div className="Skeleton animate-pulse" />',
    '<div className="animate-spin" />', '<div className="animate-pulsing" />', '<div className="pulse" />', "<div>animate-pulse</div>",
  ];
  expectRule("decorative-pulse", "a.tsx", yes, no);
  expectRule("decorative-pulse", "a.html", ['<span class="animate-ping"></span>'], ['<span class="animate-pulse bg-gray-200"></span>']);
  expectRule("decorative-pulse", "a.css", [], ['.a { class: "animate-ping" }']);
  // Motion's forever loop, but not a spinner or a skeleton (issue #1427)
  expectRule("decorative-pulse", "a.tsx", [
    '<motion.span animate={{ scale: [1, 1.4, 1], opacity: [1, 0.6, 1] }} transition={{ repeat: Infinity, duration: 1.5 }} />',
    "<motion.div animate={{ y: [0, -8, 0] }} transition={{ repeat: Infinity }} />",
  ], [
    '<motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, ease: "linear" }} />',
    '<motion.div className="h-4 bg-gray-200" animate={{ opacity: [0.5, 1, 0.5] }} transition={{ repeat: Infinity }} />',
    "<motion.div animate={{ scale: [1, 1.1] }} transition={{ duration: 0.3 }} />",
  ]);
});

test("reduced-motion reads each animation form, each fallback, and reports once per file", () => {
  const yes = [
    "@keyframes spin { to { opacity: 1 } }",
    ".a { animation: fade 0.3s ease; }",
    ".a { animation: fade .3s ease; }",
    ".a { animation: fade 300ms ease; }",
    '<div className="animate-bounce" />',
    '<div className="animate-ping" />',
    '<div className="animate-pulse" />',
    '<div className="animate-[wiggle_1s_ease-in-out_infinite]" />',
    '<div className="p-4 animate-fade-in" />',
    '<div className="animate-bounce" /> <div className="animate-spin" />',
    'const s = { animation: "fade 0.3s ease" };',
  ];
  const fallbacks = [
    "@media (prefers-reduced-motion: reduce) { .a { animation: none } }",
    "const q = window.matchMedia('(prefers-reduced-motion)');",
    "AccessibilityInfo.addEventListener('reduceMotionChanged', set);",
    "const reduce = useReducedMotion();",
    "const reduce = useReducedMotionConfig();",
    "const on = await AccessibilityInfo.isReduceMotionEnabled();",
    "const x = withTiming(1, { reduceMotion: ReduceMotion.System });",
  ];
  const no = [
    '<div className="animate-spin" />', '<div className="animate-none" />', '<div className="motion-safe:animate-bounce" />',
    '<div className="motion-reduce:animate-none animate-bounce" />', '<div className="motion-safe:animate-spin animate-bounce" />', '<div className="animate-pulse bg-gray-200" />',
    '<div className="animate-pulse skeleton" />', ".a { animation: none; }", ".a { animation: fade; }", ".a { transition: opacity 0.3s; }",
    '<div className="spin" />',
  ];
  expectRule("reduced-motion", "a.css", yes.slice(0, 4), [".a { animation: none; }", ".a { animation: fade; }", ".a { transition: opacity 0.3s; }"]);
  expectRule("reduced-motion", "a.tsx", yes.slice(4), no);
  for (const fallback of fallbacks) {
    for (const source of [".a { animation: fade 0.3s ease; }", '<div className="animate-bounce" />']) {
      const file = source.startsWith(".") ? "a.css" : "a.tsx";
      assert.ok(!fires("reduced-motion", `${source}\n${fallback}\n`, file), `${fallback} should cover ${source}`);
    }
  }
  assert.ok(fires("reduced-motion", '<div className="animate-bounce" />\nconst note = "useReducedMotion()";\n', "a.tsx"));
  assert.ok(fires("reduced-motion", '<div className="animate-bounce" />\nconst note = "ReduceMotion.System";\n', "a.tsx"));
  const twice = scanSource('<div className="animate-bounce" />\n<div className="animate-ping" />\n.a { animation: x 1s; }\n@keyframes a {}\n', "a.tsx");
  assert.deepStrictEqual(twice.filter((f) => f.rule === "reduced-motion").map((f) => f.line), [1]);
});

test("placeholder-label accepts each way of labelling an input", () => {
  const yes = [
    '<input placeholder="Email" />', '<input type="text" placeholder="Email" />', '<textarea placeholder="Notes" />', '<input type="email" placeholder="Email"/>',
    '<input type="search" placeholder="Search" />', '<label htmlFor="a">Name</label>\n<input id="b" placeholder="Email" />',
    '<label>Name</label>\n<input placeholder="Email" />', '<label htmlFor="z">Z</label>\n<input id="a" placeholder="Email" />',
    '<input type="password" placeholder="Password" />',
  ];
  const no = [
    '<input placeholder="Email" aria-label="Email" />', '<input placeholder="Email" aria-labelledby="x" />', '<input type="hidden" placeholder="x" />',
    '<input type="submit" placeholder="x" />', '<input type={"hidden"} placeholder="x" />', "<input type='hidden' placeholder='x' />",
    '<input {...props} placeholder="Email" />', '<label htmlFor="a">Email</label>\n<input id="a" placeholder="Email" />',
    "<label htmlFor='a'>Email</label>\n<input id='a' placeholder='Email' />", '<label htmlFor={ids.a}>Email</label>\n<input id={ids.a} placeholder="Email" />',
    '<label>Email <input placeholder="Email" /></label>', '<label>Email\n  <textarea placeholder="Email" />\n</label>', '<input />', '<input type="text" />',
    '<InputGroup placeholder="Email" />', '<inputs placeholder="Email" />',
  ];
  expectRule("placeholder-label", "a.tsx", yes, no);
  expectRule("placeholder-label", "a.vue", [
    '<template><input placeholder="Email"></template>', '<template><input :placeholder="hint"></template>',
  ], [
    '<template><label for="a">E</label><input id="a" placeholder="Email"></template>', '<template><input placeholder="E" aria-label="E"></template>',
    '<template><input placeholder="E" :aria-label="l"></template>',
  ]);
  expectRule("placeholder-label", "a.html", ['<input placeholder="Email">'], ['<label for="a">E</label><input id="a" placeholder="Email">']);
  // Mantine's TextInput, only where it is imported from @mantine/core (issue #1429)
  const mantine = 'import { TextInput } from "@mantine/core";\n';
  expectRule("placeholder-label", "a.tsx", [mantine + '<TextInput placeholder="Email" />'], [
    mantine + '<TextInput label="Name" placeholder="Ada Lovelace" />', 'import { TextInput } from "react-native";\n<TextInput placeholder="Email" />',
  ]);
});

test("buzzword-copy reads each filler phrase and leaves look-alike words alone", () => {
  const phrases = [
    "Unlock your potential", "Unlock the potential", "Unlock your full potential", "Unlock the full potential", "A seamless flow", "Works seamlessly",
    "Effortless setup", "Set up effortlessly", "Supercharge your day", "Supercharged search", "Everything all in one place", "A next-level app",
    "A next level app", "Elevate your workflow", "A game-changer", "A gamechanger", "A game changer", "We revolutionize notes", "We revolutionise notes",
    "Revolutionizing notes", "Unleash your creativity", "Unleashing creativity", "Your ideas, unleashed", "Elevating your morning", "It empowers you", "It empowering you", "This will empower you",
  ];
  const yes = [...phrases.map((p) => `<p>${p}</p>`), ...phrases.map((p) => `<p>${p.toUpperCase()}</p>`)];
  const no = [
    "<p>Seamlessness</p>", "<p>Empowerment</p>", "<p>Effortlessness</p>", "<p>Revolution</p>", "<p>Gamechangers</p>",
    "<p>Elevate the room</p>", "<p>Unlock the door</p>", "<p>Nextlevel</p>", "<p>Power you</p>",
    'import { unleash } from "unleash-client";', 'import "unleash-client";', 'const { unleash } = require("unleash-client");',
    "const unleash = initialize();", "const client = new Unleash(config);", "unleash.isEnabled('x');",
  ];
  expectRule("buzzword-copy", "a.tsx", yes, no);
  expectRule("buzzword-copy", "a.swift", ['Text("Seamless sync")', 'Text("Unleash your creativity")'], ['Text("Sync")']);
  expectRule("buzzword-copy", "a.kt", ['Text("Effortless sync")'], []);
  expectRule("buzzword-copy", "a.html", ["<p>All in one place</p>"], []);
});

test("vague-button reads each vague label in each button form", () => {
  const labels = ["Submit", "Click here", "Tap here"];
  const yes = [];
  for (const l of labels) {
    yes.push(`<Button title="${l}" />`, `<Pressable label="${l}" />`, `<Item text="${l}" />`, `<Button title='${l}' />`, `<Button title={"${l}"} />`);
    yes.push(`<button>${l}</button>`, `<button> ${l} </button>`, `<a>${l.toUpperCase()}</a>`, `<a>${l.toLowerCase()}</a>`);
    yes.push(`<input type="submit" value="${l}" />`, `<input type="button" value="${l}" />`, `<input type='submit' value='${l}' />`, `<input type={"submit"} value={"${l}"} />`);
  }
  yes.push("<input type=submit value=Submit />", '<input value="Submit" type="submit" />', '<INPUT TYPE="SUBMIT" VALUE="SUBMIT" />');
  // With no value at all the browser draws its own "Submit" (issue #709).
  yes.push('<input type="submit" />');
  const no = [
    '<Button title="Submit order" />', '<Button title="Save" />', "<button>Submit your request</button>", "<button>Resubmit</button>",
    '<input type="text" value="Submit" />', '<input type="submit" value="Send invoice" />', '<input type="submit" title="type=submit" value="Send" />',
    '<input type="submit" value={label} />', '<input value="Submit" />', '<Button title="Click here to continue" />',
  ];
  expectRule("vague-button", "a.tsx", yes.filter((s) => !s.startsWith("<input type={")), no);
  expectRule("vague-button", "a.vue", ['<template><button>Submit</button></template>'], ["<template><button>Save</button></template>"]);
  const swift = (l) => [`Button("${l}") { save() }`, `Button { save() } label: { Text("${l}") }`, `Button(action: save) { Text("${l}") }`, `Button(action: save) { Label("${l}", systemImage: "x") }`];
  const kotlin = (l) => [`Button(onClick = {}) { Text("${l}") }`, `TextButton(onClick = {}) { Text("${l}") }`];
  const dart = (l) => [`ElevatedButton(onPressed: () {}, child: Text("${l}"))`, `TextButton(onPressed: () {}, child: Text("${l}"))`, `OutlinedButton(onPressed: () {}, child: Text('${l}'))`, `FilledButton(onPressed: () {}, child: Text("${l}"))`];
  for (const l of labels) {
    expectRule("vague-button", "a.swift", swift(l), []);
    expectRule("vague-button", "a.kt", kotlin(l), []);
    expectRule("vague-button", "a.dart", dart(l), []);
  }
  expectRule("vague-button", "a.swift", [], ['Text("Submit")', 'Button("Save") { save(); log("Submit") }', 'Button { save() } label: { Text("Save") }']);
  expectRule("vague-button", "a.dart", [], ['Text("Submit")', 'ElevatedButton(onPressed: () {}, child: Text("Save"))', 'ElevatedButton(onPressed: () {}, child: Text("Submit order"))']);
  expectRule("vague-button", "a.kt", [], ['Text("Submit")', 'Button(onClick = {}) { Text("Save") }']);
});

test("transition-all reads every way of animating all properties", () => {
  const yes = [
    ".a { transition: all 0.3s ease; }", ".a { transition: all .3s; }", ".a { transition: color .2s, all .3s; }", ".a { transition: opacity .2s ease,all .3s ease; }",
    ".a { transition-property: all; }", ".a { transition: .3s ease; }", ".a { transition: ease-in 200ms; }", ".a { transition: 200ms linear; }",
    ".a { transition: 0.3s; }", ".a { transition: .3s ease-in-out; }", ".a { transition: .3s ease-out; }", ".a { transition: .3s ease-in; }",
    ".a { transition: .3s cubic-bezier(0.4, 0, 0.2, 1); }", ".a { transition: .3s steps(4); }", ".a { transition: .3s step-start; }",
    ".a { transition: .3s step-end; }", ".a { transition: .3s linear(0, 1); }", ".a { transition: .3s allow-discrete; }", ".a { transition: normal .3s; }",
    ".a { transition: ease .3s ease; }", ".a { transition: 200ms 100ms; }", ".a { transition: .3s ease; color: red; }", ".a { transition: .3s }",
    ".a { transition: ease-in-out .3s .1s }",
  ];
  const no = [
    ".a { transition: opacity .2s; }", ".a { transition: .2s opacity; }", ".a { transition: color .2s, background .3s; }", ".a { transition: all-in-one .3s; }",
    ".a { transition-property: opacity; }", ".a { transition: none; }", ".a { transition: .2s opacity ease; }", ".a { transition: transform .3s ease; }",
    ".a { transition: color .2s, .3s transform; }", ".a { transition: height .3s; }",
  ];
  expectRule("transition-all", "a.css", yes, no);
  const jsYes = [
    '<div className="transition-all duration-200" />', "const s = { transition: 'all 0.3s ease' };", 'const s = { transitionProperty: "all" };',
    'const s = { transition: "all .2s" };', 'const s = { transition: "color .2s, all .3s" };', 'const s = { transition: ".3s ease" };',
  ];
  const jsNo = [
    '<div className="transition-colors" />', "const s = { transition: 'opacity .2s', pointerEvents: 'all' };",
    'const s = { transition: "opacity .2s" };\nconst t = { pointerEvents: "all" };', '<div className="transition-opacity" />', '<div className="transition" />',
  ];
  expectRule("transition-all", "a.tsx", jsYes, jsNo);
  expectRule("transition-all", "a.html", ['<div class="transition-all"></div>'], ['<div class="transition-colors"></div>']);
  expectRule("transition-all", "a.swift", [], [".a { transition: all 1s; }"]);
  const once = scanSource(".a { transition: all 1s; }\n.b { transition: all 2s; }\n", "a.css").filter((f) => f.rule === "transition-all");
  assert.deepStrictEqual(once.map((f) => f.line), [1]);
});

test("drawer-nav reads each hamburger icon and drawer component, once per file", () => {
  const yes = [
    '<Icon name="line.3.horizontal" />', 'Image(systemName: "line.3.horizontal")', 'Image(systemName: "line.horizontal.3")', "Icon(Icons.Menu, null)",
    "Icon(Icons.Default.Menu, null)", "Icon(Icons.Filled.Menu, null)", "Icon(Icons.Outlined.Menu, null)", "Icon(Icons.Rounded.Menu, null)", "Icon(Icons.Sharp.Menu, null)",
    "Icon(Icons.menu)", "Icon(Icons.menu_rounded)", "Icon(Icons.menu_outlined)", "Icon(Icons.menu_sharp)", "Icon(CupertinoIcons.bars)", "Icon(CupertinoIcons.line_horizontal_3)",
    '<Icon name="menu" size={24} />', "<Icon name='menu' size={24} />", '<Icon name="menu-outline" />', '<Icon name="menu-sharp" />', '<Icon name="bars" />',
    '<Icon icon="menu" />', '<ion-icon name="menu-outline"></ion-icon>', 'const Drawer = createDrawerNavigator();', 'import { Drawer } from "expo-router/drawer";', "ModalNavigationDrawer(drawerContent = {}) { }",
    "DismissibleNavigationDrawer(drawerContent = {}) { }", "ModalDrawer(drawerContent = {}) { }", "Scaffold(drawer: const AppDrawer())", "Scaffold(endDrawer: NavDrawer())",
    "Scaffold(drawer: Drawer())", "<ion-menu content-id=\"main\"></ion-menu>", "<IonMenu contentId=\"main\" />", "<IonMenuButton />", "<IonMenuToggle />",
    "<q-drawer v-model=\"open\" />", "<QDrawer v-model=\"open\" />", "<mat-sidenav />", "<mat-drawer />", "<v-navigation-drawer />", "<VNavigationDrawer />",
    "<Bars3Icon />", "<Bars3BottomLeftIcon />", "<Bars3BottomRightIcon />", "<Bars3CenterLeftIcon />", "<IconMenu2 />",
    // react-icons, only from its import (issue #1422)
    'import { GiHamburgerMenu } from "react-icons/gi";', 'import { RxHamburgerMenu } from "react-icons/rx";', 'import { HiMenu } from "react-icons/hi";',
    'import { HiOutlineMenu } from "react-icons/hi";', 'import { FiMenu } from "react-icons/fi";', 'import { MdMenu } from "react-icons/md";',
    'import { IoMenu } from "react-icons/io5";', 'import { FaHome, FaBars } from "react-icons/fa";',
  ];
  const no = [
    "Icon(Icons.MenuBook, null)", "Icon(Icons.menu_book)", '<Icon name="menubar" />', 'const label = "menu";', '<Icon name="home" />', "Icon(Icons.Menus)",
    "Icon(CupertinoIcons.bars_x)", "<IonMenuX />", "<q-drawers />", "<mat-sidenavs />", "<Bars3IconX />", "const drawer = 1;", "Scaffold(drawer: null)",
    "<v-navigation-drawer-x />", "createStackNavigator()",
    'import { HiMenu } from "./icons";', 'import { MdMenuBook } from "react-icons/md";', 'import { FaHome } from "react-icons/fa";',
  ];
  expectRule("drawer-nav", "a.tsx", yes, no);
  expectRule("drawer-nav", "a.xml", ['<androidx.drawerlayout.widget.DrawerLayout android:id="@+id/d"><LinearLayout/></androidx.drawerlayout.widget.DrawerLayout>', '<android.support.v4.widget.DrawerLayout><LinearLayout/></android.support.v4.widget.DrawerLayout>'], ["<LinearLayout><TextView/></LinearLayout>"]);
  const kinds = (source, kind) => scanSource(source, "a.tsx", { kind }).some((f) => f.rule === "drawer-nav");
  assert.ok(kinds("createDrawerNavigator();", "mobile") && kinds("createDrawerNavigator();", "universal") && !kinds("createDrawerNavigator();", "web"));
  assert.deepStrictEqual(scanSource("createDrawerNavigator();\n<IonMenu />\n<Bars3Icon />\n", "a.tsx").filter((f) => f.rule === "drawer-nav").map((f) => f.line), [1]);
});

test("keyboard-cover is quiet only when the screen handles the keyboard", () => {
  const input = '<ScrollView><TextInput placeholder="Email" /></ScrollView>';
  const withLine = (line) => `${line}\n${input}\n`;
  const handled = [
    "<KeyboardAvoidingView behavior=\"padding\" />", "<KeyboardAwareScrollView />", "<KeyboardProvider>", "<KeyboardStickyView />", "KeyboardController.setInputMode(1);",
    "<ScrollView automaticallyAdjustKeyboardInsets />", "<ScrollView keyboardShouldPersistTaps=\"handled\" />",
    "const kb = useAnimatedKeyboard();", "useKeyboardHandler({ onMove }, []);", "const { height } = useReanimatedKeyboardAnimation();",
    "<AvoidSoftInputView />", "AvoidSoftInput.setEnabled(true);", "AvoidSoftInput.setEnabled( true , );",
  ];
  const notHandled = [
    'import { useAnimatedKeyboard } from "react-native-reanimated";', 'import { AvoidSoftInput } from "react-native-avoid-softinput";',
    "AvoidSoftInput.setEnabled(false);", "const fn = useKeyboardHandler;", "// useAnimatedKeyboard()",
  ];
  for (const line of handled) assert.ok(!fires("keyboard-cover", withLine(line), "LoginScreen.tsx"), `${line} should cover the keyboard`);
  for (const line of notHandled) assert.ok(fires("keyboard-cover", withLine(line), "LoginScreen.tsx"), `${line} should not count`);
  assert.ok(fires("keyboard-cover", `${input}\n`, "LoginScreen.tsx"));
  assert.ok(fires("keyboard-cover", '<TextInput placeholder="Email" />\n', "LoginScreen.tsx"));
  assert.ok(!fires("keyboard-cover", '<View><Text>Hi</Text></View>\n', "LoginScreen.tsx"));
  for (const wrapper of ["ScrollView", "FlatList", "FlashList", "SafeAreaView", "KeyboardAwareScrollView"]) {
    const found = fires("keyboard-cover", `<${wrapper}><TextInput /></${wrapper}>\n`, "Form.tsx");
    assert.strictEqual(found, wrapper !== "KeyboardAwareScrollView", wrapper);
  }
  assert.ok(!fires("keyboard-cover", "<View><TextInput /></View>\n", "Form.tsx"));
  assert.ok(!fires("keyboard-cover", input, "LoginScreen.vue"));
  assert.ok(!scanSource(input, "LoginScreen.tsx", { kind: "web" }).some((f) => f.rule === "keyboard-cover"));
  for (const kind of ["mobile", "universal"]) assert.ok(scanSource(input, "LoginScreen.tsx", { kind }).some((f) => f.rule === "keyboard-cover"), kind);
});

test("emoji-icon reads emoji beside a word in every stack that shows text", () => {
  const nbsp = " ";
  const narrow = " ";
  const yes = [
    'Text("🚀 Fast")', 'Text("Video 📺")', 'Text("🚀Fast")', 'Text("Video📺")', `Text("🚀${nbsp}Fast")`, `Text("Video${nbsp}📺")`,
    'Text("❤️ Likes")', 'Text("Likes ❤️")', 'Text("🔥 Hot deals")', 'Text("Done ✅")', "Text('🚀 Fast')", 'Text("Voilà 🎉")',
  ];
  const no = [
    'Text("🚀")', 'Text("🚀🚀")', 'Text("🚀 1")', 'Text("1 🚀")', 'Text("A 🚀")', 'Text("✨ Magic")', 'Text("Magic ✨")', 'Text("Rocket")',
    'console.log("🚀 Started")', 'logger.info("🚀 Started")', 'log.debug("🚀 Started")', 'console.error("Failed ❌")', 'return new Response("🚀 ok")',
    'throw new Error("🚀 bad")',
  ];
  for (const file of ["a.swift", "a.kt", "a.dart", "a.tsx", "a.ts", "a.vue", "a.html", "a.astro", "a.svelte"]) expectRule("emoji-icon", file, yes, no);
  expectRule("emoji-icon", "a.xml", [`<TextView android:text="🚀 Fast" />`.replace("<TextView", "<LinearLayout><TextView") + "</LinearLayout>"], []);
  expectRule("emoji-icon", "a.css", [], ['.a::before { content: "🚀 Fast"; }']);
  const lines = scanSource('const a = "🚀 Fast";\nconsole.log("🚀 Fast");\nconst b = "Slow 🐢";\n', "a.ts").filter((f) => f.rule === "emoji-icon");
  assert.deepStrictEqual(lines.map((f) => f.line), [1, 3]);
});

test("template-theme reads each starter color and component, once per file", () => {
  const yes = {
    "a.tsx": ["const c = '#BB86FC';", "const c = '#bb86fc';", "const c = '#6200EE';", "const c = '#6200ee';", "const c = '#3700B3';", "const c = '#3700b3';",
      "const c = '#0a7ea4';", "const c = '#0A7EA4';", "const c = '#646cff';", "const c = '#646CFF';", "const c = '#535bf2';", "const c = '#535BF2';",
      "<HelloWave />", "<ParallaxScrollView />", "const c = 0xFF6650a4;", "const c = 0xff6650A4;"],
    "a.dart": ["ColorScheme.fromSeed(seedColor: Colors.deepPurple)", "Color(0xFF6650a4)", "Color(0xffD0BCFF)", "Color(0xFF6200EE)", "Color(0xff3700B3)", "Color(0xFFBB86FC)", "Color(0xffbb86fc)", "Color(0xff6200ee)", "Color(0xFFd0bcff)"],
    "a.kt": ["val Purple80 = Color(0xFFD0BCFF)", "val Purple40 = Color(0xFF6650a4)", "val p = Color(0xFF6200EE)", "val p = Color(0xFF3700B3)", "val p = Color(0xFFBB86FC)"],
    "a.css": ["a { color: #646cff; }", "a:hover { color: #535bf2; }", "a { color: #6200EE; }", "a { color: #0a7ea4; }"],
  };
  const no = ["const c = '#6200EF';", "const c = '#123456';", "const c = '#6650a5';", "const c = 0xFF6650a5;", "<HelloWorld />", "<ParallaxScroll />", "const c = '#6200EEE';"];
  for (const [file, sources] of Object.entries(yes)) expectRule("template-theme", file, sources, file === "a.tsx" ? no : []);
  expectRule("template-theme", "a.xml", [
    "<resources><color name=\"p\">#6200EE</color></resources>", "<resources><color name=\"p\">#FF6200EE</color></resources>", "<resources><color name=\"p\">#ff6200ee</color></resources>",
    "<resources><color name=\"p\">#3700B3</color></resources>", "<resources><color name=\"p\">#FF3700B3</color></resources>", "<resources><color name=\"p\">#BB86FC</color></resources>",
    "<resources><color name=\"p\">#ffbb86fc</color></resources>",
  ], ["<resources><color name=\"p\">#6200EF</color></resources>", "<resources><color name=\"p\">#123456</color></resources>"]);
  const twice = scanSource("const a = '#6200EE';\nconst b = '#BB86FC';\n", "a.tsx").filter((f) => f.rule === "template-theme");
  assert.deepStrictEqual(twice.map((f) => f.line), [1]);
});

test("gradient-text reads each gradient-filled text form and not gradient surfaces", () => {
  const cases = {
    "a.tsx": [
      ['<MaskedView maskElement={<Text>Hi</Text>}>', true], ['<h1 style={{ backgroundClip: "text" }}>', true],
      ['<h1 className="bg-gradient-to-r bg-clip-text text-transparent">Hi</h1>', true], ['<h1 style={{ background: "linear-gradient(red, blue)" }}>Hi</h1>', false],
      ["const s = { WebkitBackgroundClip: 'text' };", true], ['const s = "background-clip: text";', true],
    ],
    "a.css": [
      [".t { background-clip: text; }", true], [".t { -webkit-background-clip: text; }", true], [".t { background-clip: border-box; }", false],
    ],
    "a.swift": [
      ["Text(\"Hi\").foregroundStyle(LinearGradient(colors: [.red], startPoint: .top, endPoint: .bottom))", true],
      ["Text(\"Hi\").foregroundStyle(.linearGradient(colors: [.red], startPoint: .top, endPoint: .bottom))", true],
      ["Text(\"Hi\").foregroundStyle(AngularGradient(colors: [.red], center: .center))", true],
      ["Text(\"Hi\").foregroundStyle(.red)", false],
    ],
    "a.dart": [
      ["ShaderMask(shaderCallback: (r) => g.createShader(r), child: Text('Hi'))", true],
      ["Text('Hi', style: TextStyle(foreground: Paint()..shader = LinearGradient(colors: [a, b]).createShader(r)))", true],
      ["Text('Hi', style: TextStyle(foreground: Paint()..shader = const RadialGradient(colors: [a, b]).createShader(r)))", true],
      ["Text('Hi', style: TextStyle(foreground: Paint()..shader = Gradient.linear(a, b, [c, d])))", true],
      ["Text('Hi', style: TextStyle(foreground: Paint()..color = Colors.red))", false],
    ],
    "a.kt": [
      ["Text(\"Hi\", style = TextStyle(brush = Brush.linearGradient(listOf(Red, Blue))))", true],
      ["Text(\"Hi\", style = TextStyle(brush = Brush.horizontalGradient(listOf(Red, Blue))))", true],
      ["Box(Modifier.background(brush = Brush.linearGradient(listOf(Red, Blue))))", false],
    ],
  };
  for (const [file, list] of Object.entries(cases)) {
    for (const [source, expected] of list) assert.strictEqual(fires("gradient-text", source, file), expected, `${file}: ${source}`);
  }
});

test("transition-all reads each easing and timing keyword before and after the duration, and at the end of the file", () => {
  const words = ["ease", "ease-in", "ease-out", "ease-in-out", "linear", "linear(0, 1)", "step-start", "step-end", "steps(4)", "cubic-bezier(0.4, 0, 0.2, 1)", "allow-discrete", "normal"];
  const yes = [];
  for (const w of words) yes.push(`.a { transition: ${w} .3s; }`, `.a { transition: .3s ${w}; }`, `.a { transition: ${w} .3s ${w} 100ms; }`, `.a { transition: .3s ${w} ${w}; }`);
  yes.push(".a { transition: .3s", ".a { transition: .3s ease", "transition: 200ms", ".a { transition: .3s\n", '<div style="transition: .3s">', ".a { transition: .3s, ");
  const no = [".a { transition: .3s opacity; }", ".a { transition: ease opacity .3s; }", ".a { transition: .3s ease color; }", ".a { transition: .3s foo ease; }", ".a { transition: .3s ease-out-x; }"];
  expectRule("transition-all", "a.css", yes, no);
});

test("reduced-motion reads strings with escapes, skeleton colors and web files", () => {
  const motion = '<div className="animate-bounce" />\n';
  for (const color of ["gray", "slate", "zinc", "neutral", "stone", "muted"]) {
    assert.ok(!fires("reduced-motion", `<div className="animate-pulse bg-${color}-200" />\n`, "a.tsx"), color);
  }
  assert.ok(!fires("reduced-motion", '<div className="animate-pulse bg-muted" />\n', "a.tsx"));
  for (const call of [
    'const a = "say \\"hi\\" useReducedMotion()";\n', "const a = 'it\\'s useReducedMotion()';\n", "const a = `line\nuseReducedMotion()`;\n",
    'const a = "x\\n useReducedMotion()";\n', "const a = 'x\\n useReducedMotion()';\n", "const a = `x\\n useReducedMotion()`;\n",
    'const a = "AccessibilityInfo.isReduceMotionEnabled";\n',
  ]) assert.ok(fires("reduced-motion", `${motion}${call}`, "a.tsx"), call);
  assert.ok(!fires("reduced-motion", `${motion}const a = "x";\nconst r = useReducedMotion();\n`, "a.tsx"));
  expectRule("reduced-motion", "a.html", ["<style>.a { animation: fade 1s; }</style>", '<div class="animate-bounce"></div>'], ['<div class="animate-spin"></div>', "<style>@media (prefers-reduced-motion: reduce) { .a { animation: fade 1s; } }</style>"]);
  expectRule("reduced-motion", "a.vue", ["<style>@keyframes a { }</style>"], []);
  expectRule("reduced-motion", "a.swift", [], ["@keyframes a { }"]);
});

test("placeholder-label counts a label only when it wraps the input", () => {
  expectRule("placeholder-label", "a.tsx", [
    '<label htmlFor="x" />\n<input placeholder="Email" />\n<label>Other</label>\n',
    '<label>Name\n<input placeholder="Email" />\n',
    '<label>Name</label>\n<input placeholder="Email" />\n',
    "<input type={ 'text' } placeholder=\"Email\" />\n",
  ], [
    "<input type={ 'hidden' } placeholder=\"Email\" />\n", "<input type={'submit'} placeholder=\"Go\" />\n", "<input type={ \"hidden\" } placeholder=\"Email\" />\n",
    '<label><span>Name</span><input placeholder="Email" /></label>\n',
  ]);
});

test("buzzword-copy leaves module names and code identifiers alone, and flags copy that follows them", () => {
  const no = [
    'import {\n  a,\n  unleash,\n} from "x";\n', 'import type {\n  unleash,\n} from "x";\n', 'export {\n  unleash,\n} from "x";\n', 'import React, {\n  unleash,\n} from "x";\n',
    'run();import "unleash-client";\n', 'run();import {\n  unleash } from "x";\n', "let unleash = make();\n", "var unleash = make();\n", "const unleash = make();\n", "new Unleash(config);\n",
    "unleash.isEnabled('x');\n", "const { unleash } = deps;\n", "const x = { unleash: cfg };\n", "const x = { a, unleash, b };\n",
    'const m = require(\n  "unleash-client"\n);\n', 'import foo from\n  "unleash-client";\n', 'import("unleash-client");\n',
  ];
  const yes = [
    "<p>Dream, unleash, create.</p>\n", '<p>Unleash</p>\n', 'import x from "y";\n<p>Unleash your creativity</p>\n', 'const label = "Seamless";\n', "<p>x</p>\n".repeat(20) + 'import a from "b";\n<p>Seamless</p>\n',
    "const a = 1;\nconst b = unleash;\n".replace("unleash;", "'unleash';"),
  ];
  for (const source of no) assert.ok(!fires("buzzword-copy", source, "a.ts"), `should not flag: ${source}`);
  for (const source of yes) assert.ok(fires("buzzword-copy", source, "a.tsx"), `should flag: ${source}`);
});

test("vague-button reads each label form of an input and each nesting of native button labels", () => {
  const labels = ["Submit", "Click here", "Tap here"];
  const yes = [];
  for (const l of labels) {
    yes.push(`<input type={"submit"} value={"${l}"} />`, `<input type={'button'} value={'${l}'} />`, `<input type="submit" value={\`${l}\`} />`, `<input type="button" value={ "${l}" } />`, `<input type="submit" value='${l}' />`);
  }
  yes.push("<input type=submit value=Submit>", "<input type=button value=Submit/>", '<input title=\'a\' type="submit" value="Submit" />', '<input onClick={() => go()} type="submit" value="Submit" />', '<input disabled={n > 0} type="submit" value="Submit" />');
  const no = [
    "<input title='type=\"submit\"' value=\"Submit\" />", "<input type=\"text\" title='type=submit' value=\"Submit\" />", '<input type="submit" title="value=Submit" value="Send" />',
    '<input type={"submit"} value={"Send"} />', "<input type=text value=Submit />", "<input type=submit value=SubmitNow />", "<input type=\"submit\" value=\"Click\" />",
  ];
  expectRule("vague-button", "a.tsx", yes, no);
  for (const l of labels) {
    expectRule("vague-button", "a.kt", [
      `Button(onClick = {}) { Row { Icon(); Text("${l}") } }`, `OutlinedButton(onClick = { go() }) { Column { Text("${l}") } }`, `Button(onClick = { a({ b() }) }) { Text("${l}") }`,
    ], [`Button(onClick = {}) { Text("Save") }\nText("${l}")`, `Button(onClick = {}) { Row { Text("Save") } }\nText("${l}")`]);
    expectRule("vague-button", "a.swift", [
      `Button { save() } label: { HStack { Image(systemName: "x"); Text("${l}") } }`, `Button(action: save) { } label: { Text("${l}") }`,
      `Button { save() } label: { Label("${l}", systemImage: "x") }`, `Button { save({ x }) } label: { Text("${l}") }`,
      `Button("${l}", action: { save() })`,
    ], [`Button { save() } label: { Text("Save") }\nText("${l}")`, `Button { save() } label: { HStack { Text("Save") } }\nText("${l}")`, `Button { save() }\nText("${l}")`]);
    expectRule("vague-button", "a.dart", [
      `ElevatedButton(onPressed: () { go(); }, child: Row(children: [Icon(x), Text("${l}")]))`, `TextButton(onPressed: () {}, child: Text("${l}"))`,
    ], [`ElevatedButton(onPressed: () {}, child: Text("Save"))\nText("${l}")`]);
  }
});

test("gradient-text reads each Flutter shader cascade", () => {
  const forms = [
    "Text('Hi', style: TextStyle(foreground: Paint()..shader = SweepGradient(colors: [a, b]).createShader(r)))",
    "Text('Hi', style: TextStyle(foreground: Paint()..shader = Gradient.radial(c, 5, [a, b])))",
    "Text('Hi', style: TextStyle(foreground: Paint()..shader = Gradient.sweep(c, [a, b])))",
    "Text('Hi', style: TextStyle(foreground: Paint()..shader = Gradient.linear(a, b, [c, d])))",
    "Text('Hi', style: TextStyle(foreground: (Paint()..shader = LinearGradient(colors: [a, b]).createShader(r))))",
    "Text('Hi', style: TextStyle(foreground: Paint()..style = PaintingStyle.fill..shader = LinearGradient(colors: [a, b]).createShader(r)))",
    "Text('Hi', style: TextStyle(foreground: Paint()\n    ..style = PaintingStyle.fill\n    ..shader = LinearGradient(colors: [a, b]).createShader(r)))",
    "Text('Hi', style: TextStyle(foreground: Paint()\n    ..color = Colors.red\n    ..strokeWidth = 2.0\n    ..shader = LinearGradient(colors: [a, b]).createShader(r)))",
    "Text('Hi', style: TextStyle(foreground: Paint()..foo = bar(1, (2))..shader = LinearGradient(colors: [a, b]).createShader(r)))",
    "Text('Hi', style: TextStyle(foreground: Paint()..foo = a.b..shader = const LinearGradient(colors: [a, b]).createShader(r)))",
    "Text('Hi', style: TextStyle(foreground: Paint()..shader = ui.LinearGradient(colors: [a, b]).createShader(r)))",
  ];
  const no = [
    "Text('Hi', style: TextStyle(foreground: Paint()..color = Colors.red))",
    "Text('Hi', style: TextStyle(foreground: Paint()..style = PaintingStyle.stroke))\nfinal g = LinearGradient(colors: [a, b]);",
  ];
  expectRule("gradient-text", "a.dart", forms, no);
});

test("a project's dependencies decide the kind: mobile, universal or web", () => {
  const hover = "export const A = () => <a onMouseEnter={go}>Docs</a>;\nconst d = createDrawerNavigator();\n";
  const dep = (...names) => JSON.stringify({ dependencies: Object.fromEntries(names.map((n) => [n, "*"])) });
  const mobile = [["react-native"], ["expo"], ["@capacitor/core"], ["@ionic/react"], ["nativescript"], ["@nativescript/core"]];
  const universal = [["react-native", "react-native-web"], ["expo", "@expo/metro-runtime"]];
  const web = [
    ["react-dom"], ["next"], ["vue"], ["nuxt"], ["svelte"], ["@sveltejs/kit"], ["astro"], ["@angular/core"], ["solid-js"], ["vite"], ["preact"], ["gatsby"],
  ];
  const rulesIn = (root, rel) => scan([path.join(root, rel)]).findings.map((f) => f.rule).sort();
  const files = { "package.json": dep("react-dom") };
  for (const names of [...mobile, ...universal]) files[`${names.join("+")}/package.json`] = dep(...names);
  for (const names of [...mobile, ...universal]) files[`${names.join("+")}/A.tsx`] = hover;
  withTree(files, (root) => {
    for (const names of mobile) assert.deepStrictEqual(rulesIn(root, `${names.join("+")}/A.tsx`), ["drawer-nav", "hover-only"], names.join());
    for (const names of universal) assert.deepStrictEqual(rulesIn(root, `${names.join("+")}/A.tsx`), ["drawer-nav"], names.join());
  });
  const webFiles = { "package.json": dep("react-native") };
  for (const names of web) {
    webFiles[`${names[0]}/package.json`] = dep(...names);
    webFiles[`${names[0]}/A.tsx`] = hover;
  }
  withTree(webFiles, (root) => {
    for (const names of web) assert.deepStrictEqual(rulesIn(root, `${names[0]}/A.tsx`), [], names.join());
  });
  withTree({ "package.json": dep("react-dom"), "a/package.json": "{ not json", "a/A.tsx": hover, "b/package.json": '{"dependencies":null}', "b/A.tsx": hover }, (root) => {
    assert.deepStrictEqual(rulesIn(root, "a/A.tsx"), []);
    assert.deepStrictEqual(rulesIn(root, "b/A.tsx"), []);
  });
});

test("a suppression comment on its own line silences the next line, whatever the comment style", () => {
  const starters = [
    "// unslop-anything-ignore oops-error", "/* unslop-anything-ignore oops-error */", "{/* unslop-anything-ignore oops-error */}",
    " * unslop-anything-ignore oops-error", "<!-- unslop-anything-ignore oops-error -->", "# unslop-anything-ignore oops-error", "// unslopovich-ignore oops-error", "// unslop-anything-ignore",
  ];
  for (const starter of starters) {
    assert.deepStrictEqual(scanSource(`${starter}\nconst a = "Oops";\n`, "a.tsx"), [], starter);
    assert.deepStrictEqual(scanSource(`${starter}\nconst x = 1;\nconst a = "Oops";\n`, "a.tsx").map((f) => f.line), [3], starter);
  }
  assert.deepStrictEqual(scanSource('const b = 1; // unslop-anything-ignore oops-error\nconst a = "Oops";\n', "a.tsx").map((f) => f.line), [2]);
  assert.deepStrictEqual(scanSource('const note = "unslop-anything-ignore oops-error";\nconst a = "Oops";\n', "a.tsx").map((f) => f.line), [2]);
  assert.deepStrictEqual(scanSource('// unslop-anything-ignore emoji-icon\nconst a = "Oops";\n', "a.tsx").map((f) => f.line), [2]);
});

test("a file with an unsupported extension reports nothing, whatever it says", () => {
  for (const file of ["a.m", "a.java", "a.txt", "a", "a.json"]) assert.deepStrictEqual(scanSource('label.text = "Oops, something went wrong";\n', file), [], file);
});

test("an .xml file is read when it has any Android root, and not otherwise", () => {
  const roots = [
    "<LinearLayout>", "<ConstraintLayout>", "<TextView>", "<FrameLayout>", "<RelativeLayout>", "<manifest>", "<application>", "<shape>", "<gradient>", "<resources>",
    "<androidx.constraintlayout.widget.ConstraintLayout>", "<android.support.constraint.ConstraintLayout>",
  ];
  for (const root of roots) assert.deepStrictEqual(scanSource(`${root}<item android:textSize="12dp"/>\n`, "a.xml").map((f) => f.rule), ["fixed-text-size"], root);
  assert.deepStrictEqual(scanSource('<project><item android:textSize="12dp"/></project>\n', "a.xml"), []);
  assert.deepStrictEqual(scanSource('<svg><item android:textSize="12dp"/></svg>\n', "a.xml"), []);
});

test("--platform accepts mobile, web and universal and nothing else", () => {
  withTree({ "A.ts": OOPS }, (root) => {
    for (const platform of ["mobile", "web", "universal"]) assert.strictEqual(run([root, "--platform", platform]).code, 2, platform);
    const bad = run([root, "--platform", "desktop"]);
    assert.strictEqual(bad.code, 1);
    assert.match(bad.err, /Unknown platform: desktop/);
    assert.match(run([root, "--platform"]).err, /Missing value for --platform/);
  });
});

test("the text report of a clean scan and the machine-readable outputs keep their layout", () => {
  withTree({ "A.ts": "const a = 1;\n", "B.ts": OOPS }, (root) => {
    const clean = run([path.join(root, "A.ts"), "--platform", "universal"]);
    assert.strictEqual(clean.code, 0);
    assert.strictEqual(clean.out.split("\n")[0], "Dr. Unslopovich found nothing in 1 file. Suspicious, but fine.");
    assert.ok(clean.out.includes("Static checks only."));
    const dirty = run([path.join(root, "B.ts"), "--platform", "universal"], { cwd: root });
    const rule = rules.find((r) => r.id === "oops-error");
    const width = Math.max(...rules.map((r) => r.id.length));
    assert.ok(dirty.out.split("\n").includes(`B.ts:1  ${rule.severity.padEnd(10)}  ${rule.id.padEnd(width)}  ${rule.message}`), dirty.out);
    assert.ok(run([root, "--json", "--platform", "universal"]).out.startsWith('{\n  "version"'));
    assert.ok(run([root, "--sarif", "--platform", "universal"]).out.startsWith('{\n  "$schema"'));
    assert.ok(run(["--list-rules", "--json"]).out.startsWith("[\n  {\n    \"id\""));
    const sarifToStdout = run([root, "--sarif", "--platform", "universal"]);
    assert.strictEqual(JSON.parse(sarifToStdout.out).runs[0].results.length, 1);
  });
});

test("the text report's first line puts each noun in the number before it (issue #1035)", () => {
  withTree({ "A.ts": "const a = 1;\n", "B.ts": OOPS, "C.ts": "const c = 1;\n" }, (root) => {
    const rule = rules.find((r) => r.id === "oops-error");
    const first = (...files) => run([...files.map((f) => path.join(root, f)), "--platform", "universal"]).out.split("\n")[0];
    assert.strictEqual(first("B.ts"), `1 finding in 1 of 1 file (1 ${rule.severity})`);
    assert.strictEqual(first("A.ts", "B.ts", "C.ts"), `1 finding in 1 of 3 files (1 ${rule.severity})`);
    assert.strictEqual(first("A.ts", "C.ts"), "Dr. Unslopovich found nothing in 2 files. Suspicious, but fine.");
  });
});

test("a scan that reads no files still prints its report with --json or --sarif, and fails", () => {
  withTree({ "notes.txt": "hello\n" }, (root) => {
    const text = run([root]);
    assert.strictEqual(text.code, 1);
    assert.strictEqual(text.out, "");
    assert.match(text.err, /No supported source files under/);
    const json = run([root, "--json"]);
    assert.strictEqual(json.code, 1);
    assert.strictEqual(JSON.parse(json.out).filesScanned, 0);
    assert.match(JSON.parse(json.out).message, /No supported source files under/);
    const sarif = run([root, "--sarif"]);
    assert.strictEqual(sarif.code, 1);
    const [invocation] = JSON.parse(sarif.out).runs[0].invocations;
    assert.strictEqual(invocation.executionSuccessful, false);
    assert.match(invocation.toolExecutionNotifications[0].message.text, /No supported source files under/);
    const missing = run([path.join(root, "nope")]);
    assert.strictEqual(missing.code, 1);
    assert.match(missing.err, /nope/);
  });
});

test("config errors stop the scan with a message, and --sarif followed by a folder still scans the folder", () => {
  withTree({ "A.ts": OOPS, ".unslop-anything/config.json": '{"ignoreRules":["no-such-rule"]}' }, (root) => {
    const outcome = run([root, "--platform", "universal"]);
    assert.strictEqual(outcome.code, 1);
    assert.match(outcome.err, /Unknown rule: no-such-rule/);
  });
  withTree({ "A.ts": OOPS, ".unslop-anything/config.json/keep": "" }, (root) => {
    const outcome = run([root, "--platform", "universal"]);
    assert.strictEqual(outcome.code, 1);
    assert.match(outcome.err, /Could not read config/);
  }, { config: false });
  withTree({ "src/A.ts": OOPS, "notes.txt": "x\n" }, (root) => {
    const sarif = run(["--sarif", path.join(root, "src"), "--platform", "universal"]);
    assert.strictEqual(sarif.code, 2);
    assert.strictEqual(JSON.parse(sarif.out).runs[0].results.length, 1);
    assert.strictEqual(scan([path.join(root, "notes.txt")]).filesScanned, 0);
    assert.strictEqual(scan([path.join(root, "src", "A.ts")], { platform: "universal" }).filesScanned, 1);
  });
});
