"use strict";

const { call, runMain } = require("./bridge.js");

module.exports = {
  extract: (text, file) => call("extract", [text, file]),
  main: (argv) => runMain("unslop-record", argv),
};
