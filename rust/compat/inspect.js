"use strict";
const load = require("./load.js");
const [name, args = "[]"] = process.argv.slice(2);
const h = load();
const target = h[name];
const value = typeof target === "function" ? target(...JSON.parse(args)) : target;
console.log(JSON.stringify(load.plain(value)));
