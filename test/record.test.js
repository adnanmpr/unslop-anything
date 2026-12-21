"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");
const { extract } = require("../skills/unslop-anything/scripts/record.js");

const recordPath = path.join(__dirname, "..", "skills", "unslop-anything", "scripts", "record.js");
const cliPath = path.join(__dirname, "..", "cli", "install.js");
const values = (src, file) => extract(src, file).map((i) => `${i.kind} ${i.value}`).sort();

function withProject(files, fn) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "unslop-record-")));
  try {
    for (const [rel, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), text);
    }
    return fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const run = (root, args, script = recordPath) => spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: "utf8" });

test("record uses the effective literal destination of object-valued router links", () => {
  assert.deepStrictEqual(
    values(`<nav>
  <Link to={{ path: "/old", "path": "/new" }} />
  <Link to={{ pathname: "/old-computed", pathname: routeName }} />
  <Link to={{ pathname: "/old-shorthand", pathname }} />
  <Link to={{ pathname: "/old-spread", ...defaults }} />
  <Link to={{ pathname: "/old-key", [key]: dynamic }} />
  <Link to={{ ...defaults, pathname: "/explicit" }} />
</nav>`, "Nav.tsx"),
    ["link /explicit", "link /new"],
  );
});

test("record does not guess destinations from competing link keys or later generator writes", () => {
  const tsx = `const view = <nav>
    <Link to={{ name: currentName, path: "/not-a-fallback" }} />
    <Link to={{ pathname: "/also-ambiguous", path: currentPath }} />
    <Link to={{ path: "/one-choice", pathname: "/another-choice" }} />
    <Link to={{ pathname: "/overwritten", *pathname() { yield "next"; } }} />
    <Link to={{ pathname: "/async-overwritten", async *"pathname"() { yield "next"; } }} />
    <Link to={{ pathname: "/computed-overwrite", *[key]() { yield "next"; } }} />
    <Link to={{ *pathname() { yield "next"; }, pathname: "/literal" }} />
  </nav>;`;
  assert.deepStrictEqual(values(tsx, "Nav.tsx"), ["link /literal"]);
  const vue = `<RouterLink :to="{ path: '/maybe', name: activeRoute }" />`;
  assert.deepStrictEqual(values(vue, "Nav.vue"), []);
});

test("record sees real JSX in template substitutions without scanning raw template text", () => {
  const tsx = [
    'const view = `<Link to={{ path: "/raw" }} /> path: "/raw-route"',
    '  \\${render(<Link to={{ path: "/escaped" }} />)}',
    '  ${render(<Link to={{ path: "/rendered" }} />)}',
    '  ${render(`// translated nested ${render(<Link to={{ path: "/nested" }} />)}`)}',
    '  ${render(/* <Link to={{ path: "/comment" }} /> */ null)}',
    '  ${format({ path: "/real-route" })}`;',
    'const after = /* rendered outside a template */ <Link to={{ path: "/after" }} />;',
  ].join("\n");
  assert.deepStrictEqual(values(tsx, "Nav.tsx"), [
    "link /after", "link /nested", "link /rendered", "route /real-route",
  ]);
});

test("record preserves screen routes whose JSX receiver starts with an underscore or dollar sign", () => {
  const tsx = `const view = <_Stack.Navigator>
    <_Stack.Screen name="Orders" />
    <$Stack.Screen name={"Settings"} />
    {"<$Stack.Screen name='Example' />"}
  </_Stack.Navigator>;`;
  assert.deepStrictEqual(values(tsx, "Nav.tsx"), ["route Orders", "route Settings"]);
});

test("record finds real nested JSX links, not examples written in strings", () => {
  assert.deepStrictEqual(
    values(`const example = '<Link to={{ path: "/example" }} />';
const view = <Layout
  header={enabled ? <Link to={{ path: "/settings" }}>Settings</Link> : null}
  footer={'<Link to={{ path: "/example-prop" }} />'}
  extra={<Card action={<Link href={{ pathname: "/nested" }} />} />}
/>;
const real = <Link to={{ path: "/real" }} />;`, "Nav.tsx"),
    ["link /nested", "link /real", "link /settings"],
  );
});

test("record visits JSX in every braced prop, including links surrounded by quoted prose", () => {
  const source = `const view = <Layout
  first={<Card extra={<Link href={{ pathname: "/first" }} />} />}
  title="<Link href={{ pathname: '/fake-attribute' }} />"
  second={<p>Open "<Link to={{ path: '/second' }}>Settings</Link>" now.</p>}
  third={enabled && <><Link to={{ name: 'third' }} /></>}
  example={'<Link to={{ path: "/fake-string" }} />'}
/>;`;
  assert.deepStrictEqual(values(source, "Nav.tsx"), ["link /first", "link /second", "link third"]);
});

test("record skips regex text when finding JavaScript routes and JSX tags", () => {
  const js = `const re = /'/; const routes = [{ path: "/real" }]; const fake = /path: "fake"/;`;
  assert.deepStrictEqual(values(js, "router.js"), ["route /real"]);
  const tsx = `const re = /['"}]/; const view = <Link to={{ path: '/real' }} />;`;
  assert.deepStrictEqual(values(tsx, "Nav.tsx"), ["link /real"]);
});

test("record ignores regex braces in object-valued link expressions", () => {
  const vue = `<RouterLink :to="{ path: '/vue', query: { q: /[}]/.source } }" />`;
  assert.deepStrictEqual(values(vue, "Nav.vue"), ["link /vue"]);
  const tsx = `const view = <Link to={{ path: '/jsx', query: { q: /}/.source, n: 6 / 3 } }} />;`;
  assert.deepStrictEqual(values(tsx, "Nav.tsx"), ["link /jsx"]);
});

test("record does not treat computed link object paths as route definitions", () => {
  assert.deepStrictEqual(
    values(`<nav>
  <Link to={enabled ? { path: "/a" } : { path: "/b" }} />
  <Link to={wrap({ path: "/c" })} />
</nav>
const routes = [{ path: "/real" }, { path: "/users/" + id }];`, "Nav.tsx"),
    ["route /real"],
  );
  assert.deepStrictEqual(
    values(`<template>
  <RouterLink :to="enabled ? { path: '/a' } : { path: '/b' }" />
  <RouterLink v-bind:href="wrap({ path: '/c' })" />
</template>
<script>const routes = [{ path: '/real' }];</script>`, "Nav.vue"),
    ["route /real"],
  );
});

test("record reads links, fields, handlers, test ids, ids and routes in web markup and components", () => {
  assert.deepStrictEqual(
    values('<button onclick="toggle()">x</button>\n<a href="/x" data-testid="nav-x" @click.prevent="go(1)">y</a>\n<input name="email" id="e">\n', "a.html"),
    ["field email", "handler @click.prevent go", "handler onclick toggle", "id e", "link /x", "testid nav-x"],
  );
  assert.deepStrictEqual(
    values('<Button onClick={() => save(id)} testID="save">Save</Button>\n<Route path="/orders" element={<Orders />} />\nrouter.push("/home");\n<input {...register("city")} />\n', "a.tsx"),
    ["field city", "handler onClick save", "link /home", "route /orders", "testid save"],
  );
  // #1774: preserve static link targets in Vue and JSX route objects, not nested or computed keys.
  assert.deepStrictEqual(
    values(`<template>
  <RouterLink :to="{ name: 'orders' }">Orders</RouterLink>
  <RouterLink v-bind:to="{ query: { name: 'wrong' }, path: '/about' }">About</RouterLink>
  <RouterLink to="/help">Help</RouterLink>
  <RouterLink :href='{ "path": "/contact" }'>Contact</RouterLink>
  <RouterLink :to="{ name: routeName, query: { path: '/ignored' } }">Dynamic</RouterLink>
  <RouterLink data-to="{ name: 'not-a-link' }">Other</RouterLink>
</template>`, "Nav.vue"),
    ["link /about", "link /contact", "link /help", "link orders"],
  );
  assert.deepStrictEqual(
    values(`<nav>
  <Link href={{ pathname: "/pricing", query: { plan: "pro" } }}>Pricing</Link>
  <Link to={{ pathname: "/cart" }}>Cart</Link>
  <Link href="/blog">Blog</Link>
  <Link to={"/users/" + id}>Computed</Link>
  <a href={"/orders/" + id}>Computed</a>
  <Link href={{ pathname: "/users/" + id }}>Dynamic</Link>
  <Link href={{ query: { pathname: "/ignored" } }}>Nested</Link>
  <Link href={{ pathname: "/ignored", } || { pathname: "/also-ignored" }}>Not a literal object</Link>
  <Link href={enabled ? { pathname: "/ignored" } : fallback}>Conditional</Link>
</nav>
const routes = [{ path: "/real-route" }];`, "Nav.tsx"),
    ["link /blog", "link /cart", "link /pricing", "route /real-route"],
  );
  // #1626: a leading preventDefault()/stopPropagation() on the parameter names the call after it.
  assert.deepStrictEqual(
    values('<form onSubmit={(e) => { e.preventDefault(); login(); }}>x</form>\n<button onClick={(event) => { event.stopPropagation(); remove(id); }}>x</button>\n<a onClick={function (evt) { evt.preventDefault()\n  open(); }}>x</a>\n', "a.tsx"),
    ["handler onClick open", "handler onClick remove", "handler onSubmit login"],
  );
  // Only a call on the handler's own parameter is skipped, and `?.` is read too.
  assert.deepStrictEqual(values('<form onSubmit={(e) => { form.preventDefault(); save(); }}>x</form>\n', "a.tsx"), ["handler onSubmit form.preventDefault"]);
  assert.deepStrictEqual(values('<form onSubmit={(e: FormEvent) => { e?.preventDefault(); login(); }}>x</form>\n', "a.tsx"), ["handler onSubmit login"]);
  assert.deepStrictEqual(values('<form onSubmit={e => { e.preventDefault?.(); login(); }}>x</form>\n', "a.tsx"), ["handler onSubmit login"]);
  // A body that only cancels the event still saves it, as before.
  assert.deepStrictEqual(values('<form onSubmit={(e) => { e.preventDefault(); }}>x</form>\n', "a.tsx"), ["handler onSubmit e.preventDefault"]);
  assert.deepStrictEqual(values("<button (click)=\"palette.toggle()\" [routerLink]=\"'/docs'\">x</button>\n", "a.component.html"), ["handler (click) palette.toggle", "link /docs"]);
  assert.deepStrictEqual(values("<a [href]=\"'/about'\">About</a><a [attr.href]='\"/help\"'>Help</a>\n", "a.component.html"), ["link /about", "link /help"]);
  // a bound string literal is the path, in either quote pair; an expression is not (issue #1775)
  assert.deepStrictEqual(
    values("<a [routerLink]=\"'/settings'\">Settings</a>\n<a [routerLink]='\"/billing\"'>Billing</a>\n<a [routerLink]=\"['/orders', order.id]\">This order</a>\n<a routerLink=\"/help\">Help</a>\n<a [routerLink]=\"base + '/edit'\">Edit</a>\n<a [routerLink]=\"'/a' + id\">A</a>\n", "nav.component.html"),
    ["link /billing", "link /help", "link /orders", "link /settings"],
  );
  assert.deepStrictEqual(values("<input [formControlName]=\"'email'\" />\n", "form.component.html"), ["field email"]);
  assert.deepStrictEqual(values("<input [name]=\"'email'\" /><select [attr.name]='\"plan\"'></select>\n", "form.component.html"), ["field email", "field plan"]);
  assert.deepStrictEqual(values("<template><input :name=\"'email'\" /><select v-bind:name=\"'plan'\"></select></template>\n", "Form.vue"), ["field email", "field plan"]);
  assert.deepStrictEqual(values('<template><Input v-model:value="email" /><Input v-model:modelValue.trim="name" /></template>\n', "Form.vue"), ["field email", "field name"]);
  assert.deepStrictEqual(values('<template><button :data-testid="\'save\'" /><span v-bind:data-cy="\'badge\'">x</span></template>\n', "Btn.vue"), ["testid badge", "testid save"]);
  assert.deepStrictEqual(values('<template><input :id="\'email\'" /><div v-bind:id=\'"panel"\'></div></template>\n', "Form.vue"), ["id email", "id panel"]);
  assert.deepStrictEqual(values('<div id={"row-" + id}></div>\n', "a.tsx"), []);
  assert.deepStrictEqual(values('<input [id]="\'email\'" /><div [attr.id]=\'"panel"\'></div>\n', "form.component.html"), ["id email", "id panel"]);
  // data-qa and data-e2e are test ids too, quoted, bound and unquoted (issue #1806)
  assert.deepStrictEqual(
    values('<button data-qa="pay-button">Pay</button>\n<a data-e2e="back-link">Back</a>\n<span data-testid="total">0</span>\n<button data-testid={"btn-" + id}>Computed</button>\n', "Checkout.tsx"),
    ["testid back-link", "testid pay-button", "testid total"],
  );
  assert.deepStrictEqual(
    values('<button data-qa="subscribe">Subscribe</button>\n<input data-e2e="email" />\n', "index.html"),
    ["testid email", "testid subscribe"],
  );
  assert.deepStrictEqual(values('<template><button :data-qa="\'save\'" /><span v-bind:data-e2e="\'badge\'">x</span></template>\n', "Btn.vue"), ["testid badge", "testid save"]);
  assert.deepStrictEqual(values('<button [attr.data-testid]="\'submit\'">Send</button>\n<span [attr.data-qa]=\'"total"\'>0</span>\n', "btn.component.html"), ["testid submit", "testid total"]);
  assert.deepStrictEqual(values("<button data-qa=pay>Pay</button>\n<input data-e2e=email>\n", "index.html"), ["testid email", "testid pay"]);
  // a longer or prefixed name is a different attribute, not a test id
  assert.deepStrictEqual(values('<a data-qa-extra="x" x-data-qa="y" data-e2e-extra="z">x</a>\n', "a.tsx"), []);
  assert.deepStrictEqual(values("<a data-qa-extra=x x-data-e2e=y>x</a>\n", "index.html"), []);
  // unquoted attribute values (issue #1622)
  assert.deepStrictEqual(
    values('<a href=/orders>Orders</a>\n<form action=/login>\n  <input name=email id=email>\n  <button data-testid=save>Save</button>\n</form>\n', "index.html"),
    ["field email", "id email", "link /login", "link /orders", "testid save"],
  );
  assert.deepStrictEqual(
    values("<a href=/search?q=one>x</a>\n<a class=\"x y\" href = /spaced >s</a>\n<input name=email/>\n<a href=/users/{{id}}>u</a>\n<div id=user${id}></div>\n", "index.html"),
    ["field email/", "link /search?q=one", "link /spaced"],
  );
  // the walk steps over framework attributes and quoted values, reads every target in a tag,
  // keeps a trailing slash and accepts the testID alias
  assert.deepStrictEqual(
    values('<input (input)="update($event)" name=email id=email>\n<div data-testid=primary data-cy=secondary testID=save></div>\n<a href=/docs/>d</a>\n<input title=" name=wrong " name=city>\n<a title="<b href=/nope" href=/yes>y</a>\n', "index.html"),
    ["field city", "field email", "handler (input) update", "id email", "link /docs/", "link /yes", "testid primary", "testid save", "testid secondary"],
  );
  assert.deepStrictEqual(values("<a {...props} href=/orders data-testid={id} data-cy=row>x</a>\n", "a.svelte"), ["link /orders", "testid row"]);
  // a quoted `}` inside an expression does not end it, and inherited names such as constructor are not kinds
  assert.deepStrictEqual(values('<a onclick={() => alert("}")} href=/orders>Orders</a>\n<a onclick={() => alert(`}${x}`)} {...rest} href=/tpl>T</a>\n', "a.svelte"), ["handler onclick alert", "handler onclick alert", "link /orders", "link /tpl"]);
  assert.deepStrictEqual(values("<a constructor=x toString=y __proto__=z href=/ok>x</a>\n", "index.html"), ["link /ok"]);
  assert.deepStrictEqual(values("<a href={url}>x</a>\n<a :href=url>y</a>\n<script>\nlet href = url;\nlet href=url;\nlet id=count;\nif (a<b) { let href=x; }\n</script>\n", "a.vue"), []);
  assert.deepStrictEqual(values("<a href={url}>x</a>\n", "a.svelte"), []);
  // React Navigation's screens are routes for any navigator, wherever name sits (issue #1632)
  assert.deepStrictEqual(
    values('<Stack.Navigator>\n  <Stack.Screen name="Home" component={Home} />\n  <Stack.Screen name="Profile" component={Profile} />\n</Stack.Navigator>\n<Tab.Screen component={Feed} options={{ title: "name=x" }} name="Feed" />\n<Drawer.Screen\n  name={"Settings"}\n  component={Settings}\n/>\n<RootStack.Screen options={{ name: "nope" }} name=\'Modal\' />\nconst go = () => navigation.navigate("Profile");\n', "App.tsx"),
    ["link Profile", "route Feed", "route Home", "route Modal", "route Profile", "route Settings"],
  );
  assert.deepStrictEqual(values('<Screen name="x" />\n<Stack.ScreenGroup name="g" />\n<Card name="c" />\n<Stack.Screen component={X} />\n', "App.tsx"), []);
  // the whole prop name counts (data-name is not name), and a prop may follow a braced value with no space
  assert.deepStrictEqual(
    values('<Stack.Screen data-name={<Ghost name="Ghost" />} name="Home" />\n<Stack.Screen component={Feed}name="Feed" />\n<Route data-path={<X path="/ghost" />} path="/orders" />\n<Route element={<Billing />}path="/billing" />\n', "App.tsx"),
    ["route /billing", "route /orders", "route Feed", "route Home"],
  );
  // Angular's array routerLink is read by its first quoted segment, never as `[` (issue #1623)
  assert.deepStrictEqual(
    values("<a [routerLink]=\"['/orders']\">Orders</a>\n<a [routerLink]=\"['/settings']\">Settings</a>\n<a [routerLink]=\"['/orders', id]\">Order</a>\n<a [routerLink]='[\"/billing\"]'>Billing</a>\n", "nav.component.html"),
    ["link /billing", "link /orders", "link /orders", "link /settings"],
  );
  assert.deepStrictEqual(values("<a [routerLink]=\"[base, 'edit']\">x</a>\n", "a.component.html"), []);
  // other link attributes keep values that start with `[`
  assert.deepStrictEqual(values('<a href="[guide].html">Guide</a>\n<a routerLink="[docs]">Docs</a>\n', "a.component.html"), ["link [docs]", "link [guide].html"]);
  // Alpine's x-on:click, Livewire's wire:click and Qwik's onClick$ (issue #1628); Livewire's own directives are not handlers
  assert.deepStrictEqual(
    values('<button @click="save()">Save</button>\n<button x-on:click="publish()">Publish</button>\n<form x-on:submit.prevent="send()"></form>\n<button wire:click="archive">Archive</button>\n<input wire:model="email" wire:key="row" wire:loading.attr="disabled">\n', "index.html"),
    ["handler @click save", "handler wire:click archive", "handler x-on:click publish", "handler x-on:submit.prevent send"],
  );
  assert.deepStrictEqual(values("export const Cart = component$(() => <button onClick$={() => checkout()}>Pay</button>);\n", "Cart.tsx"), ["handler onClick$ checkout"]);
  assert.deepStrictEqual(
    values('<template><a :href="\'/orders\'" /><router-link v-bind:to="\'/settings\'" /></template>\n', "Nav.vue"),
    ["link /orders", "link /settings"],
  );
  assert.deepStrictEqual(
    values('<Route element={<Orders path="/fake" />} path="/orders" />\n<Route loader={() => load()} path={"/billing"} />\n<Route title="path=\'/nope\'" path="/settings" />\n', "a.tsx"),
    ["route /billing", "route /orders", "route /settings"],
  );
  assert.deepStrictEqual(
    values('<input onChange={(e) => setEmail(e.target.value)} name="email" />\n<input type="text" /><span name="other"></span>\n', "a.tsx"),
    ["field email", "handler onChange setEmail"],
  );
  assert.deepStrictEqual(
    values('<input type="radio" bind:group={plan} />\n', "Plan.svelte"),
    ["field plan"],
  );
  const started = Date.now();
  for (const src of ["<Route ".repeat(100000), "<Route x ".repeat(60000) + ">", "<Stack.Screen ".repeat(100000), "<Tab.Screen x ".repeat(60000) + ">"]) extract(src, "a.tsx");
  assert.ok(Date.now() - started < 2000, "hostile Route tags should not stall record");
});

test("record reads htmx attributes as links (issue #1755)", () => {
  // #1794: quoted and unquoted endpoints each produce one link.
  assert.deepStrictEqual(
    values('<button hx-post=/order\u00a0history\tdata-hx-get=/cart\fdata-hx-put=/cart/\u00a0{{id}}>Pay</button>', "a.html"),
    ["link /cart", "link /order\u00a0history"],
  );
  for (const verb of ["get", "post", "put", "patch", "delete"]) {
    for (const name of [`hx-${verb}`, `data-hx-${verb}`]) {
      assert.deepStrictEqual(values(`<button ${name}=/checkout>Pay</button>`, "a.html"), ["link /checkout"]);
      assert.deepStrictEqual(values(`<button ${name}="/checkout">Pay</button>`, "a.html"), ["link /checkout"]);
    }
  }
  assert.deepStrictEqual(values('<div hx-get=/cart/{{id}} data-hx-post={url} hx-target=#list x-hx-put=/no data-hx-swap=innerHTML></div>', "a.html"), []);
  // htmx declares its request endpoint as an attribute.
  assert.deepStrictEqual(
    values('<button hx-post="/orders">Buy</button>\n<a hx-get="/cart">Cart</a>\n<form hx-put="/profile"><input name="email" /></form>\n', "a.html"),
    ["field email", "link /cart", "link /orders", "link /profile"],
  );
  assert.deepStrictEqual(values('<div hx-patch="/x"></div>\n<button hx-delete="/y">x</button>\n', "a.html"), ["link /x", "link /y"]);
  // A non-URL htmx attribute is not a link, and href still counts.
  assert.deepStrictEqual(values('<div hx-target="#x"></div>\n', "a.html"), []);
  // htmx's data- prefixed attributes are links too, and only the URL ones (issue #1767)
  assert.deepStrictEqual(
    values('<button hx-post="/orders">Buy</button>\n<button data-hx-post="/checkout">Pay</button>\n<a data-hx-get="/cart">Cart</a>\n<button data-hx-delete="/orders/1">Remove</button>\n<div data-hx-put="/p" data-hx-patch="/q"></div>\n', "index.html"),
    ["link /cart", "link /checkout", "link /orders", "link /orders/1", "link /p", "link /q"],
  );
  assert.deepStrictEqual(values('<div data-hx-target="#list" data-hx-swap="outerHTML"></div>\n<div x-data-hx-post="/no"></div>\n<div x.data-hx-post="/no"></div>\n<div x.hx-post="/no"></div>\n', "a.html"), []);
  assert.deepStrictEqual(values('<Button data-hx-post="/checkout">Pay</Button>\n', "a.tsx"), ["link /checkout"]);
  assert.deepStrictEqual(values('<a href="/orders">x</a>\n', "a.html"), ["link /orders"]);
});

test("record reads where a form posts as a link", () => {
  const forms = '<form method="post" action="/login">\n<button formAction="/drafts">Save draft</button>\n</form>\n<form action={save}></form>\n<form action={"/pay/" + id}></form>\n<form action="#"></form>\n<div data-action="open"></div>\n';
  assert.deepStrictEqual(values(forms, "a.tsx"), ["link /drafts", "link /login"]);
  assert.deepStrictEqual(values('<form action="/api/subscribe" method="POST"></form>\n', "a.html"), ["link /api/subscribe"]);
  assert.deepStrictEqual(values('<template><form :action="\'/login\'"></form><button v-bind:formAction="\'/save\'">Save</button></template>\n', "Login.vue"), ["link /login", "link /save"]);
  assert.deepStrictEqual(values('<form [action]="\'/login\'"></form><button [attr.formaction]=\'"/save"\'>Save</button>\n', "login.component.html"), ["link /login", "link /save"]);
  const started = Date.now();
  for (const src of ['<form action="'.repeat(100000), 'formAction={"/a'.repeat(100000)]) extract(src, "a.tsx");
  for (const src of ["<a " + "x=y ".repeat(50000), "<a x='".repeat(60000), "<a {".repeat(60000), '<a title="' + "<b ".repeat(80000), "<a x={" + "'a ".repeat(100000), "<a x={" + "'a' ".repeat(100000) + "} href=/x>"]) extract(src, "a.html");
  assert.ok(Date.now() - started < 2000, "hostile form actions should not stall record");
});

test("record reads router calls without picking up ordinary push and replace calls (issue #1279)", () => {
  const source = [
    'name.replace("-", "_");',
    'text.replace("a", "b");',
    'list.push("featured");',
    'router.push("/home");',
    'router.replace("/login");',
    'navigate("/orders");',
    'this.router.navigateByUrl("/x");',
    'this.router.navigate(["/y"]);',
    'this.router.createUrlTree(["/z"]);',
    'navigation.navigate("Profile");',
    'history.push("/settings");',
    'Router.push("/a");',
    'router?.push("/b");',
    'navigate({ to: "/c" });',
    'redirect({ to: "/p" });',
    'navigate({ pathname: "/q" });',
    'res.redirect({ to: "/skip" });',
    'router.push({ pathname: "/d" });',
    'router.replace({ pathname: "/e" });',
    'redirect("/f");',
    'redirect("manual");',
    'window.location.assign("/g");',
    'location.replace("/h");',
    'window.location = "/n";',
    'location = "/o";',
    'if (window.location === "/skip") {}',
    'history.pushState(null, "", "/i");',
    'window.history.replaceState({}, "", "/j");',
    'window.open("/k", "_blank");',
    'fs.open("/tmp/x");',
    'router.push({ name: "Checkout" });',
    'redirect({ to: "/users/" + id });',
    'router.push({ pathname: "/orders/" + id });',
    'window.location.assign("/users/" + id);',
    'window.location = "/users/" + id;',
    'history.pushState(null, "", "/users/" + id);',
    'window.open("/docs/" + slug, "_blank");',
    'router.push("/users/" + id);',
    'navigate("/orders/" + id);',
    'router.push({ path: "/r" });',
    'router.replace({ path: "/s" });',
  ].join("\n");
  assert.deepStrictEqual(values(source, "a.tsx"), [
    "link /a", "link /b", "link /c", "link /d", "link /e", "link /f", "link /g", "link /h", "link /home", "link /i", "link /j", "link /k", "link /login", "link /n", "link /o", "link /orders", "link /p", "link /q", "link /r", "link /s", "link /settings", "link /x", "link /y", "link /z", "link Checkout", "link Profile",
  ]);
  // SvelteKit's redirect(status, path) and Next.js's permanentRedirect (issue #1768); a variable,
  // a method on another object and a non-path string keep saving nothing
  const redirects = [
    'if (!locals.user) redirect(303, "/login");',
    "throw redirect(307, '/account');",
    'permanentRedirect("/pricing");',
    'redirect("/home");',
    "redirect(303, url);",
    'res.redirect("/x");',
    'res.redirect(301, "/y");',
    'redirect("manual");',
    'notPermanentRedirect("/z");',
    'res. redirect(301, "/w");',
    "res.\n  redirect(302, '/v');",
    'permanentRedirect("/account/" + id);',
    "redirect(303, `/u/${id}`);",
    'redirect("/t" + id as Route);',
    'redirect("/s" as Route + x);',
    'redirect(303, url as Route);',
  ].join("\n");
  assert.deepStrictEqual(values(redirects, "+page.server.ts"), ["link /account", "link /home", "link /login", "link /pricing"]);
  // a typed route cast is still the whole path (issue #1795)
  const casts = [
    'redirect("/login" as Route);',
    'permanentRedirect("/pricing" as Route);',
    'redirect("/a" as Route<"/a">);',
    'redirect("/b" as __next_route_internal_types__.RouteImpl<"/b">);',
    'redirect("/c" satisfies Route);',
    'redirect("/e" as Route<Extract<Paths, string>>);',
    'redirect("/f" as Route <"/f">);',
    'redirect("/account/" + id);',
    'redirect(303, url);',
    'redirect("/d" as Route + x);',
  ].join("\n");
  assert.deepStrictEqual(values(casts, "page.tsx"), ["link /a", "link /b", "link /c", "link /e", "link /f", "link /login", "link /pricing"]);

  // Next.js middleware: NextResponse.redirect(new URL(path, base)) (issue #1805); a variable,
  // a concatenation and another object's redirect keep saving nothing
  const middleware = [
    'return NextResponse.redirect(new URL("/login", request.url));',
    "return NextResponse.redirect(new URL('/account', req.nextUrl));",
    'return NextResponse.rewrite(new URL("/maintenance", request.url));',
    'return NextResponse.redirect(new URL(next, request.url));',
    'return NextResponse.redirect(new URL("/account/" + id, request.url));',
    'res.redirect("/x");',
  ].join("\n");
  assert.deepStrictEqual(values(middleware, "middleware.ts"), ["link /account", "link /login", "link /maintenance"]);

  // Flutter's Navigator and go_router (issue #1354)
  const dart = [
    "Navigator.pushNamed(context, '/settings');",
    "Navigator.of(context).pushNamed('/billing');",
    "Navigator.pushReplacementNamed(context, '/login');",
    "Navigator.restorablePushReplacementNamed(context, '/home');",
    "Navigator.of(context).restorablePushNamedAndRemoveUntil('/start', (route) => false);",
    "Navigator.restorablePopAndPushNamed(context, '/help');",
    "Navigator.restorablePushReplacementNamed<void, void>(context, '/typed');",
    "Navigator.restorablePushReplacementNamed<Map<String, List<int>>, void>(this.context, r'/nested');",
    "Navigator.restorablePushReplacementNamed<\n  Map<String, List<int>>,\n  void\n>(\n" + " ".repeat(512) + "context,\n  '/multiline',\n);",
    "Navigator.restorablePushReplacementNamed(context, '/user/$id');",
    "Navigator.restorablePushReplacementNamed(context, '/user/${id}');",
    "Navigator.restorablePushReplacementNamed(context, '/account' '/settings');",
    "context.go('/profile');",
    "context.push('/orders');",
    "GoRouter.of(context).go('/cart');",
    "context.goNamed('checkout');",
    "GoRouter.of(context).pushNamed('details');",
    "items.push('featured');",
    "stream.go('/nope');",
  ].join("\n");
  assert.deepStrictEqual(values(dart, "a.dart"), [
    "link /billing", "link /cart", "link /help", "link /home", "link /login", "link /multiline", "link /nested", "link /orders", "link /profile", "link /settings", "link /start", "link /typed", "link checkout", "link details",
  ]);
  // GetX's named navigation (issue #1769); Get.to takes a widget, and another object's toNamed is not GetX
  const getx = [
    "ElevatedButton(onPressed: () => Get.toNamed('/settings'), child: Text('Settings'))",
    "TextButton(onPressed: () => Get.offAllNamed('/login'), child: Text('Log out'))",
    'Get.offNamed("/home", arguments: user);',
    "Get.offAndToNamed<void>('/cart');",
    "Get.to(SettingsPage());",
    "Get.toNamed(route);",
    "nav.Get.toNamed('/nope');",
    "router.toNamed('/nope');",
    "Get.toNamed<List<String>>('/tags');",
    "nav. Get.toNamed('/nope');",
    "Get.toNamed('/user/$id');",
    "Get.toNamed('/account' '/nope');",
  ].join("\n");
  assert.deepStrictEqual(values(getx, "settings_button.dart").filter((v) => v.startsWith("link ")), ["link /cart", "link /home", "link /login", "link /settings", "link /tags"]);

  // Angular's route config preserves literal redirect destinations separately from route paths (#1801).
  const angularRoutes = [
    'import { Routes } from "@angular/router";',
    'export const routes: Routes = [',
    '  { path: "", redirectTo: "/orders", pathMatch: "full" },',
    '  { path: "orders", component: OrdersComponent },',
    '  { path: "old-orders", "redirectTo": "orders" },',
    "  { redirectTo: '/new' },",
    '  { redirectTo: `/user/${id}` },',
    '  { redirectTo: "/computed/" + id },',
    '  { redirectTo: redirectForUser },',
    '  { emailRedirectTo: "/email" },',
    '];',
    "// { redirectTo: '/comment' }",
    "const example = \"{ redirectTo: '/example' }\";",
  ].join("\n");
  assert.deepStrictEqual(values(angularRoutes, "app.routes.ts"), [
    "link /new", "link /orders", "link orders", "route old-orders", "route orders",
  ]);

  const started = Date.now();
  for (const src of ["Navigator.of(".repeat(100000), "Navigator.of(" + "a".repeat(500000), "context.go(".repeat(100000), "Navigator . of ( x ) . pushNamed ( a , ".repeat(30000)]) extract(src, "a.dart");
  assert.ok(Date.now() - started < 2000, "hostile router calls should not stall record");
});

test("record ignores Angular-looking text inside a regex literal (issue #1801)", () => {
  assert.deepStrictEqual(values("const pattern = /{ redirectTo: 'orders' }/;", "app.routes.ts"), []);
});

test("record keeps Angular redirects after a regex containing a quote (issue #1801)", () => {
  assert.deepStrictEqual(values('const quote = /"/; const routes = [{ redirectTo: "/orders" }];', "app.routes.ts"), ["link /orders"]);
});

test("record keeps Angular redirects after regex character classes and division (issue #1801)", () => {
  assert.deepStrictEqual(values('const quote = /["/]/g; const ratio = total / count; const routes = [{ redirectTo: "/cart" }];', "app.routes.ts"), ["link /cart"]);
});

test("record keeps static Angular route destinations separate from settings (issue #1801)", () => {
  const file = "app.routes.ts";
  const source = [
    'import { Routes, provideRouter, RouterModule } from "@angular/router";',
    'const settings = { redirectTo: "/release-notes" };',
    'export const routes: Routes = [',
    '  { path: "", redirectTo: "/orders" as const, data: { redirectTo: "/tooltip" } },',
    '  { path: "nested", children: [{ path: "", redirectTo: "/nested-home" }] },',
    '];',
    'provideRouter([{ path: "profile", redirectTo: "/account" }]);',
    'RouterModule.forChild([{ path: "legacy", redirectTo: "/home" }]);',
  ].join("\n");

  withProject({ [file]: source }, (root) => {
    const result = run(root, ["."]);
    assert.strictEqual(result.status, 0, result.stderr);
    const record = JSON.parse(fs.readFileSync(path.join(root, ".unslop-anything/wiring.json"), "utf8"));
    const links = record.items.filter((item) => item.kind === "link").map((item) => item.value).sort();
    assert.deepStrictEqual(links, ["/account", "/home", "/nested-home", "/orders"]);

    fs.writeFileSync(path.join(root, file), source.replace('redirectTo: "/release-notes"', 'theme: "light"'));
    const unchanged = run(root, ["--check", "."]);
    assert.strictEqual(unchanged.status, 0, unchanged.stdout + unchanged.stderr);

    fs.writeFileSync(path.join(root, file), source.replace('"/orders"', '"/new-orders"'));
    const changed = run(root, ["--check", ".", "--json"]);
    assert.strictEqual(changed.status, 2, changed.stdout + changed.stderr);
    assert.deepStrictEqual(JSON.parse(changed.stdout).missing.map((item) => item.value), ["/orders"]);
  });
});

test("record recognizes aliased Angular Routes imports, not settings types (issue #1801)", () => {
  const file = "feature.ts";
  const source = [
    'import type { Routes as AngularRoutes } from "@angular/router";',
    'import { provideRouter, type Routes as ChildRoutes } from "@angular/router";',
    'import type { Routes as SettingsRoutes } from "./settings";',
    'const redirects: AngularRoutes = [{ path: "", redirectTo: "/orders" }];',
    'const childRedirects: ChildRoutes = [{ path: "old", redirectTo: "/details" }];',
    'const settings: SettingsRoutes = [{ redirectTo: "/settings-help" }];',
    'provideRouter(redirects);',
  ].join("\n");
  const settings = [
    'import type { Routes as AngularRoutes } from "./preferences";',
    'const routes: AngularRoutes = [{ redirectTo: "/preferences-help" }];',
  ].join("\n");

  withProject({ [file]: source, "settings.routes.ts": settings }, (root) => {
    const result = run(root, ["."]);
    assert.strictEqual(result.status, 0, result.stderr);
    const record = JSON.parse(fs.readFileSync(path.join(root, ".unslop-anything/wiring.json"), "utf8"));
    assert.deepStrictEqual(record.items.filter((item) => item.kind === "link").map((item) => item.value).sort(), [
      "/details", "/orders",
    ]);

    fs.writeFileSync(path.join(root, file), source.replace('"/orders"', '"/current-orders"'));
    const check = run(root, ["--check", ".", "--json"]);
    assert.strictEqual(check.status, 2, check.stdout + check.stderr);
    assert.deepStrictEqual(JSON.parse(check.stdout).missing.map((item) => item.value), ["/orders"]);
  });
});

test("record keeps Angular redirects after division following a member or a newline (issue #1801)", () => {
  const routes = 'const routes = [{ path: "", redirectTo: "/orders" }];';
  for (const ratio of ['const ratio = totals.return / count; ', 'const ratio = total\n / count; ']) {
    assert.deepStrictEqual(values(ratio + routes, "app.routes.ts"), ["link /orders"]);
  }
});

test("record reads Nuxt's navigateTo and SvelteKit's goto as links", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('const go = () => navigateTo("/checkout");\n', "pages/cart.vue"), ["/checkout"]);
  assert.deepStrictEqual(links('await navigateTo("/login", { replace: true });\n', "middleware/auth.ts"), ["/login"]);
  assert.deepStrictEqual(links('<script>\n  import { goto } from "$app/navigation";\n  const go = () => goto("/checkout");\n</script>\n', "Cart.svelte"), ["/checkout"]);

  // A goto that is not SvelteKit's, and a longer name, stay out
  assert.deepStrictEqual(links('const go = () => goto("/checkout");\n', "cart.ts"), []);
  assert.deepStrictEqual(links('vm.navigateToPage("/x");\n', "cart.ts"), []);
  const started = Date.now();
  for (const src of ["navigateTo(".repeat(100000), '"$app/navigation" ' + "goto(".repeat(100000), '"$app/navigation" goto(' + "a".repeat(500000)]) extract(src, "a.ts");
  assert.ok(Date.now() - started < 2000, "hostile navigation calls should not stall record");
});

test("record reads native handlers, test tags and routes", () => {
  // The hostile-input budgets count this process's CPU time, as the issue #1560 test does, so time
  // the runner spends on other test files does not count against them (issue #1780).
  const cpuMs = (started) => {
    const { user, system } = process.cpuUsage(started);
    return (user + system) / 1000;
  };
  assert.deepStrictEqual(values('Button(action: save) { Text("Save") }\n.accessibilityIdentifier("saveButton")\n.onTapGesture { viewModel.open() }\n', "a.swift"), ["handler action save", "handler onTapGesture viewModel.open", "testid saveButton"]);
  assert.deepStrictEqual(values('saveButton.accessibilityIdentifier = "loginButton"\n', "a.swift"), ["testid loginButton"]);
  assert.deepStrictEqual(values('Text("Hi").accessibility(identifier: "greetingText")\n', "a.swift"), ["testid greetingText"]);
  // UIKit's addTarget and UIBarButtonItem take action: #selector(...), recorded by method name (issue #1630)
  assert.deepStrictEqual(
    values('loginButton.addTarget(self, action: #selector(logIn), for: .touchUpInside)\nforgotButton.addTarget(self, action: #selector(resetPassword(_:)), for: .touchUpInside)\nsignUp.addTarget(self, action:#selector( self.logIn ), for: .touchUpInside)\nnavigationItem.rightBarButtonItem = UIBarButtonItem(barButtonSystemItem: .save, target: self, action: #selector(LoginViewController.save(_:)))\nlet close = Button(action: dismiss) { Text("Close") }\nlet unused = #selector(other)\n', "LoginViewController.swift"),
    ["handler action dismiss", "handler action logIn", "handler action logIn", "handler action resetPassword", "handler action save"],
  );
  // Android XML records declared view ids, plain methods and data binding handlers (issues #1636, #1776).
  assert.deepStrictEqual(
    values(`<layout xmlns:android="http://schemas.android.com/apk/res/android">
    <LinearLayout>
        <EditText android:id="@+id/email" android:hint="Email" />
        <Button android:id="@+id/login_button" android:onClick="@{() -> viewModel.logIn()}" />
        <Button android:id="@+id/sign_up" android:onClick='@{viewModel::onSignUp}' />
        <Button android:onClick="@{ (view) -&gt; viewModel.onDetails(view.getId(), &quot;(&quot;) }" />
        <Button android:onClick="@{view -&gt; viewModel.onBare(view)}" />
        <Button android:onClick="@{() -&gt; viewModel.save(&#34;(&#34;)}" />
        <Button android:onClick="@{() -&gt; viewModel.saveHex(&#x22;(&#x22;)}" />
        <Button android:onClick="@{&#32;view -&gt; viewModel.onRetry(view)&#32;}" />
        <Button android:onClick="@{&#x20;viewModel::onReset&#x9;}" />
        <Button android:id="@+id/help" android:onClick="openHelp" />
        <Button android:onClick="@{() -> viewModel.show() ? viewModel.open() : void}" />
        <Button android:onClick="@{viewModel.clickEnabled}" />
        <TextView android:id = "@id/title" app:layout_constraintTop_toBottomOf="@id/email" tools:onClick="@{viewModel::nope}" />
        <ListView android:id="@android:id/list" />
        <!-- <Button android:id="@+id/old" android:onClick="@{() -> viewModel.obsolete()}" /> -->
    </LinearLayout>
</layout>
`, "res/layout/activity_login.xml"),
    ["handler android:onClick openHelp", "handler android:onClick viewModel.logIn", "handler android:onClick viewModel.onBare", "handler android:onClick viewModel.onDetails", "handler android:onClick viewModel.onRetry", "handler android:onClick viewModel.save", "handler android:onClick viewModel.saveHex", "handler android:onClick viewModel::onReset", "handler android:onClick viewModel::onSignUp", "id email", "id help", "id login_button", "id sign_up", "id title"],
  );
  assert.deepStrictEqual(values('ElevatedButton(onPressed: _submit, key: Key("submit"), child: Text("Go"))\nGoRoute(path: "/home")\ncontext.go("/users/" + id)\nNavigator.pushNamed(context, "/orders/" + id)\n', "a.dart"), ["handler onPressed _submit", "route /home", "testid submit"]);
  // GetX's route list: GetPage's own name: string, before or after page:, not constants, interpolation or other name: args (issue #1796)
  assert.deepStrictEqual(
    values("class AppPages {\n  static final routes = [\n    GetPage(name: '/home', page: () => const HomePage()),\n    GetPage(name: '/settings', page: () => const SettingsPage()),\n    GetPage(page: () => const LoginPage(), name: '/login'),\n    GetPage(name: Routes.cart, page: () => Cart()),\n    GetPage(name: '/user/$id', page: () => User()),\n    GetPage<Home>(name: \"/typed\", page: () => Home(items: [FormBuilderTextField(name: 'inner')])),\n  ];\n}\nFormBuilderTextField(name: 'email')\n", "app_pages.dart"),
    ["route /home", "route /login", "route /settings", "route /typed"],
  );
  // Flutter's named route table: the map's own string keys, not strings inside a builder (issue #1634)
  assert.deepStrictEqual(
    values("MaterialApp(\n  routes: {\n    '/': (context) => const HomePage(),\n    '/settings': (context) => const SettingsPage(),\n  },\n)\nTextButton(onPressed: () => Navigator.pushNamed(context, '/settings'), child: Text('Settings'))\n", "main.dart"),
    ["handler onPressed Navigator.pushNamed", "link /settings", "route /", "route /settings"],
  );
  assert.deepStrictEqual(
    values("CupertinoApp(routes: <String, WidgetBuilder>{\n  \"/orders\": (context) => OrdersPage(tabs: {'nope': 1}),\n  r'/raw': (_) => Raw(),\n  '/user/$id': (_) => User(),\n  Routes.home: (_) => Home(),\n  '/about': (c) { return Text('/inner: x'); },\n})\nfinal counts = {'a': 1};\n", "main.dart"),
    ["route /about", "route /orders", "route /raw"],
  );
  // builder strings can't start a table or move its braces, keys may be triple-quoted, spaced before the colon,
  // or raw with a literal `$`, and a table longer than 4000 characters is still read
  assert.deepStrictEqual(
    values("MaterialApp(routes: {\n  '/': (_) => Text(\"routes: {'/fake': ignored}\"),\n  '/open': (_) => Text('{'),\n  '/close': (_) => Text('}'),\n  '/path': (_) => Text(r'C:\\'),\n  '''/triple''': (_) => Triple(),\n  '/spaced'" + " ".repeat(60) + ": (_) => Spaced(),\n  r'/price/$usd': (_) => Usd(),\n  '/price/$eur': (_) => Eur(),\n  '/long': (_) => Text('" + "x".repeat(5000) + "'),\n  '/last': (_) => Last(),\n})\n", "main.dart"),
    ["route /", "route /close", "route /last", "route /long", "route /open", "route /path", "route /price/$usd", "route /spaced", "route /triple"],
  );
  // a Flutter key with a type argument is a test id too (issue #1770); a key with no string is not
  assert.deepStrictEqual(
    values("TextField(key: const ValueKey('email'))\nTextField(key: const ValueKey<String>('password'))\nElevatedButton(key: ValueKey<String>('submit'), onPressed: _submit, child: Text('Log in'))\nTile(key: ValueKey< String >(\"card\"))\nTile(key: const ValueKey<String>(\n  'row',\n))\nTile(key: ValueKey<int>(order.id))\nTile(key: ValueKey(order.id))\n", "login.dart"),
    ["handler onPressed _submit", "testid card", "testid email", "testid password", "testid row", "testid submit"],
  );
  assert.deepStrictEqual(values('const label = ValueKey<String>("hello");\n', "a.tsx"), []);
  assert.deepStrictEqual(values('composable("orders") { }\nButton(onClick = { viewModel.pay() }, modifier = Modifier.testTag("pay"))\nBox(Modifier.semantics { testTag = "summary" })\n', "a.kt"), ["handler onClick viewModel.pay", "route orders", "testid pay", "testid summary"]);
  assert.deepStrictEqual(values('dialog("confirm") { }\nbottomSheet(route = "filters") { }\n', "Nav.kt"), ["route confirm", "route filters"]);
  assert.deepStrictEqual(values('composable("users/" + id) { }\ndialog("orders/" + id) { }\n', "Nav.kt"), []);
  assert.deepStrictEqual(values('dialog("Are you sure?");\n', "a.tsx"), []);
  const testTagStarted = process.cpuUsage();
  for (const src of ['testTag = "'.repeat(100000), "accessibilityIdentifier = " + "a".repeat(500000)]) extract(src, "a.kt");
  assert.ok(cpuMs(testTagStarted) < 2000, "hostile test tag assignments should not stall record");
  // a Kotlin method reference keeps its method (issue #1412)
  const refs = "Button(onClick = vm::save) { }\nButton(onClick = ::logOut) { }\nButton(onClick = { vm.reset() }) { }\n";
  assert.deepStrictEqual(values(refs, "a.kt"), ["handler onClick ::logOut", "handler onClick vm.reset", "handler onClick vm::save"]);
  const refsStarted = process.cpuUsage();
  for (const src of ["onClick = ::".repeat(100000), "onClick = " + "a.".repeat(200000) + "::x", "onClick = vm::".repeat(100000)]) extract(src, "a.kt");
  assert.ok(cpuMs(refsStarted) < 2000, "hostile method references should not stall record");
  // Compose fields, switches and dialogs (issue #1433)
  const compose = "OutlinedTextField(value = vm.email, onValueChange = { vm.updateEmail(it) })\nSwitch(checked = vm.alerts, onCheckedChange = { vm.toggleAlerts(it) })\nAlertDialog(onDismissRequest = onDismiss, confirmButton = {})\n";
  assert.deepStrictEqual(values(compose, "a.kt"), ["handler onCheckedChange vm.toggleAlerts", "handler onDismissRequest onDismiss", "handler onValueChange vm.updateEmail"]);
  // Each hostile input is measured on its own: the six together shared one 2000 ms budget, and one
  // of them (onCheckedChange) took 40% of it, so a slow runner failed the group (issue #1793).
  const composeInputs = {
    "onValueChange": "onValueChange = ".repeat(100000),
    "onCheckedChange": "onCheckedChange = { ".repeat(50000),
    "onDismissRequest": "onDismissRequest = " + "a".repeat(500000),
    "Modifier.clickable": "Modifier.clickable(".repeat(100000),
    "onLongClick": "onLongClick(".repeat(100000),
    "x.clickable": 'x.clickable("'.repeat(100000),
  };
  for (const [name, src] of Object.entries(composeInputs)) {
    const started = process.cpuUsage();
    extract(src, "a.kt");
    assert.ok(cpuMs(started) < 2000, `hostile Compose input ${name} should not stall record`);
  }
  // Compose Modifier.clickable's trailing lambda and combinedClickable's onLongClick (issue #1555)
  const clickable = "Row(Modifier.clickable { vm.open() }) { Text(\"Order 42\") }\nBox(Modifier.combinedClickable(onClick = { vm.open() }, onLongClick = { vm.showMenu() }))\n";
  assert.deepStrictEqual(values(clickable, "a.kt"), ["handler clickable vm.open", "handler onClick vm.open", "handler onLongClick vm.showMenu"]);
  // the named onClick form is saved once, as onClick, not again as clickable
  assert.deepStrictEqual(values("Row(Modifier.clickable(onClick = { vm.open() })) { }\nRow(Modifier.clickable(enabled = true, onClick = { vm.open() })) { }\n", "a.kt"), ["handler onClick vm.open", "handler onClick vm.open"]);
  // a conditional body names the call inside it, not the if (issue #1555)
  const conditional = "Row(Modifier.clickable { if (enabled) { vm.open() } })\nBox(Modifier.combinedClickable(onClick = { vm.open() }, onLongClick = { if (canShow(order)) vm.showMenu() }))\n";
  assert.deepStrictEqual(values(conditional, "a.kt"), ["handler clickable vm.open", "handler onClick vm.open", "handler onLongClick vm.showMenu"]);
  // clickable as a plain name is not the Modifier call, so it stays quiet (issue #1555)
  assert.deepStrictEqual(values("fun Row(clickable: Boolean) {}\nval clickable: Boolean = true\n", "a.kt"), []);
  // nested parens in the argument list still reach the trailing lambda (issue #1555)
  assert.deepStrictEqual(values("Row(Modifier.clickable(enabled = canClick()) { vm.open() })\nRow(Modifier.clickable(enabled = canClick(), onClick = { vm.open() }))\nRow(Modifier.clickable(enabled = canClick(), onClickLabel = \"Open\") { vm.open() })\n", "a.kt"), ["handler clickable vm.open", "handler clickable vm.open", "handler onClick vm.open"]);
  // Android View click listeners, as a trailing lambda or a listener argument (issue #1772)
  const views = "binding.loginButton.setOnClickListener { viewModel.logIn() }\nbinding.forgot.setOnLongClickListener { viewModel.showHelp(); true }\nbinding.signUp.setOnClickListener(::openSignUp)\nbinding.row.setOnClickListener { v -> viewModel.open(v.id) }\nbinding.card.setOnClickListener { _: View -> openCard() }\nbinding.close.setOnClickListener(null)\nbinding.keep.setOnLongClickListener { true }\nbinding.share.setOnClickListener({ v -> viewModel.share(v) })\nbinding.rate.setOnClickListener(View.OnClickListener { viewModel.rate() })\nval tip = \"Tap .setOnClickListener { fake() } to wire it\"\nbinding.save.setOnClickListener { viewModel.save(\"}\") }\nbinding.done.setOnClickListener { viewModel.done() }\nfun setOnClickListener(l: Listener) {}\n";
  assert.deepStrictEqual(values(views, "LoginActivity.kt"), ["handler setOnClickListener ::openSignUp", "handler setOnClickListener openCard", "handler setOnClickListener viewModel.done", "handler setOnClickListener viewModel.logIn", "handler setOnClickListener viewModel.open", "handler setOnClickListener viewModel.rate", "handler setOnClickListener viewModel.save", "handler setOnClickListener viewModel.share", "handler setOnLongClickListener viewModel.showHelp"]);
  assert.deepStrictEqual(
    values("binding.alerts.setOnCheckedChangeListener { _, isChecked -> viewModel.setAlerts(isChecked) }\nbinding.darkMode.setOnCheckedChangeListener(::onDarkModeChanged)\nbinding.disabled.setOnCheckedChangeListener(null)\n", "SettingsActivity.kt"),
    ["handler setOnCheckedChangeListener ::onDarkModeChanged", "handler setOnCheckedChangeListener viewModel.setAlerts"],
  );
  for (const source of [
    "binding.a.setOnCheckedChangeListener(android.widget.CompoundButton.OnCheckedChangeListener({ _, checked -> viewModel.setAlerts(checked) }))",
    "binding.b.setOnCheckedChangeListener() { _, checked -> viewModel.setAlerts(checked) }",
    "binding.c.setOnCheckedChangeListener(CompoundButton.OnCheckedChangeListener({ _, checked -> viewModel.setAlerts(checked) }))",
    "binding.d.setOnCheckedChangeListener label@{ _, checked -> viewModel.setAlerts(checked) }",
    "binding.e.setOnCheckedChangeListener { _, checked -> if (!checked) return@setOnCheckedChangeListener\n viewModel.setAlerts(checked) }",
    "binding.f.setOnCheckedChangeListener(label@{ _, checked -> viewModel.setAlerts(checked) })",
    "binding.g.setOnCheckedChangeListener() label@{ _, checked -> viewModel.setAlerts(checked) }",
    "binding.h.setOnCheckedChangeListener(CompoundButton.OnCheckedChangeListener(label@{ _, checked -> viewModel.setAlerts(checked) }))",
    "binding.i.setOnCheckedChangeListener(CheckedCallback { _, checked -> viewModel.setAlerts(checked) })",
  ]) {
    assert.deepStrictEqual(values(source, "SettingsActivity.kt"), ["handler setOnCheckedChangeListener viewModel.setAlerts"], source);
  }
  assert.deepStrictEqual(
    values("binding.darkMode.setOnCheckedChangeListener(CompoundButton.OnCheckedChangeListener(::onDarkModeChanged))\nbinding.a.setOnClickListener(OnClickListenerForSave)\nbinding.b.setOnClickListener(listener)\n{ unrelated() }", "SettingsActivity.kt"),
    ["handler setOnCheckedChangeListener ::onDarkModeChanged", "handler setOnClickListener OnClickListenerForSave", "handler setOnClickListener listener"],
  );
  const viewsStarted = process.cpuUsage();
  for (const src of [".setOnClickListener {".repeat(100000), ".setOnClickListener(".repeat(100000), ".setOnLongClickListener { " + "a -> ".repeat(100000)]) extract(src, "a.kt");
  const viewsCpu = process.cpuUsage(viewsStarted);
  assert.ok(viewsCpu.user + viewsCpu.system < 2_000_000, "hostile View click listeners should not stall record");
  // a Dart closure handler names its callee after the parameter list (issue #1355)
  const closures = "ElevatedButton(onPressed: () => _save())\nElevatedButton(onPressed: () { _cancel(); })\nGestureDetector(onTap: () => widget.onOpen(order))\nElevatedButton(onPressed: null)\n";
  assert.deepStrictEqual(values(closures, "a.dart"), ["handler onPressed _cancel", "handler onPressed _save", "handler onTap widget.onOpen"]);
  // Flutter's onFieldSubmitted, onSaved and onRefresh, closure parameters skipped (issue #1557)
  const forms = "TextFormField(\n  onFieldSubmitted: (_) => _submit(),\n  onSaved: (value) => _saveEmail(value),\n)\nRefreshIndicator(onRefresh: _reload, child: list)\nElevatedButton(onPressed: _submit, child: Text('Sign up'))\nTextFormField(onSaved: (a, b) => _pair(a, b))\nTextFormField(onSaved: (value) { _store(value); })\nRefreshIndicator(onRefresh: () async { await _load(); }, child: list)\n";
  assert.deepStrictEqual(values(forms, "a.dart"), ["handler onFieldSubmitted _submit", "handler onPressed _submit", "handler onRefresh _load", "handler onRefresh _reload", "handler onSaved _pair", "handler onSaved _saveEmail", "handler onSaved _store"]);
  // GestureDetector's onDoubleTap, TextField's onEditingComplete, PopupMenuButton's onSelected,
  // NavigationBar's onDestinationSelected and Dismissible's onDismissed (issue #1773)
  const flutterMore = "GestureDetector(onDoubleTap: _like, child: tile)\nTextField(onEditingComplete: _next)\nPopupMenuButton(onSelected: _onMenu, itemBuilder: _items)\nNavigationBar(onDestinationSelected: _goTo, destinations: tabs)\nDismissible(key: key, onDismissed: (_) => _remove(order), child: tile)\nInkWell(onTap: _open, child: tile)\nChoiceChip(selected: isOn, onSelected: null)\nfinal onSelectedColor = Colors.blue;\nvoid onDismissed(int direction) { _save(direction); }\nFuture<void> onSelected(String value) async { await _apply(value); }\n";
  assert.deepStrictEqual(values("override fun onClick(v: View) { save() }\nfun onLongClick(v: View): Boolean { return true }\nButton(onClick = { vm.pay() })\n", "a.kt"), ["handler onClick vm.pay"]);
  assert.deepStrictEqual(values(flutterMore, "order_tile.dart"), ["handler onDestinationSelected _goTo", "handler onDismissed _remove", "handler onDoubleTap _like", "handler onEditingComplete _next", "handler onSelected _onMenu", "handler onTap _open"]);
  // ReorderableListView's onReorder and Stepper's onStepTapped, onStepContinue and onStepCancel (issue #1800)
  const flutterSteps = "ReorderableListView(onReorder: (oldIndex, newIndex) => _move(oldIndex, newIndex), children: tiles)\nStepper(onStepTapped: _stepTapped, onStepContinue: _next, onStepCancel: _back, steps: steps)\n";
  assert.deepStrictEqual(values(flutterSteps, "cart.dart"), ["handler onReorder _move", "handler onStepCancel _back", "handler onStepContinue _next", "handler onStepTapped _stepTapped"]);
  // SwiftUI's trailing closure action saves the same entry as action: (issue #1411)
  const trailing = 'Button("Save") { viewModel.save() }\nButton {\n  viewModel.logOut()\n} label: {\n  Text("Log out")\n}\nButton("Empty") {}\nButton(action: viewModel.reset) { Text("Reset") }\n';
  assert.deepStrictEqual(values(trailing, "a.swift"), ["handler action viewModel.logOut", "handler action viewModel.reset", "handler action viewModel.save"]);
  // SwiftUI's .onSubmit and .refreshable handlers (issue #1556); plain
  // declarations with those names are not handlers and stay quiet
  const swiftui = 'TextField("Search", text: $query)\n  .onSubmit { viewModel.search() }\nList(viewModel.results) { Text($0.name) }\n  .refreshable { try? await viewModel.reload() }\nButton("Clear") { viewModel.clear() }\nlet refreshable = settings.canRefresh\nlet onSubmit = settings.canSubmit\n';
  assert.deepStrictEqual(values(swiftui, "SearchView.swift"), ["field query", "handler action viewModel.clear", "handler onSubmit viewModel.search", "handler refreshable viewModel.reload"]);
  // SwiftUI's TextField and SecureField bound with text: $name save the field; an unbound text: does not (issue #1802)
  assert.deepStrictEqual(
    values('Form {\n    TextField("Email", text: $email)\n    SecureField("Password", text: $password)\n    TextField("Name", text: $viewModel.name)\n    Text(verbatim: name)\n    Label(text: title)\n    Button("Log in") { viewModel.logIn() }\n}\n', "LoginView.swift"),
    ["field email", "field password", "field viewModel.name", "handler action viewModel.logIn"],
  );
  // a binding's dots stay on one line, and text: $x inside a string literal is not a field
  assert.deepStrictEqual(
    values('TextField("Search", text: $query\n    .animation())\nTextField("Zip", text: $form . zip)\nText("TextField(\\"x\\", text: $draft)")\nText("\\(label) TextField(text: $note)")\nlet raw = #"TextField(text: $raw)"#\nlet doc = """\n    TextField(text: $multi)\n    """\n', "SearchView.swift"),
    ["field form.zip", "field query"],
  );
  // only a text input's own text: is a field; names may be Unicode and keep their subscript
  assert.deepStrictEqual(
    values('saveDraft(text: $draft)\nTextField("Café", text: $café)\nTextField("名前", text: $名前)\nTextField("Name", text: $names[0])\nTextField("Name", text: $rows[i].title)\nTextEditor(text: $notes)\nList { }.searchable(text: $query)\n', "FormView.swift"),
    ["field café", "field names[0]", "field notes", "field query", "field rows[i].title", "field 名前"],
  );
  const bindingStarted = process.cpuUsage();
  for (const src of ["TextField(text: $a".repeat(100000), "TextField(text: $a" + " .b".repeat(200000), '"TextField(text: $x'.repeat(100000), "TextField(".repeat(100000) + "text: $a", "TextField(text: $a" + "[0]".repeat(200000)]) extract(src, "a.swift");
  assert.ok(cpuMs(bindingStarted) < 2000, "hostile SwiftUI bindings should not stall record");
  // a List's .onDelete and .onMove, by name or as a trailing closure; a plain declaration stays quiet (issue #1777)
  const listActions = "List {\n    ForEach(orders) { order in\n        Text(order.title)\n    }\n    .onDelete(perform: deleteOrders)\n    .onMove(perform: moveOrders)\n}\n.refreshable { await viewModel.reload() }\nForEach(items) { Text($0.name) }\n  .onDelete { viewModel.delete(at: $0) }\n  .onMove { from, to in viewModel.move(from: from, to: to) }\nForEach(drafts) { Text($0.title) }\n  .onDelete { offsets in drafts.remove(atOffsets: offsets) }\n  .onDelete(perform: { [weak store] offsets in store?.purge(offsets) })\n  .onMove { (\n    from: IndexSet,\n    to: Int\n  ) in\n    store.reorder(from, to)\n  }\nlet onDelete = settings.canDelete\n";
  assert.deepStrictEqual(values(listActions, "OrdersView.swift"), ["handler onDelete deleteOrders", "handler onDelete drafts.remove", "handler onDelete store.purge", "handler onDelete viewModel.delete", "handler onMove moveOrders", "handler onMove store.reorder", "handler onMove viewModel.move", "handler refreshable viewModel.reload"]);
  // a Task-wrapped call records the call inside it, for action closures too
  const tasked = 'TextField("Search", text: $query)\n  .onSubmit { Task { await viewModel.search() } }\n  .onSubmit(of: .text) { try! viewModel.validate() }\nList(viewModel.results) { Text($0.name) }\n  .refreshable { try await viewModel.reload() }\nButton("Save") { Task { await viewModel.save() } }\n';
  assert.deepStrictEqual(values(tasked, "SearchView.swift"), ["field query", "handler action viewModel.save", "handler onSubmit viewModel.search", "handler onSubmit viewModel.validate", "handler refreshable viewModel.reload"]);
  const dartStarted = process.cpuUsage();
  for (const src of ["onPressed: (".repeat(100000), "onPressed: (" + "a".repeat(500000) + ") => x()", "onTap: () async => ".repeat(50000), "routes: {".repeat(100000), "routes: {".repeat(50000) + "}".repeat(50000), "routes: {" + "'a".repeat(200000) + "}", "routes: {" + "(".repeat(100000) + "}", "routes: <".repeat(100000)]) extract(src, "a.dart");
  assert.ok(cpuMs(dartStarted) < 2000, "hostile Dart closures and route tables should not stall record");
  const swiftStarted = process.cpuUsage();
  for (const src of ["Button(".repeat(100000), "Button {".repeat(100000), 'Button("a") { '.repeat(50000), "Button((".repeat(100000), ".onSubmit {".repeat(100000), ".refreshable { ".repeat(80000), "action: #selector(".repeat(100000), "action: #selector(" + "a.".repeat(200000)]) extract(src, "a.swift");
  assert.ok(cpuMs(swiftStarted) < 2000, "hostile Swift closures and actions should not stall record");
});

test("record does not rescan unclosed SwiftUI Button actions (issue #1560)", () => {
  for (const [prefix, count] of [["Button {", 100000], ['Button("a") { ', 50000]]) {
    const src = prefix.repeat(count) + "\nButton { viewModel.save { done() } }";
    const started = process.cpuUsage();
    assert.deepStrictEqual(values(src, "a.swift"), ["handler action viewModel.save"]);
    // Keep headroom for CI and measure CPU time rather than scheduler delays.
    const { user, system } = process.cpuUsage(started);
    assert.ok(user + system < 250_000, `unclosed ${prefix.trimEnd()} actions should not stall record`);
  }

  const button = (size) => "Button " + "{ viewModel.save()".padEnd(size - 1) + "}";
  assert.deepStrictEqual(values(button(4000), "a.swift"), ["handler action viewModel.save"]);
  assert.deepStrictEqual(values(button(4001), "a.swift"), []);
});

test("record reads the fields form libraries name: Controller, FormField, Field and Form.Item", () => {
  const fields = (src, file = "Signup.tsx") => extract(src, file).filter((i) => i.kind === "field").map((i) => i.value);
  for(const src of [
    '<FormField control={form.control} name="email" render={({ field }) => <Input {...field} />} />\n',
    '<Controller name="email" control={control} render={({ field }) => <input {...field} />} />\n',
    '<Field name="email" type="email" />\n',
    '<FastField name="email" />\n',
    '<Form.Item name="email" label="Email"><Input /></Form.Item>\n',
  ]) {
    assert.deepStrictEqual(fields(src), ["email"], src);
  }

  assert.deepStrictEqual(fields('<a-form-item name="email" label="Email"><a-input /></a-form-item>\n', "Signup.vue"), ["email"]);
  // Mantine's getInputProps and Formik's getFieldProps name the field they spread; a variable does not (issue #1778)
  assert.deepStrictEqual(
    fields('<TextInput label="Email" {...form.getInputProps("email")} />\n<input {...formik.getFieldProps(\'password\')} />\n<input {...register("name")} />\n<input {...register("users." + index)} />\n<Checkbox {...form.getInputProps("terms", { type: "checkbox" })} />\n<TextInput {...form.getInputProps(path)} />\n<input {...formik.getFieldMeta("x")} />\n<input {...formik.getFieldProps({ name: "agree", type: "checkbox" })} />\n<TextInput {...form.getInputProps("users." + index)} />\n<input {...formik.getFieldProps(`user.${i}`)} />\n'),
    ["name", "email", "password", "terms", "agree"],
  );
  // VeeValidate's useField hook names the field it returns (issue #1803)
  assert.deepStrictEqual(
    fields("const email = useField('email')\nconst { value } = useField(\"password\")\nconst x = useField(name)\nconst y = useFields('email')\n"),
    ["email", "password"],
  );
  // A label component whose name starts the same way is not a field
  assert.deepStrictEqual(fields('<FieldLabel name="x">Email</FieldLabel>\n'), []);
  assert.deepStrictEqual(fields('<Field.Label name="x">Email</Field.Label>\n'), []);
  // Ant Design's Input.Password and Radio.Group keep their names
  assert.deepStrictEqual(fields('<Input.Password name="password" />\n<Radio.Group name="plan" />\n'), ["password", "plan"]);
  assert.deepStrictEqual(fields('<RadioGroup name="tier" />\n<RadioGroup.Root name="billing" />\n<CheckboxGroup name="addons" />\n'), ["tier", "billing", "addons"]);
  assert.deepStrictEqual(
    fields('<TextInput name="email" />\n<PasswordInput name="password" />\n<NumberInput name="age" />\n<MultiSelect name="topics" />\n'),
    ["email", "password", "age", "topics"],
  );
  assert.deepStrictEqual(fields('<PasswordInputHint name="x" />\n<NumberInputLabel name="y" />\n<MultiSelectOption name="z" />\n'), []);
  assert.deepStrictEqual(fields('<PasswordInput.Hint name="x" />\n<NumberInput-label name="y" />\n<MultiSelect.Option name="z" />\n'), []);
  // React-Bootstrap's Form.Control, Form.Select and Form.Check name their fields; Form.Label and Form.Group do not (issue #1771)
  assert.deepStrictEqual(
    fields('<Form>\n  <Form.Group controlId="email" name="group">\n    <Form.Label name="label">Email</Form.Label>\n    <Form.Control name="email" type="email" />\n  </Form.Group>\n  <Form.Select name="plan"><option>Free</option></Form.Select>\n  <Form.Check name="remember" type="checkbox" label="Remember me" />\n  <input name="coupon" />\n</Form>\n', "Login.tsx"),
    ["email", "plan", "remember", "coupon"],
  );
  const started = Date.now();
  for (const src of ["<Controller ".repeat(100000), "<Form.Item " + "a".repeat(500000), "<FieldLabel name=".repeat(50000)]) extract(src, "a.tsx");
  assert.ok(Date.now() - started < 2000, "hostile form tags should not stall record");
});

test("record reads Android click attributes, not examples in layout text (issue #1776)", () => {
  const file = "res/layout/activity_help.xml";
  const xml = `<layout xmlns:android="http://schemas.android.com/apk/res/android">
    <Button android:onClick="openHelp" />
    <Button android:onClick="@{viewModel::onSupport}" />
    <Button android:onClick='&#64;&#x7b;viewModel::onSupport&#125;' />
    <TextView android:contentDescription="Example: android:onClick='@{viewModel::example}'" />
  </layout>`;

  withProject({ [file]: xml }, (root) => {
    const result = run(root, ["."]);
    assert.strictEqual(result.status, 0, result.stderr);
    const record = JSON.parse(fs.readFileSync(path.join(root, ".unslop-anything/wiring.json"), "utf8"));
    assert.deepStrictEqual(record.items.filter((item) => item.kind === "handler").map((item) => item.value).sort(), [
      "android:onClick openHelp", "android:onClick viewModel::onSupport", "android:onClick viewModel::onSupport",
    ]);

    fs.writeFileSync(path.join(root, file), xml.replace(/Example: [^"]+/, "Example of a click listener"));
    const check = run(root, ["--check", "."]);
    assert.strictEqual(check.status, 0, check.stdout + check.stderr);
  });
});

test("record skips comments and interpolated values", () => {
  assert.deepStrictEqual(values('// <a href="/old">x</a>\n<a href={`/u/${id}`}>u</a>\n', "a.tsx"), []);
  // A Liquid JS or CSS asset keeps its comments too (issue #1538)
  assert.deepStrictEqual(values('// navigation.push("/legacy");\nnavigation.push("/new");\n', "app.js.liquid"), ["link /new"]);
  assert.deepStrictEqual(values('/* <a href="/legacy">x</a> */\n', "theme.css.liquid"), []);
  assert.deepStrictEqual(values('<%\n// navigation.push("/legacy");\n%>\n<a href="/new">x</a>\n', "page.ejs"), ["link /new"]);
  assert.deepStrictEqual(values('@php\n// navigation.push("/legacy");\n@endphp\n', "page.blade.php"), []);
  assert.deepStrictEqual(values('<p>Click "<strong>Save</strong>" <!-- <a href="/old">x</a> --></p>\n', "index.html"), []);
});

test("record --check passes when the wiring is kept, even moved to another file, and fails when it is gone", () => {
  const page = '<a href="/orders" data-testid="orders-link">Orders</a>\n<button onClick={() => refresh()}>Refresh</button>\n';
  withProject({ "src/Home.tsx": page }, (root) => {
    const recorded = run(root, ["src"]);
    assert.strictEqual(recorded.status, 0, recorded.stderr);
    assert.match(recorded.stdout, /Wiring recorded: 1 links, 0 fields, 1 handlers, 1 test ids/);
    assert.ok(fs.existsSync(path.join(root, ".unslop-anything", "wiring.json")));

    fs.writeFileSync(path.join(root, "src", "Home.tsx"), '<a href="/orders" data-testid="orders-link">Your orders</a>\n');
    fs.writeFileSync(path.join(root, "src", "Toolbar.tsx"), '<button onClick={refresh}>Refresh</button>\n');
    const kept = run(root, ["--check"]);
    assert.strictEqual(kept.status, 0, kept.stdout);
    assert.match(kept.stdout, /Wiring kept: 1\/1 links/);

    fs.writeFileSync(path.join(root, "src", "Toolbar.tsx"), "<p>Refresh</p>\n");
    const lost = run(root, ["--check"]);
    assert.strictEqual(lost.status, 2);
    assert.match(lost.stdout, /handler\s+onClick refresh\s+was at src\/Home\.tsx:2/);
    assert.match(lost.stdout, /Ask first/);

    const json = JSON.parse(run(root, ["--check", "--json"]).stdout);
    assert.deepStrictEqual(json.missing.map((m) => `${m.kind} ${m.value}`), ["handler onClick refresh"]);
  });
});

test("record reads Phoenix templates without recording wiring inside their comments (issue #1766)", () => {
  const template = "lib/shop_web/controllers/page_html/home.html.heex";
  const src = `<section>
  <%!--
  <a href="/old-orders">Old orders</a>
  --%>
  <a href="/orders">Orders</a>
</section>\n`;
  withProject({ [template]: src }, (root) => {
    const result = run(root, ["lib"]);
    assert.strictEqual(result.status, 0, result.stderr);
    const wiring = JSON.parse(fs.readFileSync(path.join(root, ".unslop-anything", "wiring.json"), "utf8"));
    assert.deepStrictEqual(wiring.items, [
      { kind: "file", value: template, file: template, line: 1 },
      { kind: "link", value: "/orders", file: template, line: 5 },
    ]);
    const check = run(root, ["--check"]);
    assert.strictEqual(check.status, 0, check.stderr);
  });
});

test("record --check counts a deleted file and a duplicate that lost one copy", () => {
  withProject({ "a.html": '<a href="/x">1</a>\n<a href="/x">2</a>\n', "b.html": "<p>b</p>\n" }, (root) => {
    assert.strictEqual(run(root, []).status, 0);
    fs.writeFileSync(path.join(root, "a.html"), '<a href="/x">1</a>\n');
    fs.rmSync(path.join(root, "b.html"));
    const lost = run(root, ["--check"]);
    assert.strictEqual(lost.status, 2);
    assert.match(lost.stdout, /link\s+\/x \(1 of 2\)/);
    assert.match(lost.stdout, /file\s+b\.html/);
  });
});

test("record --check without a record, an unknown option, and a missing target are errors", () => {
  withProject({ "a.html": "<p>a</p>\n" }, (root) => {
    const none = run(root, ["--check"]);
    assert.strictEqual(none.status, 1);
    assert.match(none.stderr, /No wiring record/);
    assert.strictEqual(run(root, ["--nope"]).status, 1);
    assert.strictEqual(run(root, ["missing-folder"]).status, 1);
    const noFile = run(root, ["--file"]);
    assert.strictEqual(noFile.status, 1);
    assert.match(noFile.stderr, /^Missing value for --file\. Pass the path of the wiring record\./);
    const emptyFile = run(root, ["--file="]);
    assert.strictEqual(emptyFile.status, 1);
    assert.strictEqual(emptyFile.stderr, noFile.stderr);
    const flagAsFile = run(root, ["--check", "--file", "--json"]);
    assert.strictEqual(flagAsFile.status, 1);
    assert.match(flagAsFile.stderr, /^Missing value for --file\. Pass the path of the wiring record\./);
  });
  withProject({ "src/README.md": "# notes\n" }, (root) => {
    const result = run(root, ["src"]);
    assert.strictEqual(result.status, 1);
    assert.strictEqual(result.stdout, "");
    assert.match(result.stderr, /^No supported source files under src\. Nothing was recorded\./);
    assert.strictEqual(fs.existsSync(path.join(root, ".unslop-anything", "wiring.json")), false);
    const check = run(root, ["--check"]);
    assert.strictEqual(check.status, 1);
    assert.match(check.stderr, /No wiring record/);
  });
  withProject({ "src/a.html": "<p>a</p>\n" }, (root) => {
    assert.strictEqual(run(root, ["src"]).status, 0);
  });
});

test("record --check reports invalid JSON without replacing it (issue #1278)", () => {
  const file = ".unslop-anything/wiring.json";
  const invalid = '{"version": 1, "items": [';
  withProject({ [file]: invalid }, (root) => {
    const result = run(root, ["--check"]);
    assert.strictEqual(result.status, 1);
    assert.strictEqual(result.stdout, "");
    assert.match(result.stderr, /wiring\.json is not valid JSON/);
    assert.match(result.stderr, /Fix it or restore it/);
    assert.strictEqual(fs.readFileSync(path.join(root, file), "utf8"), invalid);
  });
});

test("record --check rejects wrong JSON shapes without replacing the file (issue #1307)", () => {
  const file = ".unslop-anything/wiring.json";
  for (const content of ["[]", "null", '{"version": 1, "items": {}}']) {
    withProject({ [file]: content }, (root) => {
      const result = run(root, ["--check"]);
      assert.strictEqual(result.status, 1, content);
      assert.strictEqual(result.stdout, "", content);
      assert.match(result.stderr, /is not a wiring record, so nothing was checked/, content);
      assert.strictEqual(fs.readFileSync(path.join(root, file), "utf8"), content, content);
    });
  }
});

test("record runs from the CLI and honours --file", () => {
  withProject({ "a.html": '<a href="/x">x</a>\n' }, (root) => {
    const out = run(root, ["record", "--file", "w.json", "."], cliPath);
    assert.strictEqual(out.status, 0, out.stderr);
    assert.ok(fs.existsSync(path.join(root, "w.json")));
    assert.strictEqual(run(root, ["record", "--check", "--file", "w.json"], cliPath).status, 0);
    const inline = run(root, ["record", "--file=wiring=v1.json", "."], cliPath);
    assert.strictEqual(inline.status, 0, inline.stderr);
    assert.ok(fs.existsSync(path.join(root, "wiring=v1.json")));
    assert.strictEqual(run(root, ["record", "--check", "--file=wiring=v1.json"], cliPath).status, 0);
  });
});

test("record --check strips UTF-8 BOM when reading the wiring record", () => {
  withProject({ "a.html": '<a href="/x">x</a>\n' }, (root) => {
    assert.strictEqual(run(root, ["."]).status, 0);
    const recordPath = path.join(root, ".unslop-anything", "wiring.json");
    const json = fs.readFileSync(recordPath, "utf8");
    fs.writeFileSync(recordPath, `\uFEFF${json}`);
    const checked = run(root, ["--check"]);
    assert.strictEqual(checked.status, 0, checked.stderr);
  });
});

test("record keeps whole static paths next to casts, line ends and Dart arguments, and skips computed ones", () => {
  const found = (src, file) => extract(src, file).map((e) => `${e.kind} ${e.value}`).filter((e) => /^(?:link|route) /.test(e)).sort();
  const ts = [
    'router.push("/login" as Route);',
    'navigate("/home" satisfies Route);',
    'redirect({ to: "/plans" as const });',
    'router.push({ pathname: "/team" as Route });',
    'const routes = [{ path: "/real" as const }, { path: "/users/" + id }];',
    'router.replace("/orders/".concat(id));',
    'window.location = "/users/"\n  + id;',
    'location = "/done"',
  ].join("\n");
  assert.deepStrictEqual(found(ts, "nav.ts"), ["link /done", "link /home", "link /login", "link /plans", "link /team", "route /real"]);
  assert.deepStrictEqual(found('<Link href={"/home" as Route}>Home</Link>\n<Link href={"/users/" + id}>User</Link>\n', "Nav.tsx"), ["link /home"]);
  assert.deepStrictEqual(found(`<button onclick="location='/checkout'">Pay</button>\n`, "a.html"), ["link /checkout"]);
  assert.deepStrictEqual(found("GoRoute(path: '/home');\nGoRoute(path: '/users/' + id);\n", "router.dart"), ["route /home"]);
});
