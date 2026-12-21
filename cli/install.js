#!/usr/bin/env node
const fs = require("fs");
const os = require("os");
const path = require("path");

// `--agent=claude` is the same as `--agent claude`, as it is for `detect`.
const args = process.argv.slice(2).flatMap((arg) => {
  const m = /^(--agent|--dir)=([\s\S]*)$/.exec(arg);
  return m ? [m[1], m[2]] : [arg];
});
const root = path.join(__dirname, "..");
const skill = path.join(root, "skills", "unslop-anything");

if (args[0] === "detect") {
  process.exitCode = require(path.join(skill, "scripts", "detect.js")).main(args.slice(1));
  return;
}

if (args[0] === "record") {
  process.exitCode = require(path.join(skill, "scripts", "record.js")).main(args.slice(1));
  return;
}

if (args[0] === "hook") {
  process.exitCode = require("./hook.js")(args.slice(1));
  return;
}

if (args.includes("--version") || args.includes("-v")) {
  console.log(require(path.join(root, "package.json")).version);
  return;
}

function homeFolder() {
  // Windows throws instead of returning "" when HOME (USERPROFILE) is empty: uv_os_homedir
  // returns ENOENT (issue #1897). The message below is the one the user should see on every OS.
  let home;
  try {
    home = os.homedir();
  } catch {
    home = "";
  }
  if (!home || !path.isAbsolute(home)) {
    console.error("Could not find your home folder. Set HOME (USERPROFILE on Windows) to an absolute path.");
    process.exit(1);
  }
  return home;
}

// Where each agent looks for skills. `global` is a folder in your home
// directory, `project` is relative to the project you run the installer in.
// Cursor and OpenCode also read ~/.claude/skills and ~/.agents/skills, so a
// global install for them goes to the shared folder.
const AGENTS = {
  claude: { name: "Claude Code", global: ".claude/skills", project: ".claude/skills", seen: [".claude"], call: "/unslop-anything" },
  codex: { name: "Codex", global: ".agents/skills", project: ".agents/skills", seen: [".codex"], call: "$unslop-anything" },
  cursor: { name: "Cursor", global: ".agents/skills", project: ".cursor/skills", seen: [".cursor"], call: "/unslop-anything" },
  opencode: { name: "OpenCode", global: ".agents/skills", project: ".opencode/skills", seen: [".config/opencode", ".opencode"], call: "/unslop-anything" },
  gemini: { name: "Gemini CLI", global: null, project: ".gemini/skills", seen: [".gemini"], call: "/unslop-anything" },
  copilot: { name: "GitHub Copilot", global: null, project: ".github/skills", seen: [], call: "/unslop-anything" },
};

const usage = `Usage:
  npx unslop-anything                      install for every agent found on this machine
  npx unslop-anything --agent codex,cursor install for these agents (${Object.keys(AGENTS).join(", ")})
  npx unslop-anything --project            install into this project instead of your home folder
  npx unslop-anything --dir <folder>       install into any skills folder
  npx unslop-anything detect [paths...]    scan mobile and web source for slop
  npx unslop-anything record [--check]     record links, fields and handlers before a treatment, then check none went missing
  npx unslop-anything hook [--project]     run the detector after each edit Claude Code makes, in projects with a .unslop-anything folder (--remove takes it out)
  npx unslop-anything --version            print the package version`;

function option(name) {
  const i = args.indexOf(name);
  if (i === -1) return null;
  return args[i + 1];
}

if (args.includes("--help") || args.includes("-h")) {
  console.log(usage);
  return;
}

const withValue = ["--agent", "--dir"];
const known = [...withValue, "--project", "--help", "-h"];
const seen = new Set();
for (let i = 0; i < args.length; i++) {
  if (withValue.includes(args[i])) {
    if (!args[i + 1] || args[i + 1].startsWith("-")) {
      const reason = args[i] === "--agent"
        ? `Missing value for --agent. Choose from ${Object.keys(AGENTS).join(", ")}.`
        : "Missing value for --dir. Pass the skills folder to install into.";
      console.error(`${reason}\n\n${usage}`);
      process.exit(1);
    }
    if (seen.has(args[i])) {
      console.error(`${args[i]} was given more than once\n\n${usage}`);
      process.exit(1);
    }
    seen.add(args[i]);
    i++;
  } else if (args[i].startsWith("-") && !known.includes(args[i])) {
    console.error(`Unknown option ${args[i]}\n\n${usage}`);
    process.exit(1);
  } else if (!args[i].startsWith("-")) {
    console.error(`Unknown command ${args[i]}\n\n${usage}`);
    process.exit(1);
  }
}

if (args.includes("--dir") && (args.includes("--agent") || args.includes("--project"))) {
  console.error(`--dir cannot be combined with --agent or --project\n\n${usage}`);
  process.exit(1);
}

function removeOldSkill(base) {
  const old = path.join(base, "unslopovich");
  try {
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(
      fs.readFileSync(path.join(old, "SKILL.md"), "utf8").replace(/^\uFEFF/, ""),
    );
    if (front && /^name:\s*unslopovich\s*$/m.test(front[1])) {
      fs.rmSync(old, { recursive: true, force: true });
    }
  } catch {}
}

function sameFile(a, b) {
  try {
    const x = fs.statSync(a);
    const y = fs.statSync(b);
    return x.dev === y.dev && x.ino === y.ino;
  } catch {
    return false;
  }
}

function resolveExisting(p) {
  const rest = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync(p), ...rest.slice().reverse());
    } catch {
      const parent = path.dirname(p);
      if (parent === p) return path.join(p, ...rest.slice().reverse());
      rest.push(path.basename(p));
      p = parent;
    }
  }
}

function overlapsSkill(lexicalDest) {
  const dest = resolveExisting(lexicalDest);
  for (let p = dest; ; p = path.dirname(p)) {
    if (sameFile(p, skill)) return true;
    if (path.dirname(p) === p) break;
  }
  for (let p = skill; ; p = path.dirname(p)) {
    if (sameFile(p, dest)) return true;
    if (path.dirname(p) === p) break;
  }
  return false;
}

function swap(stage, dest) {
  const olds = [];
  try {
    for (let attempt = 0; ; attempt++) {
      const old = `${stage}.old${attempt}`;
      try {
        fs.renameSync(dest, old);
        olds.push(old);
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
      try {
        fs.renameSync(stage, dest);
        break;
      } catch (e) {
        if (attempt >= 4 || !["ENOTEMPTY", "EEXIST", "ENOTDIR", "EPERM"].includes(e.code)) throw e;
      }
    }
  } catch (e) {
    for (const old of olds) {
      try {
        fs.renameSync(old, dest);
        break;
      } catch {}
    }
    throw e;
  }
  for (const old of olds) {
    try {
      fs.rmSync(old, { recursive: true, force: true });
    } catch {}
  }
}

function copySkill(base) {
  const dest = path.join(base, "unslop-anything");
  // Installing into the skill's own folder would delete each file before copying it onto itself.
  if (overlapsSkill(dest)) {
    throw new Error(`${dest} is where the skill is installed from, so there is nothing to install.`);
  }
  let head = null;
  try {
    head = fs
      .readFileSync(path.join(base, "SKILL.md"), "utf8")
      .replace(/^\uFEFF/, "")
      .match(/^---\r?\n([\s\S]*?)\r?\n---/);
  } catch {}
  if (head && /^name:\s*unslop-anything\s*$/m.test(head[1])) {
    throw new Error(`${base} is the skill folder itself. Pass the folder that holds it: ${path.dirname(base)}`);
  }
  let found = null;
  try {
    found = fs.lstatSync(dest);
  } catch {}
  if (found && found.isSymbolicLink()) {
    throw new Error(`${dest} is a link, so it was left alone. Remove the link to install a copy there.`);
  }
  if (found && !found.isDirectory()) {
    throw new Error(`${dest} is a file, so it was left alone. Move it to install the skill there.`);
  }
  fs.mkdirSync(base, { recursive: true });
  const stage = path.join(base, `.unslop-anything-${process.pid}-${Math.random().toString(36).slice(2)}`);
  try {
    fs.cpSync(skill, stage, { recursive: true });
    swap(stage, dest);
  } catch (e) {
    fs.rmSync(stage, { recursive: true, force: true });
    throw e;
  }
  removeOldSkill(base);
  return dest;
}

const dir = option("--dir");
if (dir) {
  let dest;
  try {
    dest = copySkill(path.resolve(dir.replace(/^~(?=$|\/)/, homeFolder)));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  console.log(`Dr. Unslopovich will see you now.\nInstalled to ${dest}\nNext, ask your agent: review my app with unslop-anything`);
  return;
}

const project = args.includes("--project");
const requested = option("--agent");
let agents;
if (requested !== null) {
  agents = [...new Set(requested.split(",").map((a) => a.trim().toLowerCase()).filter(Boolean))];
  if (!agents.length) {
    console.error(`No agent named. Choose from ${Object.keys(AGENTS).join(", ")}.`);
    process.exit(1);
  }
  const unknown = agents.filter((a) => !Object.hasOwn(AGENTS, a));
  if (unknown.length) {
    console.error(`Unknown agent: ${unknown.join(", ")}. Choose from ${Object.keys(AGENTS).join(", ")}.`);
    process.exit(1);
  }
} else {
  let home = "";
  if (project) {
    try {
      home = os.homedir();
    } catch {}
    if (!path.isAbsolute(home)) home = "";
  } else {
    home = homeFolder();
  }
  agents = home
    ? Object.keys(AGENTS).filter((a) => AGENTS[a].seen.some((d) => fs.existsSync(path.join(home, d))))
    : [];
  if (!agents.length) agents = ["claude"];
}

const installed = new Map();
const skipped = [];
for (const id of agents) {
  const agent = AGENTS[id];
  const folder = project ? agent.project : agent.global;
  if (!folder) {
    skipped.push(agent.name);
    continue;
  }
  const base = project ? path.resolve(folder) : path.join(homeFolder(), folder);
  if (!installed.has(base)) {
    const entry = { dest: null, error: null, agents: [] };
    try {
      entry.dest = copySkill(base);
    } catch (e) {
      entry.error = e.message;
    }
    installed.set(base, entry);
  }
  installed.get(base).agents.push(agent);
}

const done = [...installed.values()].filter((entry) => entry.dest);
if (done.length) console.log("Dr. Unslopovich will see you now.");
for (const { dest, error, agents: list } of installed.values()) {
  const names = list.map((a) => a.name).join(", ");
  if (error) {
    console.error(`\n${names}\n  not installed: ${error}`);
    continue;
  }
  console.log(`\n${names}\n  installed to ${dest}`);
  for (const a of list) console.log(`  in ${a.name}: ${a.call} review my app`);
}
if (skipped.length) {
  const note = `\n${skipped.join(", ")}: no global skills folder. Run again with --project inside your project.`;
  if (done.length) console.log(note);
  else console.error(note);
}
if (!done.length || done.length < installed.size) process.exitCode = 1;
