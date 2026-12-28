"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const MATCHER = "Write|Edit|MultiEdit";

const usage = `Usage:
  npx unslop-anything hook             run the detector after each edit Claude Code makes, in projects with a .unslop-anything folder
  npx unslop-anything hook --project   the same for this project only, on every UI file
  npx unslop-anything hook --remove    take the hook out again (add --project for this project)`;

const ours = (hook) =>
  hook && typeof hook.command === "string" && /unslop-anything/.test(hook.command) && /hook\.js/.test(hook.command);

module.exports = function hook(args) {
  if (args.includes("--help") || args.includes("-h")) {
    console.log(usage);
    return 0;
  }
  const unknown = args.find((a) => !["--project", "--remove"].includes(a));
  if (unknown) {
    console.error(`${unknown.startsWith("-") ? "Unknown option" : "Unknown command"} ${unknown}\n\n${usage}`);
    return 1;
  }
  const project = args.includes("--project");
  const remove = args.includes("--remove");
  let home = "";
  if (!project) {
    try {
      home = os.homedir();
    } catch {
      home = "";
    }
  }
  if (!project && (!home || !path.isAbsolute(home))) {
    console.error("Could not find your home folder. Set HOME (USERPROFILE on Windows) to an absolute path.");
    return 1;
  }
  const base = project ? process.cwd() : home;
  const settingsPath = path.join(base, ".claude", "settings.json");
  const script = path.join(base, ".claude", "skills", "unslop-anything", "scripts", "hook.js");

  let settings = {};
  if (fs.existsSync(settingsPath)) {
    try {
      settings = JSON.parse(fs.readFileSync(settingsPath, "utf8").replace(/^\uFEFF/, ""));
    } catch {
      console.error(`${settingsPath} is not valid JSON, so it was left alone. Fix it, then run this again.`);
      return 1;
    }
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      console.error(`${settingsPath} does not hold a settings object, so it was left alone.`);
      return 1;
    }
  }

  // A hooks array or a PostToolUse object would lose entries when rewritten (#1304).
  if (settings.hooks !== undefined && (!settings.hooks || typeof settings.hooks !== "object" || Array.isArray(settings.hooks))) {
    console.error(`hooks in ${settingsPath} is not an object, so the file was left alone.`);
    return 1;
  }
  const hooks = settings.hooks || {};
  if (hooks.PostToolUse !== undefined && !Array.isArray(hooks.PostToolUse)) {
    console.error(`hooks.PostToolUse in ${settingsPath} is not a list, so the file was left alone.`);
    return 1;
  }
  const list = hooks.PostToolUse || [];
  let removed = false;
  const others = list.flatMap((entry) => {
    if (!Array.isArray(entry && entry.hooks)) return [entry];
    const remaining = entry.hooks.filter((hook) => !ours(hook));
    if (remaining.length === entry.hooks.length) return [entry];
    removed = true;
    return remaining.length ? [{ ...entry, hooks: remaining }] : [];
  });

  if (remove) {
    if (!removed) {
      console.log(`No unslop-anything hook in ${settingsPath}.`);
      return 0;
    }
    if (others.length) hooks.PostToolUse = others;
    else delete hooks.PostToolUse;
    if (Object.keys(hooks).length) settings.hooks = hooks;
    else delete settings.hooks;
  } else {
    if (!fs.existsSync(script)) {
      console.error(`The skill is not installed at ${path.dirname(path.dirname(script))}.\nInstall it for Claude Code first: npx unslop-anything --agent claude${project ? " --project" : ""}`);
      return 1;
    }
    const command = project
      ? `node "$CLAUDE_PROJECT_DIR/.claude/skills/unslop-anything/scripts/hook.js" --always`
      : `node "${script}"`;
    hooks.PostToolUse = [...others, { matcher: MATCHER, hooks: [{ type: "command", command, timeout: 10 }] }];
    settings.hooks = hooks;
  }

  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  // Write through a symlinked settings.json so a dotfile-managed link stays a link.
  const target = fs.existsSync(settingsPath) ? fs.realpathSync(settingsPath) : settingsPath;
  const temp = `${target}.unslop-${process.pid}`;
  // the file can hold API keys under env, so a private one stays private
  const mode = fs.existsSync(target) ? fs.statSync(target).mode & 0o777 : null;
  fs.writeFileSync(temp, `${JSON.stringify(settings, null, 2)}\n`, { mode: mode ?? 0o666 });
  if(mode !== null) {
    fs.chmodSync(temp, mode);
  }

  fs.renameSync(temp, target);

  if (remove) {
    console.log(`Removed the unslop-anything hook from ${settingsPath}.`);
  } else {
    const where = project ? "every UI file in this project" : "UI files in projects that have a .unslop-anything folder";
    console.log(`Added the unslop-anything hook to ${settingsPath}.\nAfter each edit, Claude Code now runs the detector on ${where} and sees what it finds.\nStart a new Claude Code session to load it. Remove it with: npx unslop-anything hook --remove${project ? " --project" : ""}`);
  }
  return 0;
};
