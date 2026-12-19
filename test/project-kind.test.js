"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { scan, main } = require("../skills/unslop-anything/scripts/detect.js");

function withTree(files, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-int-"));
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

const hoverCount = (dir) => scan([dir]).findings.filter((f) => f.rule === "hover-only").length;

test("a Remix project is recognised as web", () => {
  withTree({ "a.css": ".btn:hover { color: red; }\n", "package.json": '{"dependencies":{"@remix-run/react":"2"}}' }, (root) => {
    assert.strictEqual(hoverCount(root), 0);
  });
});

test("a website with exponential-backoff or export-to-csv is recognised as web (issue #565)", () => {
  for (const dep of ["exponential-backoff", "export-to-csv", "expose-loader"]) {
    withTree({ "a.css": ".btn:hover { color: red; }\n", "package.json": `{"dependencies":{"next":"15.0.0","${dep}":"1.0.0"}}` }, (root) => {
      assert.strictEqual(hoverCount(root), 0, dep);
    });
  }
});

test("a scoped web framework other than Remix is still not mistaken for web", () => {
  withTree({ "a.css": ".btn:hover { color: red; }\n", "package.json": '{"dependencies":{"@remix-runner/x":"2"}}' }, (root) => {
    assert.strictEqual(hoverCount(root), 1);
  });
});

test("a scan target that does not exist is named in the error", () => {
  withTree({}, (root) => {
    const missing = path.join(root, "nope");
    assert.throws(() => scan([missing]), (error) => error.message === `Cannot read ${missing}`);
  });
});

test("native files do not inherit a website's platform (issue #1039)", () => {
  withTree({
    "package.json": '{"dependencies":{"next":"15.0.0","react":"19.0.0","react-dom":"19.0.0"}}',
    "ios/App/HomeView.swift": 'Image(systemName: "line.3.horizontal")\n',
    "android/app/HomeScreen.kt": "ModalNavigationDrawer(drawerContent = { Menu() }) { Content() }\n",
    "flutter_app/lib/home.dart": "Scaffold(drawer: const AppDrawer(), body: const Home());\n",
    "android/app/AndroidManifest.xml": '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:windowSoftInputMode="adjustNothing" /></manifest>\n',
    "site/page.tsx": '<button onMouseEnter={show}>Open</button>\n',
    "site/index.html": '<button onmouseenter="show()">Open</button>\n',
    "site/style.css": ".btn:hover { color: red; }\n.btn:focus-visible { color: red; }\n",
  }, (root) => {
    const result = scan([root]);
    assert.strictEqual(result.filesScanned, 7);
    assert.deepStrictEqual(result.findings.map((f) => `${path.relative(root, path.resolve(f.file)).replace(/\\/g, "/")}:${f.rule}`).sort(), [
      "android/app/AndroidManifest.xml:keyboard-cover",
      "android/app/HomeScreen.kt:drawer-nav",
      "flutter_app/lib/home.dart:drawer-nav",
      "ios/App/HomeView.swift:drawer-nav",
    ]);
    // An explicit platform still wins, including for the native files.
    assert.deepStrictEqual(scan([root], { platform: "web" }).findings, []);
    assert.strictEqual(scan([root], { platform: "mobile" }).findings.filter((f) => f.rule === "hover-only").length, 3);
  });
});

test("native files keep mobile and universal package platforms (issue #1039)", () => {
  for (const [deps, expected] of [
    [{ expo: "1" }, 1],
    [{ "@capacitor/core": "1" }, 1],
    [{ expo: "1", "react-native-web": "1" }, 0],
  ]) {
    withTree({
      "package.json": JSON.stringify({ dependencies: deps }),
      "ios/Home.swift": 'Breadcrumbs { Text("Home") }\n',
    }, (root) => {
      assert.strictEqual(scan([root]).findings.filter((f) => f.rule === "breadcrumbs-in-app").length, expected, JSON.stringify(deps));
    });
  }
});
