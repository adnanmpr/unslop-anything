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

test("record reads the function a React form action calls", () => {
  const src = `export const Page = () => (
  <form className="p-4" action={createPost}>
    <button formAction={async (data) => { await removePost(data); }}>Remove</button>
    <button formAction={busy ? undefined : publish}>Publish</button>
    <Card action={menu} />
    <Form method="post" action="/login" />
  </form>
);
const example = "<form action={old}>";`;

  assert.deepStrictEqual(values(src, "page.tsx"), ["handler action createPost", "handler formAction publish", "handler formAction removePost", "link /login"]);
});

test("record reads href on JSX tags but ignores examples in JavaScript strings", () => {
  const source = `const message = 'Use href="/old docs" or href="/old" here';
const view = <a title='href="/fake docs"' href={"/real docs"}>Docs</a>;`;
  assert.deepStrictEqual(values(source, "a.tsx"), ["link /real docs"]);
  assert.deepStrictEqual(values('const html = \`<a href="/old docs">Docs</a>\`;', "a.js"), []);
});

test("record reads href in the markup a script keeps in a template", () => {
  assert.deepStrictEqual(values(`@Component({
  selector: "app-footer",
  template: \`
    <a href="/docs">Docs</a>
    <a routerLink="/home">Home</a>
    <a href="/users/{{ id() }}">Profile</a>
  \`,
})
export class Footer {}`, "footer.ts"), ["link /docs", "link /home"]);
  assert.deepStrictEqual(values(`class Nav extends LitElement {
  render() {
    return html\`<a href="/plans">Plans</a><a href="/u/\${this.id}">Me</a>
      \${this.items.map((item) => html\`<a href="/more">\${item}</a>\`)}
      \${this.isOpen ? \`<a href='/close'>Close</a>\` : ""}\`;
  }
}`, "nav.ts"), ["link /close", "link /more", "link /plans"]);
  assert.deepStrictEqual(values(`list.innerHTML = \`<a href="/a">A</a>\`;
list.insertAdjacentHTML("beforeend", \`<a href="/b">B</a>\`);
$("#menu").append(\`<a href="/e">E</a>\`);
const card = /* html */ \`<a href="/f">F</a>\`;
const query = gql\`{ page(href="/c") }\`;
const help = \`Write <a href="/d">D</a>\`;`, "list.js"), ["link /a", "link /b", "link /e", "link /f"]);
});

test("record reads the URL that Linking and WebBrowser open", () => {
  const src = `const help = () => Linking.openURL("https://a.com/help");
const mail = () => Linking.openURL('mailto:hi@a.com');
const terms = async () => { await WebBrowser.openBrowserAsync("https://a.com/terms", { controlsColor }); };
const user = () => Linking.openURL(\`https://a.com/\${id}\`);
const other = () => Linking.openURL("https://a.com/" + id);
const book = () => Linking?.openURL("https://a.com/o'reilly");
const example = "Linking.openURL('https://a.com/example')";
`;

  assert.deepStrictEqual(values(src, "links.ts"), ["link https://a.com/help", "link https://a.com/o'reilly", "link https://a.com/terms", "link mailto:hi@a.com"]);
});

test("record reads a handler set as a property of an element", () => {
  assert.deepStrictEqual(values(`button.onclick = save;
document.querySelector("form").onsubmit = (e) => { e.preventDefault(); send(); };
$("close").onclick = function () { dialog.close(); };
rows[0].onchange = async () => { await reload(); };
button.onclick = null;
if(button.onclick === save) { stop(); }
this.onclick = options.onclick;`, "page.js"), ["handler onchange reload", "handler onclick dialog.close", "handler onclick save", "handler onsubmit send"]);
  assert.deepStrictEqual(values("a.onclick = () => {};\nsetTimeout(() => boot(), 10);\nb.onclick = function ()\n{\n  save();\n};", "page.js"), ["handler onclick save"]);
});

test("record reads the URL Share.share opens", () => {
  const src = `const invite = () => Share.share({ url: "https://a.com/invite" });
const both = () => Share.share({ message: "hi", url: 'https://a.com/both' });
const opt = () => Share?.share({ url: "https://a.com/o'reilly" });
const text = () => Share.share({ message: "hi" });
const user = () => Share.share({ url: \`https://a.com/\${id}\` });
const other = () => Share.share({ url: "https://a.com/" + id });
const notRn = () => other.share({ url: "https://a.com/x" });
const example = "Share.share({ url: 'https://a.com/example' })";
`;

  assert.deepStrictEqual(values(src, "share.ts"), ["link https://a.com/both", "link https://a.com/invite", "link https://a.com/o'reilly"]);
  const started = Date.now();
  assert.deepStrictEqual(values(`Share.share({ message: "${"word, ".repeat(40)}" });`, "share.ts"), []);
  assert.ok(Date.now() - started < 3000, "a long message should not stall record");
});

test("record reads location.href assignments in a script", () => {
  const src = `window.location.href = "/login";
location.href = '/orders';
document.location.href = \`/help\`;
if (location.href === "/same") stay();
window.location.href = "/users/" + id;
app.location.href = "/not-the-page";
app. location.href = "/not-the-page";
`;

  assert.deepStrictEqual(values(src, "nav.ts"), ["link /help", "link /login", "link /orders"]);
  assert.deepStrictEqual(values('<script>location.href = "/login"</script>', "page.html"), ["link /login"]);
});

test("record reads where an Android fragment navigates", () => {
  assert.deepStrictEqual(values(`fun open() {
  findNavController().navigate(R.id.ordersFragment)
  navController.navigate(R.id.action_home_to_cart, bundle)
  findNavController().navigate(HomeFragmentDirections.actionHomeToDetail(order.id))
  findNavController().navigate(directions)
  view.findViewById(R.id.title)
}`, "HomeFragment.kt"), ["link HomeFragmentDirections.actionHomeToDetail", "link R.id.action_home_to_cart", "link R.id.ordersFragment"]);
});

test("record reads Compose's type-safe routes", () => {
  const src = `NavHost(navController, startDestination = Home) {
  composable<Home> { HomeScreen(onOpen = { navController.navigate(Route.Detail(id = it)) }) }
  composable<Route.Detail>(deepLinks = links) { DetailScreen() }
  dialog<Settings> { SettingsDialog() }
}
fun open() = navController.navigate(route = Settings, navOptions)
fun go(id: Int) = navController?.navigate(R.id.home)
fun old(id: Int) = navController.navigate(Screen.Detail.createRoute(id))
`;

  assert.deepStrictEqual(values(src, "Nav.kt").filter((v) => !v.startsWith("handler")), ["link R.id.home", "link Route.Detail", "link Settings", "route Home", "route Route.Detail", "route Settings"]);
});

test("record reads the routes a Compose app keeps in constants", () => {
  assert.deepStrictEqual(values(`NavHost(navController, startDestination = Screen.Home.route) {
  composable(Screen.Home.route) { HomeScreen() }
  composable(route = CartScreen.Start.name) { CartStart() }
  composable(
    ShopDestinations.ORDERS_ROUTE,
    arguments = args,
  ) { Orders() }
  dialog(route = Screen.Help.route) { Help() }
  navigation(startDestination = "username", route = "login") { composable("username") { Name() } }
  composable(route) { Any() }
}
fun open() {
  navController.navigate(Screen.Cart.route)
  navController.navigate(CartScreen.Pickup.name) { launchSingleTop = true }
  navController.navigateSingleTopTo(Overview.route)
  navController.navigate(route = "terms")
  navController.navigate(screen.route)
  navController.navigate(Screen.Detail.route + "/1")
}
dialog(R.string.title)`, "Nav.kt"), [
    "link CartScreen.Pickup.name", "link Overview.route", "link Screen.Cart.route", "link terms",
    "route CartScreen.Start.name", "route Screen.Help.route", "route Screen.Home.route", "route ShopDestinations.ORDERS_ROUTE", "route login", "route username",
  ]);
});

test("record reads the screens Navigation 3, Voyager and Circuit open", () => {
  assert.deepStrictEqual(values(`NavDisplay(backStack = backStack, entryProvider = entryProvider {
  entry<Home> { HomeScreen(openCart = { backStack.add(Cart("12")) }, openHelp = { topLevelBackStack.add(Help) }) }
  entry<Route.Cart>(metadata = DialogSceneStrategy.dialog()) { key -> CartScreen(key.id) }
})
fun open(post: Post) {
  navigator.push(PostScreen(post.id))
  navigator?.replace(LoginScreen)
  cameraNavigator.goTo(TakePhotoScreen)
  navigator.navigate(ProfileDestination(id = 7))
  navigator.push(screen)
  backStack.add(key)
  backStack.removeLastOrNull()
  items.add(Item(1))
}`, "Nav.kt"), [
    "link Cart", "link Help", "link LoginScreen", "link PostScreen", "link ProfileDestination", "link TakePhotoScreen", "route Home", "route Route.Cart",
  ]);
  assert.deepStrictEqual(values("val row = cache.entry<Order>(key)", "Cache.kt"), []);
});

test("record reads the field a Flutter text field fills", () => {
  assert.deepStrictEqual(values(`Column(children: [
  TextField(decoration: InputDecoration(icon: ScrollView(controller: scroll)), controller: _email),
  TextFormField(decoration: InputDecoration(labelText: '1( Password'), validator: (v) => check(v), controller: widget.password),
  ReactiveTextField<String>(formControlName: 'zip'),
  ReactiveTextField(formControlName: 'street'),
  TextField(controller: TextEditingController(text: a)),
  ListView(controller: scroll),
])`, "form.dart"), ["field _email", "field street", "field widget.password", "field zip"]);
});

test("record reads the fields of Compose text states, Flutter form builders and an app's own components", () => {
  assert.deepStrictEqual(values(`OutlinedTextField(state = viewModel.email, label = { Text("Email") })
SecureTextField(
    modifier = Modifier.fillMaxWidth(),
    state = passwordState,
)
BasicTextField(query, lineLimits = TextFieldLineLimits.SingleLine)
SearchBarDefaults.InputField(textFieldState = searchState, searchBarState = bar, onSearch = { find() })
DatePicker(state = birthday)
TextField(state = rememberTextFieldState())
TextField(value = name, onValueChange = { name = it })
SwitchRow(state = row)
DatePicker(context)
@Composable
fun EmailTextField(state: TextFieldState) {}`, "SignUp.kt"), [
    "field birthday", "field passwordState", "field query", "field searchState", "field viewModel.email",
    "handler onSearch find", "handler onValueChange name",
  ]);
  assert.deepStrictEqual(values(`Column(children: [
  FormBuilderTextField(name: 'email', decoration: InputDecoration(labelText: 'Email')),
  FormBuilderDropdown<String>(name: 'size', items: [for (final s in sizes) DropdownMenuItem(value: s, child: Text(s))]),
  EmailField(controller: _email),
  PageView(controller: pages),
  Tag(name: 'new'),
])`, "form.dart"), ["field _email", "field email", "field size"]);
  assert.deepStrictEqual(values(`PhotosPicker(selection: $photo, matching: .images) { Text("Photo") }
MultiDatePicker("Dates", selection: $dates)
SettingsRow(title: "Alerts", detail: Text("Daily"), isOn: $settings.alerts)
LabeledField(label: words.note, text: $draft.note)
TabView(selection: $tab) { Home() }
items.map { Item(text: $0.text) }`, "SignUp.swift"), ["field dates", "field draft.note", "field photo", "field settings.alerts"]);
});

test("record keeps JSX links yielded from generators", () => {
  const source = `function* links() {
    yield '<a href="/fake">Example</a>';
    yield <a href="/docs">Docs</a>;
  }`;
  assert.deepStrictEqual(values(source, "a.tsx"), ["link /docs"]);
});

test("comparisons after names ending in yield or return keep later router links visible", () => {
  for (const name of ["πyield", "𐐀return", "obj. yield", "obj. /* member */ yield", "obj2. yield", "obj?. return", "a$yield", "a\u200cyield"]) {
    const source = `const x = ${name} <limit > 0; router.navigate({to: "/real"});`;
    assert.deepStrictEqual(values(source, "a.tsx"), ["link /real"], name);
  }
});

test("a comment or decimal point above return does not hide JSX links", () => {
  for (const previous of ["// Render.", "const n = 1.", "const n = 1_000."]) {
    const source = `function render() {\n${previous}\nreturn <a href="/docs">Docs</a>;\n}`;
    assert.deepStrictEqual(values(source, "a.tsx"), ["link /docs"], previous);
  }
});

test("record reads the screen an Android intent opens", () => {
  assert.deepStrictEqual(values(`startActivity(Intent(this, SettingsActivity::class.java))
val intent = Intent(requireContext(), DetailActivity::class.java).apply { putExtra("id", id) }
startActivity(
    Intent(this@MainActivity, com.shop.AboutActivity::class.java)
)
startService(Intent(context, SyncService::class.java))
Intent(context, target)`, "Main.kt"), ["link DetailActivity", "link SettingsActivity", "link com.shop.AboutActivity"]);
});

test("record reads the web pages an Android app opens", () => {
  const src = `uriHandler.openUri("https://a.com/help")
startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://a.com/terms")))
startActivity(Intent(Intent.ACTION_VIEW, "https://a.com/privacy".toUri()))
uriHandler.openUri("https://a.com/$id")
val feed = Uri.parse("https://a.com/feed")
startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://a.com/faq")))
startActivity(Intent(Intent.ACTION_VIEW, "https://a.com/u".toUri().buildUpon().appendPath(id).build()))
log(Intent.ACTION_VIEW, "https://a.com/logged")
`;

  assert.deepStrictEqual(values(src, "Links.kt"), ["link https://a.com/faq", "link https://a.com/help", "link https://a.com/privacy", "link https://a.com/terms"]);
});

test("record reads the web page an iOS, Android or React Native app opens by its name", () => {
  assert.deepStrictEqual(values(`let help = URL(string: "https://a.com/help")!
if let url = URL(string: "https://a.com/rate") { UIApplication.shared.open(url) }
guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
UIApplication.shared.open(url!, options: [:], completionHandler: nil)
Link("Help", destination: help)
Link("Terms", destination: Links.terms)
Link(item.title, destination: item.url)
openURL(.privacy)
present(SFSafariViewController(url: URL(string: "https://a.com/faq")!), animated: true)
let feed = URL(string: "https://a.com/feed")
openURL(help.appending(path: id))
openURL(URL(string: Links.base)!.appending(path: id))
func open(_ link: URL) { openURL(link) }
func open(url: URL) { openURL(url) }`, "Links.swift"), [
    "link .privacy", "link Links.terms", "link UIApplication.openSettingsURLString", "link https://a.com/faq", "link https://a.com/help", "link https://a.com/rate",
  ]);
  assert.deepStrictEqual(values(`private const val HELP = "https://a.com/help"
val rate = Uri.parse("https://a.com/rate")
uriHandler.openUri(HELP)
startActivity(Intent(Intent.ACTION_VIEW, rate))
startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.TERMS_URL)))
startActivity(Intent(Intent.ACTION_VIEW, Links.FAQ.toUri()))
uriHandler.openUri(stringResource(R.string.privacy_url))
tabs.launchUrl(context, Uri.parse("https://a.com/blog"))
uriHandler.openUri(post.url)
fun open(url: String) = uriHandler.openUri(url)`, "Links.kt"), [
    "link BuildConfig.TERMS_URL", "link Links.FAQ", "link R.string.privacy_url", "link https://a.com/blog", "link https://a.com/help", "link https://a.com/rate",
  ]);
  assert.deepStrictEqual(values(`const HELP = "https://a.com/help";
const rate = async () => { const url = 'https://a.com/rate'; await Linking.openURL(url); };
const help = () => Linking.openURL(HELP);
const terms = () => WebBrowser.openBrowserAsync(TERMS_URL).catch(warn);
const base = "https://a.com/" + id;
const user = () => Linking.openURL(base);
const post = () => Linking.openURL(post.url);
const text = "Linking.openURL(TERMS_URL)";`, "links.ts").filter((v) => v.startsWith("link")), ["link TERMS_URL", "link https://a.com/help", "link https://a.com/rate"]);
});

test("record reads an href that holds a space", () => {
  const html = `<a href="tel:+1 555 123 4567">Call</a>
<a href='files/My CV.pdf'>CV</a>
<a href="/John's CV.pdf">CV</a>
<a href="/plain">Plain</a>
<a href="<%= root_path %>">Home</a>
<a href="{{ url }}">Url</a>`;
  assert.deepStrictEqual(values(html, "a.html"), ["link /John's CV.pdf", "link /plain", "link files/My CV.pdf", "link tel:+1 555 123 4567"]);
  assert.deepStrictEqual(values('<a href={"tel:+1 555"}>Call</a>\n<a href={"tel:+1 " + number}>Call</a>\n', "a.tsx"), ["link tel:+1 555"]);
  assert.deepStrictEqual(values('<a :href="open ? one : two">Go</a>\n', "a.vue"), []);
  assert.deepStrictEqual(values("const html = '<a href=\"#' + id + '\">Go</a>';\n", "a.js"), []);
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

test("record reads the dialogs and sheets Flutter opens", () => {
  assert.deepStrictEqual(values(`void ask(BuildContext context) {
  showDialog(context: context, builder: (_) => const DeleteDialog());
  showDialog<bool>(context: context, barrierDismissible: false, builder: (context) {
    return LeaveDialog(order: order);
  });
  showModalBottomSheet<void>(context: context, builder: (c) => FilterSheet(filter: f));
  showDialog(context: context, builder: (_) => AlertDialog(title: t));
  showDialog(context: context, builder: build);
}`, "ask.dart"), ["link DeleteDialog", "link FilterSheet", "link LeaveDialog"]);
  assert.deepStrictEqual(values("showModalBottomSheet(context: context, builder: (c) => SingleChildScrollView(child: form));", "ask.dart"), []);
});

test("record reads the object form of router.navigate and navigation.navigate", () => {
  const ts = `router.navigate({ pathname: "/user/[id]", params: { id } });
router.navigate({ to: "/plans" });
navigation.navigate({ name: "Profile", params: { id } });
router.navigate({ to: "/users/" + id });
router.navigate({ params: { id }, to: "/later" });
router.navigate({ to: "/old", ...overrides });
router.navigate({ to: "/old", to: destination });
const sample = "router.navigate({ to: '/example' })";
other.navigate({ to: "/not-a-router" });`;
  assert.deepStrictEqual(values(ts, "nav.ts"), ["link /later", "link /plans", "link /user/[id]", "link Profile"]);
});

test("record reads the fields of useController and useFieldArray", () => {
  assert.deepStrictEqual(values(`const { field } = useController({ name: "reason", control });
const { fields, append } = useFieldArray({
  control: form.control,
  rules: { minLength: 1 },
  name: "options" as const,
});
const list = useFieldArray<Values, "items">({ control, name: 'items' });
const computed = useController({ control, name: \`rows.\${index}\` });
const other = useController({ control, name: field.name });`, "form.tsx"), ["field items", "field options", "field reason"]);
});

test("record reads a registered field whose name is cast", () => {
  const src = `const A = () => <form><input {...register("email" as const)} /><input {...register("city" as Path<Values>, { required: true })} />
<input {...register(\`items.\${i}.name\` as const)} /><input {...register("a" + b)} /></form>;`;

  assert.deepStrictEqual(values(src, "Form.tsx"), ["field city", "field email"]);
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

test("record reads the destinations a condition picks between", () => {
  assert.deepStrictEqual(values(`const a = <Link to={user ? "/dashboard" : "/login"}>Go</Link>;
const b = <a href={isAdmin ? "/admin" : (isOwner ? "/owner" : "/me") as Route}>Go</a>;
const c = <a href={tab === "open" ? undefined : "/closed"}>Closed</a>;
const d = <a href={returnTo ?? "/home"}>Back</a>;
const e = <a href={(isNew ? "/new" : "/old") + id}>Computed</a>;
const f = <a href={linkFor(isNew ? "new" : "old")}>Built</a>;
const g = <a href={item.url || "#"}>Item</a>;`, "Nav.tsx"), ["link /admin", "link /closed", "link /dashboard", "link /home", "link /login", "link /me", "link /owner"]);
  assert.deepStrictEqual(values(`<template><NuxtLink :to="user ? '/account' : '/join'">Go</NuxtLink><RouterLink :to="{ name: isNew ? 'new' : 'old' }">Go</RouterLink></template>`, "Nav.vue"), ["link /account", "link /join"]);
  assert.deepStrictEqual(values(`<a [routerLink]="canEdit() ? '/edit' : null">Edit</a><a [href]="isOpen ? '/open' : base + '/shut'">Open</a><a [routerLink]="item.url | relativeLink: 'pathname'">Item</a>`, "nav.component.html"), ["link /edit", "link /open"]);
});

test("record reads the path a link hands to one helper", () => {
  assert.deepStrictEqual(values(`<a href={resolve('/about')}>About</a>
<a href={resolve('/blog/[slug]', { slug: post.slug })}>{post.title}</a>
<a href={resolve('/orders/' + id)}>Order</a>
<a href={resolve('/files').concat(name)}>File</a>
<a href={user ? resolve('/me') : resolve('/login')}>Me</a>`, "+page.svelte"), ["link /about", "link /blog/[slug]", "link /login", "link /me"]);
  assert.deepStrictEqual(values(`<template><NuxtLink :to="localePath('/about')">About</NuxtLink><NuxtLink :to="$localePath('user-profile')">Me</NuxtLink><NuxtLink :to="$localePath({ name: 'orders', params: { id } })">Orders</NuxtLink><Link :href="route('home')">Home</Link></template>`, "Nav.vue"), ["link $localePath('user-profile')", "link /about", "link orders", "link route('home')"]);
  assert.deepStrictEqual(values(`const a = <Link to={href("/products/:id", { id: getId(item) })}>Product</Link>;
const b = <a href={withBase("/docs")}>Docs</a>;
const c = <a href={getUrl(item)}>Item</a>;`, "Nav.tsx"), ["link /docs", "link /products/:id"]);
  assert.deepStrictEqual(values('<a href={getRelativeLocaleUrl("es", "about")}>Sobre</a>', "Nav.astro"), ["link getRelativeLocaleUrl('es', 'about')"]);
});

test("record reads a destination named by a constant", () => {
  assert.deepStrictEqual(values(`const links = [
  { name: "Orders", to: paths.orders.getHref(), icon: Box },
  { name: "Help", href: HELP_URL },
];
const a = <a href={CHECKOUT_URL}>Buy</a>;
const b = <a href={siteConfig.links.github}>GitHub</a>;
const c = <Link to={AppRoutes.Home}>Home</Link>;
const d = <Link to={user ? ROUTES.ACCOUNT : ROUTES.LOGIN}>Me</Link>;
const e = links.map((link) => <Link to={link.to}>{link.name}</Link>);
const f = <a href={href}>{item.name}</a>;
interface Item { href: URL; to: Route.Path }`, "Nav.tsx"), [
    "link AppRoutes.Home", "link CHECKOUT_URL", "link HELP_URL", "link ROUTES.ACCOUNT", "link ROUTES.LOGIN", "link paths.orders.getHref", "link siteConfig.links.github",
  ]);
  assert.deepStrictEqual(values(`<a href={LINKS.docs}>Docs</a><a href={post.url}>{post.title}</a><a href={Astro.props.href}>Go</a>`, "Nav.astro"), ["link LINKS.docs"]);
  assert.deepStrictEqual(values(`<a [href]="links.GITHUB">GitHub</a><a [href]="item.url">Item</a><a [routerLink]="PAGES.DOCS">Docs</a>`, "nav.component.html"), ["link PAGES.DOCS", "link links.GITHUB"]);
  assert.deepStrictEqual(values(`const routes = [{ path: PAGES.DOCS, component: Docs }, { path: file, component: File }];
const tree = <Route path={ROUTES.HOME} element={<Home />} />;
const stack = <Stack.Screen name={SCREENS.CART} component={Cart} />;
cookies.set("id", id, { path: COOKIE_PATH });`, "App.tsx"), ["route PAGES.DOCS", "route ROUTES.HOME", "route SCREENS.CART"]);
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

test("record reads the fragments an Android activity shows", () => {
  assert.deepStrictEqual(values(`class Shop : AppCompatActivity() {
  fun open() {
    supportFragmentManager.beginTransaction().replace(R.id.container, CartFragment()).commit()
    supportFragmentManager.commit { replace<OrdersFragment>(R.id.container) }
    childFragmentManager.beginTransaction().add(binding.content.id, HelpFragment.newInstance(id), "help").commit()
    LoginDialog().show(supportFragmentManager, "login")
    FilterSheet.create(size(1)).show(parentFragmentManager, null)
    names.replace("a", "b")
    list.add(Item())
    Toast.makeText(this, "x", 1).show()
  }
}`, "Shop.kt"), ["link CartFragment", "link FilterSheet", "link HelpFragment", "link LoginDialog", "link OrdersFragment"]);
  assert.deepStrictEqual(values("users.replace(user.id, User(name))\nitems.add(itemId, Item())", "Users.kt"), []);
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
    ["field email", "handler @click save", "handler wire:click archive", "handler x-on:click publish", "handler x-on:submit.prevent send"],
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

test("record reads the links a Symfony template makes with path()", () => {
  assert.deepStrictEqual(values(`<a href="{{ path('order_list') }}">Orders</a>
<a href="{{ path("order_show", {id: order.id}) }}#items">Order</a>
<a href="{{ path('cart') }}#{{ section }}">Cart</a>
<form action="{{- url('login') -}}" method="post"></form>
<a href="{{ path(route) }}">Computed</a>
<p>{{ path('not_a_link') }}</p>`, "menu.html.twig"), ["link path('cart')", "link path('order_list')", "link path('order_show')#items", "link url('login')"]);
  assert.deepStrictEqual(values(`<a href="{{ path('list', {\n  page: 2,\n}) }}">2</a><a href="{{ path('find', {q: {id: 1}}) }}">1</a>`, "menu.html.twig"), ["link path('find')", "link path('list')"]);
});

test("record reads Laravel links made with route() and url()", () => {
  const src = `<a href="{{ route('home') }}">Home</a>
<x-nav-link :href="route('posts.show', $post)" :active="request()->routeIs('posts.show')">Post</x-nav-link>
<form method="POST" action='{{ url("/login") }}'></form>
<a href="{{ url('/orders') }}/archive">Archive</a>
<a href="{{ $url }}">More</a>
<a href="{{ route('posts.' . $kind) }}">Kind</a>
`;

  assert.deepStrictEqual(values(src, "nav.blade.php"), ["link route('home')", "link route('posts.show')", "link url('/login')", "link url('/orders')/archive"]);
});

test("record reads the links and forms of a Rails view", () => {
  assert.deepStrictEqual(values(`<%= link_to "Orders", orders_path, class: "nav" %>
<%= link_to t(".edit", name: "x"), edit_order_path(@order), data: { turbo: false } %>
<%= link_to account_path(@account), class: "card" do %><b>Account</b><% end %>
<%= link_to("Docs", "https://example.com/docs") %>
<%= button_to "Delete", Routes.order_url(@order), method: :delete %>
<%= form_with url: "/search", method: :get do |f| %><% end %>
<%= form_for @user, :url => profile_path do |f| %><% end %>
<%= form_tag login_path do %><% end %>
<a href="<%= help_path %>">Help</a>
<%# link_to "Old", old_path %>
<%= link_to "Computed", "/orders/#{id}" %><%= link_to @order.name, @order %>
<%= link_to "Computed", orders_path + suffix %><a href="<%= orders_path ? "/a" : "/b" %>">Computed</a>
<%= link_to "Edit", Routes.edit_path story %><a href="<%= title_path story %>">Title</a>
<% if admin? # link_to "Old", old_path %><%= hint "Use link_to('Old', '/old')" %>
<%= link_to "Admin", admin_path if admin? %>
<%= "by #{link_to 'Ann', user_path(@ann)}" %>
<%= form_with model: @order do |f| %><% end %>`, "index.html.erb"), [
    "link orders_path", "link edit_order_path", "link account_path", "link https://example.com/docs", "link Routes.order_url",
    "link /search", "link profile_path", "link login_path", "link help_path", "link admin_path", "link user_path", "link Routes.edit_path", "link title_path",
  ].sort());
  const started = Date.now();
  values(`<%${"=".repeat(100000)}`, "index.html.erb");
  assert.ok(Date.now() - started < 3000, "a long tag should not stall record");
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

test("record reads the actions of a Stimulus controller", () => {
  assert.deepStrictEqual(values(`<button data-action="click->cart#add">Add</button>
<input data-action="input->filter#run keydown.esc->filter#clear:prevent">
<button data-action="play">Play</button>`, "cart.html"), [
    "handler data-action click->cart#add", "handler data-action input->filter#run", "handler data-action keydown.esc->filter#clear:prevent",
  ]);
  assert.deepStrictEqual(values(`<%= f.submit "Copy", data: { controller: "clipboard", action: "clipboard#copy" } %>
<%= form_with url: x, action: "create" do %><% end %>`, "copy.html.erb"), ["handler data-action clipboard#copy"]);
});

test("record names the call inside a loop", () => {
  const handler = (body) => values(`const a = <button onClick={async () => { ${body} }}>x</button>;`, "Bar.tsx");

  assert.deepStrictEqual(handler("for (const id of ids) { await remove(id); }"), ["handler onClick remove"]);
  assert.deepStrictEqual(handler("for (let i = 0; i < n; i++) add(i);"), ["handler onClick add"]);
  assert.deepStrictEqual(handler("while (queue.length) { if (ok) send(queue.pop()); }"), ["handler onClick send"]);
  assert.deepStrictEqual(handler("for (const file of files) { if (!file.ok) continue; upload(file); }"), ["handler onClick upload"]);
  assert.deepStrictEqual(handler("for (const id of ids) {} save();"), ["handler onClick for"]);
  assert.deepStrictEqual(handler("while (queue.pop()) {}"), ["handler onClick while"]);
  assert.deepStrictEqual(handler("for (const id of ids) { (document.getElementById(id) as HTMLInputElement).value = ''; }"), ["handler onClick for"]);
  assert.deepStrictEqual(values("Button(onPressed: () { for (final item in items) { cart.remove(item); } });", "page.dart"), ["handler onPressed cart.remove"]);
});

test("record reads the fields a Django, Flask or Symfony form draws", () => {
  assert.deepStrictEqual(values(`{% extends "base.html" %}
<form method="post">{% csrf_token %}{{ form.non_field_errors }}
  <label for="{{ form.email.id_for_label }}">{{ form.email.label }}</label> {{ form.email }}
  {% if form.email.errors %}{{ form.email.errors }}{% endif %}
  {{ form.subject.as_field_group }}
  {{ login_form.password|add_class:"wide" }}
  {{ form.city(class="wide") }}
  {{ render_field(form.street) }}{{ render_errors(form.street) }}
  {% render_field form.zip class="wide" %}
  {% include "forms/field.html" with field=form.phone %}{% include "forms/field_errors.html" with field=form.phone %}
  <input name="note" value="{{ form.note }}">
  <p>{{ platform.name }} {{ request.form.name }}</p>
</form>`, "signup.html"), [
    "field city", "field email", "field note", "field password", "field phone", "field street", "field subject", "field zip",
  ]);
  assert.deepStrictEqual(values(`{{ form_start(form) }}
{{ form_label(form.email) }}{{ form_widget(form.email, {attr: {class: 'wide'}}) }}{{ form_errors(form.email) }}
{{ form_row(form.city) }}{{ form_rest(form) }}{{ form_end(form) }}`, "signup.html.twig"), ["field city", "field email"]);
  assert.deepStrictEqual(values("<p>{{ form.email }}</p>", "profile.component.html"), []);
});

test("record reads the links of a Django or Flask template", () => {
  assert.deepStrictEqual(values(`<a href="{% url 'orders:list' %}">Orders</a>
<a href="{% url "orders:detail" pk=order.pk %}#items">Order</a>
<form action="{%- url 'login' -%}" method="post"></form>
<button hx-get='{% url "search" %}'>Search</button>
<a href="{{ url_for('account', id=user.id) }}#plan">Account</a>
<a href="{% url 'offers' '50%' %}">Offers</a>
<a href="{% url page %}">Computed</a><a href="{% url 'home'|add:kind %}">Computed</a><a href="{% url 'home' as target %}">Empty</a>
<p>{% url 'not_a_link' %}</p>`, "page.html"), [
    "link url 'orders:list'", "link url 'orders:detail'#items", "link url 'login'", "link url 'search'", "link url 'offers'", "link url_for('account')#plan",
  ].sort());
  assert.deepStrictEqual(values(`<a href="{{ url_for(\n  'orders',\n  page=2,\n) }}">Orders</a>`, "page.html"), ["link url_for('orders')"]);
});

test("record reads where a form posts as a link", () => {
  const forms = '<form method="post" action="/login">\n<button formAction="/drafts">Save draft</button>\n</form>\n<form action={save}></form>\n<form action={"/pay/" + id}></form>\n<form action="#"></form>\n<div data-action="open"></div>\n';
  assert.deepStrictEqual(values(forms, "a.tsx"), ["handler action save", "link /drafts", "link /login"]);
  assert.deepStrictEqual(values('<form action="/api/subscribe" method="POST"></form>\n', "a.html"), ["link /api/subscribe"]);
  assert.deepStrictEqual(values('<template><form :action="\'/login\'"></form><button v-bind:formAction="\'/save\'">Save</button></template>\n', "Login.vue"), ["link /login", "link /save"]);
  assert.deepStrictEqual(values('<form [action]="\'/login\'"></form><button [attr.formaction]=\'"/save"\'>Save</button>\n', "login.component.html"), ["link /login", "link /save"]);
  const started = Date.now();
  for (const src of ['<form action="'.repeat(100000), 'formAction={"/a'.repeat(100000)]) extract(src, "a.tsx");
  for (const src of ["<a " + "x=y ".repeat(50000), "<a x='".repeat(60000), "<a {".repeat(60000), '<a title="' + "<b ".repeat(80000), "<a x={" + "'a ".repeat(100000), "<a x={" + "'a' ".repeat(100000) + "} href=/x>"]) extract(src, "a.html");
  assert.ok(Date.now() - started < 2000, "hostile form actions should not stall record");
});

test("record reads the links a menu keeps in its data", () => {
  assert.deepStrictEqual(values(`const nav = [
  { label: "Pricing", href: "/pricing" },
  { label: "Docs", to: '/docs' as Route, icon: <Book size={16} /> },
  { href: "https://example.com/help", label: "Help" },
  { title: "Inbox", url: "#inbox", icon: Inbox },
  { url: "/settings", badge: { count: 2 }, title: "Settings" },
  { text: "Guide", link: "/guide" },
];`, "Nav.tsx"), ["link #inbox", "link /docs", "link /guide", "link /pricing", "link /settings", "link https://example.com/help"]);
  assert.deepStrictEqual(values(`<script setup>
const items = [{ label: 'Team', to: '/team' }, { label: 'Users', routerLink: ['/users', id] }];
</script>
<template><UNavigationMenu :items="[{ label: 'Blog', to: '/blog' }]" /></template>`, "Nav.vue"), ["link /blog", "link /team", "link /users"]);
  assert.deepStrictEqual(values(`navigate({ to: "/orders" });
const move = { from: "#fff", to: "#1a2b3c", href: "/users/" + id };
const shots = [{ name: "Logo", url: "/logo.svg" }];
export const metadata = { openGraph: { title: "Shop", url: "https://example.com" } };
fetch({ url: "/api/orders" });
type Item = { href: "/a" | "/b"; to: string };
const sample = \`{ label: "Home", href: "/home" }\`;`, "nav.ts"), ["link /orders"]);
  const started = Date.now();
  extract(`const nav = [${'{ label: "Home", url: "/home" }, '.repeat(20000)}];`, "nav.ts");
  extract('{ label: "a", url: "/a" '.repeat(20000), "nav.ts");
  assert.ok(Date.now() - started < 2000, "a long menu should not stall record");
});

test("record reads the path of a TanStack file route", () => {
  assert.deepStrictEqual(values('export const Route = createFileRoute("/posts/$postId")({ component: Post });', "posts.$postId.tsx"), ["route /posts/$postId"]);
  assert.deepStrictEqual(values("export const Route = createLazyFileRoute('/_app/about')({ component: About });", "about.lazy.tsx"), ["route /_app/about"]);
  assert.deepStrictEqual(values("const make = (path) => createFileRoute(path)({});", "make.ts"), []);
  assert.deepStrictEqual(values("const example = 'createFileRoute(\"/example\")';", "docs.ts"), []);
});

test("record reads the sheets and windows SwiftUI opens", () => {
  assert.deepStrictEqual(values(`struct Menu: View {
  var body: some View {
    content
      .sheet(isPresented: $settings) { SettingsView() }
      .sheet(item: $order, onDismiss: reload) { order in
        NavigationStack { OrderView(order: order) }
      }
      .fullScreenCover(isPresented: $camera, content: { CameraView() })
      .popover(isPresented: $hint) { Text("Hint") }
      .onAppear { openWindow(id: "main"); openWindow(value: Window.editor(id)) }
  }
}`, "Menu.swift"), ["handler onDismiss reload", "link CameraView", "link OrderView", "link SettingsView", "link Window.editor", "link main"]);
});

test("record reads the screens SwiftUI shows by a route or in a tab", () => {
  assert.deepStrictEqual(values(`NavigationStack(path: $path) {
  List(parks) { park in NavigationLink(park.name, value: park) }
    .navigationDestination(for: Park.self) { park in
      ParkDetails(park: park)
    }
    .navigationDestination(isPresented: $showHelp) { HelpView() }
    .navigationDestination(for: Route.self) { route in
      switch route {
      case .cart: CartView()
      case .order(let id), .receipt(let id):
        OrderView(id: id)
      case .note: Text("Soon")
      case .shop: ShopView { if open { Banner() } }
      }
    }
    .navigationDestination(for: Tea.self, destination: TeaView.init)
    .sheet(isPresented: $editing) {
      if let user { EditView(user: user) } else { SignInView() }
    }
}
Button("Help") { path.append(Route.help(id)) }
Button("Search") { router.path.append(.search) }
let line = Path().path(in: box)`, "Parks.swift"), [
    "handler action path.append", "handler action router.path.append",
    "link .search", "link CartView", "link EditView", "link HelpView", "link OrderView", "link ParkDetails", "link Route.help",
    "link ShopView", "link SignInView", "link TeaView",
  ]);
  assert.deepStrictEqual(values(`TabView(selection: $tab) {
  Tab("Home", systemImage: "house", value: .home) {
    HomeView()
  }
  Tab("Orders", systemImage: "cart") { NavigationStack { OrdersView(store: store) } }
  FeedView(model: model)
    .environmentObject(store)
    .tabItem { Label("Feed", systemImage: "newspaper") }
    .tag(2)
  NavigationView { AccountView() }
    .tabItem { Label("Account", systemImage: "person") }
  Text("Soon").tabItem { Text("Soon") }
}`, "Root.swift"), ["link AccountView", "link FeedView", "link HomeView", "link OrdersView"]);
  assert.deepStrictEqual(values("shape.path.append(Corner.round)", "Shape.swift"), []);
});

test("record reads the screens a UIKit app pushes, presents or opens by a segue", () => {
  assert.deepStrictEqual(values(`final class MenuViewController: UIViewController {
  func open(_ item: Item) {
    navigationController?.pushViewController(SettingsViewController(), animated: true)
    let order = OrderViewController(order: item)
    order.hidesBottomBarWhenPushed = true
    navigationController?.pushViewController(order, animated: true)
    present(UINavigationController(rootViewController: CartViewController(store: store)), animated: true)
    let sheet = UINavigationController(rootViewController: FilterVC())
    self.present(sheet, animated: true, completion: nil)
    show(HelpViewController(), sender: self)
    performSegue(withIdentifier: "showLogin", sender: self)
    performSegue(withIdentifier: segue.rawValue, sender: self)
    let profile = storyboard!.instantiateViewController(withIdentifier: "Profile") as! ProfileViewController
    navigationController?.pushViewController(profile, animated: true)
    navigationController?.pushViewController(next, animated: true)
    present(UIAlertController(title: "Sure?", message: nil, preferredStyle: .alert), animated: true)
    let unused = DraftViewController()
    show(Toast("Saved"))
  }
}`, "Menu.swift").filter((v) => v.startsWith("link")), [
    "link CartViewController", "link FilterVC", "link HelpViewController", "link OrderViewController", "link Profile", "link SettingsViewController", "link showLogin",
  ]);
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

test("record names a call through a cast or a non-null assertion", () => {
  const handler = (body) => values(`const a = <button onClick={() => ${body}}>x</button>;`, "Bar.tsx");

  assert.deepStrictEqual(handler("input.current!.click()"), ["handler onClick input.current.click"]);
  assert.deepStrictEqual(handler("(input.current as HTMLInputElement).focus()"), ["handler onClick input.current.focus"]);
  assert.deepStrictEqual(handler("{ (window as any).openChat() }"), ["handler onClick window.openChat"]);
  assert.deepStrictEqual(handler("( input.current as unknown as HTMLInputElement ).focus()"), ["handler onClick input.current.focus"]);
  assert.deepStrictEqual(handler("updateUser(data as User).unwrap()"), ["handler onClick updateUser"]);
  assert.deepStrictEqual(values("Button(onPressed: () => form.currentState!.save(), child: x);", "page.dart"), ["handler onPressed form.currentState.save"]);
});

test("record names the call that && guards, not the flag in front of it", () => {
  const handler = (body) => values(`<button onClick={${body}} />`, "Bar.tsx");

  assert.deepStrictEqual(handler("canEdit && save"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("() => canEdit && save()"), ["handler onClick save"]);
  assert.deepStrictEqual(handler('(e) => e.key === "Enter" && submit()'), ["handler onClick submit"]);
  assert.deepStrictEqual(handler("() => ready && items.length > 0 && (send())"), ["handler onClick send"]);
  assert.deepStrictEqual(handler("() => canEdit &&\n    save()"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("() => save(a && b)"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("() => { save()\n  open && close() }"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("() => (next = a && b)"), ["handler onClick next"]);
  assert.deepStrictEqual(handler("() => save() && ready"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("async () => canEdit && await save()"), ["handler onClick save"]);

  const started = Date.now();
  handler(`() => ${"!a && ".repeat(80)}!a`);
  handler(`() => a${" !== b".repeat(80)};`);
  assert.ok(Date.now() - started < 1000, "a long condition should not stall record");
  assert.deepStrictEqual(handler("() => save('x') + ' && fake()'"), ["handler onClick save"]);
});

test("record names the work of a declared async or useCallback handler", () => {
  const src = `const onFinish = async (values: Record<string, any>): Promise<void> => {
  await submit(values);
};
const onOpen = useCallback(() => {
  setOpen(true);
}, []);
const onPick = React.useCallback<(id: string) => void>(async (id) => pick(id), [pick]);
const onDrop = async function (e) { upload(e); };
const onSend = async (e): Promise<{ ok: boolean }> => send(e);
const onLogin = async (event) => {
  event.preventDefault();
  await login();
};
const onEmpty = async () => {};
const onScroll = useCallback((e) => {
  'worklet'
  track(e);
}, []);
`;

  assert.deepStrictEqual(values(src, "Form.tsx"), ["handler onDrop upload", "handler onFinish submit", "handler onLogin login", "handler onOpen setOpen", "handler onPick pick", "handler onScroll track", "handler onSend send"]);
  assert.deepStrictEqual(values("<script>\n  const onsubmit = async (event) => {\n    event.preventDefault();\n    await send();\n  };\n</script>", "Form.svelte"), ["handler onsubmit send"]);
});

test("record names a declared handler that is a plain arrow or function", () => {
  assert.deepStrictEqual(values(`const onSearch = query => {
  run(query.trim());
};
const onSubmit = (event: Event) => {
  event.preventDefault();
  changePassword.mutate([{ password }]);
};
const onPick = (id) => pick(id);
const onDrop = function (e) { upload(e); };
const onFinish: SubmitHandler<Inputs> = (data) => { send(data); };
const onMove: (id: string) => void = (id) => move(id);
const onEmpty = () => {};
class Player { onEnd = (): void => { this.stop(); }; }
`, "Form.tsx"), [
    "handler onDrop upload", "handler onEnd this.stop", "handler onFinish send", "handler onMove move",
    "handler onPick pick", "handler onSearch run", "handler onSubmit changePassword.mutate",
  ]);
  assert.deepStrictEqual(values(`<Row onPick={(id) => pick(id)} onOpen={open} />;
const onSize: number = 4;
function Row({ onPick = () => {} }: { onPick: () => void }) {}`, "Row.tsx"), ["handler onOpen open", "handler onPick pick"]);
});

test("record keeps a flag such as onSale out of the handlers", () => {
  assert.deepStrictEqual(values(`const onSale = product.price < product.oldPrice;
const onScreen = useElementVisibility(card);
const onHome = pathname === "/"
const onDrawerOpen = ref(false);
const onTrial = computed(() => plan.value === "trial");
const onRoad = orders.some((order) => order.sent);
const onLabel = "On";
const onEvent = { addListener: (fn) => listeners.push(fn) };
let onTop = true;
onTop = window.scrollY < 10;
const onColor = stateColor(state, "on");
class Globe { private onView = false; readonly onMove = { add: (fn) => fn }; }
function Row({ onPick = noop, size }) {}`, "Card.tsx"), []);
  assert.deepStrictEqual(values(`const onSubmit = handleSubmit((data) => send(data));
const onSearch = debounce(search, 300)
const onMapClick = useNativeEvent(onClick);
const onClose = props.onClose;
const onSave = save
const onScroll = smooth ? () => glide() : undefined;
const onLoad = props.onLoad ?? noop;
card.onSelect = select;`, "Form.tsx"), [
    "handler onClose props.onClose", "handler onLoad props.onLoad", "handler onMapClick useNativeEvent", "handler onSave save",
    "handler onScroll glide", "handler onSearch debounce", "handler onSubmit handleSubmit",
  ]);
  assert.deepStrictEqual(values("<button onClick=save()>Save</button>", "form.html"), ["handler onClick save"]);
});

test("record ignores Angular-looking text inside a regex literal (issue #1801)", () => {
  assert.deepStrictEqual(values("const pattern = /{ redirectTo: 'orders' }/;", "app.routes.ts"), []);
});

test("record reads the fields of a Rails form", () => {
  assert.deepStrictEqual(values(`<%= form_with model: @user do |f| %>
  <%= f.text_field :name, required: true %>
  <%= f.email_field(:email) %>
  <%= f.select :country, countries %>
  <%= f.check_box "terms" %>
  <%= f.fields_for :address do |address| %><%= address.text_area :street %><% end %>
  <%= f.label :name %><%= f.text_field attribute %><%= f.text_field "user_" + kind %><%= f.text_field :user.to_s %>
  <% if admin? # f.text_field :older %><%= f.time_select :starts_at if admin? %>
  <%# f.text_field :old %>
<% end %>
<%= text_field_tag :q, params[:q] %>`, "form.html.erb"), [
    "field name", "field email", "field country", "field terms", "field street", "field q", "field starts_at",
  ].sort());
  const started = Date.now();
  values(`<%${"-".repeat(100000)}`, "form.html.erb");
  assert.ok(Date.now() - started < 3000, "a long tag should not stall record");
});

test("record names the work a handler puts off", () => {
  const handler = (body) => values(`const a = <button onClick={() => ${body}}>x</button>;`, "Bar.tsx");

  assert.deepStrictEqual(handler("setTimeout(() => inputRef.current?.focus(), 100)"), ["handler onClick inputRef.current.focus"]);
  assert.deepStrictEqual(handler("{ startTransition(async () => {\n    const res = await save(id);\n  }); }"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("requestAnimationFrame(() => { open(); })"), ["handler onClick open"]);
  assert.deepStrictEqual(handler("requestAnimationFrame((time) => draw(time))"), ["handler onClick draw"]);
  assert.deepStrictEqual(handler("setTimeout(() => ready && (save()), 100)"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("setTimeout(() => ready && (save()), delay())"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("setTimeout(() => { return (save()); }, delay())"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("setTimeout(close, 100)"), ["handler onClick setTimeout"]);
  assert.deepStrictEqual(handler("setTimeout(() => {}, 100)"), ["handler onClick setTimeout"]);
  assert.deepStrictEqual(handler("setTimeout(() => { const next = swap(); [a.x, b.x] = next; }, 100)"), ["handler onClick setTimeout"]);
});

test("record reads handlers added with addEventListener", () => {
  assert.deepStrictEqual(values(`const form = document.querySelector("form");
form.addEventListener("submit", save);
window.addEventListener('keydown', (e) => { if (e.key === "Escape") { close(); } }, { passive: true });
menu?.addEventListener("click", function (event) { event.preventDefault(); openMenu(); });
document.addEventListener("scroll", () => {}, true);
target.addEventListener(name, run);
form.removeEventListener("submit", save);
document.addEventListener("DOMContentLoaded", () => {
  setup();
  form.addEventListener("reset", clear);
  ${"render();\n".repeat(500)}
});
button.addEventListener("click", async () => {
  await send();
});`, "form.js"), ["handler DOMContentLoaded setup", "handler click openMenu", "handler click send", "handler keydown close", "handler reset clear", "handler submit save"]);
  assert.deepStrictEqual(values(`<script>input.addEventListener("input", search)</script>`, "index.html"), ["handler input search"]);
});

test("record reads the handlers a menu, an alert or a toast takes in an object", () => {
  assert.deepStrictEqual(values(`const items = [
  { label: "Rename", icon: "i-pencil", onSelect: () => rename(chat.id) },
  { label: "Delete", onSelect: remove },
  { label: "Copy", onSelect() { copy(url); toast.add({ title: "Copied" }); } },
  { label: "Export", onClick: async () => { await exportAll(); }, icon },
  { label: "New", command: () => create() },
];
Alert.alert("Delete?", "", [{ text: "Cancel" }, { text: "Delete", onPress: () => destroy(id) }]);
Modal.confirm({ title: "Sure?", async onOk() { await leave(); }, onCancel: close });
toast("Archived", { action: { label: "Undo", onClick: undo } });
const cell = done ? h(Check) : h(Button, { onClick: (e) => { e.stopPropagation(); finish(row); } });
const table = <Table rowSelection={{ onChange: (keys) => pickRows(keys) }} />;`, "Menu.tsx"), [
    "handler command create", "handler onCancel close", "handler onChange pickRows", "handler onClick exportAll", "handler onClick finish", "handler onClick undo",
    "handler onOk leave", "handler onPress destroy", "handler onSelect copy", "handler onSelect remove", "handler onSelect rename",
  ]);
  assert.deepStrictEqual(values(`<script setup>
const items = [{ label: 'Log out', onSelect: logout }]
</script>
<template><UButton :items="[{ label: 'Pin', onSelect: () => pin(id) }]" /></template>`, "Menu.vue"), ["handler onSelect logout", "handler onSelect pin"]);
  assert.deepStrictEqual(values(`interface Props { onSelect: (id: string) => void; onClose: () => void }
type Row = { onClick: Handler; onPress?: () => void };
function Menu({ onSelect: pick, onClose }: { onSelect: () => void, onClose: Close }) {}
const { onChange: change } = props;
const args = { onClick: undefined, onChange: () => {}, onSelect: null, onPress: jest.fn() };
useMutation({ mutationFn: save, onSuccess: () => refresh(), onError: report });
const tasks = { command: () => build(), handler: serve };
const example = "{ onClick: save }";
class Table { onSelect(id) { pick(id); } }`, "Menu.tsx"), []);
  assert.deepStrictEqual(values("<script>\nexport default { methods: { onSelect(id) { pick(id); } }, props: { onClose: Function } }\n</script>", "Menu.vue"), []);

  const started = Date.now();
  for (const src of ["const onSave = (".repeat(50000), "{ onClick: ( }, ".repeat(50000), '{ label: "a", onSelect: () => pick(id) },\n'.repeat(10000)]) extract(src, "menu.ts");
  assert.ok(Date.now() - started < 2000, "many handlers in objects should not stall record");
});

test("record names the handler of a Lit event binding", () => {
  const src = "const view = html`<button @click=${this._save}>Save</button>\n" +
    '<x-menu @item-picked="${(e) => this.pick(e.detail)}"></x-menu>\n' +
    "<input @input=${async () => { await this.search(); }}>\n" +
    "<a @click=${this.path ? nothing : this._edit}></a>\n" +
    "<slot @resize=${\n  // sent once it is drawn\n  this._show\n}></slot>`;";

  assert.deepStrictEqual(values(src, "view.ts"), [
    "handler @click this._edit",
    "handler @click this._save",
    "handler @input this.search",
    "handler @item-picked this.pick",
    "handler @resize this._show",
  ]);
  assert.deepStrictEqual(values("<Button onClick={nothing} />", "Bar.tsx"), ["handler onClick nothing"]);
  assert.deepStrictEqual(values('<button @click="$emit(\'close\')">x</button>', "Bar.vue"), ["handler @click $emit"]);
});

test("record reads the handlers jQuery adds", () => {
  assert.deepStrictEqual(values(`$("#save").on("click", save);
$(document).on("click", ".remove", function (e) { e.preventDefault(); removeRow(this); });
jQuery('form').submit(() => send());
$menu.on('mouseenter focusin', open);
$("#name").addClass("ready").on("focus", { hint: 1 }, showHint).on("blur", "[data-a=\\"b\\"]", () => { check(this); });
$("#save").click();
$("#save").on("click", ".row", null);
emitter.on("click", ignored);`, "page.js"), ["handler blur check", "handler click removeRow", "handler click save", "handler focus showHint", "handler mouseenter focusin open", "handler submit send"]);
  assert.deepStrictEqual(values('$("#save").on("click", () => {});\nsetTimeout(() => boot(), 10);', "page.js"), []);
});

test("record names a handler that calls a #private member", () => {
  const src = "html`<form @submit=${(e: Event) => { e.preventDefault(); this.#form.api.handleSubmit(); }}>\n" +
    "<button @click=${this.#reset}>Reset</button></form>`;";

  assert.deepStrictEqual(values(src, "view.ts"), ["handler @click this.#reset", "handler @submit this.#form.api.handleSubmit"]);
});

test("record reads what a Bootstrap or popover button opens", () => {
  assert.deepStrictEqual(values(`<button data-bs-toggle="modal" data-bs-target="#cart">Cart</button>
<a data-toggle="collapse" data-target='#menu'>Menu</a>
<button popovertarget="help">Help</button>
<button commandfor="ask" command="show-modal">Ask</button>
<div data-target="tabs.panel" data-bs-target="#{{ id }}"></div>`, "menu.html"), ["link #ask", "link #cart", "link #help", "link #menu"]);
  assert.deepStrictEqual(values(`const a = <button popoverTarget="help">Help</button>;
const b = <button commandFor={"ask"} command="show-modal">Ask</button>;`, "Menu.tsx"), ["link #ask", "link #help"]);
});

test("record keeps Angular redirects after a regex containing a quote (issue #1801)", () => {
  assert.deepStrictEqual(values('const quote = /"/; const routes = [{ redirectTo: "/orders" }];', "app.routes.ts"), ["link /orders"]);
});

test("record names the work after preventDefault() on an inline handler's own event", () => {
  const handlers = (src, file) => values(src, file).filter((v) => v.startsWith("handler"));

  assert.deepStrictEqual(
    handlers(`<a href="/logout" onclick="event.preventDefault(); document.getElementById('out').submit();">Log out</a>`, "nav.html"),
    ["handler onclick document.getElementById"],
  );
  assert.deepStrictEqual(handlers('<button (click)="$event.stopPropagation(); open()">x</button>', "bar.component.html"), ["handler (click) open"]);
  assert.deepStrictEqual(handlers('<template><a @click="$event.preventDefault(); $event.stopPropagation(); go()">x</a></template>', "Bar.vue"), ["handler @click go"]);
  assert.deepStrictEqual(handlers('<a onclick="event.preventDefault()">x</a>', "nav.html"), ["handler onclick event.preventDefault"]);
  assert.deepStrictEqual(handlers('<a onclick="event.preventDefault();;">x</a>', "nav.html"), ["handler onclick event.preventDefault"]);
  assert.deepStrictEqual(handlers('<a onclick="event.preventDefault();; save()">x</a>', "nav.html"), ["handler onclick save"]);
  assert.deepStrictEqual(handlers('<a onclick="event.preventDefault(); /* later */">x</a>', "nav.html"), ["handler onclick event.preventDefault"]);

  const started = Date.now();
  handlers(`<a onclick="event.preventDefault()${"\n".repeat(200000)}}">x</a>`, "nav.html");
  assert.ok(Date.now() - started < 2000, "blank lines after preventDefault() should not stall record");
});

test("record names the arrow a handler keeps behind a condition", () => {
  assert.deepStrictEqual(values("<Row onClick={onPick && (() => onPick(id))} />", "Row.tsx"), ["handler onClick onPick"]);
  assert.deepStrictEqual(values("<Row onChange={onChange && ((e) => onChange(e.target.value))} />", "Row.tsx"), ["handler onChange onChange"]);
  assert.deepStrictEqual(values("<Row onClick={isBusy || !isOpen ? () => {} : () => { close(); }} />", "Row.tsx"), ["handler onClick close"]);
  assert.deepStrictEqual(values("<Row onClick={isBusy ? () => {} : undefined} />", "Row.tsx"), []);
  assert.deepStrictEqual(values("<Row onClick={isReady && send} />", "Row.tsx"), ["handler onClick send"]);
});

test("record names the work inside Qwik's $() and sync$()", () => {
  assert.deepStrictEqual(values(`<button onClick$={$(() => save(id))} />
<button onMouseLeave$={$(async () => { await close(); })} />
<button onKeyDown$={[sync$((event) => event.preventDefault()), $(() => search())]} />
<button onFocus$={[track, $(() => search())]} />`, "Bar.tsx"), [
    "handler onClick$ save", "handler onFocus$ search", "handler onFocus$ track", "handler onKeyDown$ search", "handler onMouseLeave$ close",
  ]);
  assert.deepStrictEqual(values("const onSubmit$ = $(async () => { await send(); });\nconst onReset = $(() => clear());", "Bar.tsx"), ["handler onReset clear", "handler onSubmit$ send"]);
  assert.deepStrictEqual(values("<button onClick$={$(() => (open.value = !open.value))} class='wide' />", "Bar.tsx"), ["handler onClick$ open.value"]);
  assert.deepStrictEqual(values('const onSale = $(".sale"); const onHide = $("#a").hide();', "bar.js"), []);
});

test("record names the first case of a handler that switches", () => {
  const tsx = `<div onKeyDown={(event) => {
  switch (event.nativeEvent.key) {
    case "Enter":
    case "a:b": {
      focusNode(child.current);
      break;
    }
    default:
      close();
  }
}} />`;

  assert.deepStrictEqual(values(tsx, "Menu.tsx"), ["handler onKeyDown focusNode"]);
  assert.deepStrictEqual(values('<a onKeyDown={(e) => { switch (e.key) { case"Enter": { const id = e.target.id; await save(id); } } }} />', "Menu.tsx"), ["handler onKeyDown save"]);
  assert.deepStrictEqual(values("Button(onPressed: () { switch (controller.status) { case AnimationStatus.completed: controller.reverse(); } });", "menu.dart"), ["handler onPressed controller.reverse"]);
});

test("record names the first case that works in a Swift switch, a Kotlin when or if and a Dart switch expression", () => {
  assert.deepStrictEqual(values(`Button("Sort") {
  switch mode {
  case .none:
    break
  case .name(let field), .title(let field):
    try await model.sort(by: field)
  default:
    close()
  }
}
Card().onTapGesture {
  guard let id = item.id else {
    if isDebug { log("no id") }
    return
  }
  open(id)
}`, "Bar.swift"), ["handler action model.sort", "handler onTapGesture open"]);
  assert.deepStrictEqual(values(`Tab(onClick = { when (tab) { Tab.Home -> {}; Tab.Cart -> openCart(); else -> close() } })
Tab(onClick = { when { ready -> { send() } } })
Tab(onClick = if (canEdit) { { edit() } } else null)
Tab(onClick = if (canEdit) ::rename else ::cancel)
key.setOnTouchListener { v, e ->
  when (e.action) {
    MotionEvent.ACTION_MOVE -> true
    MotionEvent.ACTION_DOWN -> press(v)
    else -> false
  }
}
key.setOnLongClickListener(if (held) hold else null)`, "Bar.kt"), [
    "handler onClick ::rename", "handler onClick edit", "handler onClick openCart", "handler onClick send",
    "handler setOnLongClickListener hold", "handler setOnTouchListener press",
  ]);
  assert.deepStrictEqual(values(`Tab(onTap: switch (tab) { Tab.home => null, Tab.cart => openCart, _ => close });
Tab(onTap: () => switch (tab) { Tab.home => openHome(), _ => close() });
Tab(onTap: switch (tab) { Tab.help => openHelp, _ => null });`, "bar.dart"), ["handler onTap openCart", "handler onTap openHelp", "handler onTap openHome"]);
  assert.deepStrictEqual(values("const onLayout = useCallback((e) => { const { nativeEvent: { layout: { width } } } = e; setWidth(width); }, []);", "Bar.tsx"), ["handler onLayout setWidth"]);
});

test("record keeps Angular redirects after regex character classes and division (issue #1801)", () => {
  assert.deepStrictEqual(values('const quote = /["/]/g; const ratio = total / count; const routes = [{ redirectTo: "/cart" }];', "app.routes.ts"), ["link /cart"]);
});

test("record reads fields bound with wire:model and x-model", () => {
  const src = `<input type="email" wire:model.live.debounce.300ms="form.email">
<x-text-input wire:model="password" />
<input type="checkbox" x-model="open">
<select x-model.number='filters[0].size'></select>
<input wire:model="{{ $name }}">
<input x-model=email>
<input x-model="fields['billing-email']">
<div wire:loading wire:target="save"></div>
`;

  assert.deepStrictEqual(values(src, "login.blade.php").filter((v) => v.startsWith("field")), ["field email", "field fields['billing-email']", "field filters[0].size", "field form.email", "field open", "field password"]);
});

test("record keeps the key of a field bound as form['email']", () => {
  assert.deepStrictEqual(values(`<template><input v-model="form['email']"><input v-model='form["zip code"].value'><input v-model="rows[i].qty"></template>`, "Form.vue"),
    ["field form[\"zip code\"].value", "field form['email']", "field rows[i].qty"]);
  assert.deepStrictEqual(values(`<input bind:value={form['email']}>`, "Form.svelte"), ["field form['email']"]);
  assert.deepStrictEqual(values(`<input [(ngModel)]="model['email']">`, "form.html"), ["field model['email']"]);
});

test("record reads an Angular field bound with [formControl]", () => {
  const src = `<input [formControl]="search">
<input [formControl]="form.controls['email']">
<input formControlName="phone">
<input [formControl]="
  city
">
<app-panel [formControlState]="state"></app-panel>`;

  assert.deepStrictEqual(values(src, "search.component.html"), ["field city", "field form.controls['email']", "field phone", "field search"]);
});

test("record reads an Angular field bound to a signal form, a one-way ngModel or a two-way value", () => {
  assert.deepStrictEqual(values(`<input type="email" [formField]="loginForm.email">
<input [formField]="address().street">
<input [ngModel]="query()" (ngModelChange)="query.set($event)">
<input [(ngModel)]="user().name">
<input [(ngModel)]=city>
<mat-select [(value)]="plan"></mat-select>
<mat-checkbox [(checked)]="isOn">On</mat-checkbox>
<app-panel [value]="total" [(open)]="isOpen" [formFieldState]="state"></app-panel>`, "login.component.html"), [
    "field address().street", "field city", "field isOn", "field loginForm.email", "field plan", "field query", "field user().name", "handler (ngModelChange) query.set",
  ]);
});

test("record reads the page a Turbo frame loads", () => {
  assert.deepStrictEqual(values(`<turbo-frame id="orders" src="/orders" loading="lazy"></turbo-frame>
<div data-turbo-frame="modal"></div>`, "orders.html"), ["id orders", "link /orders", "link turbo-frame modal"]);
  assert.deepStrictEqual(values(`<%= turbo_frame_tag "lines", src: order_lines_path(@order), loading: :lazy do %><% end %>
<%= turbo_frame_tag dom_id(@order), src: "/help" %>
<%= turbo_frame_tag "empty" %>
<%= button_tag "New", data: { turbo_frame: :modal } %>
<%= button_tag "Top", data: { turbo_frame: "_top" } %>`, "orders.html.erb"), ["link /help", "link order_lines_path", "link turbo-frame _top", "link turbo-frame modal"]);
  assert.deepStrictEqual(values(`<%= turbo_frame_tag "lines",\n      src: orders_path %>`, "orders.html.erb"), ["link orders_path"]);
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

test("record names the call inside a Swift if and after a guard", () => {
  const action = (body) => values(`Button("Save") { ${body} }`, "Bar.swift");

  assert.deepStrictEqual(action("if editing { vm.save() }"), ["handler action vm.save"]);
  assert.deepStrictEqual(action("if let user = vm.user, user.can(.edit) { vm.save(user) } else { vm.logIn() }"), ["handler action vm.save"]);
  assert.deepStrictEqual(action("guard vm.isValid else { return }\n  vm.save()"), ["handler action vm.save"]);
  assert.deepStrictEqual(action("if busy { return }\n  Task { await vm.save() }"), ["handler action vm.save"]);
  assert.deepStrictEqual(action("vm.save()\n  if done { dismiss() }"), ["handler action vm.save"]);
  assert.deepStrictEqual(action("guard ok else { return }\n  let id = vm.id\n  #if os(visionOS)\n  openWindow(id)\n  #else\n  show(id)\n  #endif"), ["handler action openWindow"]);
  assert.deepStrictEqual(action("guard let id = vm.id,\n    vm.isValid else { return }\n  vm.save(id)"), ["handler action vm.save"]);
  assert.deepStrictEqual(action("guard let id = vm.id,\n    vm.isValid\n  else { return }\n  #if os(iOS)\n  vm.save(id)\n  #endif"), ["handler action vm.save"]);
  assert.deepStrictEqual(action("if busy { return }\n  if offline { return }\n  vm.save()"), ["handler action vm.save"]);
  assert.deepStrictEqual(action("if busy { return } else { vm.save() }"), ["handler action vm.save"]);
});

test("record names the work inside withAnimation and DispatchQueue.main.async", () => {
  const action = (body) => values(`Button("Edit") { ${body} }`, "Bar.swift");

  assert.deepStrictEqual(action("withAnimation { isEditing.toggle() }"), ["handler action isEditing.toggle"]);
  assert.deepStrictEqual(action("withAnimation(.easeIn(duration: 0.2)) { if ok { vm.open() } }"), ["handler action vm.open"]);
  assert.deepStrictEqual(action("DispatchQueue.main.async { vm.save() }"), ["handler action vm.save"]);
  assert.deepStrictEqual(action("withAnimation { _ = open.insert(id) }"), ["handler action open.insert"]);
  assert.deepStrictEqual(action("Task { _ = try? await vm.save() }"), ["handler action vm.save"]);
  assert.deepStrictEqual(values(".onTapGesture { withAnimation { show = true } }", "Bar.swift"), ["handler onTapGesture show"]);
});

test("record keeps Angular redirects after division following a member or a newline (issue #1801)", () => {
  const routes = 'const routes = [{ path: "", redirectTo: "/orders" }];';
  for (const ratio of ['const ratio = totals.return / count; ', 'const ratio = total\n / count; ']) {
    assert.deepStrictEqual(values(ratio + routes, "app.routes.ts"), ["link /orders"]);
  }
});

test("record reads the hook of a Phoenix element", () => {
  assert.deepStrictEqual(values(`<div id="editor" phx-hook="Editor" data-phx-hook="No"></div>
<div phx-hook=".Colocated"></div>
<div phx-hook={@hook}></div>`, "page.html.heex"), ["handler phx-hook .Colocated", "handler phx-hook Editor", "id editor"]);
});

test("record reads past a Swift condition that spans lines or holds a closure", () => {
  const action = (body) => values(`Button("Vote") { ${body} }`, "Bar.swift");

  assert.deepStrictEqual(action("if !poll.expired,\n  let index = poll.index\n{\n  vm.vote(index)\n}"), ["handler action vm.vote"]);
  assert.deepStrictEqual(action("if let index = tags.firstIndex(where: { $0.name.lowercased() == tag }) { tags.remove(at: index) }"), ["handler action tags.remove"]);
  assert.deepStrictEqual(action("if let account {\n  #if os(visionOS)\n  openWindow(account)\n  #endif\n}"), ["handler action openWindow"]);
  assert.deepStrictEqual(action("if tags.contains(where: { $0.id == tag.id }) { return }\n tags.append(tag)"), ["handler action tags.append"]);
});

test("record reads a meta refresh as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('<meta http-equiv="refresh" content="0;url=/login">\n', "a.html"), ["/login"]);
  assert.deepStrictEqual(links('<meta content="0; URL=/orders" http-equiv="refresh">\n', "a.html"), ["/orders"]);
  assert.deepStrictEqual(links('<meta http-equiv="content-type" content="text/html">\n', "a.html"), []);
  assert.deepStrictEqual(links('<meta http-equiv="refresh" content="5">\n', "a.html"), []);
  assert.deepStrictEqual(links('<a href="/login">Login</a>\n', "a.html"), ["/login"]);
});

test("record reads an iframe src as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('<iframe src="/login"></iframe>\n', "a.html"), ["/login"]);
  assert.deepStrictEqual(links('<iframe title="Help" src="/help"></iframe>\n', "a.html"), ["/help"]);
  assert.deepStrictEqual(links('<iframe src={"/orders"} />\n', "a.tsx"), ["/orders"]);
  assert.deepStrictEqual(links('<iframe src={url}></iframe>\n', "a.tsx"), []);
  assert.deepStrictEqual(links('<iframe></iframe>\n', "a.html"), []);
  assert.deepStrictEqual(links('<a href="/login">Login</a>\n', "a.html"), ["/login"]);
});

test("record takes setLocation for a page only when it gets a path", () => {
  const links = (src, file = "nav.ts") => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('setLocation("/about");\n'), ["/about"]);
  assert.deepStrictEqual(links('setLocation("~/orders", { replace: true });\n'), ["~/orders"]);
  assert.deepStrictEqual(links('const [location, setLocation] = useState("");\nsetLocation("Istanbul");\n'), []);
  assert.deepStrictEqual(links('map.setLocation("/x");\n'), []);
});

test("record reads pjax.loadUrl as a link", () => {
  const links = (src, file = "nav.ts") => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('pjax.loadUrl("/orders");\n'), ["/orders"]);
  assert.deepStrictEqual(links('pjax.loadUrl("/orders", { timeout: 10 });\n'), ["/orders"]);
  assert.deepStrictEqual(links('pjax.loadUrl("/orders/" + id);\n'), []);
  assert.deepStrictEqual(links('pjax.refresh();\n'), []);
});

test("record reads swup.loadPage as a link", () => {
  const links = (src, file = "nav.ts") => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('swup.loadPage({ url: "/about" });\n'), ["/about"]);
  assert.deepStrictEqual(links('swup.navigate("/orders");\n'), ["/orders"]);
  assert.deepStrictEqual(links('swup.preload("/about");\n'), []);
  assert.deepStrictEqual(links('swup.loadPage({ url: "/users/" + id });\n'), []);
});

test("record reads the target of page.redirect", () => {
  const links = (src, file = "nav.ts") => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('page.redirect("/login");\n'), ["/login"]);
  assert.deepStrictEqual(links('page.redirect("/old", "/new");\n'), ["/new"]);
  assert.deepStrictEqual(links('res.page.redirect("/x");\n'), []);
  assert.deepStrictEqual(links('page.redirect("/users/" + id);\n'), []);
});

test("record reads navigateBack as a link", () => {
  const links = (src, file = "nav.ts") => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('this.nav.navigateBack("/home");\n'), ["/home"]);
  assert.deepStrictEqual(links('this.nav.navigateBack("/home", { animated: false });\n'), ["/home"]);
  assert.deepStrictEqual(links('this.nav.navigateBack("/users/" + id);\n'), []);
  assert.deepStrictEqual(links('this.nav.back();\n'), []);
});

test("record reads up.render and up.navigate with a target", () => {
  const links = (src, file = "nav.ts") => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('up.render(".list", { url: "/orders" });\n'), ["/orders"]);
  assert.deepStrictEqual(links('up.navigate({ url: "/about", history: true });\n'), ["/about"]);
  assert.deepStrictEqual(links('up.navigate(".main", { url: "/help" });\n'), ["/help"]);
  assert.deepStrictEqual(links('up.render(".list", { content: html });\n'), []);
  assert.deepStrictEqual(links('up.render(".list", { url: "/users/" + id });\n'), []);
});

test("record reads the page an Electron window loads", () => {
  const links = (src, file = "nav.ts") => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('mainWindow.loadURL("https://a.com/docs");\n'), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('win.loadURL("https://a.com/help", { userAgent: ua });\n'), ["https://a.com/help"]);
  assert.deepStrictEqual(links('win.webContents.loadURL("https://a.com/faq");\n'), ["https://a.com/faq"]);
  assert.deepStrictEqual(links('win.loadURL("https://a.com/" + id);\n'), []);
  assert.deepStrictEqual(links('win.loadFile("index.html");\n'), []);
});

test("record reads parent and top location as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('parent.location = "/login";\n', "nav.ts"), ["/login"]);
  assert.deepStrictEqual(links('top.location.assign("/orders");\n', "nav.ts"), ["/orders"]);
  assert.deepStrictEqual(links('self.location.replace("/home");\n', "nav.ts"), ["/home"]);
  assert.deepStrictEqual(links('parent.location.href = "/inbox";\n', "nav.ts"), ["/inbox"]);
  assert.deepStrictEqual(links('window.location = "/login";\n', "nav.ts"), ["/login"]);
  assert.deepStrictEqual(links('other.location = "/x";\n', "nav.ts"), []);
  assert.deepStrictEqual(links('parent.location = "/users/" + id;\n', "nav.ts"), []);
});

test("record reads Response.redirect as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('return Response.redirect("/login");\n', "worker.ts"), ["/login"]);
  assert.deepStrictEqual(links('Response.redirect("https://a.com/docs", 302);\n', "worker.ts"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('res.redirect("/x");\n', "app.ts"), []);
  assert.deepStrictEqual(links('other.Response.redirect("/x");\n', "worker.ts"), []);
  assert.deepStrictEqual(links('Response.redirect("/users/" + id);\n', "worker.ts"), []);
});

test("record reads an embed src as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('<embed src="/login">\n', "a.html"), ["/login"]);
  assert.deepStrictEqual(links('<embed type="text/html" src="/help">\n', "a.html"), ["/help"]);
  assert.deepStrictEqual(links('<embed src={"/orders"} />\n', "a.tsx"), ["/orders"]);
  assert.deepStrictEqual(links('<embed src={url}>\n', "a.tsx"), []);
  assert.deepStrictEqual(links('<embed>\n', "a.html"), []);
  assert.deepStrictEqual(links('<a href="/login">Login</a>\n', "a.html"), ["/login"]);
});

test("record reads an object data as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('<object data="/login"></object>\n', "a.html"), ["/login"]);
  assert.deepStrictEqual(links('<object type="text/html" data="/help"></object>\n', "a.html"), ["/help"]);
  assert.deepStrictEqual(links('<object data={"/orders"} />\n', "a.tsx"), ["/orders"]);
  assert.deepStrictEqual(links('<object data={url}></object>\n', "a.tsx"), []);
  assert.deepStrictEqual(links('<object></object>\n', "a.html"), []);
  assert.deepStrictEqual(links('<a href="/login">Login</a>\n', "a.html"), ["/login"]);
});

test("record reads a frame src as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('<frame src="/login">\n', "a.html"), ["/login"]);
  assert.deepStrictEqual(links('<frame name="main" src="/help">\n', "a.html"), ["/help"]);
  assert.deepStrictEqual(links('<frame src={"/orders"} />\n', "a.tsx"), ["/orders"]);
  assert.deepStrictEqual(links('<frame src={url}>\n', "a.tsx"), []);
  assert.deepStrictEqual(links('<frame>\n', "a.html"), []);
  assert.deepStrictEqual(links('<a href="/login">Login</a>\n', "a.html"), ["/login"]);
});

test("record reads Ionic navigateRoot as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('nav.navigateRoot("/home");\n', "nav.ts"), ["/home"]);
  assert.deepStrictEqual(links('this.nav.navigateRoot("/orders");\n', "nav.ts"), ["/orders"]);
  assert.deepStrictEqual(links('navigateRoot("/login");\n', "nav.ts"), ["/login"]);
  assert.deepStrictEqual(links('navigateRootTo("/x");\n', "nav.ts"), []);
  assert.deepStrictEqual(links('nav.navigateRoot("/users/" + id);\n', "nav.ts"), []);
});

test("record reads up.visit as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('up.visit("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('up.visit("/users", { layer: "new" });\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('other.visit("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('group.visit("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('up.visit("/users/" + id);\n', "nav.js"), []);
});

test("record reads $.mobile.changePage as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('$.mobile.changePage("/login");\n', "nav.js"), ["/login"]);
  assert.deepStrictEqual(links('$.mobile.changePage("/orders", { reverse: true });\n', "nav.js"), ["/orders"]);
  assert.deepStrictEqual(links('other.changePage("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('$.mobile.changePage("/users/" + id);\n', "nav.js"), []);
  assert.deepStrictEqual(links('$.mobile.showPageLoadingMsg();\n', "nav.js"), []);
});

test("record reads setLocation as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('setLocation("/about");\n', "nav.ts"), ["/about"]);
  assert.deepStrictEqual(links('setLocation("/users", { replace: true });\n', "nav.ts"), ["/users"]);
  assert.deepStrictEqual(links('other.setLocation("/x");\n', "nav.ts"), []);
  assert.deepStrictEqual(links('setLocation("/users/" + id);\n', "nav.ts"), []);
});

test("record reads up.render as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('up.render({ url: "/about" });\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('up.render({ target: ".main", url: "/users" });\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('other.render({ url: "/x" });\n', "nav.js"), []);
  assert.deepStrictEqual(links('up.render({ url: "/users/" + id });\n', "nav.js"), []);
  assert.deepStrictEqual(links('up.render({ target: ".main" });\n', "nav.js"), []);
});

test("record reads useRouter().push as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('useRouter().push("/about");\n', "nav.ts"), ["/about"]);
  assert.deepStrictEqual(links('useRouter().replace("/users");\n', "nav.ts"), ["/users"]);
  assert.deepStrictEqual(links('router.push("/about");\n', "nav.ts"), ["/about"]);
  assert.deepStrictEqual(links('other.useRouter().push("/x");\n', "nav.ts"), []);
  assert.deepStrictEqual(links('useRouter().push("/users/" + id);\n', "nav.ts"), []);
});

test("record reads FlowRouter.go as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('FlowRouter.go("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('FlowRouter.go("/users", { replace: true });\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('other.go("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('vm.FlowRouter.go("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('FlowRouter.go("/users/" + id);\n', "nav.js"), []);
});

test("record reads up.layer.open as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('up.layer.open({ url: "/about" });\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('up.layer.open({ mode: "modal", url: "/users" });\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('other.layer.open({ url: "/x" });\n', "nav.js"), []);
  assert.deepStrictEqual(links('up.layer.open({ url: "/users/" + id });\n', "nav.js"), []);
  assert.deepStrictEqual(links('up.layer.open({ mode: "modal" });\n', "nav.js"), []);
});

test("record reads up-href as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('<a up-href="/about">About</a>\n', "a.html"), ["/about"]);
  assert.deepStrictEqual(links('<div up-href="/users">Users</div>\n', "a.html"), ["/users"]);
  assert.deepStrictEqual(links('<a href="/login">Login</a>\n', "a.html"), ["/login"]);
  assert.deepStrictEqual(links('<a up-href={url}>x</a>\n', "a.tsx"), []);
  assert.deepStrictEqual(links('<a data-up-href="/x">x</a>\n', "a.html"), []);
});

test("record reads useNavigate() as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('useNavigate()("/about");\n', "nav.ts"), ["/about"]);
  assert.deepStrictEqual(links('useNavigate()("/users");\n', "nav.ts"), ["/users"]);
  assert.deepStrictEqual(links('navigate("/about");\n', "nav.ts"), ["/about"]);
  assert.deepStrictEqual(links('other.useNavigate()("/x");\n', "nav.ts"), []);
  assert.deepStrictEqual(links('useNavigate()("/users/" + id);\n', "nav.ts"), []);
});

test("record reads highway.redirect as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('highway.redirect("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('highway.redirect("/users");\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('other.redirect("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('res.redirect("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('highway.redirect("/users/" + id);\n', "nav.js"), []);
});

test("record reads up.replace as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('up.replace(".main", "/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('up.replace("#page", "/users");\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('other.replace(".main", "/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('up.replace(".main", "/users/" + id);\n', "nav.js"), []);
});

test("record reads smoothState.load as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('smoothState.load("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('smoothState.load("/users");\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('other.load("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('vm.smoothState.load("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('smoothState.load("/users/" + id);\n', "nav.js"), []);
});

test("record reads browserHistory.push as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('browserHistory.push("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('browserHistory.replace("/login");\n', "nav.js"), ["/login"]);
  assert.deepStrictEqual(links('other.push("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('vm.browserHistory.push("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('browserHistory.push("/users/" + id);\n', "nav.js"), []);
});

test("record reads hashHistory.push as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('hashHistory.push("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('hashHistory.replace("/login");\n', "nav.js"), ["/login"]);
  assert.deepStrictEqual(links('other.push("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('vm.hashHistory.push("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('hashHistory.push("/users/" + id);\n', "nav.js"), []);
});

test("record reads page.redirect as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('page.redirect("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('page.redirect("/users");\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('res.redirect("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('other.redirect("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('page.redirect("/users/" + id);\n', "nav.js"), []);
});

test("record reads memoryHistory.push as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('memoryHistory.push("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('memoryHistory.replace("/login");\n', "nav.js"), ["/login"]);
  assert.deepStrictEqual(links('other.push("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('vm.memoryHistory.push("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('memoryHistory.push("/users/" + id);\n', "nav.js"), []);
});

test("record reads createBrowserHistory().push as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('createBrowserHistory().push("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('createBrowserHistory().replace("/login");\n', "nav.js"), ["/login"]);
  assert.deepStrictEqual(links('other.createBrowserHistory().push("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('createBrowserHistory().push("/users/" + id);\n', "nav.js"), []);
});

test("record reads createHashHistory().push as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('createHashHistory().push("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('createHashHistory().replace("/login");\n', "nav.js"), ["/login"]);
  assert.deepStrictEqual(links('other.createHashHistory().push("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('createHashHistory().push("/users/" + id);\n', "nav.js"), []);
});

test("record reads useHistory().push as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('useHistory().push("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('useHistory().replace("/login");\n', "nav.js"), ["/login"]);
  assert.deepStrictEqual(links('other.useHistory().push("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('useHistory().push("/users/" + id);\n', "nav.js"), []);
});

test("record reads WebBrowser.openAuthSessionAsync as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('WebBrowser.openAuthSessionAsync("https://a.com/login");\n', "auth.ts"), ["https://a.com/login"]);
  assert.deepStrictEqual(links('WebBrowser.openAuthSessionAsync("https://a.com/oauth", "app://redirect");\n', "auth.ts"), ["https://a.com/oauth"]);
  assert.deepStrictEqual(links('other.openAuthSessionAsync("https://a.com/x");\n', "auth.ts"), []);
  assert.deepStrictEqual(links('WebBrowser.openAuthSessionAsync("https://a.com/" + id);\n', "auth.ts"), []);
});

test("record reads Capacitor Browser.open as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('Browser.open({ url: "https://a.com/docs" });\n', "nav.ts"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('Capacitor.Plugins.Browser.open({ url: "https://a.com/help" });\n', "nav.ts"), ["https://a.com/help"]);
  assert.deepStrictEqual(links('other.open({ url: "https://a.com/x" });\n', "nav.ts"), []);
  assert.deepStrictEqual(links('Browser.open({ url: "https://a.com/" + id });\n', "nav.ts"), []);
  assert.deepStrictEqual(links('Browser.open({ windowName: "_blank" });\n', "nav.ts"), []);
});

test("record reads InAppBrowser.open as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('InAppBrowser.open("https://a.com/docs", "_blank");\n', "nav.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('cordova.InAppBrowser.open("https://a.com/help", "_system");\n', "nav.js"), ["https://a.com/help"]);
  assert.deepStrictEqual(links('other.open("https://a.com/x", "_blank");\n', "nav.js"), []);
  assert.deepStrictEqual(links('InAppBrowser.open("https://a.com/" + id);\n', "nav.js"), []);
  assert.deepStrictEqual(links('InAppBrowser.close();\n', "nav.js"), []);
});

test("record reads chrome.tabs.create as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('chrome.tabs.create({ url: "https://a.com/docs" });\n', "bg.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('chrome.tabs.create({ active: true, url: "https://a.com/help" });\n', "bg.js"), ["https://a.com/help"]);
  assert.deepStrictEqual(links('other.tabs.create({ url: "https://a.com/x" });\n', "bg.js"), []);
  assert.deepStrictEqual(links('chrome.tabs.create({ url: "https://a.com/" + id });\n', "bg.js"), []);
  assert.deepStrictEqual(links('chrome.tabs.create({ active: true });\n', "bg.js"), []);
});

test("record reads browser.tabs.create as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('browser.tabs.create({ url: "https://a.com/docs" });\n', "bg.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('browser.tabs.create({ active: true, url: "https://a.com/help" });\n', "bg.js"), ["https://a.com/help"]);
  assert.deepStrictEqual(links('other.tabs.create({ url: "https://a.com/x" });\n', "bg.js"), []);
  assert.deepStrictEqual(links('browser.tabs.create({ url: "https://a.com/" + id });\n', "bg.js"), []);
  assert.deepStrictEqual(links('browser.tabs.create({ active: true });\n', "bg.js"), []);
});

test("record reads chrome.windows.create as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('chrome.windows.create({ url: "https://a.com/docs" });\n', "bg.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('chrome.windows.create({ focused: true, url: "https://a.com/help" });\n', "bg.js"), ["https://a.com/help"]);
  assert.deepStrictEqual(links('other.windows.create({ url: "https://a.com/x" });\n', "bg.js"), []);
  assert.deepStrictEqual(links('chrome.windows.create({ url: "https://a.com/" + id });\n', "bg.js"), []);
  assert.deepStrictEqual(links('chrome.windows.create({ focused: true });\n', "bg.js"), []);
});

test("record reads chrome.tabs.update as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('chrome.tabs.update({ url: "https://a.com/docs" });\n', "bg.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('chrome.tabs.update(id, { url: "https://a.com/help" });\n', "bg.js"), ["https://a.com/help"]);
  assert.deepStrictEqual(links('other.tabs.update({ url: "https://a.com/x" });\n', "bg.js"), []);
  assert.deepStrictEqual(links('chrome.tabs.update({ url: "https://a.com/" + id });\n', "bg.js"), []);
  assert.deepStrictEqual(links('chrome.tabs.update({ active: true });\n', "bg.js"), []);
});

test("record reads browser.windows.create as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('browser.windows.create({ url: "https://a.com/docs" });\n', "bg.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('browser.windows.create({ focused: true, url: "https://a.com/help" });\n', "bg.js"), ["https://a.com/help"]);
  assert.deepStrictEqual(links('other.windows.create({ url: "https://a.com/x" });\n', "bg.js"), []);
  assert.deepStrictEqual(links('browser.windows.create({ url: "https://a.com/" + id });\n', "bg.js"), []);
  assert.deepStrictEqual(links('browser.windows.create({ focused: true });\n', "bg.js"), []);
});

test("record reads browser.tabs.update as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('browser.tabs.update({ url: "https://a.com/docs" });\n', "bg.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('browser.tabs.update(id, { url: "https://a.com/help" });\n', "bg.js"), ["https://a.com/help"]);
  assert.deepStrictEqual(links('other.tabs.update({ url: "https://a.com/x" });\n', "bg.js"), []);
  assert.deepStrictEqual(links('browser.tabs.update({ url: "https://a.com/" + id });\n', "bg.js"), []);
  assert.deepStrictEqual(links('browser.tabs.update({ active: true });\n', "bg.js"), []);
});

test("record reads SafariViewController.show as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('SafariViewController.show({ url: "https://a.com/docs" });\n', "nav.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('SafariViewController.show({ hidden: false, url: "https://a.com/help" });\n', "nav.js"), ["https://a.com/help"]);
  assert.deepStrictEqual(links('other.show({ url: "https://a.com/x" });\n', "nav.js"), []);
  assert.deepStrictEqual(links('SafariViewController.show({ url: "https://a.com/" + id });\n', "nav.js"), []);
  assert.deepStrictEqual(links('SafariViewController.show({ hidden: true });\n', "nav.js"), []);
});

test("record reads nw.Shell.openExternal as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('nw.Shell.openExternal("https://a.com/docs");\n', "nav.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('nw.Shell.openExternal("https://a.com/help");\n', "nav.js"), ["https://a.com/help"]);
  assert.deepStrictEqual(links('other.Shell.openExternal("https://a.com/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('nw.Shell.openExternal("https://a.com/" + id);\n', "nav.js"), []);
});

test("record reads nw.Window.open as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('nw.Window.open("https://a.com/docs");\n', "nav.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('nw.Window.open("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('window.open("https://a.com/x");\n', "nav.js"), ["https://a.com/x"]);
  assert.deepStrictEqual(links('other.Window.open("https://a.com/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('nw.Window.open("https://a.com/" + id);\n', "nav.js"), []);
});

test("record reads webview.loadURL as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('webview.loadURL("https://a.com/docs");\n', "nav.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('webview.loadURL("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('other.loadURL("https://a.com/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('player.loadURL("https://a.com/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('webview.loadURL("https://a.com/" + id);\n', "nav.js"), []);
});

test("record reads a webview src as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('<webview src="/login"></webview>\n', "a.html"), ["/login"]);
  assert.deepStrictEqual(links('<webview src="/help"></webview>\n', "a.html"), ["/help"]);
  assert.deepStrictEqual(links('<webview src={"/orders"} />\n', "a.tsx"), ["/orders"]);
  assert.deepStrictEqual(links('<webview src={url}></webview>\n', "a.tsx"), []);
  assert.deepStrictEqual(links('<webview></webview>\n', "a.html"), []);
  assert.deepStrictEqual(links('<a href="/login">Login</a>\n', "a.html"), ["/login"]);
});

test("record reads chrome.identity.launchWebAuthFlow as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('chrome.identity.launchWebAuthFlow({ url: "https://a.com/oauth" });\n', "bg.js"), ["https://a.com/oauth"]);
  assert.deepStrictEqual(links('chrome.identity.launchWebAuthFlow({ interactive: true, url: "https://a.com/auth" });\n', "bg.js"), ["https://a.com/auth"]);
  assert.deepStrictEqual(links('other.identity.launchWebAuthFlow({ url: "https://a.com/x" });\n', "bg.js"), []);
  assert.deepStrictEqual(links('chrome.identity.launchWebAuthFlow({ url: "https://a.com/" + id });\n', "bg.js"), []);
  assert.deepStrictEqual(links('chrome.identity.launchWebAuthFlow({ interactive: true });\n', "bg.js"), []);
});

test("record reads Inertia's visit as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('import { router } from "@inertiajs/react";\nrouter.visit("/users");\n', "Users.tsx"), ["/users"]);
  assert.deepStrictEqual(links('router.visit("/login", { method: "get" });\n', "login.ts"), ["/login"]);
  assert.deepStrictEqual(links('Inertia.visit("/orders");\n', "orders.js"), ["/orders"]);
  assert.deepStrictEqual(links('this.$inertia.visit("/settings");\n', "Nav.vue"), ["/settings"]);
  assert.deepStrictEqual(links('$inertia.visit("/profile");\n', "Nav.vue"), ["/profile"]);
  // A visit that is not Inertia's, a longer name, and a path built from parts stay out.
  assert.deepStrictEqual(links('supervisor.visit("/x");\n', "a.ts"), []);
  assert.deepStrictEqual(links('vm.router.visit("/x");\n', "a.ts"), []);
  assert.deepStrictEqual(links('router.visit("/users/" + id);\n', "a.ts"), []);
  assert.deepStrictEqual(links('router.visitTo("/x");\n', "a.ts"), []);
});

test("record reads Turbo.visit as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('Turbo.visit("/users");\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('window.Turbo.visit("/login", { action: "replace" });\n', "nav.js"), ["/login"]);
  assert.deepStrictEqual(links('turbo.visit("/orders");\n', "nav.js"), ["/orders"]);
  assert.deepStrictEqual(links('supervisor.visit("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('vm.Turbo.visit("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('Turbo.visit("/users/" + id);\n', "nav.js"), []);
  assert.deepStrictEqual(links('Turbo.visitTo("/x");\n', "nav.js"), []);
});

test("record reads htmx.ajax as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('htmx.ajax("GET", "/users");\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('htmx.ajax("POST", "/save", { target: "#x" });\n', "nav.js"), ["/save"]);
  assert.deepStrictEqual(links('htmx.ajax("get", "/orders");\n', "nav.js"), ["/orders"]);
  assert.deepStrictEqual(links('other.ajax("GET", "/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('htmx.ajax("GET", "/users/" + id);\n', "nav.js"), []);
  assert.deepStrictEqual(links('htmx.ajax("GET", url);\n', "nav.js"), []);
  assert.deepStrictEqual(links('<div hx-get="/users"></div>\n', "a.html"), ["/users"]);
});

test("record reads Astro.redirect as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('return Astro.redirect("/login");\n', "page.ts"), ["/login"]);
  assert.deepStrictEqual(links('Astro.redirect("/orders");\n', "page.ts"), ["/orders"]);
  assert.deepStrictEqual(links('Astro.redirect("/login", 301);\n', "page.ts"), ["/login"]);
  assert.deepStrictEqual(links('res.redirect("/login");\n', "page.ts"), []);
  assert.deepStrictEqual(links('other.Astro.redirect("/x");\n', "page.ts"), []);
  assert.deepStrictEqual(links('Astro.redirect("/users/" + id);\n', "page.ts"), []);
  assert.deepStrictEqual(links('redirect("/login");\n', "page.ts"), ["/login"]);
});

test("record reads Turbolinks.visit as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('Turbolinks.visit("/users");\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('window.Turbolinks.visit("/login", { action: "replace" });\n', "nav.js"), ["/login"]);
  assert.deepStrictEqual(links('supervisor.visit("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('vm.Turbolinks.visit("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('Turbolinks.visit("/users/" + id);\n', "nav.js"), []);
  assert.deepStrictEqual(links('Turbolinks.visitTo("/x");\n', "nav.js"), []);
});

test("record reads barba.go as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('barba.go("/about");\n', "nav.js"), ["/about"]);
  assert.deepStrictEqual(links('barba.go("/users", { trigger: el });\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('other.go("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('vm.barba.go("/x");\n', "nav.js"), []);
  assert.deepStrictEqual(links('barba.go("/users/" + id);\n', "nav.js"), []);
  assert.deepStrictEqual(links('barba.goto("/x");\n', "nav.js"), []);
});

test("record reads Alpine x-bind:href as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('<a x-bind:href="/login">Login</a>\n', "nav.html"), ["/login"]);
  assert.deepStrictEqual(links("<a x-bind:href=\"'/orders'\">Orders</a>\n", "nav.html"), ["/orders"]);
  assert.deepStrictEqual(links('<a x-bind:to="/inbox">Inbox</a>\n', "nav.html"), ["/inbox"]);
  assert.deepStrictEqual(links('<a v-bind:href="/login">Login</a>\n', "nav.vue"), ["/login"]);
  assert.deepStrictEqual(links('<a x-bind:class="/login">Login</a>\n', "nav.html"), []);
  assert.deepStrictEqual(links("<a x-bind:href=\"base + '/x'\">Login</a>\n", "nav.html"), []);
});

test("record reads $.pjax as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('$.pjax({ url: "/users" });\n', "nav.js"), ["/users"]);
  assert.deepStrictEqual(links('$.pjax({ container: "#main", url: "/orders" });\n', "nav.js"), ["/orders"]);
  assert.deepStrictEqual(links('other.pjax({ url: "/x" });\n', "nav.js"), []);
  assert.deepStrictEqual(links('$.pjax({ url: "/users/" + id });\n', "nav.js"), []);
  assert.deepStrictEqual(links('$.pjax({ container: "#main" });\n', "nav.js"), []);
  const started = Date.now();
  assert.deepStrictEqual(values(`$.pjax({ ${"a: 1, ".repeat(40)} });`, "nav.js"), []);
  assert.ok(Date.now() - started < 3000, "many options should not stall record");
});

test("record reads Ionic navigateForward as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('nav.navigateForward("/login");\n', "nav.ts"), ["/login"]);
  assert.deepStrictEqual(links('this.nav.navigateForward("/orders");\n', "nav.ts"), ["/orders"]);
  assert.deepStrictEqual(links('navigateForward("/home");\n', "nav.ts"), ["/home"]);
  assert.deepStrictEqual(links('navigateForwardTo("/x");\n', "nav.ts"), []);
  assert.deepStrictEqual(links('nav.navigateForward("/users/" + id);\n', "nav.ts"), []);
});

test("record reads shell.openExternal as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('shell.openExternal("https://a.com/docs");\n', "main.js"), ["https://a.com/docs"]);
  assert.deepStrictEqual(links('require("electron").shell.openExternal("https://a.com/help");\n', "main.js"), ["https://a.com/help"]);
  assert.deepStrictEqual(links('openExternal("https://a.com/x");\n', "main.js"), []);
  assert.deepStrictEqual(links('shell.openExternal("https://a.com/" + id);\n', "main.js"), []);
  assert.deepStrictEqual(links('shell.openPath("/tmp");\n', "main.js"), []);
});

test("record reads Remix redirectDocument as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('return redirectDocument("/login");\n', "route.ts"), ["/login"]);
  assert.deepStrictEqual(links('redirectDocument("/orders");\n', "route.ts"), ["/orders"]);
  assert.deepStrictEqual(links('redirect("/login");\n', "route.ts"), ["/login"]);
  assert.deepStrictEqual(links('res.redirectDocument("/x");\n', "route.ts"), []);
  assert.deepStrictEqual(links('redirectDocument("/users/" + id);\n', "route.ts"), []);
});

test("record reads document.location as a link", () => {
  const links = (src, file) => extract(src, file).filter((i) => i.kind === "link").map((i) => i.value);
  assert.deepStrictEqual(links('document.location = "/login";\n', "nav.ts"), ["/login"]);
  assert.deepStrictEqual(links('document.location.assign("/orders");\n', "nav.ts"), ["/orders"]);
  assert.deepStrictEqual(links('document.location.replace("/home");\n', "nav.ts"), ["/home"]);
  assert.deepStrictEqual(links('window.location = "/login";\n', "nav.ts"), ["/login"]);
  assert.deepStrictEqual(links('other.location = "/x";\n', "nav.ts"), []);
  assert.deepStrictEqual(links('document.location = "/users/" + id;\n', "nav.ts"), []);
  assert.deepStrictEqual(links('document.location.href = "/login";\n', "nav.ts"), ["/login"]);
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

test("record reads the action of a SwiftUI gesture given as perform", () => {
  const src = `Text("a").onTapGesture(perform: open)
Text("b").onTapGesture(count: 2, perform: vm.like)
Text("c").onLongPressGesture(minimumDuration: 1, perform: { vm.remove() })
Text("d").onTapGesture(count: 2) { zoom() }
Text("e").onTapGesture(count: [Mode.perform: taps][mode] ?? 2, perform: share)
`;

  assert.deepStrictEqual(values(src, "Bar.swift"), ["handler onLongPressGesture vm.remove", "handler onTapGesture open", "handler onTapGesture share", "handler onTapGesture vm.like", "handler onTapGesture zoom"]);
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
    ["field email", "field inner", "route /home", "route /login", "route /settings", "route /typed"],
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
  assert.ok(cpuMs(bindingStarted) < 5000, "hostile SwiftUI bindings should not stall record");
  // a List's .onDelete and .onMove, by name or as a trailing closure; a plain declaration stays quiet (issue #1777)
  const listActions = "List {\n    ForEach(orders) { order in\n        Text(order.title)\n    }\n    .onDelete(perform: deleteOrders)\n    .onMove(perform: moveOrders)\n}\n.refreshable { await viewModel.reload() }\nForEach(items) { Text($0.name) }\n  .onDelete { viewModel.delete(at: $0) }\n  .onMove { from, to in viewModel.move(from: from, to: to) }\nForEach(drafts) { Text($0.title) }\n  .onDelete { offsets in drafts.remove(atOffsets: offsets) }\n  .onDelete(perform: { [weak store] offsets in store?.purge(offsets) })\n  .onMove { (\n    from: IndexSet,\n    to: Int\n  ) in\n    store.reorder(from, to)\n  }\nlet onDelete = settings.canDelete\n";
  assert.deepStrictEqual(values(listActions, "OrdersView.swift"), ["handler onDelete deleteOrders", "handler onDelete drafts.remove", "handler onDelete store.purge", "handler onDelete viewModel.delete", "handler onMove moveOrders", "handler onMove store.reorder", "handler onMove viewModel.move", "handler refreshable viewModel.reload"]);
  // a Task-wrapped call records the call inside it, for action closures too
  const tasked = 'TextField("Search", text: $query)\n  .onSubmit { Task { await viewModel.search() } }\n  .onSubmit(of: .text) { try! viewModel.validate() }\nList(viewModel.results) { Text($0.name) }\n  .refreshable { try await viewModel.reload() }\nButton("Save") { Task { await viewModel.save() } }\n';
  assert.deepStrictEqual(values(tasked, "SearchView.swift"), ["field query", "handler action viewModel.save", "handler onSubmit viewModel.search", "handler onSubmit viewModel.validate", "handler refreshable viewModel.reload"]);
  const dartStarted = process.cpuUsage();
  for (const src of ["onPressed: (".repeat(100000), "onPressed: (" + "a".repeat(500000) + ") => x()", "onTap: () async => ".repeat(50000), "routes: {".repeat(100000), "routes: {".repeat(50000) + "}".repeat(50000), "routes: {" + "'a".repeat(200000) + "}", "routes: {" + "(".repeat(100000) + "}", "routes: <".repeat(100000)]) extract(src, "a.dart");
  assert.ok(cpuMs(dartStarted) < 5000, "hostile Dart closures and route tables should not stall record");
  const swiftStarted = process.cpuUsage();
  for (const src of ["Button(".repeat(100000), "Button {".repeat(100000), 'Button("a") { '.repeat(50000), "Button((".repeat(100000), ".onSubmit {".repeat(100000), ".refreshable { ".repeat(80000), "action: #selector(".repeat(100000), "action: #selector(" + "a.".repeat(200000)]) extract(src, "a.swift");
  assert.ok(cpuMs(swiftStarted) < 2000, "hostile Swift closures and actions should not stall record");
});

test("record reads the gestures, drops, keys and files a SwiftUI view handles", () => {
  assert.deepStrictEqual(values(`TextField("Tag", text: $draft)
  .onSubmit(add)
List { }.onSubmit(of: .search, model.find)
Card()
  .gesture(DragGesture().onEnded { value in finish(value) })
  .simultaneousGesture(TapGesture().onEnded(like))
  .onDrop(of: [.text], isTargeted: nil) { providers in model.drop(providers) }
  .dropDestination(for: String.self) { titles, location in
    process(titles)
    return true
  } isTargeted: { over = $0 }
  .onKeyPress(.space) { player.toggle(); return .handled }
  .fileImporter(isPresented: $picking, allowedContentTypes: [.pdf]) { result in load(result) }
  .accessibilityAction(named: Text("Delete")) { delete(item) }
  .onExitCommand(perform: close)`, "Card.swift"), [
    "field draft", "handler accessibilityAction delete", "handler dropDestination process", "handler fileImporter load",
    "handler onDrop model.drop", "handler onEnded finish", "handler onEnded like", "handler onExitCommand close",
    "handler onKeyPress player.toggle", "handler onSubmit add", "handler onSubmit model.find",
  ]);
  assert.deepStrictEqual(values(`props.onSubmit(text)
delegate.onMove(from, to)
gesture.onEnded(value)
func onSubmit(of kind: Kind) { }
Card().onDrop(of: [.text], isTargeted: nil)
Text("x") { }`, "Card.swift"), []);
});

test("record reads the labeled trailing closures of a SwiftUI control", () => {
  assert.deepStrictEqual(values(`Stepper {
  Text("Guests")
} onIncrement: {
  addGuest()
} onDecrement: {
  removeGuest()
}
Slider(value: $speed, in: 0...100) { Text("Speed") } onEditingChanged: { editing in commit(editing) }
Menu("Add") { } primaryAction: { addBookmark() }
Menu("Sort", primaryAction: sortByName) { }
PasteButton(payloadType: String.self) { strings in paste(strings) }
let labels = ["a": { 1 }, "onSale": { 2 }]
switch kind { case .a: run() } onStart()`, "Bar.swift"), [
    "field speed", "handler onDecrement removeGuest", "handler onEditingChanged commit", "handler onIncrement addGuest",
    "handler onPaste paste", "handler primaryAction addBookmark", "handler primaryAction sortByName",
  ]);
  assert.deepStrictEqual(values(`try await withTaskCancellationHandler { try await load() } onCancel: { task.cancel() }`, "Loader.swift"), []);
});

test("record names a SwiftUI button by its App Intent, not by its label", () => {
  assert.deepStrictEqual(values(`Button(intent: LikeIntent(id: post.id)) { Image(systemName: "heart") }
Button("Save", intent: SaveIntent())
Toggle(isOn: task.isDone, intent: FinishIntent(id: task.id)) { Text(task.title) }
Button(intent: next) { Text("Next") }
Button("Close") { close() }
Label("Tip", intent: .info)`, "Widget.swift"), ["handler action FinishIntent", "handler action LikeIntent", "handler action SaveIntent", "handler action close", "handler action next"]);
});

test("record keeps a Swift action that opens with a capture list", () => {
  const action = (body) => values(`Button("Save") { ${body} }`, "Bar.swift");

  assert.deepStrictEqual(action("[weak self] in self?.save()"), ["handler action self.save"]);
  assert.deepStrictEqual(action("Task { @MainActor in await vm.save() }"), ["handler action vm.save"]);
  assert.deepStrictEqual(action("Task { @MainActor [weak vm] in\n  try await vm?.save()\n}"), ["handler action vm.save"]);
});

test("record reads the tabs of an Expo Router native or custom tab bar", () => {
  assert.deepStrictEqual(values(`export default () => <NativeTabs>
  <NativeTabs.Trigger name="index"><NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label></NativeTabs.Trigger>
  <NativeTabs.Trigger name="(orders)" role="search" />
</NativeTabs>;`, "_layout.tsx"), ["route (orders)", "route index"]);
  assert.deepStrictEqual(values(`export default () => <Tabs>
  <TabTrigger name="home" asChild><TabButton icon="home">Home</TabButton></TabTrigger>
  <TabTrigger name="cart" reset="always" />
  <TabList><TabTrigger name="home" href="/" /><TabTrigger name="cart" href="/cart" /></TabList>
  <Tooltip.Trigger name="help" />
</Tabs>;`, "_layout.tsx"), ["link /", "link /cart", "link cart", "link home"]);
});

test("record reads the actions React Navigation dispatches", () => {
  assert.deepStrictEqual(values(`navigation.dispatch(StackActions.push("Order", { id }));
navigation.dispatch(StackActions.replace('Home'));
navigation.dispatch(TabActions.jumpTo("Feed"));
navigation.popTo("Cart");
navigation.dispatch(StackActions.pop(2));
navigation.dispatch(StackActions.push(name));
const a = <Link screen="Help" params={{ id: 1 }}>Help</Link>;`, "Menu.tsx"), ["link Cart", "link Feed", "link Help", "link Home", "link Order"]);
});

test("record names the call in a Compose lambda that names its parameter", () => {
  const src = `Switch(checked = on, onCheckedChange = { checked -> vm.setOn(checked) })
TextField(value = name, onValueChange = { text: String -> vm.rename(text) })
Checkbox(checked = done, onCheckedChange = { vm.toggle(it) })
Button(onClick = { vm.save() }) { Text("Save") }`;

  assert.deepStrictEqual(values(src, "Bar.kt"), [
    "handler onCheckedChange vm.setOn",
    "handler onCheckedChange vm.toggle",
    "handler onClick vm.save",
    "handler onValueChange vm.rename",
  ]);
});

test("record leaves the ids inside an SVG drawing out", () => {
  assert.deepStrictEqual(values(`<svg id="Layer_1" viewBox="0 0 8 8">
  <defs><linearGradient id="paint0_linear_1_2" x1="0"><stop offset="0" /></linearGradient><clipPath id="clip0_1_2"><path d="M0 0" /></clipPath></defs>
  <mask id="mask0"><rect id="Rectangle_12" width="8" /></mask><filter id="blur" />
  <g id="Group-28-Copy-5" clip-path="url(#clip0_1_2)"><path id="Path_33" d="M0 0" /></g>
  <symbol id="icon-cart"><path d="M0 0" /></symbol>
  <path id="tr-34" class="province" d="M0 0" />
</svg>
<section id="Group"><h2 id="mask">Masks</h2></section>`, "map.html"), ["id Group", "id icon-cart", "id mask", "id tr-34"]);
  assert.deepStrictEqual(values('<Svg><Defs><LinearGradient id="fade"><Stop offset="0" /></LinearGradient></Defs><G id="wheel" /></Svg>', "Wheel.tsx"), ["id wheel"]);
});

test("record reads the menu, refresh and keyboard listeners of an Android view", () => {
  assert.deepStrictEqual(values(`toolbar.setNavigationOnClickListener { finish() }
toolbar.setOnMenuItemClickListener { item: MenuItem -> viewModel.open(item) }
swipe.setOnRefreshListener { viewModel.reload() }
swipe.setOnRefreshListener(SwipeRefreshLayout.OnRefreshListener { sync() })
search.setOnEditorActionListener { _, _, _ -> submit() }
search.setOnFocusChangeListener { _, _ -> }
dialog.setOnDismissListener(null)
popup.apply { setOnDismissListener(::onClosed) }
fun setOnRefreshListener(listener: Listener) { this.listener = listener }
player.setOnPreparedListener { start() }`, "Home.kt"), [
    "handler setNavigationOnClickListener finish", "handler setOnDismissListener ::onClosed", "handler setOnEditorActionListener submit",
    "handler setOnMenuItemClickListener viewModel.open", "handler setOnRefreshListener sync", "handler setOnRefreshListener viewModel.reload",
  ]);
});

test("record skips a mobile handler name that is only mentioned", () => {
  assert.deepStrictEqual(values("import androidx.compose.ui.semantics.onClick\nimport androidx.compose.ui.semantics.semantics\n", "Card.kt"), []);
  assert.deepStrictEqual(values("ForEach(Action.allCases) { action in\n  Text(action.title)\n}", "Bar.swift"), []);
  assert.deepStrictEqual(values("Button(onClick = onSave) {}\nModifier.clickable { open() }", "Card.kt"), ["handler clickable open", "handler onClick onSave"]);
});

test("record names a SwiftUI closure by its work, not by its parameter", () => {
  assert.deepStrictEqual(values(`map.onTapGesture { location in place(location) }
card.onTapGesture(count: 2) { _ in like() }
row.onLongPressGesture { [weak self] in self?.select() }
Button(action: { @MainActor in vm.save() }) { Text("Save") }
drag.onChanged({ (value) in move(value) })
zoom.onChanged { value, state in
  scale = value
}
tab.onTapGesture { inbox.open() }
view.onTapGesture { input in }`, "Board.swift"), [
    "handler action vm.save", "handler onChanged move", "handler onChanged scale", "handler onLongPressGesture self.select",
    "handler onTapGesture inbox.open", "handler onTapGesture like", "handler onTapGesture place",
  ]);
});

test("record does not take a value called action for a handler", () => {
  assert.deepStrictEqual(values(`func apply(_ action: Action) {
  switch action {
  case .save: save()
  case .close: close()
  }
}
if let action {
  run(action)
}
Button { submit() } label: { Text("Send") }
Row(title: "Help", action: openHelp)`, "Menu.swift"), ["handler action openHelp", "handler action submit"]);
  assert.deepStrictEqual(values(`SnackBar(
  content: const Text('Deleted'),
  action: SnackBarAction(label: 'Undo', onPressed: _undo),
)`, "cart.dart"), ["handler onPressed _undo"]);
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

test("record reads the name of any field component and of a submit button", () => {
  assert.deepStrictEqual(values(`<form>
  <FormInput name="email" label="Email" />
  <CountrySelect name="country" options={options} />
  <Checkbox.Root name="terms"><Checkbox.Indicator /></Checkbox.Root>
  <Radio.Group name="size"><Radio value="s" /></Radio.Group>
  <SlInput name="phone"><SlIcon name="phone-icon" slot="prefix" /></SlInput>
  <InputLabel name="label" />
  <InputIcon name="search" />
  <button type="submit" name="intent" value="delete">Delete</button>
  <button name="menu">Menu</button>
</form>`, "Form.tsx"), ["field country", "field email", "field intent", "field phone", "field size", "field terms"]);
  assert.deepStrictEqual(values(`<template>
  <InputText name="username" /><Password name="password" /><FormKit type="text" name="city" />
  <van-field name="zip" /><sl-input name="street"></sl-input><sl-icon name="gear"></sl-icon>
</template>`, "Form.vue"), ["field city", "field password", "field street", "field username", "field zip"]);
  assert.deepStrictEqual(values(`<x-text-input name="email" /><flux:input name="phone" :label="__('Phone')" /><flux:icon name="bolt" />`, "form.blade.php"), ["field email", "field phone"]);
});

test("record reads the fields Conform and SvelteKit's remote forms spread", () => {
  assert.deepStrictEqual(values(`<form {...getFormProps(form)}>
  <input {...getInputProps(fields.email, { type: "email" })} />
  <textarea {...getTextareaProps(fields.address.street)} />
  <select {...getSelectProps(fields.size)} />
  <input name={fields.phone.name} />
  <Custom {...getInputProps(field)} />
  <p id={fields.email.errorId}>{fields.email.errors}</p>
</form>`, "Signup.tsx"), ["field address.street", "field email", "field phone", "field size"]);
  assert.deepStrictEqual(values(`<form {...createPost}>
  <input {...createPost.fields.title.as('text')} />
  <select {...survey.fields.info.size.as("select")}></select>
  {#each createPost.fields.title.issues() as issue}<p>{issue.message}</p>{/each}
</form>`, "+page.svelte"), ["field info.size", "field title"]);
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

test("record reads the binding of SwiftUI's toggles, pickers and sliders", () => {
  const src = `Toggle("Compact", isOn: $isCompact.animation())
Toggle(isOn: $filter.showBoosts) { Text("Boosts") }
Picker("Size", selection: $size) { Text("S") }
DatePicker("Day", selection: $day, displayedComponents: .date)
Slider(value: $volume, in: 0...1)
TextField("Age", value: $age, format: .number)
TabView(selection: $tab) { Home() }
TextField("Use value: $example", text: $email)
Toggle("Move", isOn: $settings.animation)
Toggle("Fixed", isOn: .constant(true))
`;

  assert.deepStrictEqual(values(src, "Bar.swift"), ["field age", "field day", "field email", "field filter.showBoosts", "field isCompact", "field settings.animation", "field size", "field volume"]);
});

test("record reads the name of a form tag that has type arguments", () => {
  const src = `<Form>
  <Form.Item<FieldType> label="Username" name="username" />
  <Controller<Values, "email"> name="email" control={control} />
  <Field<Map<string, () => void>> name="nested" />
  <Select<Option> onChange={pick} />
  <Select<">" | '<'> name="compare" />
</Form>`;

  assert.deepStrictEqual(values(src, "Form.tsx"), ["field compare", "field email", "field nested", "field username", "handler onChange pick"]);
});

test("record reads the pointer, drag and focus callbacks of Flutter widgets", () => {
  assert.deepStrictEqual(values(`GestureDetector(onTapDown: (details) => press(details), onPanUpdate: _drag, onSecondaryTap: () { openMenu(); });
MouseRegion(onEnter: (_) => highlight(), onExit: (_) {}, onHover: null, child: Row(children: [for (final x in xs) Text(x)]));
InkWell(onHover: !disabled ? _glow : null);
PageView(onPageChanged: controller.show);
Slider(onChanged: _preview, onChangeEnd: _save);
PopScope(onPopInvokedWithResult: (didPop, result) { if (didPop) return; leave(); });
class Tile { const Tile({this.onHover}); final VoidCallback? onHover; }`, "a.dart"), [
    "handler onTapDown press", "handler onPanUpdate _drag", "handler onSecondaryTap openMenu", "handler onEnter highlight", "handler onHover _glow",
    "handler onPageChanged controller.show", "handler onChanged _preview", "handler onChangeEnd _save", "handler onPopInvokedWithResult leave",
  ].sort());
});

test("record reads the callbacks an app gives its own Flutter, Compose and SwiftUI components", () => {
  assert.deepStrictEqual(values(`ConfirmDialog(onConfirm: _delete, onCancel: () => close());
ErrorView(
  message: 'Offline',
  onRetry: () async { await _load(); },
);
WillPopScope(onWillPop: _askFirst, child: body);
ColorScheme(onPrimary: Colors.white, onSurface: ink);
MaterialApp(onGenerateRoute: AppRouter.build);
stream.listen(_add, onError: _fail);
final next = wide ? onNext : null;
CartRow({required this.onRemove, this.onOpen});`, "cart.dart"), ["handler onCancel close", "handler onConfirm _delete", "handler onRetry _load", "handler onWillPop _askFirst"]);
  assert.deepStrictEqual(values(`OrderScreen(
  onBack = { nav.popBackStack() },
  onSave = vm::save,
  onDelete = { vm.delete(it) },
)
SearchBar(query = q, onQueryChange = { vm.type(it) }, onSearch = vm::search)
TextField(value = q, onValueChange = { vm.type(it) }, keyboardActions = KeyboardActions(onDone = { vm.save() }))
lightColorScheme(onPrimary = White, onSurfaceVariant = Ink)
@Insert(onConflict = OnConflictStrategy.REPLACE)
@ForeignKey(entity = Order::class, onDelete = ForeignKey.CASCADE)
fun Row(onOpen: () -> Unit, onPick: (Int) -> Unit = {}) {}`, "Orders.kt"), [
    "handler onBack nav.popBackStack", "handler onDelete vm.delete", "handler onDone vm.save", "handler onQueryChange vm.type", "handler onSave vm::save", "handler onSearch vm::search", "handler onValueChange vm.type",
  ]);
  assert.deepStrictEqual(values(`OrderRow(order: order, onDelete: { store.delete(order) }, onSelect: select)
Slider(value: $volume, onEditingChanged: { editing in player.seek(editing) })
func row(onSelect: @escaping (Int) -> Void, onClose: (() -> Void)?, onOpen: Action) {}
let onPick: (Item) -> Void`, "Orders.swift"), ["field volume", "handler onDelete store.delete", "handler onEditingChanged player.seek", "handler onSelect select"]);
});

test("record names the work inside Flutter's setState and unawaited", () => {
  const handler = (body) => values(`TextButton(onPressed: ${body}, child: x);`, "page.dart");

  assert.deepStrictEqual(handler("() => setState(() => _open = true)"), ["handler onPressed _open"]);
  assert.deepStrictEqual(handler("() { if (ok) { setState(() { _reset(); }); } }"), ["handler onPressed _reset"]);
  assert.deepStrictEqual(handler("() { unawaited(context.maybePop(true)); }"), ["handler onPressed context.maybePop"]);
  assert.deepStrictEqual(handler("() => unawaited((save()))"), ["handler onPressed save"]);
  assert.deepStrictEqual(handler("() => setState(( ) => _open = true)"), ["handler onPressed _open"]);
  assert.deepStrictEqual(handler("() => setState(() {})"), ["handler onPressed setState"]);
});

test("record reads the keyboard and back button of a Compose screen", () => {
  assert.deepStrictEqual(values(`@Composable fun Search() {
  BackHandler(enabled = open) { viewModel.close() }
  BackHandler { goBack() }
  Input(keyboardActions = KeyboardActions(onDone = { viewModel.save() }, onSearch = { search(query) }))
  Input(keyboardActions = KeyboardActions { submit() })
  Input(keyboardActions = KeyboardActions.Default)
}`, "Search.kt"), ["handler BackHandler goBack", "handler BackHandler viewModel.close", "handler KeyboardActions submit", "handler onDone viewModel.save", "handler onSearch search"]);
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

test("record reads the name of a Blade input component", () => {
  const src = `<x-input-label for="email" />
<x-text-input id="email" type="email" name="email" :value="old('email', $user->email)" required />
<x-forms.select name="size"><option>S</option></x-forms.select>
<x-checkbox :name="$name" />
<x-input-error name="not-a-field" />
`;

  assert.deepStrictEqual(values(src, "login.blade.php").filter((v) => v.startsWith("field")), ["field email", "field size"]);

  const started = Date.now();
  values(`${"<x-text-input ".repeat(10000)}>`, "login.blade.php");
  assert.ok(Date.now() - started < 2000, "hostile Blade components should not stall record");
});

test("record reads TanStack Form's form.Field and form.AppField", () => {
  const src = `<form onSubmit={submit}>
  <form.Field name="firstName" children={(field) => <Text field={field} />} />
  <form.AppField name="email">{render}</form.AppField>
  <form.Field name="people" children={() => <input name="nickname" />} />
  <form.FieldGroup name="not-a-field" />
  <form.Subscribe selector={pick} />
</form>`;

  assert.deepStrictEqual(values(src, "Form.tsx"), ["field email", "field firstName", "field nickname", "field people", "handler onSubmit submit"]);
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

test("record gives a call chain the same name on one line and on several", () => {
  assert.deepStrictEqual(values(`IconButton(onPressed: () => context.read<CartCubit>().clear());
IconButton(
  onPressed: () {
    context
        .read<CartCubit>()
        .clear();
  },
);
IconButton(onPressed: () => ref
    .read(cartProvider.notifier)
    .refresh());`, "cart.dart"), Array(2).fill("handler onPressed context.read.clear").concat("handler onPressed ref.read.refresh"));
  assert.deepStrictEqual(values(`<button onClick={() => {
  api.orders
    .save(order)
    .then(close);
}} />
<button onClick={() =>
  dialog
    .current
    ?.close()
} />
<button onClick={() => { cart.
  items.clear(); }} />`, "a.tsx"), ["handler onClick api.orders.save", "handler onClick cart.items.clear", "handler onClick dialog.current.close"]);
});

test("record names the method called after a Dart lookup", () => {
  const handler = (body) => values(`TextButton(onPressed: ${body}, child: x);`, "page.dart");

  assert.deepStrictEqual(handler("() => Navigator.of(context).pop()"), ["handler onPressed Navigator.of.pop"]);
  assert.deepStrictEqual(handler("() { Navigator.of(\n  context,\n).push<void>(_route()); }"), ["handler onPressed Navigator.of.push"]);
  assert.deepStrictEqual(handler("() => context.read<Cart>().add(item)"), ["handler onPressed context.read.add"]);
  assert.deepStrictEqual(handler("() { ref.read(uploadProvider)?.complete(); }"), ["handler onPressed ref.read.complete"]);
  assert.deepStrictEqual(handler("() => ref.read(cartProvider(id(x))).save$Draft()"), ["handler onPressed ref.read.save$Draft"]);
  assert.deepStrictEqual(handler("() => Navigator.pop(context)"), ["handler onPressed Navigator.pop"]);
});

test("record reads the callbacks a Vue template passes as props", () => {
  assert.deepStrictEqual(values(`<template>
  <el-upload :on-remove="handleRemove" :before-upload="checkSize" v-bind:on-exceed="(files) => warn(files)" />
  <DeleteModal :on-close="() => { hide() }" :onConfirm="remove" />
  <n-input :on-update:value="setName" />
  <Badge :on-dark="true" :online="isOnline" :before-text="label" on-label="On" />
</template>`, "Bar.vue"), [
    "handler :before-upload checkSize", "handler :on-close hide", "handler :on-remove handleRemove", "handler :on-update:value setName",
    "handler :onConfirm remove", "handler v-bind:on-exceed warn",
  ]);
  assert.deepStrictEqual(values('<Row :on-close="hide" />', "Bar.svelte"), []);
});

test("record reads route() in the Vue and React pages of Laravel", () => {
  assert.deepStrictEqual(values(`<script setup>
form.post(route('login'));
router.visit('/help');
router.delete(route('orders.destroy', order.id));
</script>
<template><Link :href="route('home')">Home</Link><a v-bind:href="route('orders.show', id)">Order</a></template>`, "Menu.vue"), ["link /help", "link route('home')", "link route('login')", "link route('orders.destroy')", "link route('orders.show')"]);
  assert.deepStrictEqual(values(`post(route("login"));
const a = <Link href={route("orders.show", order.id)}>Order</Link>;`, "Menu.jsx"), ["link route('login')", "link route('orders.show')"]);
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

test("record reads the links and fields of a Phoenix template", () => {
  assert.deepStrictEqual(values(`<.link navigate={~p"/orders"}>Orders</.link>
<.link patch={~p"/orders/new"}>New</.link>
<.link href={~p"/help#contact"}>Help</.link>
<.link navigate="/about">About</.link>
<.link navigate={~p"/orders/#{order}"}>Computed</.link><.link patch={@back}>Back</.link>
<.input field={@form[:email]} type="email" />
<.link href={"/terms"}>Terms</.link>
<.input field={f[:name]} label="Name" />`, "index.html.heex"), [
    "link /orders", "link /orders/new", "link /help#contact", "link /about", "link /terms", "field email", "field name",
  ].sort());
});

test("record reads the events of a Phoenix template", () => {
  const src = `<.form for={@form} phx-change="validate" phx-submit="save"><.input field={@form[:email]} phx-debounce="blur" /></.form>
<button phx-click={JS.push("inc")} phx-value-id="1">Add</button><div phx-click-away="close"></div>`;

  assert.deepStrictEqual(values(src, "user.html.heex"), ["field email", "handler phx-change validate", "handler phx-click JS.push", "handler phx-click-away close", "handler phx-submit save"]);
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

test("record keeps a handler that starts with an early return", () => {
  const handler = (body) => values(`<button onClick={() => { ${body} }}>x</button>`, "Bar.tsx");

  assert.deepStrictEqual(handler("if (busy) { return; } save();"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("if (!user) {\n return\n }\n const id = user.id;\n const name = user.name;\n try { await open(id); } catch {}"), ["handler onClick open"]);
  assert.deepStrictEqual(handler("if (busy) { return null; }\n if (!ok) return;\n save();"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("if (busy) { return; } else { save(); }"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("if (ok) { return save(); }"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("if (busy) return; else save();"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("if (busy) { return; } elsewhere();"), ["handler onClick elsewhere"]);
  assert.deepStrictEqual(handler("if (busy) return; !save();"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("if (busy) { return; }"), []);
  assert.deepStrictEqual(values("Button(onPressed: () { if (busy) { return; } _save(); });", "page.dart"), ["handler onPressed _save"]);
});

test("record names the work after a guard that throws", () => {
  assert.deepStrictEqual(values(`<button onClick={async () => {
  if (!user) {
    throw new Error("Sign in; then try again");
  }

  await save(user);
}} />
<button onClick={() => { if (!ready) throw new Error("wait"); start(); }} />
<button onClick={() => { if (bad) { throw error } else { send() } }} />
<button onClick={async () => { try { if (!id) { throw new Error("no id") } await remove(id); } catch (e) { report(e) } }} />
<button onClick={() => { if (broken) { throw new Error("broken") } }} />`, "a.tsx"), [
    "handler onClick save", "handler onClick start", "handler onClick send", "handler onClick remove", "handler onClick throw",
  ].sort());
  assert.deepStrictEqual(values(`TextButton(onPressed: () { if (id == null) { throw StateError('no id'); } remove(id); })`, "a.dart"), ["handler onPressed remove"]);
});

test("record names the call in an arrow handler that declares its return type", () => {
  const tsx = `<Button onPress={(): void => navigation.goBack()} />
<form onSubmit={async (e: FormEvent): Promise<void> => { e.preventDefault(); login(); }} />
<Button onPress={(id: string) => remove(id)} />
<Button onPress={() => ({ type: "none" })} />`;
  assert.deepStrictEqual(values(tsx, "Form.tsx"), [
    "handler onPress navigation.goBack",
    "handler onPress remove",
    "handler onSubmit login",
  ]);
});

test("record reads the pages Flutter opens without a route name", () => {
  assert.deepStrictEqual(values(`void open(BuildContext context) {
  Navigator.push(context, MaterialPageRoute(builder: (_) => const OrderPage()));
  Navigator.of(context).push(MaterialPageRoute<void>(
    settings: const RouteSettings(name: 'cart'),
    builder: (context) {
      return CartPage(items: items);
    },
  ));
  Navigator.push(context, CupertinoPageRoute(builder: (_) => Scaffold(body: child)));
  context.pushRoute(const SettingsRoute());
  context.router.replace<bool>(LoginRoute(next: next));
  ProfileRoute(id: 1).go(context,);
  context.pushRoute(const HomePageRoute());
  Navigator.push(context, DialogRoute(builder: build));
}`, "menu.dart"), ["link CartPage", "link HomePageRoute", "link LoginRoute", "link OrderPage", "link ProfileRoute", "link SettingsRoute"]);
});

test("record reads the route a Flutter app keeps in a constant", () => {
  assert.deepStrictEqual(values(`void open(BuildContext context, String path) {
  Navigator.pushNamed(context, CartPage.routeName, arguments: CartArgs(1));
  Navigator.of(context).pushNamedAndRemoveUntil(AppRoutes.home, (route) => false);
  context.go(Routes.search);
  context.push(Routes.booking(id));
  Get.offAllNamed(Routes.LOGIN);
  Navigator.pushNamed(context, kHelpRoute);
  Navigator.pushNamed(context, path);
  context.go(state.uri);
  context.push(MaterialPageRoute.new);
}`, "nav.dart"), ["link AppRoutes.home", "link CartPage.routeName", "link Routes.LOGIN", "link Routes.booking", "link Routes.search", "link kHelpRoute"]);
});

test("record reads the URL that Flutter's launchUrl opens", () => {
  const src = `launchUrl(Uri.parse('https://a.com/docs'), mode: LaunchMode.externalApplication);
launchUrlString("https://a.com/help");
launchUrl(Uri.parse('https://a.com/u/$id'));
launchUrl(Uri.parse('https://a.com/base').resolve('/next'));
launchUrl(url);
final feed = Uri.parse('https://a.com/feed');
`;

  assert.deepStrictEqual(values(src, "links.dart"), ["link https://a.com/docs", "link https://a.com/help"]);
});

test("record reads the web pages a Flutter app launches by a variable, a constant or its own helper", () => {
  assert.deepStrictEqual(values(`final Uri _home = Uri.parse('https://a.com/home');
const helpUrl = "https://a.com/help";
final mail = Uri(
  scheme: 'mailto',
  path: 'help@a.com',
  query: subject,
);
final unopened = Uri.parse('https://a.com/feed');
Future<void> _launchUrl(String url) async { await launchUrl(Uri.parse(url)); }
void open() async {
  if (!await canLaunchUrl(_home) || !await launchUrl(_home)) return;
  await launchUrl(Uri.parse(helpUrl), mode: LaunchMode.externalApplication);
  launchUrl(mail);
  launchUrl(Uri.https('a.com', '/shop', {'q': 'tea'}));
  launchUrl(Uri(scheme: 'tel', path: '+15550100'));
  launchUrl(Uri.parse(kTermsUrl));
  launchUrlString(Links.privacy);
  _launchUrl('https://a.com/blog');
  _launchUrl('https://a.com/u/$id');
  _launchUrl(widget.url);
  openDatabase('orders.db');
  OpenGraphImage('https://a.com/share');
}`, "links.dart"), [
    "link Links.privacy", "link https://a.com/blog", "link https://a.com/help", "link https://a.com/home", "link https://a.com/shop",
    "link kTermsUrl", "link mailto:help@a.com", "link tel:+15550100",
  ]);
  assert.deepStrictEqual(values(`void a() { final url = Uri.parse('https://a.com/one'); launchUrl(url); }
void b() { final url = Uri.parse('https://a.com/two'); launchUrl(url); }
GoRoute(path: '/cart', builder: cart);`, "two.dart"), ["link https://a.com/one", "link https://a.com/two", "route /cart"]);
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

test("record does not take the type of an action for a handler", () => {
  assert.deepStrictEqual(values(`data class Entry(val title: String, val action: Action?, val onClick: ClickListener)
fun report(id: String, action: String) { }
val action = intent.action
val action = controller::close
Entry(title, action = ::open)
Button(onClick = save) { }`, "Entry.kt"), ["handler action ::open", "handler action controller::close", "handler onClick save"]);
  assert.deepStrictEqual(values(`struct Row { let action: RowAction; var onTap: TapHandler? }
Row(action: open)`, "Row.swift"), ["handler action open"]);
});

test("record names the work inside a coroutine launch", () => {
  const handler = (body) => values(`Button(onClick = { ${body} }) {}`, "Bar.kt");

  assert.deepStrictEqual(handler("scope.launch { drawer.open() }"), ["handler onClick drawer.open"]);
  assert.deepStrictEqual(handler("viewModelScope.launch(Dispatchers.IO) { vm.save() }"), ["handler onClick vm.save"]);
  assert.deepStrictEqual(handler("scope.launch { }"), ["handler onClick scope.launch"]);
});

test("record names the call inside a try block", () => {
  const tsx = `<form onSubmit={async (e) => { e.preventDefault(); try { await login(); } catch (err) { fail(err); } }} />
<Button onClick={() => { try{ save(); } finally { done(); } }} />
<Button onClick={() => tryAgain()} />
<Button onClick={() => { doWork(); }} />
<Button onClick={() => { return { saved: true }; }} />`;
  assert.deepStrictEqual(values(tsx, "Form.tsx"), [
    "handler onClick doWork",
    "handler onClick save",
    "handler onClick tryAgain",
    "handler onSubmit login",
  ]);
  assert.deepStrictEqual(values("ElevatedButton(onPressed: () async { try { await save(); } catch (e) {} })", "a.dart"), ["handler onPressed save"]);
  assert.deepStrictEqual(values("Button(onClick = { try { vm.save() } catch (e: Exception) {} }) {}", "A.kt"), ["handler onClick vm.save"]);
  assert.deepStrictEqual(values('Button("Save") { Task { do { try await vm.save() } catch {} } }', "A.swift"), ["handler action vm.save"]);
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

test("record names the call in a handler body wrapped in parentheses", () => {
  assert.deepStrictEqual(values("<Button onClick={() => (function$())} />", "Bar.tsx"), ["handler onClick function$"]);
  const tsx = `<Button onClick={() => (save())} />
<Button onClick={async () => (await vm.load())} />
<Button onClick={() => (isOpen = false)} />
<Button onClick={() => { (close()); }} />
<Button onClick={(a) => (b) => pick(a, b)} />
<Button onClick={() => (function () { save(); })} />
<Button onClick={() => (async function run() {})} />
<Button onClick={() => (async () => { await run(); })()} />
<Button onClick={() => ({ type: "none" })} />
<Button onClick={() => (next => save(next))} />
<Button onClick={() => (async () => save())} />`;
  assert.deepStrictEqual(values(tsx, "Bar.tsx"), [
    "handler onClick close",
    "handler onClick isOpen",
    "handler onClick save",
    "handler onClick vm.load",
  ]);
  assert.deepStrictEqual(values('<Dialog @close="() => (open = false)" />', "Bar.vue"), ["handler @close open"]);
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

test("record names the call a ternary in an arrow handler picks", () => {
  const handler = (body) => values(`<button onClick={${body}}>x</button>`, "Bar.tsx");

  assert.deepStrictEqual(handler("() => (open ? close() : show())"), ["handler onClick close"]);
  assert.deepStrictEqual(handler('() =>\n  typeof back === "string"\n    ? router.push(back)\n    : router.back()'), ["handler onClick router.push"]);
  assert.deepStrictEqual(handler("() => { items.length > 0 ? clear(items) : null }"), ["handler onClick clear"]);
  assert.deepStrictEqual(handler("() => {\n  save()\n  open ? close() : show()\n}"), ["handler onClick save"]);
  assert.deepStrictEqual(handler("() => setOpen(open ? a : b)"), ["handler onClick setOpen"]);
  assert.deepStrictEqual(handler("() => (open ? (close()) : show())"), ["handler onClick close"]);
  assert.deepStrictEqual(handler("() => save() + '?'"), ["handler onClick save"]);
  assert.deepStrictEqual(values('Button("Save") { save?() }', "Bar.swift"), ["handler action save"]);
  assert.deepStrictEqual(handler("() => (next = open ? a : b)"), ["handler onClick next"]);
  assert.deepStrictEqual(handler('() => (done ? "" : save())'), ["handler onClick done"]);
  assert.deepStrictEqual(handler("() => (busy ? false : save())"), ["handler onClick busy"]);
});

test("record takes no nullable type or optional index for a ternary", () => {
  const kotlin = (body) => values(`Button(onClick = { ${body} }) {}`, "Bar.kt");
  const swift = (body) => values(`Button("Open") { ${body} }`, "Bar.swift");
  const dart = (body) => values(`TextButton(onPressed: ${body}, child: x);`, "page.dart");

  assert.deepStrictEqual(kotlin("val uri: Uri? = result.uri\n vm.open(uri)"), ["handler onClick vm.open"]);
  assert.deepStrictEqual(kotlin("vm.load<Item?>()"), ["handler onClick vm.load"]);
  assert.deepStrictEqual(swift("let item: Item? = selected; vm.open(item)"), ["handler action vm.open"]);
  assert.deepStrictEqual(swift("var item: Item?\n item = pick()\n vm.open(item)"), ["handler action vm.open"]);
  assert.deepStrictEqual(swift("if item as? Photo != nil { vm.open() }"), ["handler action vm.open"]);
  assert.deepStrictEqual(swift("vm.items?[0].open()"), ["handler action vm.items"]);
  assert.deepStrictEqual(dart("() { final String? id = widget.id; save(id); }"), ["handler onPressed save"]);
  assert.deepStrictEqual(dart("() => showDialog<bool?>(context: context, builder: build)"), ["handler onPressed showDialog"]);
});

test("record names the handler a condition picks, not the flag before it", () => {
  const tsx = `<Button onClick={disabled ? undefined : save} />
<Button onClick={status === "busy" ? undefined : () => send()} />
<Button onClick={canEdit(user) ? edit : undefined} />
<Button onClick={user?.id ? openProfile : null} />
<Button onClick={flags[0] ? start : undefined} />
<Button onClick={handlers[enabled ? "save" : "cancel"]} />
<Button onClick={toggle} />`;
  assert.deepStrictEqual(values(tsx, "Bar.tsx"), [
    "handler onClick edit",
    "handler onClick handlers",
    "handler onClick openProfile",
    "handler onClick save",
    "handler onClick send",
    "handler onClick start",
    "handler onClick toggle",
  ]);
  assert.deepStrictEqual(values('<Item @click="label = done ? first : second" />', "Bar.vue"), ["handler @click label"]);
  const dart = `ElevatedButton(onPressed: _loading ? null : _submit, child: x);
TextButton(onPressed: _valid ? () => vm.save() : null, child: x);
TextButton(onPressed: _close, child: wide ? null : icon);`;
  assert.deepStrictEqual(values(dart, "a.dart"), [
    "handler onPressed _close",
    "handler onPressed _submit",
    "handler onPressed vm.save",
  ]);
});

test("record names the work after a declaration without a value", () => {
  assert.deepStrictEqual(values('Button("Send") { Task { do { let status: Status\n  status = try await send() } } }', "Bar.swift"), ["handler action status"]);
  assert.deepStrictEqual(values("<button onClick={async () => { let res; try { res = await save(); } catch {} }}>x</button>", "Bar.tsx"), ["handler onClick res"]);
  assert.deepStrictEqual(values("<button onClick={() => { let user: { name: string; id: number } | undefined; load(user); }}>x</button>", "Bar.tsx"), ["handler onClick load"]);
  assert.deepStrictEqual(values("<button onClick={() => { let res\r\n  save() }}>x</button>", "Bar.tsx"), ["handler onClick save"]);
  assert.deepStrictEqual(values("<button onClick={() => { let timer: number | undefined;\n  start(timer); }}>x</button>", "Bar.tsx"), ["handler onClick start"]);

  const started = Date.now();
  values(`<button @click='${"let a\n".repeat(40000)}'>x</button>`, "Bar.vue");
  assert.ok(Date.now() - started < 3000, "declarations without a value should not stall record");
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

test("record names the call after a declaration in a handler", () => {
  const tsx = `<Button onClick={() => { const next = !open; setOpen(next); }} />
<form onSubmit={(e) => { const { id } = item; const data = new FormData(e.target); await login(id, data); }} />
<Button onClick={() => {
  const total = items
    .filter((i) => i.on)
    .length
  checkout(total)
}} />
<Button onClick={() => { const text = "a; b"; copy(text); }} />
<Button onClick={() => { const saved = save(); }} />
<Button onClick={() => { const { value = fallback } = read(); }} />
<Button onClick={() => { const make: () => void = build(); }} />
<Button onClick={() => { const valid = /[;/];/.test(input); check(valid); }} />
<Button onClick={() => { if (ok) { const x = load(); send(x); } }} />
<Button onClick={() => {
  const left = price
    - discount
  pay(left)
}} />
<Button onClick={() => { constrain(); }} />`;
  assert.deepStrictEqual(values(tsx, "Bar.tsx"), [
    "handler onClick build",
    "handler onClick check",
    "handler onClick checkout",
    "handler onClick constrain",
    "handler onClick copy",
    "handler onClick pay",
    "handler onClick read",
    "handler onClick save",
    "handler onClick send",
    "handler onClick setOpen",
    "handler onSubmit login",
  ]);
  assert.deepStrictEqual(values("Button(onClick = { val id = item.id; vm.open(id) }) {}", "A.kt"), ["handler onClick vm.open"]);
  assert.deepStrictEqual(values("TextButton(onPressed: () { final id = item.id; open(id); })", "a.dart"), ["handler onPressed open"]);
  assert.deepStrictEqual(values("TextButton(onPressed: () { final saved = save(); }, child: x)", "a.dart"), ["handler onPressed save"]);
  assert.deepStrictEqual(values('Button("Open") {\n  let id = item.id\n  vm.open(id)\n}', "A.swift"), ["handler action vm.open"]);
  assert.deepStrictEqual(values('Button("Open") {\r\n  let id = item.id \r\n  vm.open(id)\r\n}', "A.swift"), ["handler action vm.open"]);
});

test("record reads the screen a SwiftUI NavigationLink opens", () => {
  assert.deepStrictEqual(values(`NavigationLink(destination: OrderView(order: order)) { Text("Order") }
NavigationLink("Settings", destination: SettingsView())
NavigationLink(value: Route.list(id: 3)) { Text("List") }
NavigationLink("Home", value: Route.home)
NavigationLink {
  ProfileView(user: user)
} label: {
  Text("Profile")
}
NavigationLink("Help") { HelpView() }
NavigationLink(value: Route.home.rawValue) { Text("Computed") }
NavigationLink(value: order) { Text("Computed") }
NavigationLink(value: order) { Badge(count: 2) }`, "Menu.swift"), ["link HelpView", "link OrderView", "link ProfileView", "link Route.home", "link Route.list", "link SettingsView"]);
  assert.deepStrictEqual(values('NavigationLink { VStack { OrderView() } } label: { Text("Order") }', "Menu.swift"), []);
});

test("record reads the URL of a SwiftUI Link and openURL", () => {
  const src = `Link("Docs", destination: URL(string: "https://a.com/docs")!)
Link(destination: URL(string: "https://a.com/api")!) { Text("API") }
Button("Terms") { openURL(URL(string: "https://a.com/terms")!) }
func rate() { UIApplication.shared.open(URL(string: "https://a.com/rate")!) }
let feed = URL(string: "https://a.com/feed")
func page() { openURL(URL(string: "https://a.com/base")!.appendingPathComponent(id)) }
func more() { openURL(URL(string: "https://\\(server)/more")!) }
`;

  assert.deepStrictEqual(values(src, "Bar.swift").filter((v) => v.startsWith("link")), ["link https://a.com/api", "link https://a.com/docs", "link https://a.com/rate", "link https://a.com/terms"]);
  assert.deepStrictEqual(values('openURL(URL(string: "https://a.com/base")! .appending(path: id))', "Bar.swift"), []);

  const started = Date.now();
  values(`openURL(URL(string: "https://a.com")${" ".repeat(100000)}x`, "Bar.swift");
  assert.ok(Date.now() - started < 2000, "blank space after a Swift URL should not stall record");
});

test("record keeps whole static paths next to casts, line ends and Dart arguments, and skips computed ones", () => {
  const found = (src, file) => extract(src, file).map((e) => `${e.kind} ${e.value}`).filter((e) => /^(?:link|route) /.test(e)).sort();
  const ts = [
    'router.push("/login" as Route);',
    'navigate("/home" satisfies Route);',
    'redirect({ to: "/plans" as const });',
    'router.push({ pathname: "/people" as Route<"/people"> });',
    'router.push({ pathname: "/prefix" as Route<string> + id });',
    'router.push({ pathname: "/team" as Route });',
    'const routes = [{ path: "/real" as const }, { path: "/users/" + id }];',
    'router.replace("/orders/".concat(id));',
    'window.location = "/users/"\n  + id;',
    'location = "/done"',
  ].join("\n");
  assert.deepStrictEqual(found(ts, "nav.ts"), ["link /done", "link /home", "link /login", "link /people", "link /plans", "link /team", "route /real"]);
  assert.deepStrictEqual(found('<Link href={"/home" as Route}>Home</Link>\n<Link href={"/users/" + id}>User</Link>\n', "Nav.tsx"), ["link /home"]);
  assert.deepStrictEqual(found(`<button onclick="location='/checkout'">Pay</button>\n`, "a.html"), ["link /checkout"]);
  assert.deepStrictEqual(found("GoRoute(path: '/home');\nGoRoute(path: '/users/' + id);\n", "router.dart"), ["route /home"]);
});
