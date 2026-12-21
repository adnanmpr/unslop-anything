"use strict";

const { call, runMain } = require("./bridge.js");

const meta = call("meta", []);
const regex = (r) => new RegExp(r.source, r.flags);

const rules = meta.rules.map((r) => ({ ...r, find: (ctx) => call("find", [r.id, ctx]) }));

const unported = (name) => () => {
  throw new Error(`${name} is an internal of detect.js with no Rust adapter`);
};

module.exports = {
  rules,
  scan: (targets, opts = {}) => call("scan", [targets, opts]),
  scanSource: (text, file, options = {}) => call("scanSource", [text, file, options]),
  blankComments: (text, stack, file) => call("blankComments", [text, stack, file]),
  isSlopHue: (hex) => call("isSlopHue", [hex]),
  main: (argv) => runMain("unslop-detect", argv),
  STACK_BY_EXT: meta.STACK_BY_EXT,
  TEST_FILE: regex(meta.TEST_FILE),
  TEST_FILE_NATIVE: regex(meta.TEST_FILE_NATIVE),
  TEST_DIR: regex(meta.TEST_DIR),
  SKIP_FILE: regex(meta.SKIP_FILE),
  blankTemplateComments: unported("blankTemplateComments"),
  commentStack: unported("commentStack"),
  stringLiterals: unported("stringLiterals"),
  dartRawQuote: unported("dartRawQuote"),
  walk: unported("walk"),
  loadConfig: unported("loadConfig"),
  ignoredPath: unported("ignoredPath"),
  stackForFile: unported("stackForFile"),
  jsxCanStart: unported("jsxCanStart"),
  regexInExpression: unported("regexInExpression"),
  skipRegex: unported("skipRegex"),
  SKIP_DIRS: unported("SKIP_DIRS"),
};
