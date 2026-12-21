"use strict";
const fs = require("fs");
const path = require("path");
const Module = require("module");

const DETECT = process.env.UNSLOP_DETECT || path.join(__dirname, "..", "..", "skills", "unslop-anything", "scripts", "detect.js");

function topLevelNames(src) {
  const names = [];
  const re = /^(?:async\s+)?(?:function\*?\s*\*?\s*|const\s+|let\s+|class\s+)([A-Za-z_$][\w$]*)/gm;
  let m;
  while ((m = re.exec(src))) names.push(m[1]);
  return [...new Set(names)];
}

module.exports = function load(file = DETECT) {
  const src = fs.readFileSync(file, "utf8").replace(/^#!.*\n/, "\n");
  const names = topLevelNames(src).filter((n) => !["fs", "path"].includes(n));
  const body = src.replace(/\nif \(require\.main === module\)[^\n]*\n?$/, "\n") + `\n;return { ${names.join(", ")} };`;
  const m = new Module(file, null);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  const fn = new Function("require", "module", "exports", "__filename", "__dirname", body);
  return fn((id) => m.require(id), m, m.exports, file, path.dirname(file));
};

module.exports.plain = function plain(v) {
  if (v instanceof RegExp) return { regexp: v.source, flags: v.flags };
  if (v instanceof Set) return { set: [...v].map(plain) };
  if (v instanceof Map) return { map: [...v].map(([k, x]) => [plain(k), plain(x)]) };
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object" && typeof v.next === "function" && typeof v[Symbol.iterator] === "function") return { iter: [...v].map(plain) };
  if (typeof v === "function") return { function: v.name };
  if (v === undefined) return { undefined: true };
  if (typeof v === "number" && !Number.isFinite(v)) return { number: String(v) };
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
};
