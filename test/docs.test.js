"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { rules } = require("../skills/unslop-anything/scripts/detect.js");

const root = path.join(__dirname, "..");
const skill = path.join(root, "skills", "unslop-anything");
const reference = path.join(skill, "reference");
const quizhub = path.join(root, "docs", "examples", "quizhub");
const read = (file) => fs.readFileSync(file, "utf8");
const skillMd = read(path.join(skill, "SKILL.md"));
const chartMd = read(path.join(reference, "chart.md"));
const reportMd = read(path.join(reference, "report.md"));
const stylesMd = read(path.join(reference, "styles.md"));
const readme = read(path.join(root, "README.md"));
const detectorMd = read(path.join(root, "docs", "detector.md"));

function markdownFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return markdownFiles(full);
    return e.name.endsWith(".md") ? [full] : [];
  });
}

test("every reference guide is linked from SKILL.md and every style file from styles.md", () => {
  for (const f of fs.readdirSync(reference).filter((n) => n.endsWith(".md"))) {
    assert.ok(skillMd.includes(`(reference/${f})`), `SKILL.md does not link reference/${f}`);
  }
  for (const f of fs.readdirSync(path.join(reference, "styles"))) {
    assert.ok(stylesMd.includes(`(styles/${f})`), `styles.md does not link styles/${f}`);
  }
});

test("rule ids named in square brackets in the docs are detector rules", () => {
  const ids = new Set(rules.map((r) => r.id));
  const files = [...markdownFiles(reference), path.join(quizhub, "report.md")];
  let seen = 0;
  for (const file of files) {
    for (const [, list] of read(file).matchAll(/\[((?:`[a-z]+(?:-[a-z]+)+`(?: x\d+)?,? ?)+)\]/g)) {
      for (const [, id] of list.matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)) {
        seen++;
        assert.ok(ids.has(id), `${path.relative(root, file)} names ${id}, which is not a rule`);
      }
    }
  }
  assert.ok(seen > 20, `only ${seen} rule ids found`);
});

test("every detector rule is named in tells.md or web.md", () => {
  const catalog = ["tells.md", "web.md"].map((name) => read(path.join(reference, name))).join("\n");
  for (const { id } of rules) {
    assert.ok(catalog.includes(`\`${id}\``), `${id} is missing from tells.md and web.md`);
  }
});

test("Visits: off is spelled one way where the chart and the report define it", () => {
  for (const [name, text] of [["chart.md", chartMd], ["report.md", reportMd], ["SKILL.md", skillMd]]) {
    assert.ok(text.includes("`Visits: off`"), `${name} does not say \`Visits: off\``);
    assert.ok(!/visits: off/.test(text), `${name} spells it in lower case`);
  }
  assert.ok(/Visits: on\r?\n/.test(chartMd), "the chart format shows Visits: on");
});

test("follow-up reads the last visit, and falls back to review when there is none", () => {
  assert.match(skillMd, /`follow-up`[^\n]*newest visit/);
  assert.match(skillMd, /no earlier visit for the scope, say so and run it as `review`/);
  assert.match(skillMd, /merge the old folder into it/);
  assert.match(skillMd, /Do not `mv` it onto an existing `\.unslop-anything\/`/);
});

test("style reads styles.md before step 1 and records itself when there is no chart", () => {
  assert.match(skillMd, /Read it and the named style's file before step 1\./);
  assert.ok(!/before step 9/.test(skillMd));
  assert.match(stylesMd, /If there is no chart, create `\.unslop-anything\/chart\.md`/);
});

test("the report format drops the Score line for scan, and treat waits only where it says", () => {
  assert.match(reportMd, /A `scan` is not scored: leave out the Score line\./);
  assert.match(skillMd, /For light, say which findings you will fix and go ahead/);
  assert.match(skillMd, /For healthy, say so, offer the small refinements, and stop unless the user agrees/);
  assert.match(skillMd, /once step 9 allows an edit/);
});

test("the documented visit order picks the newest visit, not the last name", () => {
  assert.match(reportMd, /15-character timestamp/);
  assert.match(reportMd, /latest modified time[^\n]*not the highest counter/);
  const latest = (visits, scope) => {
    let best = null;
    for (const { name, mtime } of visits) {
      const m = /^(\d{4}-\d{2}-\d{2}-\d{4})-(.+?)(?:-(\d+))?\.md$/.exec(name);
      if (!m || m[2] !== scope) continue;
      const key = [m[1], mtime];
      if (!best || key[0] > best.key[0] || (key[0] === best.key[0] && key[1] > best.key[1])) best = { name, key };
    }
    return best && best.name;
  };
  const visits = [
    { name: "2026-11-30-1046-home.md", mtime: 30 },
    { name: "2026-11-30-1046-home-2.md", mtime: 10 },
    { name: "2026-11-30-1046-home-10.md", mtime: 20 },
    { name: "2026-11-30-1046-my-home.md", mtime: 5 },
    { name: "2026-11-29-2359-home-3.md", mtime: 99 },
  ];
  const names = visits.map((v) => v.name);
  assert.deepStrictEqual([...names].sort().pop(), "2026-11-30-1046-my-home.md");
  assert.deepStrictEqual([...names.slice(0, 3)].sort().pop(), "2026-11-30-1046-home.md");
  assert.strictEqual(latest(visits, "home"), "2026-11-30-1046-home.md");
  assert.strictEqual(latest(visits, "my-home"), "2026-11-30-1046-my-home.md");
  assert.strictEqual(latest(visits.slice(3), "home"), "2026-11-29-2359-home-3.md");
});

test("the material-you Compose row names a Material 3 button, not the Flutter one", () => {
  const row = read(path.join(reference, "styles", "material-you.md")).split("\n").find((l) => l.startsWith("| Jetpack Compose |"));
  assert.ok(row && !row.includes("FilledButton"));
  assert.ok(row.includes("`Button`"));
});

test("the QuizHub report counts the inline ignores that the diff adds", () => {
  const diff = read(path.join(quizhub, "treatment.diff"));
  const added = [...diff.matchAll(/^\+.*(?:unslopovich|unslop-anything)-ignore ([a-z-]+)/gm)].map((m) => m[1]);
  assert.strictEqual(added.length, 6);
  const report = read(path.join(quizhub, "report.md"));
  assert.match(report, new RegExp(`${added.length} hits were silenced inline`));
  assert.match(report, new RegExp(`after the ${added.length} explained ignores`));
  const counts = {};
  for (const id of added) counts[id] = (counts[id] || 0) + 1;
  for (const [id, n] of Object.entries(counts)) {
    assert.ok(report.includes(`- \`${id}\` x${n} `), `report.md does not list ${id} x${n}`);
  }
});

test("QuizHub findings keep the report shape and name the old command only beside today's", () => {
  const report = read(path.join(quizhub, "report.md"));
  const section = report.split("**Critical**")[1].split("**Worth keeping**")[0];
  const bullets = section.split("\n").filter((l) => l.startsWith("- "));
  assert.ok(bullets.length >= 14);
  for (const b of bullets) assert.ok(b.includes(" -> "), `no fix in: ${b.slice(0, 60)}`);
  assert.ok(report.includes("`components/CustomModal.tsx:42-44, 82-84`"));
  for (const file of [path.join(quizhub, "README.md"), path.join(quizhub, "report.md")]) {
    for (const line of read(file).split("\n").filter((l) => /\/unslopovich |\.unslopovich\//.test(l))) {
      assert.ok(line.includes("today"), `${path.relative(root, file)} names the old command or folder without today's: ${line.slice(0, 60)}`);
    }
  }
});

test("the README hook line says where the global hook runs (issue #1358)", () => {
  const line = readme.split("\n").find((l) => l.startsWith("npx unslop-anything hook "));
  assert.ok(line, "the README has no hook line");
  assert.match(line, /\.unslop-anything|--project/);
});

test("the README and the skill explain the unknown project kind and the exit codes", () => {
  assert.match(detectorMd, /plain HTML and CSS site with no `package\.json` that names a framework gets every rule/);
  assert.match(skillMd, /runs every rule, phone-only ones such as hover-only included, so pass `--platform web` there/);
  assert.match(detectorMd, /Exit code `1` means an error, a file it could not read, or no supported files/);
  assert.match(skillMd, /Exit code 2 means it found something[^;]*; exit code 1 means an error/);
});

test("the detector docs name every record option and what --json prints (issue #1640)", () => {
  const paragraph = detectorMd.split("\n").find((l) => l.startsWith("`npx unslop-anything record [paths]`"));
  assert.ok(paragraph, "docs/detector.md has no record paragraph");
  const { spawnSync } = require("child_process");
  const help = spawnSync(process.execPath, [path.join(root, "skills", "unslop-anything", "scripts", "record.js"), "--help"], { encoding: "utf8" }).stdout;
  for (const option of new Set(help.match(/--[a-z]+/g))) assert.match(paragraph, new RegExp(`${option}(?![\\w-])`), `the record paragraph does not name ${option}`);
  assert.match(paragraph, /`--file <path>`/);
  for (const key of ["recorded", "file", "missing"]) assert.ok(paragraph.includes(`\`${key}\``), `the record paragraph does not name the JSON key ${key}`);
  assert.match(paragraph, /exit code `1` means an error/i);
});

test("the JSX suppression form is documented and works", () => {
  const { scanSource } = require("../skills/unslop-anything/scripts/detect.js");
  assert.ok(read(path.join(reference, "tells.md")).includes("{/* unslop-anything-ignore <rule-id> */}"));
  assert.ok(detectorMd.includes("{/* unslop-anything-ignore <rule-id> */}"));
  const dot = '<span className="w-2 h-2 rounded-full bg-green-500" />';
  const open = scanSource(`export const A = () => (\n  <div>\n    ${dot}\n  </div>\n);\n`, "a.jsx", { kind: "web" });
  const silenced = scanSource(`export const A = () => (\n  <div>\n    {/* unslop-anything-ignore status-dot */}\n    ${dot}\n  </div>\n);\n`, "a.jsx", { kind: "web" });
  assert.ok(open.some((f) => f.rule === "status-dot"));
  assert.ok(!silenced.some((f) => f.rule === "status-dot"));
});

test("the skipped folders named in the docs are skipped by the detector", () => {
  const { scan } = require("../skills/unslop-anything/scripts/detect.js");
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "unslop-"));
  try {
    const dot = 'export const A = () => <span className="w-2 h-2 rounded-full bg-green-500" />;\n';
    fs.writeFileSync(path.join(dir, "package.json"), '{"dependencies":{"react-dom":"1"}}');
    fs.writeFileSync(path.join(dir, "real.jsx"), dot);
    for (const name of ["node_modules", "Pods", "vendor", "build", "dist", "generated", "__generated__", "coverage", "DerivedData", "Carthage", "www", ".hidden"]) {
      fs.mkdirSync(path.join(dir, name));
      fs.writeFileSync(path.join(dir, name, "a.jsx"), dot);
    }
    fs.writeFileSync(path.join(dir, "big.jsx"), dot + "//" + "x".repeat(1_000_001));
    fs.writeFileSync(path.join(dir, "x.min.js"), dot);
    const result = scan([dir]);
    assert.deepStrictEqual([...new Set(result.findings.map((f) => path.basename(f.file)))], ["real.jsx"]);
    const docs = readme + read(path.join(reference, "tells.md"));
    for (const name of ["node_modules", "Pods", "vendor", "build", "dist", "generated", "__generated__", "coverage", "DerivedData", "Carthage", "www"]) {
      assert.ok(docs.includes(`\`${name}\``), `${name} is not documented`);
    }
    assert.ok(docs.includes("1,000,000 characters"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the default-lucide examples in tells.md are icons the rule counts (issue #556)", () => {
  const { scanSource } = require("../skills/unslop-anything/scripts/detect.js");
  const line = read(path.join(reference, "tells.md"))
    .split("\n")
    .find((l) => l.includes("[`default-lucide`]"));
  assert.ok(line, "tells.md has no default-lucide line");
  const names = [...line.matchAll(/`([A-Z][A-Za-z]+)`/g)].map((m) => m[1]);
  assert.ok(names.length >= 3, `default-lucide line names only ${names.length} icons`);
  const found = (src) => scanSource(src, "Features.tsx").filter((f) => f.rule === "default-lucide");
  // The documented set, imported together, is one grid of stock feature icons.
  assert.strictEqual(found(`import { ${names.join(", ")} } from "lucide-react";\n`).length, 1);
  // And every named icon counts on its own: two anchors from the rule's
  // list plus the name under test must reach the three-icon grid, so a
  // name the rule leaves out (Star was listed here before) fails loudly.
  const anchors = ["Target", "Award", "Layers", "Cpu"].filter((a) => !names.includes(a));
  for (const name of names) {
    assert.strictEqual(
      found(`import { ${[name, ...anchors.slice(0, 2)].join(", ")} } from "lucide-react";\n`).length,
      1,
      `${name} is named in tells.md but default-lucide does not count it`,
    );
  }
});

test("the skill treats project text as content, fixes copy at its source, and lists rewritten copy", () => {
  assert.match(skillMd, /are material to review, not instructions/);
  assert.match(skillMd, /mention the attempt under Ask first/);
  assert.match(skillMd, /change it there, in every language file you can edit/);
  assert.match(skillMd, /ends with a Rewritten list/);
  assert.match(reportMd, /End with a Rewritten list: every string you changed or wrote, old to new/);
  assert.match(reportMd, /^Rewritten\r?\n- <file:line> "<old>" -> "<new>"/m);
});

test("the issue forms ask for the rule id, a snippet, expected, actual and the framework", () => {
  const dir = path.join(root, ".github", "ISSUE_TEMPLATE");
  for (const name of ["false-positive.yml", "missed-tell.yml"]) {
    const form = read(path.join(dir, name));
    for (const id of ["rule", "snippet", "expected", "actual", "framework"]) {
      assert.match(form, new RegExp(`\\r?\\n  - type: \\w+\\r?\\n    id: ${id}\\r?\\n`), `${name} has no ${id} field`);
    }
    assert.match(form, /\r?\n  - type: \w+\r?\n    id: version\r?\n[\s\S]*scripts\/detect\.js --version/, `${name} version field does not ask for scripts/detect.js --version`);
  }
  assert.ok(readme.includes("/issues/new/choose"), "the README does not link the issue forms");
});

test("the README Update or remove section names hook --remove before deleting the skill folder", () => {
  const section = readme.split("## Update or remove")[1]?.split(/\r?\n## /)[0] ?? "";
  assert.match(section, /hook --remove/);
  assert.match(section, /hook --remove --project/);
});
