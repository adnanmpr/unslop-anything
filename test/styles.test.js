"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const skill = path.join(root, "skills", "unslop-anything");
const stylesDir = path.join(skill, "reference", "styles");
const gallery = path.join(root, "docs", "styles");
const read = (file) => fs.readFileSync(file, "utf8");

const styles = fs.readdirSync(stylesDir).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).sort();
const SECTIONS = ["Fits", "Brand", "Tokens", "Components", "Do", "Don't", "Waives", "Check"];

function markdownFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return markdownFiles(full);
    return e.name.endsWith(".md") ? [full] : [];
  });
}

test("the first styles ship", () => {
  assert.deepStrictEqual(styles, ["editorial", "ios-native", "material-you", "monochrome"]);
});

test("every style file has the sections in order", () => {
  for (const name of styles) {
    const headings = read(path.join(stylesDir, `${name}.md`)).match(/^## .+$/gm).map((h) => h.slice(3));
    assert.deepStrictEqual(headings, SECTIONS, name);
  }
});

test("every style is listed in styles.md, its names list, and SKILL.md", () => {
  const index = read(path.join(skill, "reference", "styles.md"));
  const skillMd = read(path.join(skill, "SKILL.md"));
  const description = skillMd.match(/^description: (.+)$/m)[1];
  const tableRows = index.match(/^\| `[a-z-]+` \|.*\[styles\/[a-z-]+\.md\]\(styles\/[a-z-]+\.md\) \|$/gm) || [];
  assert.strictEqual(tableRows.length, styles.length);
  for (const name of styles) {
    assert.ok(index.includes(`| \`${name}\` |`), `${name} missing from the styles.md table`);
    assert.ok(index.includes(`- \`${name}\`: `), `${name} missing from the styles.md names list`);
    assert.ok(description.includes(name), `${name} missing from the SKILL.md description`);
  }
});

test("every style has a gallery image and a gallery entry", () => {
  const page = read(path.join(gallery, "README.md"));
  assert.ok(fs.existsSync(path.join(gallery, "gallery.png")));
  for (const name of styles) {
    assert.ok(fs.existsSync(path.join(gallery, `${name}.png`)), `docs/styles/${name}.png missing`);
    assert.ok(page.includes(`](${name}.png)`), `${name}.png not shown in docs/styles/README.md`);
    assert.ok(new RegExp(`## ${name}\r?\n`).test(page), `${name} has no section in docs/styles/README.md`);
  }
});

test("style is a command in SKILL.md", () => {
  const skillMd = read(path.join(skill, "SKILL.md"));
  assert.match(skillMd, /^argument-hint: .*style <name>/m);
  assert.match(skillMd, /^\| `style <name> \[screens\]` \|/m);
  assert.match(skillMd, /^- `style`: .*reference\/styles\.md/m);
});

function linkTargets(markdown) {
  const prose = markdown.replace(/```[\s\S]*?```/g, "").replace(/(`+)[^\n]*?\1/g, "");
  return [
    ...[...prose.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g)].map((m) => m[1]),
    ...[...prose.matchAll(/^ {0,3}\[[^\]\n]+\]:\s*<?([^\s>]+)>?/gm)].map((m) => m[1]),
    ...[...prose.matchAll(/<(?:a|img)\b[^>]*?\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => m[1] ?? m[2]),
  ];
}

function existsWithExactCase(file) {
  const rel = path.relative(root, file);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return fs.existsSync(file);
  let dir = root;
  for (const part of rel.split(path.sep).filter(Boolean)) {
    let names;
    try {
      names = fs.readdirSync(dir);
    } catch {
      return false;
    }
    if (!names.includes(part)) return false;
    dir = path.join(dir, part);
  }
  return true;
}

test("the link checker reads inline, reference and HTML links and skips code", () => {
  const sample = [
    '[a](one.md) and [b](two.md#part) and [c](three.md "Title") and [d](<four.md>)',
    '[ref][r] and [r2]\n\n[r]: five.md\n  [r2]: six.md "T"',
    '<a href="seven.md">x</a> <img src=\'eight.png\' alt="y"> <img alt="z" src="nine.png">',
    "Use `[x](inline.md)` and ``[y](double.md)`` for links.",
    "```\n[x](fenced.md)\n[z]: fenced2.md\n```",
    "[`code`](ten.md)",
  ].join("\n");
  assert.deepStrictEqual(linkTargets(sample).sort(), [
    "eight.png", "five.md", "four.md", "nine.png", "one.md", "seven.md", "six.md", "ten.md", "three.md", "two.md#part",
  ]);
});

test("a link must match the case of the file name", () => {
  assert.ok(existsWithExactCase(path.join(root, "README.md")));
  assert.ok(existsWithExactCase(path.join(skill, "reference", "styles.md")));
  assert.ok(!existsWithExactCase(path.join(root, "readme.md")));
  assert.ok(!existsWithExactCase(path.join(skill, "Reference", "styles.md")));
  assert.ok(!existsWithExactCase(path.join(root, "no-such-file.md")));
});

test("relative links in the skill and the gallery resolve", () => {
  const files = [...markdownFiles(skill), path.join(gallery, "README.md"), path.join(root, "README.md")];
  for (const file of files) {
    for (const target of linkTargets(read(file))) {
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target)) continue;
      const resolved = path.resolve(path.dirname(file), decodeURIComponent(target.split("#")[0].split("?")[0]));
      assert.ok(existsWithExactCase(resolved), `${path.relative(root, file)} links to missing ${target}`);
    }
  }
});

test("the skill's Markdown and the gallery have no em dashes", () => {
  for (const file of [...markdownFiles(skill), path.join(gallery, "README.md")]) {
    assert.ok(!read(file).includes("—"), `${path.relative(root, file)} has an em dash`);
  }
});

test("a style that fits any platform covers every stack", () => {
  const stacksTable = read(path.join(skill, "reference", "stacks.md"));
  const stacks = [...stacksTable.matchAll(/^\| ([^|]+?) \|/gm)]
    .map((m) => m[1].trim())
    .filter((s) => s !== "Stack" && s !== "---");
  const index = read(path.join(skill, "reference", "styles.md"));
  assert.ok(index.includes("Angular Native follows the React Native row"), "styles.md must say how Angular Native is covered");
  assert.ok(index.includes("NativeScript Angular follows the platform"), "styles.md must say how NativeScript Angular is covered");
  const checked = [];
  for (const name of styles) {
    const text = read(path.join(stylesDir, `${name}.md`));
    const fits = text.split("## Fits")[1].split("## ")[0];
    if (!/any platform/i.test(fits)) continue;
    checked.push(name);
    const section = text.split("## Components")[1].split("## ")[0];
    const rows = [...section.matchAll(/^\| ([^|]+?) \|/gm)].map((m) => m[1].trim()).filter((s) => s !== "Stack");
    for (const stack of stacks) {
      if (stack === "Angular Native" || stack === "NativeScript Angular") continue;
      const covered = rows.some((row) => stack.split(",").every((part) => row.includes(part.trim())));
      assert.ok(covered, `${name} has no Components row for ${stack}`);
    }
    assert.ok(rows.some((row) => row.includes("Android Views")), `${name} has no Components row for Android Views`);
  }
  assert.ok(checked.includes("monochrome") && checked.includes("editorial"), `checked only ${checked.join(", ")}`);
});
