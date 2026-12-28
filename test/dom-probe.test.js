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

test("the DOM probe knows the default name of a submit or reset input", (t) => {
  const control = (tagName, attrs, props) => ({
    tagName,
    getAttribute: (key) => attrs[key] ?? null,
    getBoundingClientRect: () => ({ width: 90, height: 40, right: 90 }),
    querySelectorAll: () => [],
    outerHTML: `<${tagName.toLowerCase()} id=${attrs.id}>`,
    textContent: "",
    value: "",
    ...props,
  });
  const controls = [
    control("INPUT", { id: "submit", type: "submit" }),
    control("INPUT", { id: "reset", type: "reset" }),
    control("INPUT", { id: "empty", type: "submit", value: "" }),
    control("INPUT", { id: "button", type: "button" }),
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

  assert.deepStrictEqual(require(probePath)().noName, ["<input id=empty>", "<input id=button>"]);
});

test("the DOM probe measures an open aria-modal dialog instead of the page behind it", (t) => {
  const area = (controls, visibility = "visible") => ({
    tagName: "DIV",
    style: { visibility },
    getBoundingClientRect: () => ({ width: 300, height: 200, right: 300 }),
    querySelectorAll: (selector) => (selector.startsWith("button,") ? Array.from({ length: controls }, () => ({
      tagName: "BUTTON",
      textContent: "OK",
      getAttribute: () => null,
      getBoundingClientRect: () => ({ width: 90, height: 40, right: 90 }),
    })) : []),
  });
  let modals = [];
  globalThis.getComputedStyle = (e) => ({ ...e.style });
  globalThis.document = {
    querySelector: () => null,
    querySelectorAll: (selector) => (selector === "[aria-modal=true]" ? modals : []),
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: area(5),
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });
  const probe = require(probePath);

  assert.strictEqual(probe().controls, 5);
  modals = [area(1), area(2), area(3, "hidden")];
  assert.strictEqual(probe().controls, 2);
  modals = [area(3, "hidden")];
  assert.strictEqual(probe().controls, 5);

  const drawer = { ...area(1), contains: (e) => e === drawer };
  modals = [drawer];
  globalThis.document.elementFromPoint = () => drawer;
  assert.strictEqual(probe().controls, 1, "open");
  globalThis.document.elementFromPoint = () => globalThis.document.body;
  assert.strictEqual(probe().controls, 5, "off the screen or behind the page");
});

test("the DOM probe loads outside a browser and exports one function", () => {
  assert.strictEqual(typeof require(probePath), "function");
});

test("the DOM probe leaves the content of a closed details out", (t) => {
  const el = (tagName, visible) => ({
    tagName,
    checkVisibility: () => visible,
    closest: () => null,
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 20, height: 9, right: 20 }),
    style: { color: "rgb(238, 238, 238)", backgroundColor: "rgb(255, 255, 255)" },
    textContent: "",
    outerHTML: `<${tagName}>`,
  });
  const controls = [el("BUTTON", false), el("SELECT", true)];
  const texts = [
    { nodeValue: "Closed answer", parentElement: el("P", false) },
    { nodeValue: "Open answer", parentElement: el("P", true) },
  ];
  globalThis.getComputedStyle = (e) => ({
    fontSize: "16px",
    fontWeight: "400",
    color: "rgb(0, 0, 0)",
    backgroundColor: "rgba(0, 0, 0, 0)",
    ...e.style,
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: (selector) => (selector.startsWith("button,") ? controls : []) },
    createTreeWalker: () => ({ nextNode: () => texts.shift() }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.deepStrictEqual(out.noName, ["<SELECT>"]);
  assert.strictEqual(out.small.length, 1);
  assert.deepStrictEqual(out.contrastFails.map((f) => f.sample), ["Open answer"]);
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

test("the DOM probe leaves cards inside a scroller out of the overflow offenders", (t) => {
  const el = (className, right, style, parentElement) => ({
    tagName: "DIV",
    className,
    children: [],
    textContent: "",
    parentElement,
    style: { position: "static", overflowX: "visible", ...style },
    closest: () => null,
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 200, height: 20, right }),
  });
  const body = el("body", 1000, { overflowX: "hidden" });
  const row = el("row", 300, { overflowX: "auto" }, body);
  const cards = Array.from({ length: 9 }, () => el("card", 1400, {}, row));
  const buy = el("buy", 1100, {}, el("banner", 1000, { overflowX: "hidden" }, body));
  const wide = el("wide", 1200, {}, body);
  const menu = el("menu", 1300, { position: "absolute" }, row);
  body.querySelectorAll = (selector) => (selector === "*" ? [row, ...cards, buy, wide, menu] : []);
  const prevW = globalThis.innerWidth;
  globalThis.innerWidth = 1000;
  globalThis.getComputedStyle = (e) => e.style;
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 1300 },
    body,
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    globalThis.innerWidth = prevW;
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  // the menu is absolute and the row does not position it, so the row does not cut it
  assert.deepStrictEqual(require(probePath)().overflowOffenders, ["div.wide right=1200 static", "div.menu right=1300 absolute", "div.buy right=1100 static cut off"]);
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

test("the DOM probe counts the area a pseudo-element adds to a small target", (t) => {
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
  const row = {
    tagName: "LI",
    style: { position: "relative" },
    clientLeft: 0,
    clientTop: 0,
    clientWidth: 358,
    clientHeight: 60,
    childNodes: [],
    getBoundingClientRect: () => rect(16, 100, 358, 60),
  };
  const control = (textContent, box, position, pseudo) => ({
    tagName: "A",
    textContent,
    parentElement: row,
    pseudo,
    style: { position },
    clientLeft: 0,
    clientTop: 0,
    clientWidth: box.width,
    clientHeight: box.height,
    getAttribute: () => null,
    getBoundingClientRect: () => box,
  });
  const inset = (value, extra) => ({ "::after": { content: '""', position: "absolute", top: value, right: value, bottom: value, left: value, ...extra } });
  const name = rect(28, 110, 93, 23);
  const icon = rect(28, 110, 24, 24);
  const controls = [
    control("Stretched", name, "static", inset("0px")),
    control("Padded", icon, "relative", inset("-10px")),
    control("Alone", name, "static"),
    control("Own box", name, "relative", inset("0px")),
    control("Not drawn", name, "static", inset("0px", { content: "none" })),
    control("Not hit", name, "static", inset("0px", { pointerEvents: "none" })),
    control("Hidden", name, "static", inset("0px", { display: "none" })),
    control("Tooltip", icon, "relative", inset("-40px", { bottom: "30px", opacity: "0" })),
  ];
  const body = { tagName: "BODY", childNodes: [], querySelectorAll: (selector) => (selector.startsWith("button,") ? controls : []) };
  globalThis.getComputedStyle = (e, side) => (side ? { content: "none", ...e.pseudo?.[side] } : { ...e.style });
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

  assert.deepStrictEqual(require(probePath)({ minTarget: 44 }).small, ["Alone 93x23", "Own box 93x23", "Not drawn 93x23", "Not hit 93x23", "Hidden 93x23", "Tooltip 24x24"]);
});

test("the DOM probe leaves a visually hidden input out of small targets", (t) => {
  const input = (width, height, label, drawn) => ({
    tagName: "INPUT",
    labels: [{ textContent: label, ...(drawn && { getBoundingClientRect: () => drawn }) }],
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width, height, right: width }),
    outerHTML: "<input>",
  });
  const controls = [input(1, 1, "Wifi"), input(13, 13, "Terms"), input(200, 1, "Volume"), input(1, 1, "Drawn", { width: 16, height: 16 }), input(1, 1, "Row", { width: 200, height: 40 })];
  globalThis.getComputedStyle = () => ({});
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: (selector) => (selector.startsWith("button,") ? controls : []) },
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.strictEqual(out.controls, 5);
  assert.deepStrictEqual(out.small, ["Terms 13x13", "Volume 200x1", "Drawn 16x16"]);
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
        if (sel.startsWith("img[alt]")) return collectImgs(el, true);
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

test("the DOM probe reads TODO as a note and todo as a word", (t) => {
  const parentElement = {
    tagName: "P",
    closest: () => null,
    getBoundingClientRect: () => ({ width: 80, height: 20, right: 80 }),
  };
  const texts = ["My todo list", "Add Todo", "TODO: real copy", "tbd"].map((nodeValue) => ({ nodeValue, parentElement }));
  globalThis.getComputedStyle = (e) => ({
    fontSize: "16px",
    fontWeight: "400",
    color: "rgb(0, 0, 0)",
    backgroundColor: "rgba(0, 0, 0, 0)",
    ...e.style,
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: () => [] },
    createTreeWalker: () => ({ nextNode: () => texts.shift() }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  assert.deepStrictEqual(require(probePath)().copy, ["TODO: real copy", "tbd"]);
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

test("the DOM probe leaves hidden text out of a button's name", (t) => {
  const text = (nodeValue) => ({ nodeType: 3, nodeValue });
  const el = (tagName, childNodes, attributes = {}, style = {}) => {
    const node = {
      nodeType: 1,
      tagName,
      childNodes,
      style,
      textContent: childNodes.map((c) => c.nodeValue ?? c.textContent).join(""),
      outerHTML: attributes.id,
      getAttribute: (name) => attributes[name] ?? null,
      getBoundingClientRect: () => ({ width: 20, height: 20, right: 20 }),
      querySelectorAll: () => [],
    };
    childNodes.forEach((c) => (c.parentElement = node));

    return node;
  };
  const icon = (name) => el("SPAN", [text(name)], { "aria-hidden": "true" });
  const controls = [
    el("BUTTON", [icon("close")], { id: "icon only" }),
    el("BUTTON", [el("SPAN", [text("Loading")], {}, { display: "none" })], { id: "not displayed" }),
    el("BUTTON", [icon("add"), text(" New "), el("B", [text("note")])]),
  ];
  globalThis.getComputedStyle = (e) => e.style;
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: (selector) => (selector.startsWith("button,") ? controls : []) },
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.deepStrictEqual(out.noName, ["icon only", "not displayed"]);
  assert.strictEqual(out.small[2], "New note 20x20");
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

test("the DOM probe leaves out controls that nobody can reach", (t) => {
  let holdsRoot = false;
  const control = (id, tabindex, inside, pointerEvents) => ({
    tagName: "INPUT",
    style: { pointerEvents },
    closest: (selector) => (selector === inside ? { contains: () => holdsRoot } : null),
    getAttribute: (name) => (name === "tabindex" ? tabindex : null),
    getBoundingClientRect: () => ({ width: 16, height: 16, right: 16 }),
    outerHTML: id,
  });
  const controls = [
    control("Radix checkbox input", "-1", "[aria-hidden=true]", "none"),
    control("drawn for the mouse only", "-1", "[aria-hidden=true]"),
    control("in a closed drawer", null, "[inert]"),
    control("hidden but focusable", null, "[aria-hidden=true]"),
    control("only out of the tab order", "-1"),
  ];
  globalThis.getComputedStyle = (e) => e.style;
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: (selector) => (selector.startsWith("button,") ? controls : []) },
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.strictEqual(out.controls, 3);
  assert.deepStrictEqual(out.noName, ["hidden but focusable", "only out of the tab order"]);
  assert.strictEqual(out.small.length, 3);

  // the measured dialog sits in the inert page
  holdsRoot = true;
  assert.strictEqual(require(probePath)().controls, 4);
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

test("dom-probe counts text over an image as unchecked", (t) => {
  const el = (style, parentElement, [left, top, right, bottom]) => {
    const node = {
      tagName: "DIV",
      style,
      parentElement,
      closest: () => null,
      contains: (other) => other === node || Boolean(other.parentElement && node.contains(other.parentElement)),
      getBoundingClientRect: () => ({ left, top, right, bottom, width: right - left, height: bottom - top }),
    };

    return node;
  };
  const page = el({ backgroundColor: "rgb(255, 255, 255)" }, null, [0, 0, 1000, 700]);
  const hero = el({}, page, [0, 0, 1000, 300]);
  const image = el({}, hero, [0, 0, 1000, 300]);
  const measure = image.getBoundingClientRect;
  let reads = 0;
  image.getBoundingClientRect = () => {
    reads++;

    return measure();
  };
  const section = el({}, page, [0, 400, 1000, 600]);
  const clearImage = el({ opacity: "0" }, section, [0, 400, 1000, 600]);
  const card = el({ backgroundColor: "rgb(255, 255, 255)" }, hero, [40, 40, 400, 200]);
  const pale = { color: "rgb(238, 238, 238)" };
  const texts = [
    ["Over the image", el(pale, hero, [40, 40, 400, 90])],
    ["On a card over it", el(pale, card, [50, 50, 390, 90])],
    ["Below it", el(pale, page, [0, 320, 1000, 340])],
    ["Over a clear image", el(pale, section, [0, 420, 1000, 440])],
  ].map(([nodeValue, parentElement]) => ({ nodeValue, parentElement }));
  globalThis.getComputedStyle = (e) => ({
    fontSize: "16px",
    fontWeight: "400",
    color: "rgb(0, 0, 0)",
    backgroundColor: "rgba(0, 0, 0, 0)",
    ...e.style,
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: (selector) => (selector.startsWith("img,") ? [image, clearImage] : []) },
    createTreeWalker: () => ({ nextNode: () => texts.shift() }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.strictEqual(out.contrastUnchecked, 1);
  assert.strictEqual(out.contrastFailTotal, 3);
  assert.strictEqual(out.contrastFails[0].sample, "On a card over it");
  assert.strictEqual(reads, 2, "read once to see it, once to keep it, never again per text");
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

test("the DOM probe measures page overflow against the layout width, not innerWidth", (t) => {
  const row = {
    tagName: "DIV",
    className: "row",
    closest: () => null,
    getBoundingClientRect: () => ({ width: 600, height: 20, right: 600 }),
  };
  const run = (innerWidth, clientWidth, scrollWidth) => {
    globalThis.innerWidth = innerWidth;
    globalThis.document.documentElement = { clientWidth, scrollWidth };

    return require(probePath)();
  };
  const prevW = globalThis.innerWidth;
  globalThis.getComputedStyle = () => ({ position: "static" });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    body: { querySelectorAll: (selector) => (selector === "*" ? [row] : []) },
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  row.children = [];
  row.textContent = "";
  row.getAttribute = () => null;
  t.after(() => {
    globalThis.innerWidth = prevW;
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  // a 390px phone whose browser zoomed out to show the 600px row
  const phone = run(600, 390, 600);
  assert.strictEqual(phone.pageOverflow, 210);
  assert.deepStrictEqual(phone.overflowOffenders, ["div.row right=600 static"]);

  // a desktop window with a 15px scrollbar and nothing too wide
  const desktop = run(1000, 985, 985);
  assert.strictEqual(desktop.pageOverflow, 0);
  assert.deepStrictEqual(desktop.overflowOffenders, []);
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

test("dom-probe reads oklab() text and background colors", (t) => {
  const el = (style, parentElement = null) => ({
    tagName: "P",
    parentElement,
    style,
    closest: () => null,
    getBoundingClientRect: () => ({ width: 80, height: 20, right: 80 }),
  });
  const page = el({ backgroundColor: "rgb(255, 255, 255)" });
  const texts = [
    // text-white on bg-black/80
    ["Caption", el({ color: "rgb(255, 255, 255)", backgroundColor: "oklab(0 0 0 / 0.8)" }, page)],
    // text-black/30 on white
    ["Pale", el({ color: "oklab(0 0 0 / 0.3)" }, page)],
    ["Red", el({ color: "oklab(0.627955 0.224863 0.125846)" }, page)],
  ].map(([nodeValue, parentElement]) => ({ nodeValue, parentElement }));
  globalThis.getComputedStyle = (e) => ({
    fontSize: "16px",
    fontWeight: "400",
    color: "rgb(0, 0, 0)",
    backgroundColor: "rgba(0, 0, 0, 0)",
    ...e.style,
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: () => [] },
    createTreeWalker: () => ({ nextNode: () => texts.shift() }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.strictEqual(out.contrastUnchecked, 0);
  assert.deepStrictEqual(out.contrastFails.map((f) => [f.sample, f.ratio]), [["Pale", 2.11], ["Red", 4]]);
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

test("dom-probe leaves fully transparent text out of the contrast fails", (t) => {
  const el = (style, parentElement = null) => ({
    tagName: "P",
    parentElement,
    style,
    closest: () => null,
    getBoundingClientRect: () => ({ width: 80, height: 20, right: 80 }),
  });
  const texts = [
    ["Tooltip", el({ opacity: "0" })],
    ["In a hidden slide", el({}, el({ opacity: "0" }))],
    ["Clear color", el({ color: "rgba(0, 0, 0, 0)" })],
    ["Faded", el({ opacity: "0.3" })],
  ].map(([nodeValue, parentElement]) => ({ nodeValue, parentElement }));
  globalThis.getComputedStyle = (e) => ({
    fontSize: "16px",
    fontWeight: "400",
    color: "rgb(0, 0, 0)",
    backgroundColor: "rgb(255, 255, 255)",
    opacity: "1",
    ...e.style,
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: () => [] },
    createTreeWalker: () => ({ nextNode: () => texts.shift() }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.strictEqual(out.contrastFailTotal, 1);
  assert.strictEqual(out.contrastFails[0].sample, "Faded");
  assert.strictEqual(out.contrastUnchecked, 3);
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

test("dom-probe counts SVG text as unchecked instead of measuring its CSS color", (t) => {
  const el = (tagName, more) => ({
    tagName,
    closest: () => null,
    getBoundingClientRect: () => ({ width: 80, height: 20, right: 80 }),
    ...more,
  });
  // a white axis label in a dark chart, whose inherited color is as dark as the page
  const texts = [
    { nodeValue: "Jan", parentElement: el("text", { ownerSVGElement: {} }) },
    { nodeValue: "Sales", parentElement: el("P") },
  ];
  globalThis.getComputedStyle = () => ({
    fontSize: "14px",
    fontWeight: "400",
    color: "rgb(17, 17, 17)",
    fill: "rgb(255, 255, 255)",
    backgroundColor: "rgb(17, 17, 17)",
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: () => [] },
    createTreeWalker: () => ({ nextNode: () => texts.shift() }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.strictEqual(out.contrastUnchecked, 1);
  assert.deepStrictEqual(out.contrastFails.map((f) => f.sample), ["Sales"]);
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

test("dom-probe counts text on a background it cannot read as unchecked", (t) => {
  const el = (backgroundColor, parentElement = null) => ({
    tagName: "P",
    parentElement,
    style: { color: "rgb(255, 255, 255)", backgroundColor },
    closest: () => null,
    getBoundingClientRect: () => ({ width: 80, height: 20, right: 80 }),
  });
  const page = el("rgb(255, 255, 255)");
  const texts = [
    ["On display-p3", el("color(display-p3 0 0 0.2)", page)],
    ["On lab", el("lab(10 0 0)", page)],
    ["Translucent over lab", el("rgba(255, 255, 255, 0.5)", el("lab(10 0 0)", page))],
    ["In front of lab", el("rgb(255, 255, 255)", el("lab(10 0 0)", page))],
    ["On a clear color", el("lab(10 0 0 / 0)", page)],
  ].map(([nodeValue, parentElement]) => ({ nodeValue, parentElement }));
  globalThis.getComputedStyle = (e) => ({
    fontSize: "16px",
    fontWeight: "400",
    color: "rgb(0, 0, 0)",
    backgroundColor: "rgba(0, 0, 0, 0)",
    ...e.style,
  });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: () => [] },
    createTreeWalker: () => ({ nextNode: () => texts.shift() }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.strictEqual(out.contrastUnchecked, 3);
  assert.deepStrictEqual(out.contrastFails.map((f) => f.sample), ["In front of lab"]);
  // both are white on white, so they share one entry
  assert.strictEqual(out.contrastFailTotal, 2);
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

test("the DOM probe names a button from the aria-label of the icon inside it", (t) => {
  const button = (html, icon) => {
    const el = {
      tagName: "BUTTON",
      textContent: "",
      outerHTML: html,
      getAttribute: () => null,
      getBoundingClientRect: () => ({ width: 20, height: 20, right: 20 }),
      querySelectorAll: (selector) => (selector.split(",").includes("[aria-label]") ? [icon] : []),
    };
    icon.parentElement = el;

    return el;
  };
  const icon = (attributes) => ({ getAttribute: (name) => attributes[name] ?? null });
  const controls = [
    button("<button>close</button>", icon({ "aria-label": " Close " })),
    button("<button>both</button>", icon({ "aria-label": "Search", alt: "magnifier" })),
    button("<button>hidden</button>", icon({ "aria-label": "Menu", "aria-hidden": "true" })),
    button("<button>blank</button>", icon({ "aria-label": " " })),
    { ...button("<select></select>", icon({ "aria-label": "United States" })), tagName: "SELECT" },
  ];
  globalThis.getComputedStyle = () => ({});
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: (selector) => (selector.startsWith("button,") ? controls : []) },
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  const out = require(probePath)();
  assert.deepStrictEqual(out.noName, ["<button>hidden</button>", "<button>blank</button>", "<select></select>"]);
  assert.deepStrictEqual(out.small.slice(0, 2), ["Close 20x20", "Search 20x20"]);
});

test("the DOM probe reads every label of a control", (t) => {
  const control = (tagName, attrs, props) => ({
    tagName,
    getAttribute: (key) => attrs[key] ?? null,
    getBoundingClientRect: () => ({ width: 90, height: 40, right: 90 }),
    querySelectorAll: () => [],
    outerHTML: `<${tagName.toLowerCase()} id=${attrs.id}>`,
    textContent: "",
    value: "",
    ...props,
  });
  const nestedLabel = (visibility) => ({
    getAttribute: () => null,
    visibility,
    textContent: "Email",
    childNodes: [{ nodeType: 1, textContent: "Email", visibility: "hidden", getAttribute: () => null }],
  });
  const controls = [
    control("INPUT", { id: "hidden-label" }, { labels: [nestedLabel("hidden")] }),
    control("INPUT", { id: "hidden-child" }, { labels: [nestedLabel("visible")] }),
    control("INPUT", { id: "switch", type: "checkbox" }, { labels: [{ textContent: " " }, { textContent: "Airplane mode" }] }),
    control("INPUT", { id: "invalid", type: "constructor" }),
    control("INPUT", { id: "icon", type: "checkbox" }, { labels: [
      { textContent: "" },
      { textContent: "toggle_on", childNodes: [{ nodeType: 1, textContent: "toggle_on", getAttribute: k => k === "aria-hidden" ? "true" : null }] },
    ] }),
    control("INPUT", { id: "bare", type: "checkbox" }, { labels: [{ textContent: "" }, { textContent: " " }] }),
  ];
  globalThis.getComputedStyle = (node) => ({ visibility: node.visibility });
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

  assert.deepStrictEqual(require(probePath)().noName, ["<input id=hidden-child>", "<input id=invalid>", "<input id=icon>", "<input id=bare>"]);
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

test("the DOM probe leaves images inside an aria-hidden parent out of imgNoAlt", (t) => {
  const node = (attrs, parentElement = null) => ({
    tagName: "IMG",
    parentElement,
    getAttribute: (key) => attrs[key] ?? null,
    getBoundingClientRect: () => ({ width: 20, height: 20, right: 20 }),
  });
  const hidden = node({ "aria-hidden": "true" });
  const shown = node({ "aria-hidden": "false" });
  const images = [node({}, hidden), node({}, node({}, hidden)), node({}, shown)];
  globalThis.getComputedStyle = n => ({ visibility: n === shown ? "hidden" : "visible" });
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    documentElement: { scrollWidth: 0 },
    body: { querySelectorAll: (selector) => selector === "img" ? images : [] },
    createTreeWalker: () => ({ nextNode: () => null }),
  };
  t.after(() => {
    delete globalThis.getComputedStyle;
    delete globalThis.document;
  });

  assert.strictEqual(require(probePath)().imgNoAlt, 1);
});
