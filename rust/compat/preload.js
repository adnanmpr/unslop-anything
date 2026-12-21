"use strict";

const Module = require("module");
const path = require("path");
const { spawnSync } = require("child_process");
const { bin } = require("./bridge.js");

const SCRIPT = /[\\/]skills[\\/]unslop-anything[\\/]scripts[\\/](detect|record|hook)\.js$/;
const INSTALL = /[\\/]cli[\\/]install\.js$/;
const counts = process.env.UNSLOP_RUST_LOG;

function note(kind) {
  if (counts) require("fs").appendFileSync(counts, `${kind}\n`);
}

function exec(name, env) {
  const run = spawnSync(bin(name), process.argv.slice(2), { stdio: "inherit", env });
  if (run.error) throw run.error;
  if (run.signal) process.kill(process.pid, run.signal);
  process.exit(run.status);
}

const main = process.argv[1] && path.resolve(process.argv[1]);
if (main && SCRIPT.test(main)) {
  const which = SCRIPT.exec(main)[1];
  note(`exec ${which}`);
  exec(`unslop-${which}`, process.env);
} else if (main && INSTALL.test(main)) {
  note("exec install");
  exec("unslop-anything", { ...process.env, UNSLOP_ANYTHING_ROOT: path.join(path.dirname(main), "..") });
}

const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  const file = resolve.call(this, request, parent, ...rest);
  const m = /[\\/]skills[\\/]unslop-anything[\\/]scripts[\\/](detect|record)\.js$/.exec(file);
  if (m) {
    note(`require ${m[1]}`);
    return path.join(__dirname, `${m[1]}.js`);
  }
  return file;
};
