"use strict";

const path = require("path");
const { spawnSync } = require("child_process");

const binDir = process.env.UNSLOP_RUST_BIN_DIR || path.join(process.env.CARGO_TARGET_DIR || path.join(__dirname, "..", "target"), "release");
const bin = (name) => path.join(binDir, name);

function call(fn, args) {
  const run = spawnSync(bin(path.join("examples", "call")), [], {
    input: JSON.stringify({ fn, args, cwd: process.cwd() }),
    encoding: "utf8",
    maxBuffer: 1 << 30,
  });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(`rust call ${fn} failed (${run.status ?? run.signal}): ${run.stderr}`);
  const out = JSON.parse(run.stdout);
  if ("throw" in out) throw new Error(out.throw);
  return out.ok;
}

function runMain(name, argv, env) {
  const run = spawnSync(bin(name), argv, { encoding: "utf8", maxBuffer: 1 << 30, env: env || process.env });
  if (run.error) throw run.error;
  const trim = (s) => (s.endsWith("\n") ? s.slice(0, -1) : s);
  if (run.stdout) console.log(trim(run.stdout));
  if (run.stderr) console.error(trim(run.stderr));
  return run.status;
}

module.exports = { bin, call, runMain };
