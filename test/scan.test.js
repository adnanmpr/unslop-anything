"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");
const { scan, scanSource, main, TEST_FILE } = require("../skills/unslop-anything/scripts/detect.js");

const cli = path.join(__dirname, "..", "cli", "install.js");
const DIV = '<div onclick="go()">x</div>';

function withTree(files, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-"));
  try {
    for (const [name, content] of Object.entries(files)) {
      const full = path.join(root, name);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
    }
    return fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function detect(args, cwd, env) {
  const run = spawnSync(process.execPath, [cli, "detect", ...args], { cwd, encoding: "utf8", env: { ...process.env, ...env } });
  assert.ifError(run.error);
  return run;
}

function capture(fn) {
  const log = console.log;
  const error = console.error;
  const out = { stdout: "", stderr: "" };
  console.log = (s) => (out.stdout += s + "\n");
  console.error = (s) => (out.stderr += s + "\n");
  try {
    out.code = fn();
  } finally {
    console.log = log;
    console.error = error;
  }
  return out;
}

const clickLines = (src, file = "a.html") => scanSource(src, file).filter((f) => f.rule === "clickable-div").map((f) => f.line);

test("a bare ignore marker before --> silences the next line", () => {
  assert.deepStrictEqual(clickLines(`${DIV}\n<!-- unslop-anything-ignore -->\n${DIV}\n`), [1]);
  assert.deepStrictEqual(clickLines(`<!-- unslopovich-ignore -->\n${DIV}\n`), []);
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore -->\n`), []);
});

test("a reason after the marker does not turn it into a rule id", () => {
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore -- legacy -->\n`), []);
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore - legacy -->\n`), []);
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore: legacy -->\n`), []);
  assert.deepStrictEqual(clickLines(`${DIV} // unslop-anything-ignore -- legacy\n`, "a.tsx"), []);
});

test("a marker followed by something that is not a rule id silences nothing", () => {
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore 123 -->\n`), [1]);
  assert.deepStrictEqual(clickLines(`${DIV} // unslop-anything-ignore 123\n`, "a.tsx"), [1]);
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore 123 -- legacy -->\n`), [1]);
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore_all -->\n`), [1]);
  assert.deepStrictEqual(clickLines(`${DIV} {/* unslop-anything-ignore */}\n`, "a.tsx"), []);
  assert.deepStrictEqual(clickLines(`${DIV} /* unslop-anything-ignore */\n`, "a.tsx"), []);
  assert.deepStrictEqual(clickLines(`${DIV} # unslop-anything-ignore  \n`, "a.tsx"), []);
});

test("rule ids can be separated by spaces or commas", () => {
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore emoji-icon clickable-div -->\n`), []);
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore emoji-icon, clickable-div -->\n`), []);
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore clickable-div-->\n`), []);
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore clickable-div because legacy -->\n`), []);
  assert.deepStrictEqual(clickLines(`${DIV} <!-- unslop-anything-ignore emoji-icon -->\n`), [1]);
});

test("a file given twice or through overlapping targets is scanned once", () => {
  withTree({ "real/a.html": DIV + "\n" }, (root) => {
    const once = scan([path.join(root, "real")]);
    const twice = scan([path.join(root, "real"), path.join(root, "real")]);
    const overlap = scan([root, path.join(root, "real", "a.html")]);
    assert.strictEqual(twice.filesScanned, 1);
    assert.deepStrictEqual(twice.findings, once.findings);
    assert.strictEqual(overlap.filesScanned, 1);
    assert.deepStrictEqual(overlap.findings, once.findings);
  });
});

test("a file ignored under one target's config is still reported under another's", () => {
  const files = {
    ".unslop-anything/config.json": JSON.stringify({ ignoreRules: ["clickable-div"] }),
    "child/.unslop-anything/config.json": JSON.stringify({ ignoreRules: [] }),
    "child/a.html": DIV + "\n",
  };
  withTree(files, (root) => {
    const child = path.join(root, "child");
    for (const targets of [[root, child], [child, root]]) {
      const run = scan(targets);
      assert.strictEqual(run.filesScanned, 1);
      assert.deepStrictEqual(run.findings.map((f) => f.rule), ["clickable-div"]);
    }
    const twice = scan([child, path.join(child, "a.html")]);
    assert.strictEqual(twice.filesScanned, 1);
    assert.strictEqual(twice.findings.length, 1);
  });
});

function ignoreConfig(ignorePaths, extra = {}) {
  return {
    ".unslop-anything/config.json": JSON.stringify({ ignorePaths }),
    "src/legacy/a.html": DIV + "\n",
    "src/b.html": DIV + "\n",
    "mysrc/c.html": DIV + "\n",
    ...extra,
  };
}

const filesOf = (run) => JSON.parse(run.stdout).findings.map((f) => f.file.split(path.sep).join("/")).sort();

test("ignorePaths gives the same result from any directory below the config", () => {
  withTree(ignoreConfig(["src/legacy/"]), (root) => {
    assert.deepStrictEqual(filesOf(detect([".", "--json"], root)), ["mysrc/c.html", "src/b.html"]);
    assert.deepStrictEqual(filesOf(detect([".", "--json"], path.join(root, "src"))), ["b.html"]);
    assert.deepStrictEqual(filesOf(detect([path.join(root, "src"), "--json"], root)), ["src/b.html"]);
  });
});

test("qqq.lproj is left out when the scan runs inside that folder too", () => {
  const note = '"a" = "Informs the user that an error occurred while saving.";\n';
  withTree({ "qqq.lproj/Localizable.strings": note, "en.lproj/Localizable.strings": note }, (root) => {
    const rulesIn = (cwd, target) => JSON.parse(detect(["--json", target], cwd).stdout).findings.map((f) => f.rule);
    assert.deepStrictEqual(rulesIn(root, "qqq.lproj"), []);
    assert.deepStrictEqual(rulesIn(path.join(root, "qqq.lproj"), "."), []);
    assert.deepStrictEqual(rulesIn(path.join(root, "qqq.lproj"), "Localizable.strings"), []);
    assert.deepStrictEqual(rulesIn(path.join(root, "en.lproj"), "."), ["oops-error"]);
  });
});

test("a target reached through a symlink keeps its own path and ignorePaths (issue #452)", (t) => {
  // Issue #452: paths are also compared resolved, but a symlinked target is
  // still shown and matched by the path it was given.
  withTree({ "proj/.unslop-anything/config.json": JSON.stringify({ ignorePaths: ["linked/legacy"] }), "elsewhere/b.html": DIV + "\n", "elsewhere/legacy/a.html": DIV + "\n" }, (root) => {
    try {
      fs.symlinkSync(path.join(root, "elsewhere"), path.join(root, "proj", "linked"));
    } catch (err) {
      // Windows without admin rights or Developer Mode cannot create a directory symlink
      // (issue #1897); skip the case rather than fail the run.
      if (err && (err.code === "EPERM" || err.code === "EACCES")) return t.skip("symlink not permitted");
      throw err;
    }
    assert.deepStrictEqual(filesOf(detect(["linked", "--json"], path.join(root, "proj"))), ["linked/b.html"]);
  });
});

test("ignorePaths matches whole path segments only", () => {
  withTree(ignoreConfig(["src/"]), (root) => {
    assert.deepStrictEqual(filesOf(detect([".", "--json"], root)), ["mysrc/c.html"]);
  });
  withTree(ignoreConfig(["src/legacy"]), (root) => {
    assert.deepStrictEqual(filesOf(detect([".", "--json"], root)), ["mysrc/c.html", "src/b.html"]);
  });
  withTree(ignoreConfig(["rc/legacy"]), (root) => {
    assert.strictEqual(JSON.parse(detect([".", "--json"], root).stdout).findings.length, 3);
  });
});

test("ignorePaths accepts a file name, a nested folder and an absolute path", () => {
  withTree(ignoreConfig(["c.html"]), (root) => {
    assert.deepStrictEqual(filesOf(detect([".", "--json"], root)), ["src/b.html", "src/legacy/a.html"]);
  });
  withTree(ignoreConfig(["legacy"]), (root) => {
    assert.deepStrictEqual(filesOf(detect([".", "--json"], root)), ["mysrc/c.html", "src/b.html"]);
  });
  withTree(ignoreConfig([]), (root) => {
    fs.writeFileSync(path.join(root, ".unslop-anything", "config.json"), JSON.stringify({ ignorePaths: [path.join(root, "src", "legacy")] }));
    assert.deepStrictEqual(filesOf(detect([".", "--json"], root)), ["mysrc/c.html", "src/b.html"]);
  });
});

test("an empty ignorePaths entry is a config error, not a match-everything", () => {
  withTree(ignoreConfig([""]), (root) => {
    const run = detect([".", "--json"], root);
    assert.strictEqual(run.status, 1);
    assert.match(run.stderr, /Config .*config\.json: ignorePaths/);
  });
  withTree(ignoreConfig(["./"]), (root) => {
    assert.strictEqual(detect([".", "--json"], root).status, 1);
  });
});

test("config shape errors name the config file", () => {
  for (const config of ["null", "[]", '"x"', '{"ignoreRules":"clickable-div"}', '{"ignoreRules":[1]}', '{"ignorePaths":"x"}', '{"ignorePaths":[1]}']) {
    withTree({ ".unslop-anything/config.json": config, "a.html": DIV + "\n" }, (root) => {
      const run = detect([".", "--json"], root);
      assert.strictEqual(run.status, 1, config);
      assert.match(run.stderr, /Config .*config\.json: /, config);
      assert.doesNotMatch(run.stderr, /TypeError|is not a function|Cannot read properties/, config);
    });
  }
  // a misspelled key is an error, not a silent no-op (issue #1421)
  withTree({ ".unslop-anything/config.json": '{"ignoreRule":["clickable-div"]}', "a.html": DIV + "\n" }, (root) => {
    const run = detect([".", "--json"], root);
    assert.strictEqual(run.status, 1);
    assert.match(run.stderr, /Config .*config\.json: unknown key "ignoreRule"\. Use ignoreRules and ignorePaths\./);
  });
  for(const config of ["{}", '{"ignoreRules":["clickable-div"],"ignorePaths":[]}', '{"$schema":"x","ignoreRules":["clickable-div"]}']) {
    withTree({ ".unslop-anything/config.json": config, "a.html": DIV + "\n" }, (root) => {
      assert.notStrictEqual(detect([".", "--json"], root).status, 1, config);
    });
  }
});

test("a file named .unslop-anything above the target is not a config", () => {
  withTree({ ".unslop-anything": "not a folder", "sub/a.html": DIV + "\n" }, (root) => {
    const result = scan([path.join(root, "sub")]);
    assert.strictEqual(result.filesScanned, 1);
    assert.strictEqual(result.findings.length, 1);
  });
});

test("a config file with a byte order mark is read", () => {
  withTree({ "a.html": DIV + "\n" }, (root) => {
    fs.mkdirSync(path.join(root, ".unslop-anything"));
    fs.writeFileSync(path.join(root, ".unslop-anything", "config.json"), "﻿" + JSON.stringify({ ignoreRules: ["clickable-div"] }));
    assert.deepStrictEqual(scan([root]).findings.filter((f) => f.rule === "clickable-div"), []);
  });
});

test("an unreadable directory is reported and the scan goes on", () => {
  withTree({ "tree/a/x.html": DIV + "\n", "tree/b/y.html": DIV + "\n" }, (root) => {
    const real = fs.readdirSync;
    fs.readdirSync = function (p, ...rest) {
      if (String(p).endsWith(path.join("tree", "a"))) {
        const err = new Error(`EACCES: permission denied, scandir '${p}'`);
        err.code = "EACCES";
        throw err;
      }
      return real.call(this, p, ...rest);
    };
    try {
      const out = capture(() => main([path.join(root, "tree"), "--json"]));
      assert.strictEqual(out.code, 1);
      const result = JSON.parse(out.stdout);
      assert.strictEqual(result.filesScanned, 1);
      assert.strictEqual(result.findings.length, 1);
      assert.strictEqual(result.unreadable.length, 1);
      assert.ok(result.unreadable[0].endsWith(path.join("tree", "a")));
      assert.match(out.stderr, /Could not read 1 file\(s\)/);
    } finally {
      fs.readdirSync = real;
    }
  });
});

const SWIFT = 'import SwiftUI\nstruct V: View { var body: some View { Text("x").font(.system(size: 14)) } }\n';
const scannedNames = (root) => {
  const result = scan([root]);
  return { count: result.filesScanned, files: [...new Set(result.findings.map((f) => path.basename(f.file)))].sort() };
};

test("Swift and Kotlin names that only contain test or preview are scanned", () => {
  const names = ["Contest.swift", "Latest.kt", "Attest.swift", "ImagePreview.swift", "Home.swift"];
  const files = Object.fromEntries(names.map((n) => [n, n.endsWith(".kt") ? 'import androidx.compose.ui.unit.sp\nval a = Text("x", fontSize = 14.sp)\n' : SWIFT]));
  withTree(files, (root) => {
    assert.strictEqual(scannedNames(root).count, names.length);
  });
});

test("real test and preview files are still skipped", () => {
  const names = ["HomeTests.swift", "Tests.swift", "HomeTest.swift", "Home_Previews.swift", "HomePreviews.swift", "HomeTests.kt", "a.test.tsx", "a.stories.tsx", "home_test.dart", "a.cy.tsx", "a.cy.js", "a.e2e.ts", "a.e2e.js"];
  const files = Object.fromEntries(names.map((n) => [n, SWIFT]));
  files["Home.swift"] = SWIFT;
  withTree(files, (root) => {
    assert.strictEqual(scannedNames(root).count, 1);
    assert.strictEqual(scan([root], { includeTests: true }).filesScanned, names.length + 1);
  });
});

test("bare Story, Preview and Mock files are scanned, dotted test files still skipped (issue #453)", () => {
  const dart = "Widget build(BuildContext c) => Text(\"x\", textScaleFactor: 1.0);";
  const scanned = [
    "Story.tsx", "Preview.tsx", "Mock.ts", "Spec.tsx", "Privacy.tsx", "Policy.tsx",
    "link-preview.tsx", "user-story.tsx", "phone-mock.tsx", "image_preview.dart",
    "card-fixture.tsx", "e2e.ts", "e2e-runner.ts",
  ];
  const skipped = [
    "a.stories.tsx", "a.test.tsx", "home_test.dart", "Tests.swift", "a.cy.tsx",
    "a.story.tsx", "a.preview.tsx", "a.mock.ts", "a.fixture.tsx",
    "a.spec.tsx", "a.tests.tsx", "booking.e2e.ts",
    "CardPreviews.swift", "CardTest.kt", "CardPreviews.kt",
    "CardPreviewParameterProvider.kt",
  ];
  const content = (n) => (n.endsWith(".dart") ? dart : DIV) + "\n";
  const files = Object.fromEntries([...scanned, ...skipped].map((n) => [n, content(n)]));
  withTree(files, (root) => {
    const result = scannedNames(root);
    assert.strictEqual(result.count, scanned.length);
    assert.deepStrictEqual(result.files, scanned.slice().sort());
  });
  const started = Date.now();
  for (const name of ["a" + ".mock".repeat(200000) + "-x", "a.mock." + "a".repeat(1000000) + "1", "a" + "_preview-mock".repeat(100000) + ".tsx"]) {
    TEST_FILE.test(name);
  }
  assert.ok(Date.now() - started < 1000, "hostile file names should not stall TEST_FILE");
});

const BIG = DIV + "\n" + "<p>a</p>\n".repeat(120000);

test("a file over the size limit is listed in the result and the text output", () => {
  withTree({ "big.html": BIG, "small.html": DIV + "\n" }, (root) => {
    const result = scan([root]);
    assert.strictEqual(result.filesScanned, 1);
    assert.deepStrictEqual(result.skipped, [path.relative(process.cwd(), path.join(root, "big.html"))]);
    const text = capture(() => main([root]));
    assert.strictEqual(text.code, 2);
    assert.match(text.stdout, /Skipped 1 file over 1,000,000 characters: .*big\.html/);
    const json = capture(() => main([root, "--json"]));
    assert.strictEqual(json.code, 2);
    assert.strictEqual(JSON.parse(json.stdout).skipped.length, 1);
  });
});

test("skipped files do not change exit codes, and an all-skipped scan says why", () => {
  withTree({ "big.html": BIG, "small.html": "<p>x</p>\n" }, (root) => {
    const text = capture(() => main([root]));
    assert.strictEqual(text.code, 0);
    assert.match(text.stdout, /Skipped 1 file over 1,000,000 characters/);
  });
  withTree({ "big.html": BIG }, (root) => {
    const text = capture(() => main([root]));
    assert.strictEqual(text.code, 1);
    assert.match(text.stderr, /over 1,000,000 characters/);
    assert.doesNotMatch(text.stderr, /No supported source files/);
    const json = capture(() => main([root, "--json"]));
    assert.strictEqual(json.code, 1);
    assert.strictEqual(JSON.parse(json.stdout).skipped.length, 1);
  });
});

test("output order is by code unit, not by locale", () => {
  withTree({ "Zed.html": DIV + "\n", "aa.html": DIV + "\n", "Bar.html": DIV + "\n" }, (root) => {
    const files = scan([root]).findings.map((f) => path.basename(f.file));
    assert.deepStrictEqual(files, ["Bar.html", "Zed.html", "aa.html"]);
    const text = capture(() => main([root]));
    const order = [...text.stdout.matchAll(/^(?:.*[\\/])?(Bar|Zed|aa)\.html:\d+ /gm)].map((m) => m[1]);
    assert.deepStrictEqual(order, ["Bar", "Zed", "aa"]);
  });
});

test("a snippet is never cut inside a surrogate pair", () => {
  const line = `<div onclick="go()">${"a".repeat(99)}\u{1F600} more</div>\n`;
  const [finding] = scanSource(line, "a.html").filter((f) => f.rule === "clickable-div");
  assert.ok(finding);
  assert.ok(finding.snippet.length <= 120);
  assert.doesNotMatch(finding.snippet, /[\ud800-\udbff](?![\udc00-\udfff])/);
  const kept = `<div onclick="go()">${"a".repeat(90)}\u{1F600} more</div>\n`;
  assert.ok(scanSource(kept, "a.html").find((f) => f.rule === "clickable-div").snippet.includes("\u{1F600}"));
});

test("a second scan in one process sees a changed package.json", () => {
  withTree({ "app/a.css": ".btn:hover { color: red; }\n", "app/package.json": '{"dependencies":{"react-native":"1"}}' }, (root) => {
    const hover = () => scan([path.join(root, "app")]).findings.filter((f) => f.rule === "hover-only").length;
    assert.strictEqual(hover(), 1);
    fs.writeFileSync(path.join(root, "app", "package.json"), '{"dependencies":{"next":"1"}}');
    assert.strictEqual(hover(), 0);
  });
});

test("a package.json with a byte order mark is read", () => {
  withTree({ "app/a.css": ".btn:hover { color: red; }\n", "app/package.json": '﻿{"dependencies":{"next":"1"}}' }, (root) => {
    assert.strictEqual(scan([path.join(root, "app")]).findings.filter((f) => f.rule === "hover-only").length, 0);
  });
});

test("--ignore with a trailing comma ignores the empty id", () => {
  withTree({ "a.html": DIV + "\n" }, (root) => {
    const run = detect(["--ignore", "clickable-div,", root, "--json"], root);
    assert.doesNotMatch(run.stderr, /Unknown rule/);
    assert.strictEqual(run.status, 0);
    assert.deepStrictEqual(JSON.parse(run.stdout).findings.filter((f) => f.rule === "clickable-div"), []);
  });
});

test("--ignore trims whitespace around comma-separated rule ids (issue #1036)", () => {
  const swift = 'import SwiftUI\nstruct HomeView: View {\n  var body: some View {\n    Text("Welcome back!").ignoresSafeArea()\n  }\n}\n';
  withTree({ "HomeView.swift": swift }, (root) => {
    for (const spec of ["safe-area-off, welcome-back", " safe-area-off , welcome-back "]) {
      const out = capture(() => main(["--ignore", spec, root, "--json"]));
      assert.strictEqual(out.stderr, "");
      assert.strictEqual(out.code, 0);
      const ignored = JSON.parse(out.stdout).findings.filter((f) => ["safe-area-off", "welcome-back"].includes(f.rule));
      assert.deepStrictEqual(ignored, []);
    }
    const blank = capture(() => main(["--ignore", " , ", root]));
    assert.strictEqual(blank.code, 1);
    assert.match(blank.stderr, /Missing value for --ignore/);
  });
});

test("a repeated --sarif file is an error", () => {
  withTree({ "a.html": DIV + "\n" }, (root) => {
    const run = detect(["--sarif", "one.sarif", "--sarif", "two.sarif", root], root);
    assert.strictEqual(run.status, 1);
    assert.match(run.stderr, /--sarif/);
    assert.ok(!fs.existsSync(path.join(root, "one.sarif")));
  });
});

test("a repeated --sarif is an error even without a file", () => {
  withTree({ "a.html": DIV + "\n" }, (root) => {
    for (const args of [[root, "--sarif", "--sarif"], [root, "--sarif", "--sarif", "two.sarif"], [root, "--sarif", "one.sarif", "--sarif"]]) {
      const out = capture(() => main(args));
      assert.strictEqual(out.code, 1, args.join(" "));
      assert.match(out.stderr, /--sarif/);
      assert.strictEqual(out.stdout, "");
    }
    const once = capture(() => main([root, "--sarif"]));
    assert.strictEqual(once.code, 2);
    assert.strictEqual(JSON.parse(once.stdout).version, "2.1.0");
  });
});

test("an unknown single-dash option is an error, not a path", () => {
  withTree({ "a.html": DIV + "\n" }, (root) => {
    const run = detect(["-x", root], root);
    assert.strictEqual(run.status, 1);
    assert.match(run.stderr, /Unknown option -x/);
  });
});

test("the SARIF file is written through a temporary file and renamed", () => {
  withTree({ "a.html": DIV + "\n" }, (root) => {
    const target = path.join(root, "out.sarif");
    const writes = [];
    const real = fs.writeFileSync;
    fs.writeFileSync = function (p, ...rest) {
      writes.push(String(p));
      return real.call(this, p, ...rest);
    };
    try {
      const out = capture(() => main([path.join(root, "a.html"), "--sarif", target]));
      assert.strictEqual(out.code, 2);
    } finally {
      fs.writeFileSync = real;
    }
    assert.ok(!writes.includes(target));
    assert.strictEqual(JSON.parse(fs.readFileSync(target, "utf8")).version, "2.1.0");
    assert.deepStrictEqual(fs.readdirSync(root).sort(), ["a.html", "out.sarif"]);
  });
});

test("a SARIF file that cannot be written reports an error and leaves no temporary file", () => {
  withTree({ "a.html": DIV + "\n" }, (root) => {
    const target = path.join(root, "missing", "out.sarif");
    const out = capture(() => main([path.join(root, "a.html"), "--sarif", target]));
    assert.strictEqual(out.code, 1);
    assert.match(out.stderr, /Could not write/);
    assert.deepStrictEqual(fs.readdirSync(root).sort(), ["a.html"]);
  });
});

test("a failed cleanup does not hide why the SARIF file could not be written", () => {
  withTree({ "a.html": DIV + "\n" }, (root) => {
    const target = path.join(root, "missing", "out.sarif");
    const real = fs.rmSync;
    fs.rmSync = () => {
      throw Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
    };
    let out;
    try {
      out = capture(() => main([path.join(root, "a.html"), "--sarif", target]));
    } finally {
      fs.rmSync = real;
    }
    assert.strictEqual(out.code, 1);
    assert.match(out.stderr, /^Could not write .*out\.sarif: ENOENT/);
    assert.doesNotMatch(out.stderr, /\.tmp/);
  });
});

test("a folder with no package.json still runs every rule", () => {
  withTree({ "a.css": ".btn:hover { color: red; }\n" }, (root) => {
    assert.strictEqual(scan([root]).findings.filter((f) => f.rule === "hover-only").length, 1);
  });
});

test("a skipped file is a warning in the SARIF output and does not fail the run", () => {
  withTree({ "big.html": BIG, "small.html": "<p>x</p>\n" }, (root) => {
    const out = capture(() => main([root, "--sarif"]));
    assert.strictEqual(out.code, 0);
    const invocation = JSON.parse(out.stdout).runs[0].invocations[0];
    assert.strictEqual(invocation.executionSuccessful, true);
    assert.strictEqual(invocation.toolExecutionNotifications.length, 1);
    assert.strictEqual(invocation.toolExecutionNotifications[0].level, "warning");
  });
});

test("reduced-motion stays quiet when a stylesheet has a global reduced-motion reset (issue #1891)", () => {
  const reset = (block) => `@import "tailwindcss";\n\n@media (prefers-reduced-motion: reduce) {\n${block}\n}\n`;
  const full = "  *, *::before, *::after {\n    animation-duration: 0.01ms !important;\n    animation-iteration-count: 1 !important;\n    transition-duration: 0.01ms !important;\n  }";
  const tree = (globals) => ({
    "package.json": '{"dependencies":{"react":"19.0.0","react-dom":"19.0.0","tailwindcss":"4.0.0"}}',
    "src/styles/globals.css": globals,
    "src/components/Toast.tsx": 'export function Toast({ message }: { message: string }) {\n  return (\n    <div role="status" className="animate-in fade-in rounded-md border p-4">\n      {message}\n    </div>\n  );\n}\n',
    "src/components/Banner.module.css": ".banner {\n  animation: slide-in 300ms ease-out;\n}\n\n@keyframes slide-in {\n  from { transform: translateY(-8px); opacity: 0; }\n  to { transform: none; opacity: 1; }\n}\n",
  });
  const flagged = (globals) => withTree(tree(globals), (root) => scan([root]).findings.filter((f) => f.rule === "reduced-motion").map((f) => path.basename(f.file)).sort());
  const both = ["Banner.module.css", "Toast.tsx"];

  // The reset from the issue, and the same reset written with 0s in a .scss file.
  assert.deepStrictEqual(flagged(reset(full)), []);
  assert.deepStrictEqual(withTree({ ...tree(""), "src/styles/globals.css": "", "src/styles/reset.scss": reset("  *, *::before, *::after { animation-duration: 0s !important; }") }, (root) => scan([root]).findings.filter((f) => f.rule === "reduced-motion")), []);
  // Single-colon pseudo-elements and bare ::before/::after count the same.
  assert.deepStrictEqual(flagged(reset("  *, *:before, *:after { animation-duration: 0s !important; }")), []);
  assert.deepStrictEqual(flagged(reset("  *, ::before, ::after { animation-duration: 0s !important; }")), []);
  // * alone does not reach ::before or ::after, and animation-duration is not inherited,
  // so pseudo-element animations keep running (PR #1892 follow-up).
  assert.deepStrictEqual(flagged(reset("  * { animation-duration: 0s !important; }")), both);
  assert.deepStrictEqual(flagged(reset("  *, *::before { animation-duration: 0s !important; }")), both);
  // Above 0s, an infinite animation keeps looping, only faster, unless the count is 1.
  assert.deepStrictEqual(flagged(reset("  *, *::before, *::after { animation-duration: 0.01ms !important; }")), both);
  assert.deepStrictEqual(flagged(reset("  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 2 !important; }")), both);
  assert.deepStrictEqual(flagged(reset("  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1; }")), both);
  // Partial resets do not cover the project: no universal selector, no !important,
  // a duration a person can see, only transitions, or the reset commented out.
  assert.deepStrictEqual(flagged(""), both);
  assert.deepStrictEqual(flagged(reset("  .banner { animation-duration: 0.01ms !important; }")), both);
  assert.deepStrictEqual(flagged(reset("  *, *::before, *::after { animation-duration: 0.01ms; }")), both);
  assert.deepStrictEqual(flagged(reset("  *, *::before, *::after { animation-duration: 200ms !important; }")), both);
  assert.deepStrictEqual(flagged(reset("  * { transition-duration: 0.01ms !important; }")), both);
  assert.deepStrictEqual(flagged(`/*\n${reset(full)}*/\n`), both);
  // "screen and" still covers everyone who asks for reduced motion.
  assert.deepStrictEqual(flagged(reset(full).replace("@media (", "@media screen and (")), []);
  // A query that leaves some of those users out does not cover the project (PR #1892 review):
  // negated, narrowed by width, or one entry in a list.
  assert.deepStrictEqual(flagged(reset(full).replace("@media (", "@media not all and (")), both);
  assert.deepStrictEqual(flagged(reset(full).replace("@media (", "@media (min-width: 40em) and (")), both);
  assert.deepStrictEqual(flagged(reset(full).replace("@media (", "@media print, (")), both);
  // A custom property named like the longhand sets nothing.
  assert.deepStrictEqual(flagged(reset("  *, *::before, *::after { --animation-duration: 0s !important; }")), both);
  // A universal rule nested under a parent selector reaches only that parent's descendants.
  assert.deepStrictEqual(flagged(reset("  .panel {\n    *, *::before, *::after { animation-duration: 0s !important; }\n  }")), both);
  assert.deepStrictEqual(flagged(`.panel {\n${reset("  *, *::before, *::after { animation-duration: 0s !important; }")}}\n`), both);
  // A later important declaration wins, so the first near-zero one is not the effective duration.
  assert.deepStrictEqual(flagged(reset("  *, *::before, *::after { animation-duration: 0s !important; animation-duration: 2s !important; }")), both);
  assert.deepStrictEqual(flagged(reset("  *, *::before, *::after { animation-duration: 0s !important; animation: fade 2s !important; }")), both);
  // The reset written inside a string is text, not a rule.
  assert.deepStrictEqual(flagged(`:root {\n  --example: "${reset("*, *::before, *::after { animation-duration: 0s !important; }").replace(/\n/g, " ")}";\n}\n`), both);
});
