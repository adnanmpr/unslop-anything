"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");

const hookPath = path.join(__dirname, "..", "skills", "unslop-anything", "scripts", "hook.js");
const cliPath = path.join(__dirname, "..", "cli", "install.js");
const SLOP = '<p>Oops! Something went wrong</p>\n';

function withDir(fn) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "unslop-hook-")));
  try {
    return fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const runHook = (payload, args = [], opts = {}) =>
  spawnSync(process.execPath, [hookPath, ...args], { input: typeof payload === "string" ? payload : JSON.stringify(payload), encoding: "utf8", ...opts });

const cli = (args, { cwd, home }) =>
  spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home } });

test("the hook reports findings on an edited UI file inside a project that uses unslop-anything", () => {
  withDir((root) => {
    fs.mkdirSync(path.join(root, ".unslop-anything"));
    fs.mkdirSync(path.join(root, "src"));
    const file = path.join(root, "src", "Error.html");
    fs.writeFileSync(file, SLOP);
    const out = runHook({ tool_name: "Edit", tool_input: { file_path: file } });
    assert.strictEqual(out.status, 0);
    const context = JSON.parse(out.stdout).hookSpecificOutput;
    assert.strictEqual(context.hookEventName, "PostToolUse");
    assert.match(context.additionalContext, /Error\.html after the edit: 1 finding\./);
    assert.match(context.additionalContext, /line 1, oops-error \(noticeable\)/);
  });
});

test("the hook reports each finding once per session and only new ones after later edits", () => {
  withDir((root) => {
    fs.mkdirSync(path.join(root, ".unslop-anything"));
    const file = path.join(root, "Error.html");
    fs.writeFileSync(file, SLOP);
    const session = `test-${process.pid}-${Date.now()}`;
    const edit = () => runHook({ session_id: session, tool_input: { file_path: file } });
    const context = (out) => JSON.parse(out.stdout).hookSpecificOutput.additionalContext;

    assert.match(context(edit()), /after the edit: 1 finding\.\n- line 1, oops-error/);
    const again = context(edit());
    assert.match(again, /1 finding, all reported earlier in this session\.$/);
    assert.doesNotMatch(again, /line 1/);

    fs.writeFileSync(file, "<h1>Title</h1>\n" + SLOP + "<p>Whoops! Something went wrong</p>\n");
    const moved = context(edit());
    assert.match(moved, /2 findings, 1 new\./);
    assert.match(moved, /- line 3, oops-error/);
    assert.doesNotMatch(moved, /- line 2/);
    assert.match(moved, /\(1 reported earlier in this session is left out\.\)/);

    fs.writeFileSync(file, "<p>Saved</p>\n");
    assert.strictEqual(edit().stdout, "");
    fs.writeFileSync(file, SLOP);
    assert.match(context(edit()), /after the edit: 1 finding\.\n- line 1, oops-error/);

    const other = runHook({ session_id: `${session}-other`, tool_input: { file_path: file } });
    assert.match(context(other), /after the edit: 1 finding\.\n- line 1/);
    const none = runHook({ tool_input: { file_path: file } });
    assert.match(context(none), /after the edit: 1 finding\.\n- line 1/);
  });
});

test("the hook stays quiet outside such a project unless told --always, and on clean, non-UI or missing files", () => {
  withDir((root) => {
    const file = path.join(root, "Error.html");
    fs.writeFileSync(file, SLOP);
    const outside = runHook({ tool_input: { file_path: file } });
    assert.strictEqual(outside.status, 0);
    assert.strictEqual(outside.stdout, "");
    assert.match(JSON.parse(runHook({ tool_input: { file_path: file } }, ["--always"]).stdout).hookSpecificOutput.additionalContext, /oops-error/);

    fs.writeFileSync(path.join(root, "Clean.html"), "<p>Saved</p>\n");
    fs.writeFileSync(path.join(root, "notes.md"), "Oops! Something went wrong\n");
    for (const name of ["Clean.html", "notes.md", "gone.html"]) {
      const out = runHook({ tool_input: { file_path: path.join(root, name) } }, ["--always"]);
      assert.strictEqual(out.status, 0, name);
      assert.strictEqual(out.stdout, "", name);
    }
    for (const bad of ["not json", "{}", JSON.stringify({ tool_input: { file_path: 3 } })]) {
      const out = runHook(bad, ["--always"]);
      assert.strictEqual(out.status, 0);
      assert.strictEqual(out.stdout, "");
    }

    fs.mkdirSync(path.join(root, "__tests__"));
    const story = path.join(root, "Card.stories.tsx");
    const testInDir = path.join(root, "__tests__", "Card.tsx");
    fs.mkdirSync(path.join(root, "dist"));
    fs.mkdirSync(path.join(root, "src", "__generated__"), { recursive: true });
    const skipped = [
      story,
      testInDir,
      path.join(root, "dist", "Card.js"),
      path.join(root, "src", "__generated__", "Card.tsx"),
      path.join(root, "src", "Card.min.js"),
    ];
    for (const f of skipped) {
      fs.writeFileSync(f, SLOP);
    }

    for (const f of skipped) {
      for (const args of [[], ["--always"]]) {
        const out = runHook({ tool_input: { file_path: f } }, args, { cwd: root });
        assert.strictEqual(out.status, 0, `${f} ${args}`);
        assert.strictEqual(out.stdout, "", `${f} ${args}`);
      }
    }
    fs.mkdirSync(path.join(root, ".unslop-anything"));
    for (const f of skipped) {
      for (const args of [[], ["--always"]]) {
        const out = runHook({ tool_input: { file_path: f } }, args, { cwd: root });
        assert.strictEqual(out.status, 0, `${f} ${args}`);
        assert.strictEqual(out.stdout, "", `${f} ${args}`);
      }
    }
    const card = path.join(root, "src", "Card.tsx");
    fs.writeFileSync(card, SLOP);
    for (const args of [[], ["--always"]]) {
      const out = runHook({ tool_input: { file_path: card } }, args, { cwd: root });
      assert.match(JSON.parse(out.stdout).hookSpecificOutput.additionalContext, /Card\.tsx after the edit: 1 finding\./, `${args}`);
    }
  });
});

test("the hook says the config is broken instead of going quiet, and other failures stay quiet (issue #1357)", () => {
  withDir((root) => {
    fs.mkdirSync(path.join(root, ".unslop-anything"));
    const config = path.join(root, ".unslop-anything", "config.json");
    const file = path.join(root, "Error.html");
    fs.writeFileSync(file, SLOP);
    const context = () => {
      const out = runHook({ tool_input: { file_path: file } });
      assert.strictEqual(out.status, 0);
      assert.notStrictEqual(out.stdout, "", "the hook printed nothing");
      const output = JSON.parse(out.stdout).hookSpecificOutput;
      assert.strictEqual(output.hookEventName, "PostToolUse");
      return output.additionalContext;
    };
    const broken = (json, expected) => {
      fs.writeFileSync(config, json);
      const text = context();
      assert.doesNotMatch(text, /\n/, "one line");
      assert.match(text, expected);
    };

    const parse = /^unslop-anything could not check Error\.html: Could not parse config .+config\.json: .+[^.]\. Fix the file to turn the check back on\.$/;
    broken('{ "ignoreRules": ["status-dot"], }\n', parse);
    // The parse error quotes the file, line breaks included.
    broken('{\n  "ignoreRules": [\n    "status-dot",\n  ]\n}\n', parse);
    broken('{ "ignoreRules": ["no-such-rule"] }\n', /^unslop-anything could not check Error\.html: Config .+config\.json: Unknown rule: no-such-rule\. See --list-rules\. Fix the file to turn the check back on\.$/);

    fs.writeFileSync(config, JSON.stringify({ ignoreRules: [" ".repeat(200000) + "x"] }));
    const hostile = runHook({ tool_input: { file_path: file } }, [], { timeout: 4000 });
    assert.ifError(hostile.error);
    assert.match(JSON.parse(hostile.stdout).hookSpecificOutput.additionalContext, /^unslop-anything could not check Error\.html: Config .+config\.json: Unknown rule: x\. See --list-rules\. Fix the file to turn the check back on\.$/);

    for (const payload of ["not json", { tool_input: { file_path: path.join(root, "gone.html") } }]) {
      const out = runHook(payload);
      assert.strictEqual(out.status, 0);
      assert.strictEqual(out.stdout, "");
    }

    fs.writeFileSync(config, '{ "ignoreRules": ["status-dot"] }\n');
    assert.match(context(), /^unslop-anything checked Error\.html after the edit: 1 finding\./);
  });
});

test("hook adds one entry to the global settings, keeps other hooks, and --remove takes only it out", () => {
  withDir((home) => {
    assert.strictEqual(cli(["--agent", "claude"], { cwd: home, home }).status, 0);
    const settingsPath = path.join(home, ".claude", "settings.json");
    const other = { matcher: "Bash", hooks: [{ type: "command", command: "echo hi" }] };
    const command = `node "${path.join(home, ".claude", "skills", "unslop-anything", "scripts", "hook.js")}"`;
    const shared = { matcher: "Write|Edit|MultiEdit", hooks: [{ type: "command", command: "echo format" }] };
    const before = { model: "x", hooks: { PostToolUse: [other, shared] } };
    const installed = { ...before, hooks: { PostToolUse: [other, { ...shared, hooks: [{ type: "command", command }, ...shared.hooks] }] } };
    const seed = () => fs.writeFileSync(settingsPath, JSON.stringify(installed));

    seed();
    assert.strictEqual(cli(["hook", "--remove"], { cwd: home, home }).status, 0);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(settingsPath, "utf8")), before);

    seed();
    const added = cli(["hook"], { cwd: home, home });
    assert.strictEqual(added.status, 0, added.stderr);
    assert.strictEqual(cli(["hook"], { cwd: home, home }).status, 0);
    const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    assert.strictEqual(settings.model, "x");
    assert.deepStrictEqual(settings.hooks.PostToolUse.slice(0, 2), [other, shared]);
    assert.strictEqual(settings.hooks.PostToolUse.length, 3);
    const ours = settings.hooks.PostToolUse[2];
    assert.strictEqual(ours.matcher, "Write|Edit|MultiEdit");
    assert.deepStrictEqual(ours.hooks.map((h) => h.command), [command]);

    assert.strictEqual(cli(["hook", "--remove"], { cwd: home, home }).status, 0);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(settingsPath, "utf8")), before);
    assert.match(cli(["hook", "--remove"], { cwd: home, home }).stdout, /No unslop-anything hook/);
  });
});

test("hook keeps a private settings.json private", { skip: process.platform === "win32" }, () => {
  withDir((home) => {
    assert.strictEqual(cli(["--agent", "claude"], { cwd: home, home }).status, 0);
    const settingsPath = path.join(home, ".claude", "settings.json");
    fs.writeFileSync(settingsPath, JSON.stringify({ env: { API_KEY: "secret" } }), { mode: 0o600 });
    const mode = () => fs.statSync(settingsPath).mode & 0o777;
    // a strict umask would hide the bug
    const umask = process.umask(0o022);

    assert.strictEqual(cli(["hook"], { cwd: home, home }).status, 0);
    assert.strictEqual(mode(), 0o600);
    assert.strictEqual(cli(["hook", "--remove"], { cwd: home, home }).status, 0);
    assert.strictEqual(mode(), 0o600);
    process.umask(umask);
  });
});

test("hook keeps a symlinked settings.json a link and writes through to the real file", () => {
  withDir((home) => {
    assert.strictEqual(cli(["--agent", "claude"], { cwd: home, home }).status, 0);
    const real = path.join(home, "dots", "settings.json");
    const link = path.join(home, ".claude", "settings.json");
    fs.mkdirSync(path.dirname(real));
    fs.writeFileSync(real, '{"model":"x"}\n');
    try {
      fs.symlinkSync(real, link);
    } catch (err) {
      if (err.code === "EPERM") return;
      throw err;
    }
    const added = cli(["hook"], { cwd: home, home });
    assert.strictEqual(added.status, 0, added.stderr);
    assert.ok(fs.lstatSync(link).isSymbolicLink());
    const settings = JSON.parse(fs.readFileSync(real, "utf8"));
    assert.strictEqual(settings.model, "x");
    assert.strictEqual(settings.hooks.PostToolUse.length, 1);
    const removed = cli(["hook", "--remove"], { cwd: home, home });
    assert.strictEqual(removed.status, 0, removed.stderr);
    assert.ok(fs.lstatSync(link).isSymbolicLink());
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(real, "utf8")), { model: "x" });
    assert.deepStrictEqual(fs.readdirSync(path.dirname(real)), ["settings.json"]);
  });
});

test("hook --project writes the project settings with a portable command that runs on every UI file", () => {
  withDir((root) => {
    const home = path.join(root, "home");
    const project = path.join(root, "app");
    fs.mkdirSync(home);
    fs.mkdirSync(project);
    assert.strictEqual(cli(["--agent", "claude", "--project"], { cwd: project, home }).status, 0);
    const out = cli(["hook", "--project"], { cwd: project, home });
    assert.strictEqual(out.status, 0, out.stderr);
    const settings = JSON.parse(fs.readFileSync(path.join(project, ".claude", "settings.json"), "utf8"));
    assert.strictEqual(settings.hooks.PostToolUse[0].hooks[0].command, 'node "$CLAUDE_PROJECT_DIR/.claude/skills/unslop-anything/scripts/hook.js" --always');
    assert.ok(!fs.existsSync(path.join(home, ".claude", "settings.json")));
    assert.strictEqual(cli(["hook", "--remove", "--project"], { cwd: project, home }).status, 0);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(project, ".claude", "settings.json"), "utf8")), {});
  });
});

test("hook refuses without the installed skill, with unreadable settings, and with an unknown option", () => {
  withDir((home) => {
    const missing = cli(["hook"], { cwd: home, home });
    assert.strictEqual(missing.status, 1);
    assert.match(missing.stderr, /npx unslop-anything --agent claude/);
    assert.ok(!fs.existsSync(path.join(home, ".claude", "settings.json")));

    assert.strictEqual(cli(["--agent", "claude"], { cwd: home, home }).status, 0);
    const settingsPath = path.join(home, ".claude", "settings.json");
    fs.writeFileSync(settingsPath, "{ not json");
    const broken = cli(["hook"], { cwd: home, home });
    assert.strictEqual(broken.status, 1);
    assert.strictEqual(fs.readFileSync(settingsPath, "utf8"), "{ not json");

    const wrongShapes = [
      ['{ "hooks": [] }', /hooks in .*settings\.json is not an object, so the file was left alone\.\n$/],
      ['{ "hooks": null }', /hooks in .*settings\.json is not an object/],
      ['{ "hooks": { "PostToolUse": { "matcher": "Write" } } }', /hooks\.PostToolUse in .*settings\.json is not a list, so the file was left alone\.\n$/],
      ['{ "hooks": { "PostToolUse": null } }', /hooks\.PostToolUse in .*settings\.json is not a list/],
    ];
    for (const [text, message] of wrongShapes) {
      fs.writeFileSync(settingsPath, text);
      const wrong = cli(["hook"], { cwd: home, home });
      assert.strictEqual(wrong.status, 1);
      assert.match(wrong.stderr, message);
      assert.strictEqual(fs.readFileSync(settingsPath, "utf8"), text);
    }

    assert.strictEqual(cli(["hook", "--global"], { cwd: home, home }).status, 1);

    fs.writeFileSync(settingsPath, '\uFEFF{"model":"x"}\n');
    const bom = cli(["hook"], { cwd: home, home });
    assert.strictEqual(bom.status, 0, bom.stderr);
    assert.strictEqual(JSON.parse(fs.readFileSync(settingsPath, "utf8")).model, "x");

    const noHome = cli(["hook"], { cwd: home, home: "" });
    assert.strictEqual(noHome.status, 1);
    assert.match(noHome.stderr, /Could not find your home folder/);
  });
});

test("the hook strips a leading UTF-8 BOM from stdin JSON", () => {
  withDir((root) => {
    fs.mkdirSync(path.join(root, ".unslop-anything"));
    const file = path.join(root, "Error.html");
    fs.writeFileSync(file, SLOP);
    const out = runHook(`\uFEFF${JSON.stringify({ tool_name: "Edit", tool_input: { file_path: file } })}`);
    assert.strictEqual(out.status, 0);
    const context = JSON.parse(out.stdout).hookSpecificOutput;
    assert.match(context.additionalContext, /Error\.html after the edit: 1 finding\./);
  });
});

test("the hook strips a leading UTF-8 BOM from cached session state JSON", () => {
  const crypto = require("crypto");
  withDir((root) => {
    fs.mkdirSync(path.join(root, ".unslop-anything"));
    const file = path.join(root, "Error.html");
    fs.writeFileSync(file, SLOP);
    const session = `bom-state-${process.pid}-${Date.now()}`;
    const statePath = path.join(
      os.tmpdir(),
      "unslop-anything-hook",
      crypto.createHash("sha256").update(session).digest("hex").slice(0, 32) + ".json",
    );
    try {
      const first = runHook({ session_id: session, tool_input: { file_path: file } });
      assert.strictEqual(first.status, 0);
      fs.writeFileSync(statePath, `\uFEFF${fs.readFileSync(statePath, "utf8")}`);
      const second = runHook({ session_id: session, tool_input: { file_path: file } });
      assert.strictEqual(second.status, 0);
      const context = JSON.parse(second.stdout).hookSpecificOutput.additionalContext;
      assert.match(context, /1 finding, all reported earlier in this session\.$/);
    } finally {
      fs.rmSync(statePath, { force: true });
    }
  });
});
