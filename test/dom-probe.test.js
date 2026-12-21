"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");

const probePath = path.join(__dirname, "..", "skills", "unslop-anything", "scripts", "dom-probe.js");

test("the DOM probe leaves a link inside a sentence out of small targets (issue #1284)", (t) => {
  const text = (nodeValue) => ({ nodeType: 3, nodeValue });
  const control = (tagName, textContent, width, parentElement) => ({
    tagName,
    parentElement,
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width, height: 19, right: width }),
    textContent,
    outerHTML: "<" + tagName.toLowerCase() + ">",
  });
  const body = { tagName: "BODY", childNodes: [] };
  const sentence = { tagName: "P", childNodes: [] };
  const terms = control("A", "terms", 36, sentence);
  const privacy = control("A", "privacy policy", 91, sentence);
  const help = control("A", "Help", 31, body);
  sentence.childNodes = [text("By signing up you agree to our "), terms, text(" and "), privacy, text(".")];
  body.childNodes = [text("\n  "), sentence, text("\n  "), help, text("\n  ")];
  let controls = [terms, privacy, help];
  body.querySelectorAll = (selector) => selector.startsWith("button,") ? controls : [];
  globalThis.getComputedStyle = () => ({});
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body,
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  assert.deepStrictEqual(require(probePath)().small, ["Help 31x19"]);

  const prompt = { tagName: "P", childNodes: [] };
  const ok = control("BUTTON", "OK", 30, prompt);
  prompt.childNodes = [text("Press "), ok, text(" to go on.")];
  controls = [ok];
  assert.deepStrictEqual(require(probePath)().small, ["OK 30x19"]);
});

test("the DOM probe loads outside a browser and exports one function", () => {
  assert.strictEqual(typeof require(probePath), "function");
});

test("DOM probe measures contrast for oklch() text and background colors (issue #1283)", () => {
  const probe = require(probePath);
  const styles = new WeakMap();
  const makeEl = (tag, style, parentElement = null) => {
    const el = {
      tagName: tag.toUpperCase(),
      className: "",
      textContent: "",
      outerHTML: `<${tag}></${tag}>`,
      children: [],
      scrollWidth: 200,
      clientWidth: 200,
      parentElement,
      getAttribute() { return null; },
      getBoundingClientRect() { return { width: 200, height: 20, right: 200 }; },
      closest() { return null; },
      matches() { return false; }
    };
    styles.set(el, Object.assign({
      visibility: "visible",
      display: "block",
      cursor: "auto",
      textOverflow: "clip",
      position: "static",
      backgroundColor: "rgba(0, 0, 0, 0)",
      backgroundImage: "none",
      color: "rgb(0, 0, 0)",
      fontSize: "16px",
      fontWeight: "400",
      opacity: "1"
    }, style));
    return el;
  };

  const body = makeEl("body", { backgroundColor: "rgb(255, 255, 255)" });
  body.querySelectorAll = () => [];

  const lightOnWhite = makeEl("p", { backgroundColor: "rgb(255, 255, 255)", color: "oklch(0.85 0 0)" }, body);
  const lightOnDark = makeEl("p", { backgroundColor: "oklch(0.2 0 0)", color: "rgb(212, 212, 212)" }, body);
  const pctLightOnWhite = makeEl("p", { backgroundColor: "rgb(255, 255, 255)", color: "oklch(85% 0 none)" }, body);
  const alphaDarkBg = makeEl("p", { backgroundColor: "oklch(0.2 0 0 / 0.9)", color: "rgb(255, 255, 255)" }, body);
  const chromaticFail = makeEl("p", { backgroundColor: "rgb(255, 255, 255)", color: "oklch(0.627955 0.257683 29.2339)" }, body);
  const gradHue = makeEl("p", { backgroundColor: "rgb(255, 255, 255)", color: "oklch(0.75 0.15 100grad)" }, body);
  const degHue = makeEl("p", { backgroundColor: "rgb(255, 255, 255)", color: "oklch(0.75 0.15 90deg)" }, body);

  const textNodes = [
    { nodeValue: "Light gray text on white.", parentElement: lightOnWhite },
    { nodeValue: "Light gray text on near-black.", parentElement: lightOnDark },
    { nodeValue: "Percent lightness on white.", parentElement: pctLightOnWhite },
    { nodeValue: "White text on translucent dark.", parentElement: alphaDarkBg },
    { nodeValue: "Pure red text on white.", parentElement: chromaticFail },
    { nodeValue: "Hue in grad.", parentElement: gradHue },
    { nodeValue: "Hue in deg.", parentElement: degHue }
  ];

  const prevDoc = globalThis.document;
  const prevGcs = globalThis.getComputedStyle;
  const prevW = globalThis.innerWidth;
  const prevH = globalThis.innerHeight;
  globalThis.innerWidth = 1280;
  globalThis.innerHeight = 800;
  globalThis.document = {
    body,
    documentElement: { scrollWidth: 1280 },
    querySelector() { return null; },
    getElementById() { return null; },
    createTreeWalker() {
      let idx = 0;
      return { nextNode() { return idx < textNodes.length ? textNodes[idx++] : null; } };
    }
  };
  globalThis.getComputedStyle = (el) => styles.get(el);

  try {
    const r = probe();
    assert.strictEqual(r.contrastUnchecked, 0);
    assert.strictEqual(r.contrastFailTotal, 5);
    const samples = r.contrastFails.map((f) => f.sample);
    assert.ok(samples.includes("Light gray text on white."));
    assert.ok(samples.includes("Percent lightness on white."));
    assert.ok(samples.includes("Pure red text on white."));
    assert.ok(!samples.includes("Light gray text on near-black."));
    assert.ok(!samples.includes("White text on translucent dark."));
    const redFail = r.contrastFails.find((f) => f.sample === "Pure red text on white.");
    assert.strictEqual(redFail.ratio, 4);
    const gradFail = r.contrastFails.find((f) => f.sample === "Hue in grad.");
    const degFail = r.contrastFails.find((f) => f.sample === "Hue in deg.");
    assert.strictEqual(gradFail.ratio, degFail.ratio);
  } finally {
    globalThis.document = prevDoc;
    globalThis.getComputedStyle = prevGcs;
    globalThis.innerWidth = prevW;
    globalThis.innerHeight = prevH;
  }
});

test("the DOM probe reads each aria-labelledby reference in order (issue #1282)", (t) => {
  const control = (attributes, textContent = "") => ({
    tagName: "BUTTON",
    getAttribute: (name) => attributes[name] ?? null,
    getBoundingClientRect: () => ({ width: 20, height: 20, right: 20 }),
    textContent,
    outerHTML: "<button></button>",
  });
  const controls = [
    control({ "aria-labelledby": "empty missing\t verb\n object" }),
    control({ "aria-labelledby": "empty missing" }, "Cancel"),
    control({ "aria-labelledby": "verb object", "aria-label": "Keep override" }),
  ];
  const labels = new Map([["empty", " "], ["verb", " Save "], ["object", " draft "]]);
  globalThis.getComputedStyle = () => ({});
  globalThis.document = {
    querySelector: () => null,
    getElementById: (id) => labels.has(id) ? { textContent: labels.get(id) } : null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: (selector) => selector.startsWith("button,") ? controls : [] },
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const { noName, small } = require(probePath)();
  assert.deepStrictEqual(noName, []);
  assert.deepStrictEqual(small, ["Save draft 20x20", "Cancel 20x20", "Keep override 20x20"]);
});

test("a link that holds only an image with alt text is not listed as having no name (issue #1281)", () => {
  const probe = require(probePath);
  const styles = new WeakMap();
  const collectImgs = (node, withAlt) => {
    const out = [];
    for (const c of node.children || []) {
      if (c.tagName === "IMG" && (!withAlt || c.getAttribute("alt") !== null)) out.push(c);
      out.push(...collectImgs(c, withAlt));
    }
    return out;
  };
  const makeEl = (tag, { attrs = {}, text = "", outerHTML = "", rect = { width: 32, height: 19, right: 32 }, children = [], labels = null, style = {} } = {}) => {
    const el = {
      tagName: tag.toUpperCase(),
      className: "",
      textContent: text,
      outerHTML,
      children,
      labels,
      scrollWidth: rect.width,
      clientWidth: rect.width,
      parentElement: null,
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
      getBoundingClientRect() { return rect; },
      closest() { return null; },
      matches() { return false; },
      querySelectorAll(sel) {
        if (sel === "img[alt]") return collectImgs(el, true);
        if (sel === "img") return collectImgs(el, false);
        return [];
      }
    };
    children.forEach((c) => { c.parentElement = el; });
    styles.set(el, Object.assign({
      visibility: "visible",
      display: "inline",
      cursor: "auto",
      textOverflow: "clip",
      position: "static",
      backgroundColor: "rgba(0, 0, 0, 0)",
      backgroundImage: "none",
      color: "rgb(0, 0, 0)",
      fontSize: "16px",
      fontWeight: "400",
      opacity: "1"
    }, style));
    return el;
  };

  const logoImg = makeEl("img", { attrs: { src: "logo.svg", alt: "Acme home" }, rect: { width: 32, height: 32, right: 32 } });
  const logoLink = makeEl("a", {
    attrs: { href: "/" },
    outerHTML: '<a href="/"><img src="logo.svg" alt="Acme home" width="32" height="32"></a>',
    rect: { width: 32, height: 19, right: 32 },
    children: [logoImg]
  });
  const emptyAltImg = makeEl("img", { attrs: { src: "dot.svg", alt: "" }, rect: { width: 32, height: 32, right: 32 } });
  const emptyAltLink = makeEl("a", {
    attrs: { href: "/empty" },
    outerHTML: '<a href="/empty"><img src="dot.svg" alt=""></a>',
    rect: { width: 32, height: 32, right: 32 },
    children: [emptyAltImg]
  });
  const noAltImg = makeEl("img", { attrs: { src: "raw.svg" }, rect: { width: 32, height: 32, right: 32 } });
  const noAltLink = makeEl("a", {
    attrs: { href: "/noalt" },
    outerHTML: '<a href="/noalt"><img src="raw.svg"></a>',
    rect: { width: 32, height: 32, right: 32 },
    children: [noAltImg]
  });
  const ariaHiddenImg = makeEl("img", { attrs: { src: "s.svg", alt: "Search" }, rect: { width: 16, height: 16, right: 16 } });
  const ariaHiddenSpan = makeEl("span", { attrs: { "aria-hidden": "true" }, children: [ariaHiddenImg] });
  const ariaHiddenLink = makeEl("a", {
    attrs: { href: "/search" },
    outerHTML: '<a href="/search"><span aria-hidden="true"><img src="s.svg" alt="Search"></span></a>',
    rect: { width: 32, height: 32, right: 32 },
    children: [ariaHiddenSpan]
  });
  const cssHiddenImg = makeEl("img", { attrs: { src: "h.svg", alt: "Hidden" }, style: { display: "none" }, rect: { width: 0, height: 0, right: 0 } });
  const cssHiddenLink = makeEl("a", {
    attrs: { href: "/hidden" },
    outerHTML: '<a href="/hidden"><img src="h.svg" alt="Hidden" style="display:none"></a>',
    rect: { width: 32, height: 32, right: 32 },
    children: [cssHiddenImg]
  });
  const labeledBtnImg = makeEl("img", { attrs: { src: "disk.svg", alt: "disk" }, rect: { width: 16, height: 16, right: 16 } });
  const labeledBtn = makeEl("button", {
    outerHTML: '<button id="save"><img src="disk.svg" alt="disk"></button>',
    rect: { width: 20, height: 20, right: 20 },
    children: [labeledBtnImg],
    labels: [{ textContent: "Save" }]
  });
  const helpLink = makeEl("a", {
    attrs: { href: "/help" },
    text: "Help",
    outerHTML: '<a href="/help">Help</a>',
    rect: { width: 31, height: 19, right: 31 }
  });

  const controls = [logoLink, emptyAltLink, noAltLink, ariaHiddenLink, cssHiddenLink, labeledBtn, helpLink];
  const imgs = [logoImg, emptyAltImg, noAltImg, ariaHiddenImg, cssHiddenImg, labeledBtnImg];
  const allNodes = [...controls, ariaHiddenSpan, ...imgs];
  const body = {
    querySelectorAll(sel) {
      if (sel.indexOf("a[href]") >= 0) return controls;
      if (sel === "img") return imgs;
      if (sel === "*") return allNodes;
      return [];
    }
  };

  const prevDoc = globalThis.document;
  const prevGcs = globalThis.getComputedStyle;
  const prevW = globalThis.innerWidth;
  const prevH = globalThis.innerHeight;
  globalThis.innerWidth = 1280;
  globalThis.innerHeight = 800;
  globalThis.document = {
    body,
    documentElement: { scrollWidth: 1280 },
    querySelector() { return null; },
    getElementById() { return null; },
    createTreeWalker() { return { nextNode() { return null; } }; }
  };
  globalThis.getComputedStyle = (el) => styles.get(el) || {
    visibility: "visible",
    display: "inline",
    cursor: "auto",
    textOverflow: "clip",
    position: "static",
    backgroundColor: "rgba(0, 0, 0, 0)",
    backgroundImage: "none",
    color: "rgb(0, 0, 0)",
    fontSize: "16px",
    fontWeight: "400",
    opacity: "1"
  };

  try {
    const r = probe();
    assert.strictEqual(r.controls, 7);
    assert.deepStrictEqual(r.noName, [
      '<a href="/empty"><img src="dot.svg" alt=""></a>',
      '<a href="/noalt"><img src="raw.svg"></a>',
      '<a href="/search"><span aria-hidden="true"><img src="s.svg" alt="Search"></span></a>',
      '<a href="/hidden"><img src="h.svg" alt="Hidden" style="display:none"></a>'
    ]);
    assert.deepStrictEqual(r.small, ["Acme home 32x19", "Save 20x20", "Help 31x19"]);
  } finally {
    globalThis.document = prevDoc;
    globalThis.getComputedStyle = prevGcs;
    globalThis.innerWidth = prevW;
    globalThis.innerHeight = prevH;
  }
});

test("DOM probe flags mockup and mock-up in product copy", (t) => {
  const probe = require(probePath);
  const p = {
    tagName: "P",
    parentElement: null,
    getBoundingClientRect: () => ({ width: 200, height: 20, right: 200 }),
    closest: () => null
  };
  const body = { querySelectorAll: () => [] };
  const nodes = [
    { nodeValue: "Interactive mockup for review.", parentElement: p },
    { nodeValue: "Early mock-up data.", parentElement: p }
  ];
  let idx = 0;

  globalThis.innerWidth = 1280;
  globalThis.innerHeight = 800;
  globalThis.getComputedStyle = () => ({
    visibility: "visible",
    display: "block",
    backgroundColor: "rgb(255, 255, 255)",
    backgroundImage: "none",
    color: "rgb(0, 0, 0)",
    fontSize: "16px",
    fontWeight: "400",
    opacity: "1"
  });
  globalThis.document = {
    body,
    documentElement: { scrollWidth: 1280 },
    querySelector: () => null,
    getElementById() { return null; },
    createTreeWalker: () => ({ nextNode: () => nodes[idx++] || null })
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
    delete globalThis.innerWidth;
    delete globalThis.innerHeight;
  });

  assert.deepStrictEqual(probe().copy, [
    "Interactive mockup for review.",
    "Early mock-up data."
  ]);
});

test("DOM probe names inputs from alt or button value, not typed value or option text", (t) => {
  const control = (tagName, attributes, extra = {}) => ({
    tagName,
    getAttribute: (name) => attributes[name] ?? null,
    getBoundingClientRect: () => ({ width: 40, height: 40, right: 40 }),
    outerHTML: `<${tagName.toLowerCase()}>`,
    ...extra,
  });
  const controls = [
    control("INPUT", { type: "text" }, { value: "jane@x.com", outerHTML: "<input typed>" }),
    control("SELECT", {}, { textContent: "United StatesCanada", outerHTML: "<select>" }),
    control("TEXTAREA", {}, { textContent: "draft", outerHTML: "<textarea>" }),
    control("INPUT", { type: "image", alt: "Search" }),
    control("INPUT", { type: "submit" }, { value: "Go" }),
    control("INPUT", { type: "text", "aria-label": "Email" }, { value: "jane@x.com" }),
  ];
  globalThis.getComputedStyle = () => ({});
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: (selector) => selector.startsWith("button,") ? controls : [] },
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  assert.deepStrictEqual(require(probePath)().noName, ["<input typed>", "<select>", "<textarea>"]);
});

test("dom-probe ignores empty or whitespace-only vocab entries", (t) => {
  const parent = {
    tagName: "P",
    closest: () => null,
    getBoundingClientRect: () => ({ width: 40, height: 20, right: 40 }),
  };
  let seen = 0;
  globalThis.getComputedStyle = () => ({
    visibility: "visible",
    display: "block",
    fontSize: "16px",
    color: "rgb(0, 0, 0)",
    backgroundColor: "rgb(255, 255, 255)",
    opacity: "1",
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: () => [] },
    createTreeWalker: () => ({
      nextNode: () => (seen++ === 0 ? { nodeValue: "Save changes", parentElement: parent } : null),
    }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)({ vocab: ["", "   "] });
  assert.deepStrictEqual(out.copy, []);
});

test("dom-probe handles null document.body and documentElement when root is given", (t) => {
  const root = {
    querySelectorAll: () => [],
  };
  globalThis.getComputedStyle = () => ({});
  globalThis.document = {
    querySelector: (sel) => (sel === "#panel" ? root : null),
    getElementById: () => null,
    documentElement: null,
    body: null,
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)({ root: "#panel" });
  assert.strictEqual(out.pageOverflow, 0);
  assert.deepStrictEqual(out.overflowOffenders, []);
});

test("dom-probe omits trailing dot in label when className is whitespace-only", (t) => {
  const el = {
    tagName: "DIV",
    className: "   ",
    children: [],
    textContent: "",
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 50, height: 20, right: 500 }),
    closest: () => null,
    parentElement: null,
  };
  globalThis.innerWidth = 400;
  globalThis.getComputedStyle = () => ({ visibility: "visible", display: "block", position: "static" });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 500 },
    body: { querySelectorAll: (sel) => (sel === "*" ? [el] : []) },
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.innerWidth;
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.strictEqual(out.overflowOffenders[0], "div right=500 static");
});

test("dom-probe treats missing or non-numeric opacity as 1 in contrast checks", (t) => {
  const parent = {
    tagName: "P",
    parentElement: null,
    closest: () => null,
    getBoundingClientRect: () => ({ width: 80, height: 20, right: 80 }),
  };
  let seen = 0;
  globalThis.getComputedStyle = () => ({
    visibility: "visible",
    display: "block",
    fontSize: "14px",
    fontWeight: "400",
    color: "rgb(200, 200, 200)",
    backgroundColor: "rgb(255, 255, 255)",
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: () => [] },
    createTreeWalker: () => ({
      nextNode: () => (seen++ === 0 ? { nodeValue: "Low contrast", parentElement: parent } : null),
    }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.strictEqual(out.contrastFailTotal, 1);
});

test("dom-probe treats keyword bold fontWeight as large text for contrast", (t) => {
  const parent = {
    tagName: "H2",
    closest: () => null,
    getBoundingClientRect: () => ({ width: 80, height: 24, right: 80 }),
  };
  let seen = 0;
  globalThis.getComputedStyle = () => ({
    visibility: "visible",
    display: "block",
    fontSize: "19px",
    fontWeight: "bold",
    color: "rgb(148, 148, 148)",
    backgroundColor: "rgb(255, 255, 255)",
    opacity: "1",
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: () => [] },
    createTreeWalker: () => ({
      nextNode: () => (seen++ === 0 ? { nodeValue: "Heading", parentElement: parent } : null),
    }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.deepStrictEqual(out.contrastFails, []);
});

test("dom-probe parses percentage channels and alpha in rgb() and color(srgb ...)", (t) => {
  const parent = {
    tagName: "P",
    closest: () => null,
    getBoundingClientRect: () => ({ width: 80, height: 20, right: 80 }),
  };
  let seen = 0;
  globalThis.getComputedStyle = () => ({
    visibility: "visible",
    display: "block",
    fontSize: "16px",
    fontWeight: "400",
    color: "rgb(0 0 0 / 50%)",
    backgroundColor: "color(srgb 100% 100% 100% / 100%)",
    opacity: "1",
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: () => [] },
    createTreeWalker: () => ({
      nextNode: () => (seen++ === 0 ? { nodeValue: "Muted text", parentElement: parent } : null),
    }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.strictEqual(out.contrastFailTotal, 1);
  assert.strictEqual(out.contrastFails.length, 1);
  assert.strictEqual(out.contrastFails[0].ratio, 3.98);
});

test("dom-probe does not report unnamed buttons or links in dupNames", (t) => {
  const mkBtn = (label) => ({
    tagName: "BUTTON",
    textContent: label,
    outerHTML: `<button>${label}</button>`,
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 40, height: 32, right: 40 }),
    closest: () => null,
    matches: () => false,
  });
  const btns = [mkBtn(""), mkBtn(""), mkBtn("Save"), mkBtn("Save")];
  globalThis.getComputedStyle = () => ({
    visibility: "visible",
    display: "inline-block",
    cursor: "default",
    textOverflow: "clip",
    opacity: "1",
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: {
      querySelectorAll: (sel) => (sel.indexOf("button") === 0 ? btns : []),
    },
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.deepStrictEqual(out.dupNames, ["BUTTON:Save x2"]);
});

test("dom-probe falls back to title or label when aria-label or textContent is whitespace-only", (t) => {
  const controls = [
    {
      tagName: "BUTTON",
      textContent: "   ",
      outerHTML: '<button title="Close">   </button>',
      getAttribute: (k) => (k === "title" ? "Close" : null),
      getBoundingClientRect: () => ({ width: 40, height: 32, right: 40 }),
      closest: () => null,
      matches: () => false,
    },
    {
      tagName: "INPUT",
      value: "",
      labels: [{ textContent: "Email" }],
      outerHTML: '<input type="text" aria-label="  " />',
      getAttribute: (k) => (k === "aria-label" ? "  " : k === "type" ? "text" : null),
      getBoundingClientRect: () => ({ width: 120, height: 32, right: 120 }),
      closest: () => null,
      matches: () => false,
    },
  ];
  globalThis.getComputedStyle = () => ({
    visibility: "visible",
    display: "inline-block",
    cursor: "default",
    textOverflow: "clip",
    opacity: "1",
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: {
      querySelectorAll: (sel) => (sel.indexOf("button") === 0 ? controls : []),
    },
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.deepStrictEqual(out.noName, []);
});

test("the DOM probe leaves decorative or otherwise named images out of imgNoAlt", (t) => {
  const img = (attrs) => ({
    tagName: "IMG",
    getAttribute: (n) => (n in attrs ? attrs[n] : null),
    getBoundingClientRect: () => ({ width: 40, height: 40 }),
    outerHTML: "<img>",
  });
  const flagged = img({});
  const imgs = [
    flagged,
    img({ alt: "" }),
    img({ alt: "Logo" }),
    img({ role: "presentation" }),
    img({ role: "none" }),
    img({ "aria-hidden": "true" }),
    img({ "aria-label": "Logo" }),
    img({ "aria-labelledby": "caption" }),
    img({ "aria-label": "  " }),
    img({ "aria-hidden": "false" }),
  ];
  const body = { tagName: "BODY", childNodes: [], querySelectorAll: (s) => (s === "img" ? imgs : []) };
  globalThis.getComputedStyle = () => ({});
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body,
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });
  // only the bare img, the blank aria-label and aria-hidden="false" are real leads
  assert.strictEqual(require(probePath)().imgNoAlt, 3);
});

test("dom-probe keeps running on a color with missing channels", (t) => {
  const parent = {
    tagName: "P",
    closest: () => null,
    getBoundingClientRect: () => ({ width: 80, height: 20, right: 80 }),
  };
  let seen = 0;
  globalThis.getComputedStyle = () => ({
    visibility: "visible",
    display: "block",
    fontSize: "16px",
    fontWeight: "400",
    color: "rgb(calc(50%) 0 0)",
    backgroundColor: "color(srgb 1 1)",
    opacity: "1",
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: () => [] },
    createTreeWalker: () => ({
      nextNode: () => (seen++ === 0 ? { nodeValue: "Muted text", parentElement: parent } : null),
    }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  assert.doesNotThrow(() => require(probePath)());
});
