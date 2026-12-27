"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const root = path.join(__dirname, "..");

// claude.ai, Claude Desktop, and Cowork reject a plugin that has a top-level
// bin/ directory, and marketplace.json lists the repo root as the plugin.
test("no plugin in marketplace.json has a top-level bin/ directory", () => {
  const { plugins } = JSON.parse(fs.readFileSync(path.join(root, ".claude-plugin", "marketplace.json"), "utf8"));
  for (const plugin of plugins) {
    if (typeof plugin.source !== "string") continue;
    const bin = path.join(root, plugin.source, "bin");
    assert.ok(!fs.existsSync(bin), `${plugin.name} has ${path.relative(root, bin)}/, which claude.ai rejects`);
  }
});

// Hermes Agent, and any agent that reads the Agent Plugins format, loads the
// plugin from plugin.json at the repo root. It repeats the Claude manifest, so
// the two must agree.
test("plugin.json is an Agent Plugins 1.0.0 manifest that matches the Claude one", () => {
  const read = (...parts) => JSON.parse(fs.readFileSync(path.join(root, ...parts), "utf8"));
  const agent = read("plugin.json");
  const claude = read(".claude-plugin", "plugin.json");
  assert.strictEqual(agent.$schema, "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json");
  for (const field of ["name", "version", "description", "author", "homepage", "repository", "license", "keywords"]) {
    assert.deepStrictEqual(agent[field], claude[field], `plugin.json ${field} differs from .claude-plugin/plugin.json`);
  }
});

test("the GitHub action scans every folder in path, on one line or several", { skip: process.platform === "win32" }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unslop-action-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for(const name of ["src", "app"]) {
    fs.mkdirSync(path.join(dir, name));
    fs.writeFileSync(path.join(dir, name, "a.html"), "<p>Oops</p>\n");
  }

  const script = fs.readFileSync(path.join(root, "action.yml"), "utf8").split("      run: |\n")[1].replace(/^ {8}/gm, "");
  for(const INPUT_PATH of ["src app", "src\napp\n", " src\n  app"]) {
    const out = spawnSync("bash", ["-eo", "pipefail", "-c", script], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, INPUT_PATH, INPUT_FAIL_ON: "minor", INPUT_PLATFORM: "", INPUT_SARIF: "", GITHUB_ACTION_PATH: root, GITHUB_STEP_SUMMARY: path.join(dir, "summary"), GITHUB_OUTPUT: path.join(dir, "output") },
    });
    assert.ifError(out.error);
    assert.match(out.stdout, /2 findings in 2 of 2 files/, JSON.stringify(INPUT_PATH));
    assert.strictEqual(out.status, 2);
  }
});
