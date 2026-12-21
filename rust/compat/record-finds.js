"use strict";
const fs = require("fs");
const Module = require("module");
const crypto = require("crypto");
const OUT = process.env.UNSLOP_RECORD_FINDS;
const seen = new Map();
function wrap(rules) {
  for (const rule of rules) {
    const find = rule.find;
    rule.find = function (ctx) {
      const hits = [...find.call(this, ctx)];
      const key = crypto.createHash("sha1").update(`${ctx.stack}\0${ctx.file}\0${ctx.code}`).digest("hex");
      let entry = seen.get(key);
      if (!entry) { entry = { code: ctx.code, stack: ctx.stack, file: ctx.file, hits: {} }; seen.set(key, entry); }
      entry.hits[rule.id] = hits;
      return hits;
    };
  }
}
module.exports = { wrap };
if (OUT) {
  const compile = Module.prototype._compile;
  Module.prototype._compile = function (content, filename) {
    if (/[\\/]scripts[\\/]detect\.js$/.test(filename)) {
      content = content.replace(/\nif \(require\.main === module\)/, `\nrequire(${JSON.stringify(__filename)}).wrap(module.exports.rules);\nif (require.main === module)`);
    }
    return compile.call(this, content, filename);
  };
  process.on("exit", () => {
    if (!seen.size) return;
    fs.appendFileSync(OUT, [...seen.values()].map((e) => JSON.stringify(e)).join("\n") + "\n");
  });
}
