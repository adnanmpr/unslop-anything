"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const root = path.join(__dirname, "..");

function tmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function rmAll(...dirs) {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
}

function packageCopy() {
  const pkg = tmp("unslop-pkg-");
  fs.cpSync(path.join(root, "cli"), path.join(pkg, "cli"), { recursive: true });
  fs.cpSync(path.join(root, "skills"), path.join(pkg, "skills"), { recursive: true });
  return pkg;
}

function install(args, { home, cwd, pkg, env: extra, nodeArgs = [] } = {}) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, ...extra };
  return spawnSync(process.execPath, [...nodeArgs, path.join(pkg || root, "cli", "install.js"), ...args], { env, cwd, encoding: "utf8" });
}

function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      const rel = path.relative(dir, full);
      if (entry.isDirectory()) {
        out[rel + "/"] = "";
        walk(full);
      } else out[rel] = fs.readFileSync(full, "utf8");
    }
  };
  walk(dir);
  return out;
}

const skillDir = path.join(root, "skills", "unslop-anything");
const cannotChmod = process.platform === "win32" || (process.getuid && process.getuid() === 0);

function unreadableSourceFile(pkg) {
  const file = path.join(pkg, "skills", "unslop-anything", "reference", "zz-unreadable.md");
  fs.writeFileSync(file, "x");
  fs.chmodSync(file, 0);
}

test("a failed update leaves the installed skill exactly as it was", { skip: cannotChmod && "needs a non-root user to make a file unreadable" }, () => {
  const pkg = packageCopy();
  const home = tmp("unslop-home-");
  const dest = path.join(home, ".claude", "skills", "unslop-anything");
  try {
    assert.strictEqual(install(["--agent", "claude"], { home, pkg }).status, 0);
    const before = snapshot(dest);
    unreadableSourceFile(pkg);
    const run = install(["--agent", "claude"], { home, pkg });
    assert.strictEqual(run.status, 1);
    assert.match(run.stderr, /not installed/);
    assert.ok(!/\n\s+at /.test(run.stderr), "no stack trace");
    assert.deepStrictEqual(snapshot(dest), before);
    assert.deepStrictEqual(fs.readdirSync(path.join(home, ".claude", "skills")), ["unslop-anything"]);
  } finally {
    rmAll(pkg, home);
  }
});

test("a failed first install leaves nothing behind", { skip: cannotChmod && "needs a non-root user to make a file unreadable" }, () => {
  const pkg = packageCopy();
  const home = tmp("unslop-home-");
  try {
    unreadableSourceFile(pkg);
    const run = install(["--agent", "claude"], { home, pkg });
    assert.strictEqual(run.status, 1);
    assert.deepStrictEqual(fs.readdirSync(path.join(home, ".claude", "skills")), []);
  } finally {
    rmAll(pkg, home);
  }
});

test("a reinstall leaves only the skill in the skills folder, with the source folder mode", () => {
  const home = tmp("unslop-home-");
  try {
    for (let i = 0; i < 2; i++) assert.strictEqual(install(["--agent", "claude"], { home }).status, 0);
    const base = path.join(home, ".claude", "skills");
    assert.deepStrictEqual(fs.readdirSync(base), ["unslop-anything"]);
    assert.strictEqual(fs.statSync(path.join(base, "unslop-anything")).mode & 0o777, fs.statSync(skillDir).mode & 0o777);
    assert.deepStrictEqual(snapshot(path.join(base, "unslop-anything")), snapshot(skillDir));
  } finally {
    rmAll(home);
  }
});

test("a reinstall removes entries an older version had and the new one does not", () => {
  const home = tmp("unslop-home-");
  const dest = path.join(home, ".claude", "skills", "unslop-anything");
  try {
    assert.strictEqual(install(["--agent", "claude"], { home }).status, 0);
    fs.mkdirSync(path.join(dest, "templates"));
    fs.writeFileSync(path.join(dest, "templates", "old.md"), "old");
    fs.writeFileSync(path.join(dest, "OLD.md"), "old");
    fs.writeFileSync(path.join(dest, "reference", "stale.md"), "old");
    assert.strictEqual(install(["--agent", "claude"], { home }).status, 0);
    assert.deepStrictEqual(snapshot(dest), snapshot(skillDir));
  } finally {
    rmAll(home);
  }
});

test("a file where the skill folder belongs is left alone and reported", () => {
  const home = tmp("unslop-home-");
  const base = path.join(home, ".claude", "skills");
  try {
    fs.mkdirSync(base, { recursive: true });
    fs.writeFileSync(path.join(base, "unslop-anything"), "mine");
    const run = install(["--agent", "claude"], { home });
    assert.strictEqual(run.status, 1);
    assert.match(run.stderr, /is a file/);
    assert.strictEqual(fs.readFileSync(path.join(base, "unslop-anything"), "utf8"), "mine");
    assert.deepStrictEqual(fs.readdirSync(base), ["unslop-anything"]);
  } finally {
    rmAll(home);
  }
});

test("--agent with a repeated or missing flag value is rejected before anything is copied", () => {
  const home = tmp("unslop-home-");
  const cwd = tmp("unslop-cwd-");
  try {
    const cases = [
      ["--agent", "codex", "--agent"],
      ["--agent", "codex", "--agent", "bogus"],
      ["--agent", "codex", "--agent", "claude"],
      ["--dir", "x", "--dir", "y"],
      ["--dir", "x", "--agent", "bogus"],
      ["--dir", "x", "--agent", "codex"],
      ["--dir", "x", "--project"],
      ["--project", "--dir", "x"],
    ];
    for (const args of cases) {
      const run = install(args, { home, cwd });
      assert.strictEqual(run.status, 1, args.join(" "));
      assert.match(run.stderr, /Usage:/, args.join(" "));
      if (args.at(-1) === "--agent") {
        assert.match(run.stderr, /^Missing value for --agent\. Choose from /, args.join(" "));
      }
      assert.deepStrictEqual(fs.readdirSync(home), [], args.join(" "));
      assert.deepStrictEqual(fs.readdirSync(cwd), [], args.join(" "));
    }
  } finally {
    rmAll(home, cwd);
  }
});

test("--agent=value and --dir=value install the same as the space form", () => {
  const home = tmp("unslop-home-");
  const cwd = tmp("unslop-cwd-");
  try {
    const agent = install(["--agent=claude"], { home, cwd });
    assert.strictEqual(agent.status, 0, agent.stderr);
    assert.ok(fs.existsSync(path.join(home, ".claude", "skills", "unslop-anything", "SKILL.md")));

    const dir = install(["--dir=skills"], { home, cwd });
    assert.strictEqual(dir.status, 0, dir.stderr);
    assert.ok(fs.existsSync(path.join(cwd, "skills", "unslop-anything", "SKILL.md")));

    const empty = install(["--agent="], { home, cwd });
    assert.strictEqual(empty.status, 1);
    assert.match(empty.stderr, /^Missing value for --agent\. Choose from /);
    const emptyDir = install(["--dir="], { home, cwd });
    assert.strictEqual(emptyDir.status, 1);
    assert.match(emptyDir.stderr, /^Missing value for --dir\. Pass the skills folder to install into\./);

    const twice = install(["--agent=codex", "--agent", "claude"], { home, cwd });
    assert.strictEqual(twice.status, 1);
    assert.match(twice.stderr, /--agent was given more than once/);
  } finally {
    rmAll(home, cwd);
  }
});

test("--agent followed by another flag prints usage, not Unknown command", () => {
  const home = tmp("unslop-home-");
  try {
    for (const [args, pattern] of [
      [["--agent", "--dir", "x"], /^Missing value for --agent\. Choose from /],
      [["--dir", "--project"], /^Missing value for --dir\. Pass the skills folder to install into\./],
    ]) {
      const run = install(args, { home });
      assert.strictEqual(run.status, 1);
      assert.match(run.stderr, pattern);
      assert.match(run.stderr, /Usage:/);
      assert.ok(!/Unknown command/.test(run.stderr), run.stderr);
    }
  } finally {
    rmAll(home);
  }
});

test("--agent rejects names that only exist on the object prototype", () => {
  const home = tmp("unslop-home-");
  try {
    for (const name of ["constructor", "__proto__", "hasOwnProperty", "codex,constructor"]) {
      const run = install(["--agent", name], { home });
      assert.strictEqual(run.status, 1, name);
      assert.match(run.stderr, /Unknown agent/, name);
      assert.deepStrictEqual(fs.readdirSync(home), [], name);
    }
  } finally {
    rmAll(home);
  }
});

test("Installer: --agent \"claude,\" drops empty entries, --agent claude,claude deduplicates, and --agent \",\" fails", () => {
  const home = tmp("unslop-home-");
  try {
    const trailing = install(["--agent", "claude,"], { home });
    assert.strictEqual(trailing.status, 0, trailing.stderr);
    assert.match(trailing.stdout, /Claude Code/);

    const extra = install(["--agent", "claude, ,codex"], { home });
    assert.strictEqual(extra.status, 0, extra.stderr);
    assert.match(extra.stdout, /Claude Code/);
    assert.match(extra.stdout, /Codex/);

    const dup = install(["--agent", "claude,claude"], { home });
    assert.strictEqual(dup.status, 0, dup.stderr);
    assert.strictEqual(dup.stdout.match(/^Claude Code$/gm)?.length, 1, dup.stdout);
    assert.strictEqual(dup.stdout.match(/in Claude Code:/g)?.length, 1, dup.stdout);

    const shared = install(["--agent", "codex,cursor"], { home });
    assert.strictEqual(shared.status, 0, shared.stderr);
    assert.match(shared.stdout, /Codex, Cursor/);

    const empty = install(["--agent", ","], { home });
    assert.strictEqual(empty.status, 1);
    assert.match(empty.stderr, /No agent named/);
  } finally {
    rmAll(home);
  }
});

test("a skill folder that is a link to someone's clone is not written through", () => {
  const home = tmp("unslop-home-");
  const clone = tmp("unslop-clone-");
  try {
    fs.cpSync(skillDir, clone, { recursive: true });
    fs.writeFileSync(path.join(clone, "reference", "my-notes.md"), "mine");
    const base = path.join(home, ".claude", "skills");
    fs.mkdirSync(base, { recursive: true });
    fs.symlinkSync(clone, path.join(base, "unslop-anything"), "junction");
    const before = snapshot(clone);
    for (const args of [["--agent", "claude"], ["--dir", base]]) {
      const run = install(args, { home });
      assert.strictEqual(run.status, 1, args.join(" "));
      assert.match(run.stderr, /is a link/);
      assert.deepStrictEqual(snapshot(clone), before);
      assert.ok(fs.lstatSync(path.join(base, "unslop-anything")).isSymbolicLink());
    }
  } finally {
    rmAll(home, clone);
  }
});

test("--dir inside the skill folder, or around it, is refused and the package is untouched", () => {
  const outer = tmp("unslop-outer-");
  const pkg = path.join(outer, "unslop-anything");
  try {
    fs.mkdirSync(pkg);
    fs.cpSync(path.join(root, "cli"), path.join(pkg, "cli"), { recursive: true });
    fs.cpSync(path.join(root, "skills"), path.join(pkg, "skills"), { recursive: true });
    const before = snapshot(pkg);
    const home = tmp("unslop-home-");
    try {
      const dirs = [
        path.join("skills", "unslop-anything"),
        path.join("skills", "unslop-anything", "reference"),
        path.join("skills", "unslop-anything", "reference", "new-folder"),
        outer,
      ];
      for (const dir of dirs) {
        const run = install(["--dir", dir], { home, cwd: pkg, pkg });
        assert.strictEqual(run.status, 1, dir);
        assert.match(run.stderr, /nothing to install/, dir);
        assert.deepStrictEqual(snapshot(pkg), before, dir);
      }
    } finally {
      rmAll(home);
    }
  } finally {
    rmAll(outer);
  }
});

test("--dir pointing at an installed skill folder refuses instead of nesting a second copy (issue #1309)", () => {
  const home = tmp("unslop-home-");
  try {
    const first = install(["--agent", "claude"], { home, cwd: home });
    assert.strictEqual(first.status, 0, first.stderr);
    const skillsDir = path.join(home, ".claude", "skills");
    const installedDir = path.join(skillsDir, "unslop-anything");
    const second = install(["--dir", installedDir], { home, cwd: home });
    assert.strictEqual(second.status, 1);
    assert.ok(second.stderr.includes(`${installedDir} is the skill folder itself. Pass the folder that holds it: ${skillsDir}`), second.stderr);
    assert.ok(!fs.existsSync(path.join(installedDir, "unslop-anything")));
  } finally {
    rmAll(home);
  }
});

test("--dir behind a link into, onto or above the skill folder is refused and the package is untouched", () => {
  const outer = tmp("unslop-outer-");
  const aliases = tmp("unslop-alias-");
  const pkg = path.join(outer, "unslop-anything");
  try {
    fs.mkdirSync(pkg);
    fs.cpSync(path.join(root, "cli"), path.join(pkg, "cli"), { recursive: true });
    fs.cpSync(path.join(root, "skills"), path.join(pkg, "skills"), { recursive: true });
    const skillCopy = path.join(pkg, "skills", "unslop-anything");
    const targets = {
      inside: path.join(skillCopy, "reference"),
      onto: skillCopy,
      above: outer,
    };
    const before = snapshot(pkg);
    const home = tmp("unslop-home-");
    try {
      for (const [name, target] of Object.entries(targets)) {
        const link = path.join(aliases, name);
        fs.symlinkSync(target, link, "junction");
        for (const dir of name === "above" ? [link] : [link, path.join(link, "new-folder")]) {
          const run = install(["--dir", dir], { home, pkg });
          assert.strictEqual(run.status, 1, dir);
          assert.match(run.stderr, /nothing to install/, dir);
          assert.deepStrictEqual(snapshot(pkg), before, dir);
        }
      }
    } finally {
      rmAll(home);
    }
  } finally {
    rmAll(outer, aliases);
  }
});

test("a symlinked home folder and a symlinked skills base still install", () => {
  const real = tmp("unslop-real-");
  const aliases = tmp("unslop-alias-");
  try {
    const home = path.join(aliases, "home");
    fs.symlinkSync(real, home, "junction");
    const elsewhere = path.join(real, "elsewhere");
    fs.mkdirSync(elsewhere);
    fs.symlinkSync(elsewhere, path.join(real, ".claude"), "junction");
    assert.strictEqual(install(["--agent", "claude"], { home }).status, 0);
    assert.ok(fs.existsSync(path.join(elsewhere, "skills", "unslop-anything", "SKILL.md")));
    const run = install(["--dir", path.join(home, "other", "skills")], { home });
    assert.strictEqual(run.status, 0, run.stderr);
    assert.ok(fs.existsSync(path.join(real, "other", "skills", "unslop-anything", "SKILL.md")));
  } finally {
    rmAll(real, aliases);
  }
});

test("a failure while moving the new copy into place restores the installed skill and exits 1", () => {
  const pkg = packageCopy();
  const home = tmp("unslop-home-");
  const hook = tmp("unslop hook-");
  try {
    const dest = path.join(home, ".claude", "skills", "unslop-anything");
    assert.strictEqual(install(["--agent", "claude"], { home, pkg }).status, 0);
    fs.writeFileSync(path.join(dest, "my-notes.md"), "mine");
    const before = snapshot(dest);
    const preload = path.join(hook, "fail-rename.js");
    fs.writeFileSync(preload, `
const fs = require("fs");
const rename = fs.renameSync;
fs.renameSync = (from, to) => {
  if (/\\.unslop-anything-/.test(from) && !/\\.old\\d+$/.test(from)) {
    throw Object.assign(new Error("EIO: i/o error, rename '" + from + "' -> '" + to + "'"), { code: "EIO" });
  }
  return rename(from, to);
};
`);
    const run = install(["--agent", "claude"], { home, pkg, nodeArgs: ["--require", preload] });
    assert.strictEqual(run.status, 1);
    assert.match(run.stderr, /EIO/);
    assert.deepStrictEqual(snapshot(dest), before);
    assert.deepStrictEqual(fs.readdirSync(path.join(home, ".claude", "skills")), ["unslop-anything"]);
  } finally {
    rmAll(pkg, home, hook);
  }
});

test("a SKILL.md that only mentions unslopovich in its body does not get its folder deleted", () => {
  const home = tmp("unslop-home-");
  const base = path.join(home, ".claude", "skills");
  try {
    fs.mkdirSync(path.join(base, "unslopovich"), { recursive: true });
    fs.writeFileSync(path.join(base, "unslopovich", "SKILL.md"), "---\nname: mine\n---\nnotes\nname: unslopovich\n");
    fs.writeFileSync(path.join(base, "unslopovich", "notes.md"), "precious");
    assert.strictEqual(install(["--agent", "claude"], { home }).status, 0);
    assert.strictEqual(fs.readFileSync(path.join(base, "unslopovich", "notes.md"), "utf8"), "precious");
    assert.ok(fs.existsSync(path.join(base, "unslop-anything", "SKILL.md")));
  } finally {
    rmAll(home);
  }
});

test("the folder from before the rename is removed with CRLF line endings too", () => {
  const home = tmp("unslop-home-");
  const base = path.join(home, ".claude", "skills");
  try {
    fs.mkdirSync(path.join(base, "unslopovich"), { recursive: true });
    fs.writeFileSync(path.join(base, "unslopovich", "SKILL.md"), "---\r\nname: unslopovich\r\n---\r\nbody\r\n");
    assert.strictEqual(install(["--agent", "claude"], { home }).status, 0);
    assert.ok(!fs.existsSync(path.join(base, "unslopovich")));
  } finally {
    rmAll(home);
  }
});

test("the folder from before the rename survives an install that fails", () => {
  const home = tmp("unslop-home-");
  const base = path.join(home, ".claude", "skills");
  try {
    fs.mkdirSync(path.join(base, "unslopovich"), { recursive: true });
    fs.writeFileSync(path.join(base, "unslopovich", "SKILL.md"), "---\nname: unslopovich\n---\n");
    fs.writeFileSync(path.join(base, "unslop-anything"), "in the way");
    const run = install(["--agent", "claude"], { home });
    assert.strictEqual(run.status, 1);
    assert.ok(fs.existsSync(path.join(base, "unslopovich", "SKILL.md")));
  } finally {
    rmAll(home);
  }
});

test("one agent failing does not stop the others or hide the summary", () => {
  for (const order of ["codex,claude", "claude,codex"]) {
    const home = tmp("unslop-home-");
    try {
      fs.mkdirSync(path.join(home, ".claude"));
      fs.writeFileSync(path.join(home, ".claude", "skills"), "a file, not a folder");
      const run = install(["--agent", order], { home });
      assert.strictEqual(run.status, 1, order);
      assert.ok(fs.existsSync(path.join(home, ".agents", "skills", "unslop-anything", "SKILL.md")), order);
      assert.match(run.stdout, /Codex\n\s+installed to /, order);
      assert.match(run.stderr, /Claude Code\n\s+not installed/, order);
      assert.ok(!/\n\s+at /.test(run.stderr), "no stack trace");
    } finally {
      rmAll(home);
    }
  }
});

test("--dir that cannot be written reports one line and exits 1", () => {
  const home = tmp("unslop-home-");
  try {
    const file = path.join(home, "file");
    fs.writeFileSync(file, "x");
    const run = install(["--dir", file], { home });
    assert.strictEqual(run.status, 1);
    assert.ok(!/\n\s+at /.test(run.stderr), "no stack trace");
    assert.ok(!/Dr\. Unslopovich/.test(run.stdout));
  } finally {
    rmAll(home);
  }
});

test("a dest that links to the installer's own skill exits 1 and does not say it installed", () => {
  const pkg = packageCopy();
  const home = tmp("unslop-home-");
  try {
    const base = path.join(home, ".claude", "skills");
    fs.mkdirSync(base, { recursive: true });
    fs.symlinkSync(path.join(pkg, "skills", "unslop-anything"), path.join(base, "unslop-anything"), "junction");
    const run = install(["--agent", "claude"], { home, pkg });
    assert.strictEqual(run.status, 1);
    assert.match(run.stderr, /nothing to install/);
    assert.ok(!/Dr\. Unslopovich/.test(run.stdout));
  } finally {
    rmAll(pkg, home);
  }
});

test("a machine whose only agent has no global skills folder exits 1 and points at --project", () => {
  const home = tmp("unslop-home-");
  const cwd = tmp("unslop-cwd-");
  try {
    fs.mkdirSync(path.join(home, ".gemini"));
    const run = install([], { home, cwd });
    assert.strictEqual(run.status, 1);
    assert.match(run.stderr, /Gemini CLI: no global skills folder\. Run again with --project/);
    assert.deepStrictEqual(fs.readdirSync(home), [".gemini"]);
    assert.deepStrictEqual(fs.readdirSync(cwd), []);
    const mixed = install(["--agent", "codex,gemini"], { home, cwd });
    assert.strictEqual(mixed.status, 0);
    assert.match(mixed.stdout, /Gemini CLI: no global skills folder/);
  } finally {
    rmAll(home, cwd);
  }
});

test("an empty home folder is an error, not the current folder", () => {
  const cwd = tmp("unslop-cwd-");
  try {
    for (const args of [[], ["--agent", "claude"], ["--dir", "~/s"]]) {
      const run = install(args, { home: "", cwd });
      assert.strictEqual(run.status, 1, args.join(" "));
      assert.match(run.stderr, /home folder/, args.join(" "));
      assert.deepStrictEqual(fs.readdirSync(cwd), [], args.join(" "));
    }
    const project = install(["--project", "--agent", "claude"], { home: "", cwd });
    assert.strictEqual(project.status, 0);
    assert.ok(fs.existsSync(path.join(cwd, ".claude", "skills", "unslop-anything", "SKILL.md")));
    const projectDefault = install(["--project"], { home: "", cwd });
    assert.strictEqual(projectDefault.status, 0);
    assert.ok(fs.existsSync(path.join(cwd, ".claude", "skills", "unslop-anything", "SKILL.md")));
    const dir = install(["--dir", path.join(cwd, "d")], { home: "", cwd });
    assert.strictEqual(dir.status, 0);
  } finally {
    rmAll(cwd);
  }
});

test("--dir ~/x keeps dollar signs in the home path as they are", () => {
  const parent = tmp("unslop-parent-");
  const home = path.join(parent, "h$$x");
  try {
    fs.mkdirSync(home);
    const run = install(["--dir", "~/s"], { home });
    assert.strictEqual(run.status, 0);
    assert.ok(fs.existsSync(path.join(home, "s", "unslop-anything", "SKILL.md")));
    assert.deepStrictEqual(fs.readdirSync(parent), ["h$$x"]);
  } finally {
    rmAll(parent);
  }
});

test("SKILL.md frontmatter checks strip a leading UTF-8 BOM", () => {
  const dir = tmp("unslop-bom-");
  try {
    const oldDir = path.join(dir, "unslopovich");
    fs.mkdirSync(oldDir);
    fs.writeFileSync(path.join(oldDir, "SKILL.md"), "\uFEFF---\nname: unslopovich\n---\n");
    const installed = install(["--dir", dir]);
    assert.strictEqual(installed.status, 0, installed.stderr);
    assert.ok(!fs.existsSync(oldDir));

    const skillDir = path.join(dir, "unslop-anything");
    const md = fs.readFileSync(path.join(skillDir, "SKILL.md"), "utf8");
    fs.writeFileSync(path.join(skillDir, "SKILL.md"), `\uFEFF${md}`);
    const nested = install(["--dir", skillDir]);
    assert.strictEqual(nested.status, 1);
    assert.match(nested.stderr, /is the skill folder itself/);
  } finally {
    rmAll(dir);
  }
});
